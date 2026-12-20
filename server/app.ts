import crypto from 'node:crypto';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import { ALLOWED_ORIGINS, IS_PRODUCTION, PG_CONFIG, TRUST_PROXY_HOPS } from './config.ts';
import { DbConfigError, ensureBootstrapped, queryOne } from './db.ts';
import {
  academicsRouter,
  attendanceRouter,
  examinationsRouter,
  homeworkRouter,
} from './routes/academics.ts';
import { alumniRouter } from './routes/alumni.ts';
import { authRouter } from './routes/auth.ts';
import { enrollmentsRouter } from './routes/enrollments.ts';
import { financeRouter, hrRouter, noticesRouter } from './routes/financeHrNotices.ts';
import { dashboardRouter, settingsRouter, usersRouter } from './routes/schoolAdmin.ts';
import { parentsRouter, studentsRouter } from './routes/studentsParents.ts';
import { superAdminRouter } from './routes/superadmin.ts';
import { createRateLimiter, HttpError, logEvent } from './security.ts';

const apiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 300,
  keyPrefix: 'api',
  message: 'Too many requests. Please slow down and try again shortly.',
});

const defaultJsonParser = express.json({ limit: '256kb' });
const uploadJsonParser = express.json({ limit: '5mb' });

const UPLOAD_JSON_ROUTES: ReadonlyArray<{ method: string; pattern: RegExp }> = [
  { method: 'PATCH', pattern: /^\/api\/v1\/auth\/me\/photo\/?$/ },
  { method: 'PUT', pattern: /^\/api\/v1\/settings\/school\/?$/ },
  { method: 'POST', pattern: /^\/api\/v1\/students\/?$/ },
  { method: 'PUT', pattern: /^\/api\/v1\/students\/[^/]+\/?$/ },
  { method: 'POST', pattern: /^\/api\/v1\/parents\/?$/ },
  { method: 'PUT', pattern: /^\/api\/v1\/parents\/[^/]+\/?$/ },
  { method: 'POST', pattern: /^\/api\/v1\/hr\/employees\/?$/ },
  { method: 'PUT', pattern: /^\/api\/v1\/hr\/employees\/[^/]+\/?$/ },
  { method: 'POST', pattern: /^\/api\/v1\/hr\/documents\/?$/ },
  { method: 'POST', pattern: /^\/api\/v1\/superadmin\/schools\/?$/ },
  { method: 'PUT', pattern: /^\/api\/v1\/superadmin\/schools\/[^/]+\/?$/ },
  { method: 'POST', pattern: /^\/api\/v1\/finance\/invoices\/bulk\/?$/ },
];

function isUploadJsonRoute(method: string, path: string): boolean {
  return UPLOAD_JSON_ROUTES.some((r) => r.method === method && r.pattern.test(path));
}

const REQUEST_ID_REGEX = /^[A-Za-z0-9._-]{8,64}$/;

export function createApiApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', TRUST_PROXY_HOPS);

  // Request correlation ID & defensive security headers (no X-Frame-Options so iframe preview works)
  app.use((req: Request, res: Response, next: NextFunction) => {
    const incomingId = req.headers['x-request-id'];
    const requestId =
      typeof incomingId === 'string' && REQUEST_ID_REGEX.test(incomingId.trim())
        ? incomingId.trim()
        : crypto.randomUUID();
    res.locals.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    const scriptSrc = IS_PRODUCTION ? "script-src 'self'" : "script-src 'self' 'unsafe-inline'";
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        scriptSrc,
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: blob: https:",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; '),
    );

    const forwardedProto = req.headers['x-forwarded-proto'];
    const isHttps =
      req.secure ||
      (typeof forwardedProto === 'string' && forwardedProto.includes('https'));
    if (isHttps) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    // Explicit allowlist CORS only (never wildcard with credentials)
    const origin = req.headers.origin;
    if (origin && ALLOWED_ORIGINS.length > 0 && ALLOWED_ORIGINS.includes(origin.replace(/\/+$/, ''))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Requested-With, X-Request-Id',
      );
      if (req.method === 'OPTIONS') {
        res.status(204).send();
        return;
      }
    }
    next();
  });

  // Route-scoped JSON body size limits: 5mb only for image/document uploads, 256kb everywhere else.
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (isUploadJsonRoute(req.method, req.path)) {
      uploadJsonParser(req, res, next);
      return;
    }
    defaultJsonParser(req, res, next);
  });
  app.use(cookieParser());

  app.get('/api/v1/health', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      await ensureBootstrapped();
      await queryOne('SELECT 1 AS ok');
      res.json({
        status: 'ok',
        database: 'postgresql',
        timestamp: new Date().toISOString(),
        uptimeSec: Math.floor(process.uptime()),
      });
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
  app.use('/api/v1/alumni', alumniRouter);
  app.use('/api/v1/enrollments', enrollmentsRouter);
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

  // Centralized error handler (never leaks internal stack traces)
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const requestId = String(res.locals.requestId || '');

    if (err instanceof HttpError) {
      res.status(err.status).json({
        code: err.code,
        message: err.message,
        details: err.details,
        ...(requestId ? { requestId } : {}),
      });
      return;
    }

    if (err instanceof DbConfigError) {
      res.status(err.status).json({
        code: err.code,
        message: err.message,
        ...(requestId ? { requestId } : {}),
      });
      return;
    }

    const bodyErr = err as { type?: string; status?: number };
    if (bodyErr?.type === 'entity.parse.failed' || (err instanceof SyntaxError && bodyErr?.status === 400)) {
      res.status(400).json({
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body.',
        ...(requestId ? { requestId } : {}),
      });
      return;
    }
    if (bodyErr?.type === 'entity.too.large') {
      res.status(413).json({
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeds the maximum allowed size.',
        ...(requestId ? { requestId } : {}),
      });
      return;
    }

    const pgCode = (err as { code?: string })?.code;
    if (pgCode === '23505') {
      res.status(409).json({
        code: 'CONFLICT',
        message: 'A record with this unique value already exists.',
        ...(requestId ? { requestId } : {}),
      });
      return;
    }
    if (pgCode === '23503') {
      res.status(409).json({
        code: 'FOREIGN_KEY_CONFLICT',
        message: 'This record is referenced by other data and cannot be modified.',
        ...(requestId ? { requestId } : {}),
      });
      return;
    }
    if (pgCode === '22P02') {
      res.status(400).json({
        code: 'INVALID_INPUT',
        message: 'One or more input values have an invalid format.',
        ...(requestId ? { requestId } : {}),
      });
      return;
    }
    if (pgCode === 'ENETUNREACH' || pgCode === 'EHOSTUNREACH') {
      logEvent('error', 'db_network_error', { requestId, pgCode });
      res.status(503).json({
        code: 'DB_NETWORK_UNREACHABLE',
        message:
          'Database network unreachable. On IPv4-only serverless hosts like Vercel, configure DATABASE_URL with your Supabase Session/Transaction Pooler URI (pooler.supabase.com).',
        ...(requestId ? { requestId } : {}),
      });
      return;
    }
    if (pgCode === 'ENOTFOUND' || pgCode === 'ECONNREFUSED' || pgCode === 'ETIMEDOUT') {
      logEvent('error', 'db_connectivity_error', { requestId, pgCode });
      res.status(503).json({
        code: 'DB_CONNECTION_FAILED',
        message:
          'Could not connect to the PostgreSQL host. Verify DATABASE_URL uses your PostgreSQL pooler connection string.',
        ...(requestId ? { requestId } : {}),
      });
      return;
    }
    if (pgCode === '28P01') {
      logEvent('error', 'db_auth_error', { requestId, pgCode });
      res.status(503).json({
        code: 'DB_AUTH_FAILED',
        message: 'Database authentication failed. Verify database credentials in environment settings.',
        ...(requestId ? { requestId } : {}),
      });
      return;
    }
    if (
      pgCode === 'SELF_SIGNED_CERT_IN_CHAIN' ||
      pgCode === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
      pgCode === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE'
    ) {
      const sslMode = PG_CONFIG?.ssl
        ? PG_CONFIG.ssl.rejectUnauthorized
          ? PG_CONFIG.ssl.ca
            ? 'verify-with-ca'
            : 'verify-system-ca'
          : 'encrypted-no-verify'
        : 'disabled';
      logEvent('error', 'db_tls_error', { requestId, pgCode, sslMode });
      res.status(503).json({
        code: 'DB_TLS_ERROR',
        message: 'Database TLS certificate verification failed. Configure DATABASE_CA_CERT for strict verification.',
        ...(requestId ? { requestId } : {}),
      });
      return;
    }

    const internalMessage = err instanceof Error ? err.message : 'Unknown error';
    logEvent('error', 'api_internal_error', {
      requestId,
      method: req.method,
      path: req.path,
      pgCode: pgCode ?? undefined,
      message: internalMessage,
    });
    res.status(500).json({
      code: 'INTERNAL_ERROR',
      message: 'An unexpected internal server error occurred.',
      ...(requestId ? { requestId } : {}),
    });
  });

  return app;
}
