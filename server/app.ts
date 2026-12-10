import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type Express } from 'express';
import { createServer as createViteServer } from 'vite';
import { activityRouter } from './routes/activityRoutes.ts';
import { authRouter } from './routes/authRoutes.ts';
import { claimRouter } from './routes/claimRoutes.ts';
import { healthRouter } from './routes/healthRoutes.ts';
import { matchRouter } from './routes/matchRoutes.ts';
import { reportRouter } from './routes/reportRoutes.ts';
import {
  apiRateLimiter,
  createHelmetMiddleware,
  csrfOriginGuard,
  isTestEnv,
  requestHardeningMiddleware,
} from './security/middleware.ts';

if (!isTestEnv()) {
  dotenv.config({ quiet: true, override: true });
}

/**
 * Constructs and configures the Express application without binding a listening port,
 * allowing both production execution and isolated Supertest integration testing.
 */
export async function createApp(options?: { enableVite?: boolean }): Promise<Express> {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(createHelmetMiddleware());
  app.use(express.json({ limit: '4mb' }));
  app.use(requestHardeningMiddleware);
  app.use('/api', apiRateLimiter);
  app.use('/api', csrfOriginGuard);

  app.use(healthRouter);
  app.use(authRouter);
  app.use(reportRouter);
  app.use(matchRouter);
  app.use(claimRouter);
  app.use(activityRouter);

  const uploadDir = path.resolve(process.cwd(), '.data', 'uploads');
  if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
  app.use('/uploads', express.static(uploadDir, { index: false, dotfiles: 'deny' }));

  const shouldUseVite =
    options?.enableVite ?? (process.env.NODE_ENV !== 'production' && !isTestEnv());

  if (shouldUseVite) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (!isTestEnv()) {
    const clientDistDir = path.resolve(process.cwd(), 'dist', 'client');
    const fallbackDistDir = path.resolve(process.cwd(), 'dist');
    const staticDir = fs.existsSync(clientDistDir) ? clientDistDir : fallbackDistDir;

    if (fs.existsSync(staticDir)) {
      app.use(express.static(staticDir, { dotfiles: 'deny' }));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(staticDir, 'index.html'));
      });
    }
  }

  return app;
}
