import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { SlidingWindowRateLimiter } from './src/lib/rateLimiter.ts';
import { registerAdminAndGovernanceRoutes } from './src/server/routes/adminAndGovernance.ts';
import { registerAuthAndWorkspaceRoutes } from './src/server/routes/authAndWorkspace.ts';
import { registerCandidatePrepRoutes } from './src/server/routes/candidatePrep.ts';
import { registerHrPipelineRoutes } from './src/server/routes/hrPipeline.ts';
import { registerJobManagerCandidateRoutes } from './src/server/routes/jobManagerCandidate.ts';
import { registerOffersAndTrustRoutes } from './src/server/routes/offersAndTrust.ts';

const PORT = Number(process.env.PORT) || 3000;

export function createApiApp(options?: {
  authRateLimitMax?: number;
  apiActionRateLimitMax?: number;
}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const authLimiter = new SlidingWindowRateLimiter(options?.authRateLimitMax ?? 40, 60_000);
  const sensitiveActionLimiter = new SlidingWindowRateLimiter(
    options?.apiActionRateLimitMax ?? 60,
    60_000
  );

  // Security headers (preserve iframe compatibility; no X-Frame-Options)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=()');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    next();
  });

  app.use(express.json({ limit: '12mb' }));

  // Handle malformed JSON request bodies cleanly without leaking stack traces
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Malformed JSON request payload.' });
      return;
    }
    next(err);
  });

  registerAuthAndWorkspaceRoutes(app, { authLimiter, sensitiveActionLimiter });
  registerCandidatePrepRoutes(app, { sensitiveActionLimiter });
  registerJobManagerCandidateRoutes(app);
  registerHrPipelineRoutes(app);
  registerOffersAndTrustRoutes(app, { sensitiveActionLimiter });
  registerAdminAndGovernanceRoutes(app, { sensitiveActionLimiter });

  // Return clean JSON 404 for unmatched /api/* endpoints instead of falling through to HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // Global sanitized error handler — never expose internal stack traces to callers
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err instanceof Error ? err.message : err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
    }
  });

  return app;
}

async function startServer() {
  const app = createApiApp();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OFRION server running at http://localhost:${PORT}`);
  });
}

if (process.env.OFRION_NO_AUTOSTART !== '1') {
  startServer().catch((err) => {
    console.error('Failed to start OFRION server:', err);
    process.exit(1);
  });
}
