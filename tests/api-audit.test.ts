import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import jwt from 'jsonwebtoken';

const BASE_URL = (process.env.TEST_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');

interface RouteSpec {
  file: string;
  method: string;
  fullPath: string;
}

const ROUTER_PREFIX: Record<string, string> = {
  authRouter: '/api/v1/auth',
  superAdminRouter: '/api/v1/superadmin',
  usersRouter: '/api/v1/users',
  settingsRouter: '/api/v1/settings',
  dashboardRouter: '/api/v1/dashboard',
  studentsRouter: '/api/v1/students',
  parentsRouter: '/api/v1/parents',
  academicsRouter: '/api/v1/academics',
  homeworkRouter: '/api/v1/homework',
  attendanceRouter: '/api/v1/attendance',
  examinationsRouter: '/api/v1',
  financeRouter: '/api/v1/finance',
  hrRouter: '/api/v1/hr',
  noticesRouter: '/api/v1/notices',
  alumniRouter: '/api/v1/alumni',
  enrollmentsRouter: '/api/v1/enrollments',
};

function discoverAllRoutes(): RouteSpec[] {
  const routesDir = path.resolve(process.cwd(), 'server/routes');
  const out: RouteSpec[] = [];
  for (const file of fs.readdirSync(routesDir).sort()) {
    if (!file.endsWith('.ts')) continue;
    const content = fs.readFileSync(path.join(routesDir, file), 'utf8');
    const re = /([a-zA-Z0-9_]+Router)\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(content)) !== null) {
      const prefix = ROUTER_PREFIX[m[1]];
      if (!prefix) continue;
      const suffix = m[3] === '/' ? '' : m[3];
      const normalized = `${prefix}${suffix}`.replace(/:([a-zA-Z0-9_]+)/g, '11111111-1111-4111-8111-111111111111');
      out.push({ file, method: m[2].toUpperCase(), fullPath: normalized });
    }
  }
  return out;
}

const PUBLIC_AUTH_PATHS = new Set([
  'POST /api/v1/auth/login',
  'POST /api/v1/auth/refresh',
  'POST /api/v1/auth/logout',
]);

describe('Live API Security Headers & Error Handling', () => {
  it('GET /api/v1/health returns 200 and defensive security headers', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { status: string; database: string };
    assert.equal(body.status, 'ok');
    assert.equal(body.database, 'postgresql');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(res.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()');
    assert.ok(res.headers.get('content-security-policy')?.includes("default-src 'self'"));
    assert.ok(res.headers.get('x-request-id'));
    assert.equal(res.headers.get('x-powered-by'), null);
  });

  it('returns 404 JSON on unknown API paths (never SPA HTML)', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/does-not-exist-check`);
    assert.equal(res.status, 404);
    assert.ok(res.headers.get('content-type')?.includes('application/json'));
    const body = (await res.json()) as { code: string };
    assert.equal(body.code, 'NOT_FOUND');
  });

  it('returns 400 INVALID_JSON on malformed JSON payload without stack trace', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"username":',
    });
    assert.equal(res.status, 400);
    const body = (await res.json()) as { code: string; message: string };
    assert.equal(body.code, 'INVALID_JSON');
    assert.ok(!('stack' in body));
  });

  it('returns 413 PAYLOAD_TOO_LARGE on oversized payload for non-upload route', async () => {
    const huge = JSON.stringify({ username: 'a'.repeat(300_000), password: 'x' });
    const res = await fetch(`${BASE_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: huge,
    });
    assert.equal(res.status, 413);
    const body = (await res.json()) as { code: string };
    assert.equal(body.code, 'PAYLOAD_TOO_LARGE');
  });

  it('rejects forged JWT tokens with 401 TOKEN_INVALID', async () => {
    const forged = jwt.sign(
      { sub: '11111111-1111-4111-8111-111111111111', role: 'superadmin' },
      'forged-secret-key-at-least-32-characters-long',
      { algorithm: 'HS256' },
    );
    const res = await fetch(`${BASE_URL}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${forged}` },
    });
    assert.equal(res.status, 401);
    const body = (await res.json()) as { code: string };
    assert.equal(body.code, 'TOKEN_INVALID');
  });

  it('rejects SQLi-style credentials cleanly with 401 INVALID_CREDENTIALS', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: "' OR '1'='1' --", password: "' OR '1'='1" }),
    });
    assert.equal(res.status, 401);
    const body = (await res.json()) as { code: string };
    assert.equal(body.code, 'INVALID_CREDENTIALS');
  });

  it('blocks cross-origin CSRF mutation on /refresh and /logout', async () => {
    for (const p of ['/api/v1/auth/refresh', '/api/v1/auth/logout']) {
      const res = await fetch(`${BASE_URL}${p}`, {
        method: 'POST',
        headers: { Origin: 'https://attacker.example' },
      });
      assert.equal(res.status, 403, `Expected 403 CSRF block on ${p}`);
    }
  });
});

describe('Complete Discovered API Route Unauthenticated Gate (All 173 Handlers)', () => {
  const routes = discoverAllRoutes();

  it('discovers all 173 backend route handlers', () => {
    assert.equal(routes.length, 173, `Expected 173 routes, found ${routes.length}`);
  });

  it('blocks every protected route when unauthenticated (401)', async () => {
    const protectedRoutes = routes.filter((r) => !PUBLIC_AUTH_PATHS.has(`${r.method} ${r.fullPath}`));
    const failures: string[] = [];

    for (const r of protectedRoutes) {
      const res = await fetch(`${BASE_URL}${r.fullPath}`, {
        method: r.method,
        headers: { 'Content-Type': 'application/json' },
        ...(r.method === 'POST' || r.method === 'PUT' || r.method === 'PATCH'
          ? { body: '{}' }
          : {}),
      });
      if (res.status !== 401) {
        failures.push(`${r.method} ${r.fullPath} (${r.file}) -> HTTP ${res.status}`);
      }
    }

    assert.deepEqual(failures, [], `Protected routes not returning 401:\n${failures.join('\n')}`);
  });
});
