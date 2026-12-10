import { Router } from 'express';
import type { Profile } from '../../src/types.ts';
import { loginSchema, registerSchema, syncProfileSchema } from '../schemas/apiSchemas.ts';
import { requireAuth, resolveSession } from '../security/authContext.ts';
import { clearSessionCookie, setSessionCookie } from '../security/cryptoVault.ts';
import { authRateLimiter, isTestEnv, sendError } from '../security/middleware.ts';
import { verifyBearerToken } from '../services/orchestrator.ts';
import { createEphemeralAuthClient, getPrivilegedOrUserClient } from '../services/supabase.ts';
import { loginTestUser, registerTestUser, updateTestProfileName } from '../services/testStore.ts';

export const authRouter = Router();

authRouter.get('/api/auth/session', async (req, res) => {
  const session = await resolveSession(req, res);
  if (!session) {
    return res.json({ authenticated: false, profile: null });
  }
  return res.json({ authenticated: true, profile: session.user });
});

authRouter.get('/api/auth/me', async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  return res.json({ profile: auth.user });
});

authRouter.post('/api/auth/login', authRateLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return sendError(res, 400, 'validation_error', 'Email address and password are required.', parsed.error.flatten());
  }

  const { email, password } = parsed.data;

  if (isTestEnv()) {
    const result = loginTestUser({ email, password });
    if (!result) {
      return sendError(res, 401, 'invalid_credentials', 'Invalid email or password.');
    }
    setSessionCookie(req, res, { access_token: result.token, refresh_token: '' });
    return res.json({ profile: result.profile });
  }

  try {
    const authClient = createEphemeralAuthClient();
    const { data, error } = await authClient.auth.signInWithPassword({ email, password });
    if (error || !data.session?.access_token) {
      return sendError(res, 401, 'invalid_credentials', error?.message || 'Invalid email or password.');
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
    return res.json({ profile });
  } catch (err) {
    return sendError(res, 502, 'auth_failed', err instanceof Error ? err.message : 'Sign-in failed.');
  }
});

authRouter.post('/api/auth/register', authRateLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'validation_error',
      'Full name, valid email address, and a password of at least 6 characters are required.',
      parsed.error.flatten(),
    );
  }

  const { full_name: fullName, email, password } = parsed.data;

  if (isTestEnv()) {
    try {
      const result = registerTestUser({ fullName, email, password });
      setSessionCookie(req, res, { access_token: result.token, refresh_token: '' });
      return res.status(201).json({ needs_email_confirmation: false, profile: result.profile });
    } catch (err) {
      return sendError(res, 400, 'registration_failed', err instanceof Error ? err.message : 'Registration failed.');
    }
  }

  try {
    const authClient = createEphemeralAuthClient();
    const { data, error } = await authClient.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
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
        profile,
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

authRouter.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  return res.json({ ok: true });
});

authRouter.post('/api/auth/sync-profile', async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const parsed = syncProfileSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return sendError(res, 400, 'validation_error', 'Invalid profile update.', parsed.error.flatten());
  }

  const fullName = parsed.data.full_name;
  if (fullName) {
    if (isTestEnv()) {
      const updated = updateTestProfileName(auth.user.id, fullName);
      return res.json({ profile: updated ?? auth.user });
    }
    const db = getPrivilegedOrUserClient(auth.token);
    const { data } = await db
      .from('profiles')
      .update({ full_name: fullName })
      .eq('id', auth.user.id)
      .select('id,full_name,email,role,created_at')
      .single();
    if (data) {
      return res.json({ profile: data as Profile });
    }
  }
  return res.json({ profile: auth.user });
});
