import crypto from 'node:crypto';
import { Router } from 'express';
import type { Profile } from '../../src/types.ts';
import { loginSchema, registerSchema, syncProfileSchema } from '../schemas/apiSchemas.ts';
import { requireAuth, resolveSession } from '../security/authContext.ts';
import { clearSessionCookie, setSessionCookie } from '../security/cryptoVault.ts';
import { authRateLimiter, isTestEnv, sendError } from '../security/middleware.ts';
import { verifyBearerToken } from '../services/orchestrator.ts';
import { createEphemeralAuthClient, getAdminClient, getPrivilegedOrUserClient } from '../services/supabase.ts';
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
  const normalizedEmail = email.trim().toLowerCase();

  if (isTestEnv()) {
    const result = loginTestUser({ email: normalizedEmail, password });
    if (!result) {
      return sendError(res, 401, 'invalid_credentials', 'Invalid email or password.');
    }
    setSessionCookie(req, res, { access_token: result.token, refresh_token: '' });
    return res.json({ profile: result.profile });
  }

  try {
    const authClient = createEphemeralAuthClient();
    let loginResult = await authClient.auth.signInWithPassword({ email: normalizedEmail, password });

    // If unconfirmed email prevented login, auto-confirm via admin service client if available and retry
    if (loginResult.error && /confirm/i.test(loginResult.error.message)) {
      const adminClient = getAdminClient();
      if (adminClient) {
        const { data: userList } = await adminClient.auth.admin.listUsers();
        const matched = userList?.users?.find((u) => u.email?.toLowerCase() === normalizedEmail);
        if (matched) {
          await adminClient.auth.admin.updateUserById(matched.id, { email_confirm: true });
          loginResult = await authClient.auth.signInWithPassword({ email: normalizedEmail, password });
        }
      }
    }

    if (loginResult.error || !loginResult.data.session?.access_token) {
      return sendError(res, 401, 'invalid_credentials', loginResult.error?.message || 'Invalid email or password.');
    }

    setSessionCookie(req, res, {
      access_token: loginResult.data.session.access_token,
      refresh_token: loginResult.data.session.refresh_token ?? '',
      expires_at: loginResult.data.session.expires_at,
    });

    const profile = await verifyBearerToken(loginResult.data.session.access_token);
    if (!profile) {
      return sendError(res, 500, 'profile_error', 'Unable to load user profile.');
    }
    return res.json({ profile });
  } catch (err) {
    return sendError(res, 502, 'auth_failed', err instanceof Error ? err.message : 'Sign-in failed.');
  }
});

function timingSafeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyConfiguredAdminCredentials(email: string, password: string): boolean {
  const configuredEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (!configuredEmail || !timingSafeMatch(email.trim().toLowerCase(), configuredEmail)) {
    return false;
  }
  const configuredHash = (process.env.ADMIN_PASSWORD_HASH || '').trim().toLowerCase();
  if (configuredHash.length === 64) {
    const candidateHash = crypto.createHash('sha256').update(password, 'utf8').digest('hex').toLowerCase();
    return timingSafeMatch(candidateHash, configuredHash);
  }
  const configuredPassword = process.env.ADMIN_PASSWORD || '';
  if (!configuredPassword) return false;
  return timingSafeMatch(password, configuredPassword);
}

authRouter.post('/api/auth/admin-login', authRateLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return sendError(res, 400, 'validation_error', 'Admin email and password are required.', parsed.error.flatten());
  }

  const { email, password } = parsed.data;

  if (isTestEnv()) {
    const result = loginTestUser({ email, password });
    if (!result) {
      return sendError(res, 401, 'invalid_credentials', 'Invalid admin email or password.');
    }
    if (result.profile.role !== 'admin') {
      return sendError(res, 403, 'admin_only', 'This portal is restricted to authorised administrators.');
    }
    setSessionCookie(req, res, { access_token: result.token, refresh_token: '' });
    return res.json({ profile: result.profile });
  }

  if (verifyConfiguredAdminCredentials(email, password)) {
    const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const adminProfile: Profile = {
      id: `admin-${crypto.createHash('sha256').update(adminEmail).digest('hex').slice(0, 12)}`,
      full_name: 'Campus Recovery Admin',
      email: adminEmail,
      role: 'admin',
      created_at: new Date().toISOString(),
    };
    setSessionCookie(req, res, {
      access_token: '__admin_portal__',
      refresh_token: '',
      admin_session: {
        id: adminProfile.id,
        email: adminProfile.email,
        full_name: adminProfile.full_name,
      },
    });
    return res.json({ profile: adminProfile });
  }

  try {
    const authClient = createEphemeralAuthClient();
    const { data, error } = await authClient.auth.signInWithPassword({ email, password });
    if (error || !data.session?.access_token) {
      return sendError(res, 401, 'invalid_credentials', 'Invalid admin email or password.');
    }

    const profile = await verifyBearerToken(data.session.access_token);
    if (!profile || profile.role !== 'admin') {
      return sendError(res, 403, 'admin_only', 'This account does not have administrator privileges.');
    }

    setSessionCookie(req, res, {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token ?? '',
      expires_at: data.session.expires_at,
    });
    return res.json({ profile });
  } catch (err) {
    return sendError(res, 502, 'auth_failed', err instanceof Error ? err.message : 'Admin sign-in failed.');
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
  const normalizedEmail = email.trim().toLowerCase();

  if (isTestEnv()) {
    try {
      const result = registerTestUser({ fullName, email: normalizedEmail, password });
      setSessionCookie(req, res, { access_token: result.token, refresh_token: '' });
      return res.status(201).json({ needs_email_confirmation: false, profile: result.profile });
    } catch (err) {
      return sendError(res, 400, 'registration_failed', err instanceof Error ? err.message : 'Registration failed.');
    }
  }

  try {
    const adminClient = getAdminClient();
    const authClient = createEphemeralAuthClient();

    // If admin service client is available, create user with email_confirm: true to avoid SMTP limits and instant verification
    if (adminClient) {
      const { data: adminCreated, error: adminErr } = await adminClient.auth.admin.createUser({
        email: normalizedEmail,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });

      if (adminErr) {
        if (/already registered|already exists/i.test(adminErr.message)) {
          return sendError(res, 400, 'registration_failed', 'An account with this email address already exists. Please sign in.');
        }
      } else if (adminCreated.user) {
        // Sign in immediately to acquire valid session token
        const { data: sessionData, error: sessionErr } = await authClient.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });

        if (!sessionErr && sessionData?.session?.access_token) {
          const token = sessionData.session.access_token;
          setSessionCookie(req, res, {
            access_token: token,
            refresh_token: sessionData.session.refresh_token ?? '',
            expires_at: sessionData.session.expires_at,
          });

          const db = getPrivilegedOrUserClient(token);
          await db.from('profiles').upsert(
            {
              id: adminCreated.user.id,
              full_name: fullName,
              email: normalizedEmail,
              role: 'user',
            },
            { onConflict: 'id' }
          );

          const profile = await verifyBearerToken(token);
          return res.status(201).json({
            needs_email_confirmation: false,
            profile: profile ?? {
              id: adminCreated.user.id,
              full_name: fullName,
              email: normalizedEmail,
              role: 'user',
              created_at: new Date().toISOString(),
            },
          });
        }
      }
    }

    // Standard fallback when admin service client is unavailable
    const { data, error } = await authClient.auth.signUp({
      email: normalizedEmail,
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
