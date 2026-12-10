import { Router } from 'express';
import { markReadSchema, recoveryDecisionSchema, submitClaimSchema, whitelistEntrySchema } from '../schemas/apiSchemas.ts';
import { requireAuth } from '../security/authContext.ts';
import { isTestEnv, sendError } from '../security/middleware.ts';
import {
  confirmClaimRecovery,
  fetchAdminOverview,
  fetchNotificationsForUser,
  submitOwnershipClaim,
} from '../services/orchestrator.ts';
import { getPrivilegedOrUserClient } from '../services/supabase.ts';
import {
  addTestCampusWhitelist,
  getTestCampusWhitelist,
  markTestNotificationsRead,
  removeTestCampusWhitelist,
} from '../services/testStore.ts';

export const claimRouter = Router();

claimRouter.post('/api/claims', async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const parsed = submitClaimSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'validation_error',
      parsed.error.issues[0]?.message || 'Match ID and verification answers are required.',
      parsed.error.flatten(),
    );
  }

  try {
    const db = isTestEnv() ? null : getPrivilegedOrUserClient(auth.token);
    const claim = await submitOwnershipClaim({
      db,
      matchId: parsed.data.match_id,
      claimant: auth.user,
      answers: parsed.data.answers,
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

claimRouter.get('/api/notifications', async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  try {
    const db = isTestEnv() ? null : getPrivilegedOrUserClient(auth.token);
    const notifications = await fetchNotificationsForUser(db, auth.user.id);
    return res.json({ notifications });
  } catch (err) {
    return sendError(res, 502, 'database_error', err instanceof Error ? err.message : 'Unable to fetch notifications.');
  }
});

claimRouter.post('/api/notifications/read', async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const parsed = markReadSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return sendError(res, 400, 'validation_error', 'Invalid notification ID.', parsed.error.flatten());
  }

  if (isTestEnv()) {
    markTestNotificationsRead(auth.user.id, parsed.data.id);
    return res.json({ ok: true });
  }

  const db = getPrivilegedOrUserClient(auth.token);
  let query = db.from('notifications').update({ is_read: true }).eq('user_id', auth.user.id);
  if (parsed.data.id) {
    query = query.eq('id', parsed.data.id);
  }
  const { error } = await query;
  if (error) {
    return sendError(res, 400, 'notification_update_failed', error.message);
  }
  return res.json({ ok: true });
});

claimRouter.post('/api/recovery/:id', async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  if (auth.user.role !== 'admin') {
    return sendError(res, 403, 'admin_only', 'This action requires an authorised admin account.');
  }

  const parsed = recoveryDecisionSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return sendError(res, 400, 'validation_error', 'Invalid recovery decision payload.', parsed.error.flatten());
  }

  try {
    const db = isTestEnv() ? null : getPrivilegedOrUserClient(auth.token);
    const claim = await confirmClaimRecovery({
      db,
      claimId: req.params.id,
      admin: auth.user,
      decision: parsed.data.decision,
      note: parsed.data.note,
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

claimRouter.get('/api/admin/overview', async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  if (auth.user.role !== 'admin') {
    return sendError(res, 403, 'admin_only', 'Admin role required to inspect confidential claim reviews.');
  }
  try {
    const db = isTestEnv() ? null : getPrivilegedOrUserClient(auth.token);
    const data = await fetchAdminOverview(db, auth.user);
    return res.json(data);
  } catch (err) {
    return sendError(res, 502, 'admin_overview_failed', err instanceof Error ? err.message : 'Admin load failed.');
  }
});

claimRouter.post('/api/admin/whitelist', async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  if (auth.user.role !== 'admin') {
    return sendError(res, 403, 'admin_only', 'Admin role required.');
  }

  const parsed = whitelistEntrySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return sendError(res, 400, 'validation_error', 'Campus ID and full name are required.', parsed.error.flatten());
  }

  const { campus_id: campusId, full_name: fullName } = parsed.data;

  if (isTestEnv()) {
    addTestCampusWhitelist(campusId, fullName);
    return res.json({ ok: true, whitelist: getTestCampusWhitelist() });
  }

  try {
    const db = getPrivilegedOrUserClient(auth.token);
    const { error } = await db.from('campus_whitelist').upsert(
      { campus_id: campusId.trim(), full_name: fullName.trim() },
      { onConflict: 'campus_id' }
    );
    if (error) {
      return sendError(res, 400, 'whitelist_failed', error.message);
    }
    const { data: updatedList } = await db.from('campus_whitelist').select('campus_id,full_name,created_at').order('created_at', { ascending: false });
    return res.json({ ok: true, whitelist: updatedList ?? [] });
  } catch (err) {
    return sendError(res, 502, 'whitelist_failed', err instanceof Error ? err.message : 'Unable to update whitelist.');
  }
});

claimRouter.delete('/api/admin/whitelist/:campusId', async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  if (auth.user.role !== 'admin') {
    return sendError(res, 403, 'admin_only', 'Admin role required.');
  }

  const campusId = req.params.campusId;
  if (!campusId) {
    return sendError(res, 400, 'validation_error', 'Campus ID is required.');
  }

  if (isTestEnv()) {
    removeTestCampusWhitelist(campusId);
    return res.json({ ok: true, whitelist: getTestCampusWhitelist() });
  }

  try {
    const db = getPrivilegedOrUserClient(auth.token);
    const { error } = await db.from('campus_whitelist').delete().eq('campus_id', campusId);
    if (error) {
      return sendError(res, 400, 'whitelist_delete_failed', error.message);
    }
    const { data: updatedList } = await db.from('campus_whitelist').select('campus_id,full_name,created_at').order('created_at', { ascending: false });
    return res.json({ ok: true, whitelist: updatedList ?? [] });
  } catch (err) {
    return sendError(res, 502, 'whitelist_delete_failed', err instanceof Error ? err.message : 'Unable to remove whitelist entry.');
  }
});
