import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import { DbConfigError, ensureBootstrapped, queryOne } from './db.ts';
import {
  academicsRouter,
  attendanceRouter,
  examinationsRouter,
  homeworkRouter,
} from './routes/academics.ts';
import { authRouter } from './routes/auth.ts';
import { financeRouter, hrRouter, noticesRouter } from './routes/financeHrNotices.ts';
import { dashboardRouter, settingsRouter, usersRouter } from './routes/schoolAdmin.ts';
import { parentsRouter, studentsRouter } from './routes/studentsParents.ts';
import { superAdminRouter } from './routes/superadmin.ts';
import { createRateLimiter, HttpError } from './security.ts';

const apiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 300,
  keyPrefix: 'api',
  message: 'Too many requests. Please slow down and try again shortly.',
});

export function createApiApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  // Defensive security headers (no X-Frame-Options so embedded iframe preview continues working)
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    const forwardedProto = req.headers['x-forwarded-proto'];
    const isHttps =
      req.secure ||
      (typeof forwardedProto === 'string' && forwardedProto.includes('https'));
    if (isHttps) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());

  app.get('/api/v1/health', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      await ensureBootstrapped();
      await queryOne('SELECT 1 AS ok');
      res.json({ status: 'ok', database: 'postgresql' });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/v1', apiRateLimiter);

  app.use('/api/v1', async (_req: Request, _res: Response, next: NextFunction) => {
    try {
      await ensureBootstrapped();
      next();
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/superadmin', superAdminRouter);
  app.use('/api/v1/users', usersRouter);
  app.use('/api/v1/settings', settingsRouter);
  app.use('/api/v1/dashboard', dashboardRouter);
  app.use('/api/v1/students', studentsRouter);
  app.use('/api/v1/parents', parentsRouter);
  app.use('/api/v1/academics', academicsRouter);
  app.use('/api/v1/homework', homeworkRouter);
  app.use('/api/v1/attendance', attendanceRouter);
  app.use('/api/v1', examinationsRouter);
  app.use('/api/v1/finance', financeRouter);
  app.use('/api/v1/hr', hrRouter);
  app.use('/api/v1/notices', noticesRouter);

  // Explicit 404 handler for unknown API routes so they return JSON rather than SPA HTML
  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ code: 'NOT_FOUND', message: 'API endpoint not found.' });
  });

  // Centralized error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({
        code: err.code,
        message: err.message,
        details: err.details,
      });
      return;
    }

    if (err instanceof DbConfigError) {
      res.status(err.status).json({
        code: err.code,
        message: err.message,
      });
      return;
    }

    const bodyErr = err as { type?: string; status?: number };
    if (bodyErr?.type === 'entity.parse.failed' || (err instanceof SyntaxError && bodyErr?.status === 400)) {
      res.status(400).json({
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body.',
      });
      return;
    }
    if (bodyErr?.type === 'entity.too.large') {
      res.status(413).json({
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeds the maximum allowed size.',
      });
      return;
    }

    const pgCode = (err as { code?: string })?.code;
    if (pgCode === '23505') {
      res.status(409).json({
        code: 'CONFLICT',
        message: 'A record with this unique value already exists.',
      });
      return;
    }
    if (pgCode === '23503') {
      res.status(409).json({
        code: 'FOREIGN_KEY_CONFLICT',
        message: 'This record is referenced by other data and cannot be modified.',
      });
      return;
    }
    if (pgCode === '22P02') {
      res.status(400).json({
        code: 'INVALID_INPUT',
        message: 'One or more input values have an invalid format.',
      });
      return;
    }
    if (pgCode === 'ENETUNREACH' || pgCode === 'EHOSTUNREACH') {
      console.error('[DB Network Error]', pgCode);
      res.status(503).json({
        code: 'DB_NETWORK_UNREACHABLE',
        message:
          'Database network unreachable. On IPv4-only serverless hosts like Vercel, configure DATABASE_URL with your Supabase Session/Transaction Pooler URI (pooler.supabase.com).',
      });
      return;
    }
    if (pgCode === 'ENOTFOUND' || pgCode === 'ECONNREFUSED' || pgCode === 'ETIMEDOUT') {
      console.error('[DB Connectivity Error]', pgCode);
      res.status(503).json({
        code: 'DB_CONNECTION_FAILED',
        message:
          'Could not connect to the PostgreSQL host. Verify DATABASE_URL in Vercel uses your Supabase Pooler connection string.',
      });
      return;
    }
    if (pgCode === '28P01') {
      console.error('[DB Auth Error]', pgCode);
      res.status(503).json({
        code: 'DB_AUTH_FAILED',
        message:
          'Database authentication failed. Verify the Supabase database username and password in DATABASE_URL.',
      });
      return;
    }

    const internalMessage = err instanceof Error ? err.message : 'Unknown error';
    console.error('[API Error]', internalMessage);
    res.status(500).json({
      code: 'INTERNAL_ERROR',
      message: 'An unexpected internal server error occurred.',
    });
  });

  return app;
}
