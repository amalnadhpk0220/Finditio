import crypto from 'node:crypto';
import type { Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'lfd_session';

const EPHEMERAL_SESSION_KEY = crypto.randomBytes(32);

function getSessionKey(): Buffer {
  const configured = (process.env.SESSION_SECRET || '').trim();
  if (configured.length >= 16) {
    return crypto.createHash('sha256').update(configured, 'utf8').digest();
  }
  return EPHEMERAL_SESSION_KEY;
}

export interface SealedSessionPayload {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
  admin_session?: {
    id: string;
    email: string;
    full_name: string;
  };
}

/**
 * Encrypts a session payload using AES-256-GCM authenticated encryption.
 */
export function sealSessionPayload(payload: SealedSessionPayload): string {
  const key = getSessionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

/**
 * Verifies and decrypts an AES-256-GCM sealed session cookie payload.
 */
export function unsealSessionPayload(token: string): SealedSessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const encrypted = Buffer.from(dataB64, 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || encrypted.length === 0) return null;

    const decipher = crypto.createDecipheriv('aes-256-gcm', getSessionKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted) as Partial<SealedSessionPayload>;
    if (!parsed.access_token || typeof parsed.access_token !== 'string') return null;

    const adminSession =
      parsed.admin_session &&
      typeof parsed.admin_session === 'object' &&
      typeof parsed.admin_session.id === 'string' &&
      typeof parsed.admin_session.email === 'string' &&
      typeof parsed.admin_session.full_name === 'string'
        ? {
            id: parsed.admin_session.id,
            email: parsed.admin_session.email,
            full_name: parsed.admin_session.full_name,
          }
        : undefined;

    return {
      access_token: parsed.access_token,
      refresh_token: typeof parsed.refresh_token === 'string' ? parsed.refresh_token : '',
      expires_at: typeof parsed.expires_at === 'number' ? parsed.expires_at : undefined,
      admin_session: adminSession,
    };
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!name) continue;
    try {
      out[name] = decodeURIComponent(val);
    } catch {
      out[name] = val;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

export function setSessionCookie(req: Request, res: Response, payload: SealedSessionPayload): void {
  const sealed = sealSessionPayload(payload);
  const https = isHttpsRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(sealed)}`,
    'Path=/',
    'HttpOnly',
    'Max-Age=604800',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    attrs.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    attrs.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', attrs.join('; '));
}
