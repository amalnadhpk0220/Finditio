import { Router } from 'express';
import { scanMatchesSchema } from '../schemas/apiSchemas.ts';
import { requireAuth, resolveSession } from '../security/authContext.ts';
import { isTestEnv, sendError } from '../security/middleware.ts';
import { getEnrichedMatches, getSingleEnrichedMatch, scanMatchesForReport } from '../services/orchestrator.ts';
import { getPrivilegedOrUserClient } from '../services/supabase.ts';

export const matchRouter = Router();

matchRouter.post('/api/matches/scan', async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const parsed = scanMatchesSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return sendError(res, 400, 'validation_error', 'Invalid match scan parameters.', parsed.error.flatten());
  }

  try {
    const db = isTestEnv() ? null : getPrivilegedOrUserClient(auth.token);
    const matches = await scanMatchesForReport(db, parsed.data.report_id, auth.token, auth.user);
    return res.json({ matches });
  } catch (err) {
    return sendError(res, 502, 'match_scan_failed', err instanceof Error ? err.message : 'Match scan failed.');
  }
});

matchRouter.get('/api/matches', async (req, res) => {
  const session = await resolveSession(req, res);
  try {
    const db = isTestEnv() ? null : getPrivilegedOrUserClient(session?.token);
    const matches = await getEnrichedMatches(db, session?.user);
    return res.json({ matches });
  } catch (err) {
    return sendError(res, 502, 'database_error', err instanceof Error ? err.message : 'Unable to fetch matches.');
  }
});

matchRouter.get('/api/matches/:id', async (req, res) => {
  const session = await resolveSession(req, res);
  try {
    const db = isTestEnv() ? null : getPrivilegedOrUserClient(session?.token);
    const match = await getSingleEnrichedMatch(db, req.params.id, session?.user);
    if (!match) return sendError(res, 404, 'not_found', 'Match not found.');
    return res.json({ match });
  } catch (err) {
    return sendError(res, 502, 'database_error', err instanceof Error ? err.message : 'Unable to fetch match.');
  }
});
