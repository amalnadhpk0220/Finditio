import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import type { AiAttributes, Profile, ReportType } from './src/types.ts';
import { GeminiError, isGeminiConfigured } from './server/agents/geminiClient.ts';
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  parseCookies,
  sanitizeErrorMessage,
  setSessionCookie,
  unsealSessionPayload,
} from './server/cryptoVault.ts';
import {
  clearActivityLog,
  confirmClaimRecovery,
  fetchAdminOverview,
  fetchNotificationsForUser,
  fetchReports,
  getAgentActivity,
  getEnrichedMatches,
  getSingleEnrichedMatch,
  runImageAnalysis,
  scanMatchesForReport,
  submitOwnershipClaim,
  uploadReportImage,
  verifyBearerToken,
} from './server/orchestrator.ts';
import {
  createEphemeralAuthClient,
  getAnonClient,
  getPrivilegedOrUserClient,
  getUserClient,
} from './server/supabase.ts';

dotenv.config();

const PORT = Number(process.env.PORT ?? 3000);
const WORKSPACE_ROOT = path.resolve(process.cwd());
const ALLOWED_FS_PREFIXES = [
  path.resolve(WORKSPACE_ROOT, 'src') + path.sep,
  path.resolve(WORKSPACE_ROOT, 'node_modules') + path.sep,
  path.resolve(WORKSPACE_ROOT, 'public') + path.sep,
];

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(bucketKey: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(bucketKey);
  if (!entry || now > entry.resetAt) {
    rateBuckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

function sendError(res: Response, status: number, code: string, message: string, requestId?: string) {
  return res.status(status).json({
    error: {
      code,
      message: sanitizeErrorMessage(message),
      request_id: requestId,
    },
  });
}

function extractBearerHeader(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    return token || null;
  }
  return null;
}

async function resolveSession(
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

  const user = await verifyBearerToken(payload.access_token);
  if (user) {
    return { user, token: payload.access_token };
  }

  if (payload.refresh_token) {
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

async function requireAuth(
  req: Request,
  res: Response,
): Promise<{ user: Profile; token: string } | null> {
  const session = await resolveSession(req, res);
  if (!session) {
    sendError(res, 401, 'auth_required', 'Please sign in to perform this action.', req.headers['x-request-id'] as string);
    return null;
  }
  return session;
}

function isSensitivePath(rawPath: string): boolean {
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
    /^\/(package(-lock)?\.json|bun\.lockb?|tsconfig\.json|vite\.config\.ts|metadata\.json|walkthrough\.md)$/i.test(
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

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));

  app.use((req: Request, res: Response, next: NextFunction) => {
    const rid = (req.headers['x-request-id'] as string) || crypto.randomUUID().slice(0, 12);
    res.setHeader('X-Request-ID', rid);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    if (req.path.startsWith('/api/') || req.path === '/health') {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    }

    if (isSensitivePath(req.path)) {
      return res.status(404).type('text/plain').send('Not Found');
    }
    return next();
  });

  // CSRF check for state-changing API routes
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      return next();
    }
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    const originHeader = req.headers.origin;
    if (originHeader) {
      try {
        const originHost = new URL(originHeader).host;
        if (expectedHost && originHost !== expectedHost) {
          return sendError(res, 403, 'csrf_origin_mismatch', 'Cross-origin mutation blocked.');
        }
      } catch {
        return sendError(res, 403, 'csrf_invalid_origin', 'Invalid request origin.');
      }
    }
    return next();
  });

  // --- Health check (never discloses backend URLs or key configuration) ---
  app.get('/health', async (req, res) => {
    const out: Record<string, unknown> = {
      status: 'ok',
      version: '1.0.0',
      ai: {
        agents: {
          image_detective: true,
          matching_detective: true,
          verification_detective: true,
          notification_detective: true,
        },
        gemini_key_set: isGeminiConfigured(),
      },
    };

    if (req.query.deep === 'true') {
      try {
        const { error } = await getAnonClient().from('profiles').select('id').limit(1);
        if (error) {
          out.status = 'degraded';
          out.database = 'error';
          return res.status(503).json(out);
        }
        out.database = 'ok';
      } catch {
        out.status = 'degraded';
        out.database = 'error';
        return res.status(503).json(out);
      }
    }

    return res.json(out);
  });

  // --- Server-proxied Authentication (keeps all keys, URLs & JWTs off browser Inspect) ---
  app.get('/api/auth/session', async (req, res) => {
    const session = await resolveSession(req, res);
    if (!session) {
      return res.json({ authenticated: false, profile: null });
    }
    return res.json({ authenticated: true, profile: session.user });
  });

  app.get('/api/auth/me', async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    return res.json({ profile: auth.user });
  });

  app.post('/api/auth/login', async (req, res) => {
    const ipKey = `login:${req.ip || 'unknown'}`;
    if (!checkRateLimit(ipKey, 20, 60_000)) {
      return sendError(res, 429, 'rate_limited', 'Too many sign-in attempts. Please wait a minute.');
    }

    const email = String(req.body?.email ?? '').trim();
    const password = String(req.body?.password ?? '');
    const campusId = String(req.body?.campus_id ?? '').trim().slice(0, 64);

    if (!email || !password) {
      return sendError(res, 422, 'validation_error', 'Email address and password are required.');
    }

    try {
      const authClient = createEphemeralAuthClient();
      const { data, error } = await authClient.auth.signInWithPassword({ email, password });
      if (error || !data.session?.access_token) {
        return sendError(res, 401, 'invalid_credentials', error?.message || 'Invalid email or password.');
      }

      if (campusId) {
        await authClient.auth.updateUser({ data: { campus_id: campusId } }).catch(() => undefined);
      }

      setSessionCookie(req, res, {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token ?? '',
        expires_at: data.session.expires_at,
      });

      const profile = await verifyBearerToken(data.session.access_token);
      if (!profile) {
        return sendError(res, 500, 'profile_error', 'Unable to load user profile.');
      }
      return res.json({
        profile: campusId ? { ...profile, campus_id: campusId } : profile,
      });
    } catch (err) {
      return sendError(res, 502, 'auth_failed', err instanceof Error ? err.message : 'Sign-in failed.');
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    const ipKey = `register:${req.ip || 'unknown'}`;
    if (!checkRateLimit(ipKey, 10, 60_000)) {
      return sendError(res, 429, 'rate_limited', 'Too many registration attempts. Please wait a minute.');
    }

    const fullName = String(req.body?.full_name ?? '').trim().slice(0, 80);
    const campusId = String(req.body?.campus_id ?? '').trim().slice(0, 64);
    const email = String(req.body?.email ?? '').trim();
    const password = String(req.body?.password ?? '');

    if (!fullName || !campusId || !email || password.length < 6) {
      return sendError(
        res,
        422,
        'validation_error',
        'Full name, Campus ID, email address, and a password of at least 6 characters are required.',
      );
    }

    try {
      const authClient = createEphemeralAuthClient();
      const { data, error } = await authClient.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            campus_id: campusId,
          },
        },
      });
      if (error) {
        return sendError(res, 400, 'registration_failed', error.message);
      }

      if (data.session?.access_token) {
        const token = data.session.access_token;
        setSessionCookie(req, res, {
          access_token: token,
          refresh_token: data.session.refresh_token ?? '',
          expires_at: data.session.expires_at,
        });
        const db = getPrivilegedOrUserClient(token);
        const uid = data.user?.id;
        if (uid) {
          await db.from('profiles').update({ full_name: fullName }).eq('id', uid);
        }
        const profile = await verifyBearerToken(token);
        return res.status(201).json({
          needs_email_confirmation: false,
          profile: profile ? { ...profile, campus_id: campusId } : null,
        });
      }

      return res.status(201).json({
        needs_email_confirmation: true,
        message: 'Account created! Please check your email inbox and click the verification link, then sign in.',
      });
    } catch (err) {
      return sendError(res, 502, 'registration_failed', err instanceof Error ? err.message : 'Registration failed.');
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    return res.json({ ok: true });
  });

  app.post('/api/auth/sync-profile', async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const fullName = String(req.body?.full_name ?? '').trim();
    if (fullName) {
      const db = getPrivilegedOrUserClient(auth.token);
      const { data } = await db
        .from('profiles')
        .update({ full_name: fullName.slice(0, 80) })
        .eq('id', auth.user.id)
        .select('id,full_name,email,role,created_at')
        .single();
      if (data) {
        return res.json({ profile: { ...(data as Profile), campus_id: auth.user.campus_id } });
      }
    }
    return res.json({ profile: auth.user });
  });

  // --- Reports ---
  app.get('/api/reports', async (req, res) => {
    const session = await resolveSession(req, res);
    const db = getPrivilegedOrUserClient(session?.token);
    const typeFilter = req.query.type === 'lost' || req.query.type === 'found' ? (req.query.type as ReportType) : undefined;
    try {
      const reports = await fetchReports(db, typeFilter);
      res.json({ reports });
    } catch (err) {
      sendError(res, 502, 'database_error', err instanceof Error ? err.message : 'Unable to fetch reports.');
    }
  });

  app.post('/api/reports', async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const { user, token } = auth;
    const userDb = getUserClient(token);
    const db = getPrivilegedOrUserClient(token);

    const { type, item_name, category, description, image_path, location, event_time, ai_attributes, secret_details } =
      req.body ?? {};

    if (type !== 'lost' && type !== 'found') {
      return sendError(res, 422, 'validation_error', 'Report type must be "lost" or "found".');
    }
    const cleanName = String(item_name ?? '').trim();
    const cleanLocation = String(location ?? '').trim();
    const cleanDesc = String(description ?? '').trim();
    if (!cleanName || !cleanLocation || !cleanDesc) {
      return sendError(res, 422, 'validation_error', 'Item name, description, and location are required.');
    }

    try {
      const storedImagePath = await uploadReportImage(userDb, user.id, String(image_path ?? ''));
      const { data: insertedReport, error: repErr } = await userDb
        .from('reports')
        .insert({
          user_id: user.id,
          type,
          item_name: cleanName.slice(0, 120),
          category: String(category || (ai_attributes as AiAttributes | null)?.category || 'item').trim().slice(0, 60),
          description: cleanDesc.slice(0, 1000),
          image_path: storedImagePath,
          location: cleanLocation.slice(0, 160),
          event_time: event_time ? new Date(event_time).toISOString() : new Date().toISOString(),
          ai_attributes: ai_attributes ?? null,
          status: 'open',
        })
        .select('id,user_id,type,item_name,category,description,image_path,location,event_time,ai_attributes,status,created_at')
        .single();

      if (repErr || !insertedReport) {
        return sendError(
          res,
          400,
          'report_insert_failed',
          repErr?.message || 'Failed to save report.',
        );
      }

      if (type === 'found' && typeof secret_details === 'string' && secret_details.trim()) {
        const { error: secErr } = await userDb.from('report_secrets').insert({
          report_id: insertedReport.id,
          owner_id: user.id,
          secret_details: secret_details.trim().slice(0, 1000),
        });
        if (secErr) {
          return sendError(
            res,
            400,
            'secret_insert_failed',
            `Report saved, but confidential details failed to store: ${secErr.message}`,
          );
        }
      }

      const matches = await scanMatchesForReport(db, insertedReport.id, token);
      return res.status(201).json({ report: insertedReport, matches });
    } catch (err) {
      return sendError(res, 502, 'report_failed', err instanceof Error ? err.message : 'Failed to create report.');
    }
  });

  // --- POST /api/analyze (Image Detective via Gemini Vision, rate-limited & MIME validated) ---
  app.post('/api/analyze', async (req, res) => {
    const ipKey = `analyze:${req.ip || 'unknown'}`;
    if (!checkRateLimit(ipKey, 20, 60_000)) {
      return sendError(res, 429, 'rate_limited', 'Too many analysis requests. Please wait a moment.');
    }

    const { imageBase64, mimeType } = req.body ?? {};
    let base64Data = typeof imageBase64 === 'string' ? imageBase64.trim() : '';
    let resolvedMime = typeof mimeType === 'string' && mimeType.trim() ? mimeType.trim().toLowerCase() : 'image/jpeg';

    if (base64Data.startsWith('data:')) {
      const m = base64Data.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (m) {
        resolvedMime = m[1].toLowerCase();
        base64Data = m[2];
      }
    }

    if (resolvedMime === 'image/jpg') resolvedMime = 'image/jpeg';
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(resolvedMime)) {
      return sendError(res, 422, 'validation_error', 'Only JPEG, PNG, and WebP images are supported.');
    }

    if (!base64Data) {
      return sendError(res, 422, 'validation_error', 'Please upload an image to analyse.');
    }

    const approxBytes = Buffer.byteLength(base64Data, 'base64');
    if (approxBytes > 5 * 1024 * 1024) {
      return sendError(res, 422, 'validation_error', 'Uploaded image must be 5 MB or smaller.');
    }

    try {
      const attributes = await runImageAnalysis(base64Data, resolvedMime);
      return res.json({ attributes });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Image analysis failed.';
      if (msg.startsWith('UNUSABLE_INPUT:')) {
        return sendError(res, 422, 'ai_unusable_input', msg.replace('UNUSABLE_INPUT:', '').trim());
      }
      if (err instanceof GeminiError) {
        return sendError(res, err.status, 'ai_failed', err.message);
      }
      return sendError(res, 502, 'ai_failed', msg);
    }
  });

  // --- POST /api/matches/scan ---
  app.post('/api/matches/scan', async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const db = getPrivilegedOrUserClient(auth.token);
    const reportId = typeof req.body?.report_id === 'string' ? req.body.report_id : undefined;
    try {
      const matches = await scanMatchesForReport(db, reportId, auth.token);
      return res.json({ matches });
    } catch (err) {
      return sendError(res, 502, 'match_scan_failed', err instanceof Error ? err.message : 'Match scan failed.');
    }
  });

  // --- GET /api/matches & GET /api/matches/:id ---
  app.get('/api/matches', async (req, res) => {
    const session = await resolveSession(req, res);
    const db = getPrivilegedOrUserClient(session?.token);
    try {
      const matches = await getEnrichedMatches(db, session?.user);
      res.json({ matches });
    } catch (err) {
      sendError(res, 502, 'database_error', err instanceof Error ? err.message : 'Unable to fetch matches.');
    }
  });

  app.get('/api/matches/:id', async (req, res) => {
    const session = await resolveSession(req, res);
    const db = getPrivilegedOrUserClient(session?.token);
    try {
      const match = await getSingleEnrichedMatch(db, req.params.id, session?.user);
      if (!match) return sendError(res, 404, 'not_found', 'Match not found.');
      return res.json({ match });
    } catch (err) {
      return sendError(res, 502, 'database_error', err instanceof Error ? err.message : 'Unable to fetch match.');
    }
  });

  // --- POST /api/claims ---
  app.post('/api/claims', async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const { match_id, answers } = req.body ?? {};
    if (!match_id || !Array.isArray(answers) || answers.length === 0) {
      return sendError(res, 422, 'validation_error', 'Match ID and verification answers are required.');
    }
    try {
      const claim = await submitOwnershipClaim({
        db: getPrivilegedOrUserClient(auth.token),
        matchId: String(match_id),
        claimant: auth.user,
        answers: answers.map((a: unknown) => String(a ?? '')),
      });
      return res.status(201).json({ claim });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Claim submission failed.';
      if (msg.startsWith('NOT_FOUND:')) return sendError(res, 404, 'not_found', msg.slice(10).trim());
      if (msg.startsWith('FORBIDDEN:')) return sendError(res, 403, 'forbidden', msg.slice(10).trim());
      if (msg.startsWith('CONFLICT:')) return sendError(res, 409, 'conflict', msg.slice(9).trim());
      return sendError(res, 400, 'claim_failed', msg);
    }
  });

  // --- GET /api/notifications & mark read ---
  app.get('/api/notifications', async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    try {
      const db = getPrivilegedOrUserClient(auth.token);
      const notifications = await fetchNotificationsForUser(db, auth.user.id);
      res.json({ notifications });
    } catch (err) {
      sendError(res, 502, 'database_error', err instanceof Error ? err.message : 'Unable to fetch notifications.');
    }
  });

  app.post('/api/notifications/read', async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const { id } = req.body ?? {};
    const db = getUserClient(auth.token);
    let query = db.from('notifications').update({ is_read: true }).eq('user_id', auth.user.id);
    if (id) {
      query = query.eq('id', String(id));
    }
    const { error } = await query;
    if (error) {
      return sendError(res, 400, 'notification_update_failed', error.message);
    }
    return res.json({ ok: true });
  });

  // --- POST /api/recovery/:id (Admin-only recovery confirmation) ---
  app.post('/api/recovery/:id', async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    if (auth.user.role !== 'admin') {
      return sendError(res, 403, 'admin_only', 'This action requires an authorised admin account.');
    }
    const decision = req.body?.decision === 'reject' ? 'reject' : 'approve';
    const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
    try {
      const claim = await confirmClaimRecovery({
        db: getPrivilegedOrUserClient(auth.token),
        claimId: req.params.id,
        admin: auth.user,
        decision,
        note,
      });
      return res.json({ claim });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Recovery confirmation failed.';
      if (msg.startsWith('NOT_FOUND:')) return sendError(res, 404, 'not_found', msg.slice(10).trim());
      if (msg.startsWith('FORBIDDEN:')) return sendError(res, 403, 'admin_only', msg.slice(10).trim());
      if (msg.startsWith('CONFLICT:')) return sendError(res, 409, 'conflict', msg.slice(9).trim());
      return sendError(res, 400, 'recovery_failed', msg);
    }
  });

  // --- Admin overview (includes confidential report_secrets ONLY for admin role) ---
  app.get('/api/admin/overview', async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    if (auth.user.role !== 'admin') {
      return sendError(res, 403, 'admin_only', 'Admin role required to inspect confidential claim reviews.');
    }
    try {
      const data = await fetchAdminOverview(getPrivilegedOrUserClient(auth.token));
      return res.json(data);
    } catch (err) {
      return sendError(res, 502, 'admin_overview_failed', err instanceof Error ? err.message : 'Admin load failed.');
    }
  });

  // --- Agent Activity ---
  app.get('/api/agent-activity', (_req, res) => {
    res.json({ events: getAgentActivity() });
  });

  app.post('/api/agent-activity/clear', async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    if (auth.user.role !== 'admin') {
      return sendError(res, 403, 'admin_only', 'Admin role required to clear activity logs.');
    }
    clearActivityLog();
    return res.json({ ok: true });
  });

  // Serve fallback local uploads if Storage bucket RLS blocks anonymous/user writes (no directory indexing)
  const uploadDir = path.resolve(process.cwd(), '.data', 'uploads');
  if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
  app.use('/uploads', express.static(uploadDir, { index: false, dotfiles: 'deny' }));

  // Vite middleware in dev, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { dotfiles: 'deny' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lost & Found Detective listening on http://localhost:${PORT}`);
  });
}

startServer();
