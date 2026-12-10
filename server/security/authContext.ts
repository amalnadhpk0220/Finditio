import type { Request, Response } from 'express';
import type { Profile } from '../../src/types.ts';
import { verifyBearerToken } from '../services/orchestrator.ts';
import { createEphemeralAuthClient } from '../services/supabase.ts';
import {
  clearSessionCookie,
  parseCookies,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  unsealSessionPayload,
} from './cryptoVault.ts';
import { isTestEnv, sendError } from './middleware.ts';

export function extractBearerHeader(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    return token || null;
  }
  return null;
}

/**
 * Resolves the authenticated session from Bearer token or AES-256-GCM encrypted HttpOnly cookie.
 */
export async function resolveSession(
  req: Request,
  res: Response,
): Promise<{ user: Profile; token: string } | null> {
  const headerToken = extractBearerHeader(req);
  if (headerToken) {
    const user = await verifyBearerToken(headerToken);
    if (user) return { user, token: headerToken };
  }

  const cookies = parseCookies(req.headers.cookie);
  const sealed = cookies[SESSION_COOKIE_NAME];
  if (!sealed) return null;

  const payload = unsealSessionPayload(sealed);
  if (!payload) {
    clearSessionCookie(req, res);
    return null;
  }

  if (payload.access_token === '__admin_portal__' && payload.admin_session) {
    const configuredEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    if (configuredEmail && payload.admin_session.email.toLowerCase() === configuredEmail) {
      return {
        user: {
          id: payload.admin_session.id,
          full_name: payload.admin_session.full_name,
          email: payload.admin_session.email,
          role: 'admin',
          created_at: new Date().toISOString(),
        },
        token: '',
      };
    }
    clearSessionCookie(req, res);
    return null;
  }

  const user = await verifyBearerToken(payload.access_token);
  if (user) {
    return { user, token: payload.access_token };
  }

  if (!isTestEnv() && payload.refresh_token) {
    try {
      const authClient = createEphemeralAuthClient();
      const { data, error } = await authClient.auth.refreshSession({ refresh_token: payload.refresh_token });
      if (!error && data.session?.access_token) {
        const refreshedUser = await verifyBearerToken(data.session.access_token);
        if (refreshedUser) {
          setSessionCookie(req, res, {
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token ?? payload.refresh_token,
            expires_at: data.session.expires_at,
          });
          return { user: refreshedUser, token: data.session.access_token };
        }
      }
    } catch {
      // Refresh failed; fall through to clear cookie
    }
  }

  clearSessionCookie(req, res);
  return null;
}

/**
 * Enforces an authenticated user session, returning HTTP 401 when missing or expired.
 */
export async function requireAuth(
  req: Request,
  res: Response,
): Promise<{ user: Profile; token: string } | null> {
  const session = await resolveSession(req, res);
  if (!session) {
    sendError(
      res,
      401,
      'auth_required',
      'Please sign in to perform this action.',
      undefined,
      req.headers['x-request-id'] as string | undefined,
    );
    return null;
  }
  return session;
}
