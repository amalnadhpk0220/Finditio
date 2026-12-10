import crypto from 'node:crypto';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { sanitizeErrorMessage } from './redactor.ts';

const WORKSPACE_ROOT = path.resolve(process.cwd());
const ALLOWED_FS_PREFIXES = [
  path.resolve(WORKSPACE_ROOT, 'src') + path.sep,
  path.resolve(WORKSPACE_ROOT, 'node_modules') + path.sep,
  path.resolve(WORKSPACE_ROOT, 'public') + path.sep,
];

export function isTestEnv(): boolean {
  return Boolean(process.env.VITEST || process.env.NODE_ENV === 'test');
}

export function createHelmetMiddleware() {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'", 'https://aistudio.google.com', 'https://*.google.com'],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    referrerPolicy: { policy: 'no-referrer' },
  });
}

export const apiRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: isTestEnv() ? 1000 : 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: {
      code: 'rate_limited',
      message: 'Too many requests. Please slow down and try again shortly.',
    },
  },
});

export const authRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: isTestEnv() ? 1000 : 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: {
      code: 'rate_limited',
      message: 'Too many authentication attempts. Please wait a minute.',
    },
  },
});

export const analyzeRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: isTestEnv() ? 1000 : 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: {
      code: 'rate_limited',
      message: 'Too many image analysis requests. Please wait a moment.',
    },
  },
});

export function isSensitivePath(rawPath: string): boolean {
  let decoded = rawPath;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return true;
  }

  const normalized = path.posix.normalize(decoded);
  if (normalized.includes('..')) return true;

  if (
    /(^|\/)\.(env|git|aistudio|data|vscode|npmrc|ssh)/i.test(normalized) ||
    /^\/server(\.ts|\/|$)/i.test(normalized) ||
    /^\/(public\/)?assets\/aistudio(\/|$)/i.test(normalized) ||
    /^\/(package(-lock)?\.json|bun\.lockb?|tsconfig\.json|vite\.config\.ts|metadata\.json|walkthrough\.md|Dockerfile|\.dockerignore)$/i.test(
      normalized,
    )
  ) {
    return true;
  }

  if (normalized.startsWith('/@fs/')) {
    const fsTarget = path.resolve(normalized.slice('/@fs'.length));
    const allowed = ALLOWED_FS_PREFIXES.some((prefix) => fsTarget.startsWith(prefix));
    if (!allowed) return true;
  }

  return false;
}

export function requestHardeningMiddleware(req: Request, res: Response, next: NextFunction): void {
  const rid = (req.headers['x-request-id'] as string) || crypto.randomUUID().slice(0, 12);
  res.setHeader('X-Request-ID', rid);
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  if (req.path.startsWith('/api/') || req.path === '/health') {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  }

  if (isSensitivePath(req.path)) {
    res.status(404).type('text/plain').send('Not Found');
    return;
  }
  next();
}

export function csrfOriginGuard(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const originHeader = req.headers.origin;
  if (originHeader) {
    try {
      const originHost = new URL(originHeader).host;
      if (expectedHost && originHost !== expectedHost) {
        res.status(403).json({
          error: {
            code: 'csrf_origin_mismatch',
            message: 'Cross-origin mutation blocked.',
          },
        });
        return;
      }
    } catch {
      res.status(403).json({
        error: {
          code: 'csrf_invalid_origin',
          message: 'Invalid request origin.',
        },
      });
      return;
    }
  }
  next();
}

export function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: unknown,
  requestId?: string,
) {
  return res.status(status).json({
    error: {
      code,
      message: sanitizeErrorMessage(message),
      ...(details !== undefined ? { details } : {}),
      ...(requestId ? { request_id: requestId } : {}),
    },
  });
}
