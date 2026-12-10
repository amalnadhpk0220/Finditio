import { Router, type Request, type Response } from 'express';
import { getGeminiCacheStats, isGeminiConfigured } from '../agents/geminiClient.ts';
import { isTestEnv } from '../security/middleware.ts';
import { getAnonClient } from '../services/supabase.ts';

export const healthRouter = Router();

async function handleHealth(req: Request, res: Response) {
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
      cache: getGeminiCacheStats(),
    },
  };

  if (req.query.deep === 'true') {
    if (isTestEnv()) {
      out.database = 'ok';
      return res.json(out);
    }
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
}

healthRouter.get('/health', handleHealth);
healthRouter.get('/api/health', handleHealth);
