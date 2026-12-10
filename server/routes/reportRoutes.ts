import { Router } from 'express';
import { GeminiError } from '../agents/geminiClient.ts';
import { analyzeImageSchema, createReportSchema, reportsQuerySchema } from '../schemas/apiSchemas.ts';
import { requireAuth, resolveSession } from '../security/authContext.ts';
import { analyzeRateLimiter, isTestEnv, sendError } from '../security/middleware.ts';
import { redactReport } from '../security/redactor.ts';
import { fetchReports, runImageAnalysis, scanMatchesForReport, uploadReportImage } from '../services/orchestrator.ts';
import { getPrivilegedOrUserClient, getUserClient } from '../services/supabase.ts';
import { createTestReport } from '../services/testStore.ts';

export const reportRouter = Router();

reportRouter.get('/api/reports', async (req, res) => {
  const parsedQuery = reportsQuerySchema.safeParse(req.query);
  if (!parsedQuery.success) {
    return sendError(res, 400, 'validation_error', 'Invalid report filter query.', parsedQuery.error.flatten());
  }

  if (isTestEnv()) {
    const reports = await fetchReports(null, parsedQuery.data.type);
    return res.json({ reports });
  }

  const session = await resolveSession(req, res);
  const db = getPrivilegedOrUserClient(session?.token);
  try {
    const reports = await fetchReports(db, parsedQuery.data.type);
    return res.json({ reports });
  } catch (err) {
    return sendError(res, 502, 'database_error', err instanceof Error ? err.message : 'Unable to fetch reports.');
  }
});

reportRouter.post('/api/reports', async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const parsed = createReportSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'validation_error',
      parsed.error.issues[0]?.message || 'Invalid report payload.',
      parsed.error.flatten(),
    );
  }

  const { user, token } = auth;
  const payload = parsed.data;
  const resolvedEventTime = payload.event_time
    ? (() => {
        const d = new Date(payload.event_time);
        return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
      })()
    : new Date().toISOString();

  if (isTestEnv()) {
    const report = createTestReport({
      user,
      type: payload.type,
      item_name: payload.item_name,
      category: payload.category || payload.ai_attributes?.category || 'item',
      description: payload.description,
      image_path: payload.image_path,
      location: payload.location,
      event_time: resolvedEventTime,
      latitude: payload.latitude,
      longitude: payload.longitude,
      ai_attributes: payload.ai_attributes ?? null,
      secret_details: payload.secret_details,
    });
    const matches = await scanMatchesForReport(null, report.id, token, user);
    return res.status(201).json({ report, matches });
  }

  const userDb = getUserClient(token);
  const db = getPrivilegedOrUserClient(token);

  try {
    const storedImagePath = await uploadReportImage(userDb, user.id, payload.image_path);
    const { data: insertedReport, error: repErr } = await userDb
      .from('reports')
      .insert({
        user_id: user.id,
        type: payload.type,
        item_name: payload.item_name,
        category: payload.category || payload.ai_attributes?.category || 'item',
        description: payload.description,
        image_path: storedImagePath,
        location: payload.location,
        event_time: resolvedEventTime,
        ai_attributes: payload.ai_attributes ?? null,
        status: 'open',
      })
      .select('id,user_id,type,item_name,category,description,image_path,location,event_time,ai_attributes,status,created_at')
      .single();

    if (repErr || !insertedReport) {
      return sendError(res, 400, 'report_insert_failed', repErr?.message || 'Failed to save report.');
    }

    if (payload.type === 'found' && payload.secret_details?.trim()) {
      const { error: secErr } = await userDb.from('report_secrets').insert({
        report_id: insertedReport.id,
        owner_id: user.id,
        secret_details: payload.secret_details.trim(),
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

    const matches = await scanMatchesForReport(db, insertedReport.id, token, user);
    return res.status(201).json({ report: redactReport(insertedReport), matches });
  } catch (err) {
    return sendError(res, 502, 'report_failed', err instanceof Error ? err.message : 'Failed to create report.');
  }
});

reportRouter.post('/api/analyze', analyzeRateLimiter, async (req, res) => {
  const parsed = analyzeImageSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'validation_error',
      parsed.error.issues[0]?.message || 'Please upload a valid image to analyse.',
      parsed.error.flatten(),
    );
  }

  let base64Data = parsed.data.imageBase64;
  let resolvedMime = parsed.data.mimeType ? parsed.data.mimeType.toLowerCase() : 'image/jpeg';

  if (base64Data.startsWith('data:')) {
    const m = base64Data.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (m) {
      resolvedMime = m[1].toLowerCase();
      base64Data = m[2];
    }
  }

  if (resolvedMime === 'image/jpg') resolvedMime = 'image/jpeg';
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(resolvedMime)) {
    return sendError(res, 400, 'validation_error', 'Only JPEG, PNG, and WebP images are supported.');
  }

  const approxBytes = Buffer.byteLength(base64Data, 'base64');
  if (approxBytes > 5 * 1024 * 1024) {
    return sendError(res, 400, 'validation_error', 'Uploaded image must be 5 MB or smaller.');
  }

  try {
    const attributes = await runImageAnalysis(base64Data, resolvedMime);
    return res.json({ attributes });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Image analysis failed.';
    if (msg.startsWith('UNUSABLE_INPUT:')) {
      return sendError(res, 400, 'ai_unusable_input', msg.replace('UNUSABLE_INPUT:', '').trim());
    }
    if (err instanceof GeminiError) {
      return sendError(res, err.status, 'ai_failed', err.message);
    }
    return sendError(res, 502, 'ai_failed', msg);
  }
});
