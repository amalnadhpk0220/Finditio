import { Router } from 'express';
import { requireAuth } from '../security/authContext.ts';
import { sendError } from '../security/middleware.ts';
import { clearActivityLog, getAgentActivity } from '../services/orchestrator.ts';

export const activityRouter = Router();

activityRouter.get('/api/agent-activity', (_req, res) => {
  res.json({ events: getAgentActivity() });
});

activityRouter.post('/api/agent-activity/clear', async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  if (auth.user.role !== 'admin') {
    return sendError(res, 403, 'admin_only', 'Admin role required to clear activity logs.');
  }
  clearActivityLog();
  return res.json({ ok: true });
});
