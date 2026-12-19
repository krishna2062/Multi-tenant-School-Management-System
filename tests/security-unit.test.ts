import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import jwt from 'jsonwebtoken';
import { JWT_CONFIG, parsePostgresConfig } from '../server/config.ts';
import {
  assertNonNegativeFiniteAmount,
  assertPasswordPolicy,
  assertSafeCsrfOnCookieMutation,
  assertUuid,
  assertValidUsername,
  checkRateLimit,
  clearRateLimitKey,
  ROLE_PERMISSIONS as BACKEND_PERMISSIONS,
  sanitizeFileName,
  signAccessToken,
  validateImageDataUrl,
} from '../server/security.ts';
import { ROLE_PERMISSIONS as FRONTEND_PERMISSIONS } from '../src/lib/rbac.ts';
import { isSafeRoleRoute } from '../src/lib/routeMemory.ts';
import { adToBs, formatBsDate } from '../src/lib/nepaliDate.ts';

describe('Config & TLS Security', () => {
  it('enforces TLS certificate verification by default for non-local Postgres hosts', () => {
    const cfg = parsePostgresConfig('postgresql://u:p%40ss@db.example.com:5432/appdb');
    assert.ok(cfg);
    assert.equal(cfg.password, 'p@ss');
    assert.deepEqual(cfg.ssl, { rejectUnauthorized: true });
  });

  it('honors verify-full and verify-ca strictly', () => {
    const full = parsePostgresConfig('postgresql://u:p@db.example.com:5432/appdb?sslmode=verify-full');
    const ca = parsePostgresConfig('postgresql://u:p@db.example.com:5432/appdb?sslmode=verify-ca');
    assert.deepEqual(full?.ssl, { rejectUnauthorized: true });
    assert.deepEqual(ca?.ssl, { rejectUnauthorized: true });
  });

  it('disables SSL only for localhost or explicit sslmode=disable', () => {
    const local = parsePostgresConfig('postgresql://u:p@127.0.0.1:5432/appdb');
    const disabled = parsePostgresConfig('postgresql://u:p@db.example.com:5432/appdb?sslmode=disable');
    assert.equal(local?.ssl, false);
    assert.equal(disabled?.ssl, false);
  });

  it('allows explicit no-verify opt-out', () => {
    const nv = parsePostgresConfig('postgresql://u:p@db.example.com:5432/appdb?sslmode=no-verify');
    assert.deepEqual(nv?.ssl, { rejectUnauthorized: false });
  });

  it('pins verify-full strictly even on Supabase pooler hosts', () => {
    const strict = parsePostgresConfig('postgresql://u:p@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=verify-full');
    assert.deepEqual(strict?.ssl, { rejectUnauthorized: true });
    const defaultSupa = parsePostgresConfig('postgresql://u:p@aws-0-ap-south-1.pooler.supabase.com:6543/postgres');
    assert.deepEqual(defaultSupa?.ssl, { rejectUnauthorized: false });
    const requireMode = parsePostgresConfig('postgresql://u:p@pooler.example.com:6543/postgres?sslmode=require');
    assert.deepEqual(requireMode?.ssl, { rejectUnauthorized: false });
  });

  it('parses unencoded special characters in DB passwords safely', () => {
    const cfg = parsePostgresConfig('postgresql://postgres:pa#ss@word?1@pooler.example.com:6543/postgres');
    assert.ok(cfg);
    assert.equal(cfg.host, 'pooler.example.com');
    assert.equal(cfg.port, 6543);
    assert.equal(cfg.password, 'pa#ss@word?1');
  });

  it('provides a strong JWT signing key (>= 32 chars)', () => {
    assert.ok(JWT_CONFIG.signingKey.length >= 32);
  });
});

describe('RBAC Parity (Backend vs Frontend)', () => {
  it('matches permission arrays exactly for all 8 roles', () => {
    const backendRoles = Object.keys(BACKEND_PERMISSIONS).sort();
    const frontendRoles = Object.keys(FRONTEND_PERMISSIONS).sort();
    assert.deepEqual(backendRoles, frontendRoles);
    for (const role of backendRoles) {
      const bPerms = [...BACKEND_PERMISSIONS[role as keyof typeof BACKEND_PERMISSIONS]].sort();
      const fPerms = [...FRONTEND_PERMISSIONS[role as keyof typeof FRONTEND_PERMISSIONS]].sort();
      assert.deepEqual(bPerms, fPerms, `Permission mismatch for role '${role}'`);
    }
  });
});

describe('Input Validation & Upload Security', () => {
  it('blocks XSS schemes and SVG data URLs in image uploads', () => {
    assert.throws(() => validateImageDataUrl('javascript:alert(1)'));
    assert.throws(() => validateImageDataUrl('data:image/svg+xml;base64,PHN2Zz4='));
    assert.throws(() => validateImageDataUrl('data:text/html;base64,PGh0bWw+'));
    assert.throws(() =>
      validateImageDataUrl(`data:image/png;base64,${'A'.repeat(760_000)}`),
    );
  });

  it('accepts valid PNG data URLs and HTTPS image URLs', () => {
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    assert.equal(validateImageDataUrl(png), png);
    assert.equal(validateImageDataUrl('https://cdn.example.com/a.png'), 'https://cdn.example.com/a.png');
    assert.equal(validateImageDataUrl(''), null);
  });

  it('sanitizes filenames against path traversal and control characters', () => {
    assert.equal(sanitizeFileName('../../etc/passwd'), 'passwd');
    assert.equal(sanitizeFileName('C:\\Windows\\system32\\evil:name?.pdf'), 'evil_name_.pdf');
  });

  it('enforces UUID, password, username, and finite amount validators', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    assert.equal(assertUuid(id), id);
    assert.throws(() => assertUuid('not-a-uuid'));
    assert.throws(() => assertUuid("' OR '1'='1"));
    assert.throws(() => assertPasswordPolicy('short', 8));
    assert.equal(assertPasswordPolicy('StrongPass123!', 8), 'StrongPass123!');
    assert.throws(() => assertValidUsername('ab'));
    assert.throws(() => assertValidUsername('bad\nname'));
    assert.equal(assertNonNegativeFiniteAmount('125.456', 'Fee'), 125.46);
    assert.throws(() => assertNonNegativeFiniteAmount(-1, 'Fee'));
    assert.throws(() => assertNonNegativeFiniteAmount(Number.NaN, 'Fee'));
    assert.throws(() => assertNonNegativeFiniteAmount(0, 'Payment', { allowZero: false }));
  });
});

describe('CSRF, Rate Limit & JWT Security', () => {
  it('blocks cross-site cookie mutations and allows same-origin or X-Requested-With', () => {
    const makeReq = (headers: Record<string, string>) => ({ headers }) as never;
    assert.throws(() =>
      assertSafeCsrfOnCookieMutation(makeReq({ origin: 'https://evil.example', host: 'app.example' })),
    );
    assert.throws(() => assertSafeCsrfOnCookieMutation(makeReq({ host: 'app.example' })));
    assert.doesNotThrow(() =>
      assertSafeCsrfOnCookieMutation(makeReq({ origin: 'https://app.example', host: 'app.example' })),
    );
    assert.doesNotThrow(() =>
      assertSafeCsrfOnCookieMutation(makeReq({ host: 'app.example', 'x-requested-with': 'XMLHttpRequest' })),
    );
    assert.doesNotThrow(() =>
      assertSafeCsrfOnCookieMutation(
        makeReq({
          origin: 'https://preview.example',
          host: '127.0.0.1:3000',
          'x-forwarded-host': 'preview.example, internal.proxy',
          'x-requested-with': 'XMLHttpRequest',
        }),
      ),
    );
    assert.throws(() =>
      assertSafeCsrfOnCookieMutation(
        makeReq({
          origin: 'https://evil.preview.example',
          host: '127.0.0.1:3000',
          'x-forwarded-host': 'preview.example',
        }),
      ),
    );
  });

  it('validates role-scoped return routes and blocks open redirects', () => {
    assert.equal(isSafeRoleRoute('/admin/students?tab=add', 'admin'), true);
    assert.equal(isSafeRoleRoute('/exam/results', 'exam_section'), true);
    assert.equal(isSafeRoleRoute('/teacher/marks', 'admin'), false);
    assert.equal(isSafeRoleRoute('/login', 'admin'), false);
    assert.equal(isSafeRoleRoute('/', 'admin'), false);
    assert.equal(isSafeRoleRoute('//evil.example/admin/dashboard', 'admin'), false);
    assert.equal(isSafeRoleRoute('https://evil.example/admin/dashboard', 'admin'), false);
    assert.equal(isSafeRoleRoute('/admin\\evil', 'admin'), false);
  });

  it('enforces sliding-window rate limits cleanly', () => {
    const prefix = 'unit_rl_test';
    const key = '127.0.0.1:acct';
    clearRateLimitKey(prefix, key);
    assert.equal(checkRateLimit(prefix, key, 60_000, 2).allowed, true);
    assert.equal(checkRateLimit(prefix, key, 60_000, 2).allowed, true);
    const blocked = checkRateLimit(prefix, key, 60_000, 2);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec >= 1);
    clearRateLimitKey(prefix, key);
  });

  it('signs HS256 JWTs with expected issuer/audience and rejects tampering', () => {
    const { token } = signAccessToken({
      id: '11111111-1111-4111-8111-111111111111',
      username: 'synthetic_admin',
      email: 'synthetic@example.invalid',
      fullName: 'Synthetic Admin',
      role: 'admin',
      schoolId: '22222222-2222-4222-8222-222222222222',
    });
    const decoded = jwt.verify(token, JWT_CONFIG.signingKey, {
      algorithms: ['HS256'],
      issuer: JWT_CONFIG.issuer,
      audience: JWT_CONFIG.audience,
    }) as jwt.JwtPayload;
    assert.equal(decoded.role, 'admin');

    assert.throws(() => jwt.verify(`${token}tamper`, JWT_CONFIG.signingKey, { algorithms: ['HS256'] }));
    assert.throws(() => jwt.verify(token, 'wrong-key-that-is-at-least-32-chars-long', { algorithms: ['HS256'] }));
  });
});

describe('Nepali BS <-> AD Converter Regression', () => {
  it('converts and formats key reference dates accurately', () => {
    const bs1 = adToBs(new Date('1943-04-14T00:00:00Z'));
    assert.deepEqual(
      { year: bs1?.year, month: bs1?.month, day: bs1?.day },
      { year: 2000, month: 1, day: 1 },
    );
    const bs2 = adToBs(new Date('2025-04-14T00:00:00Z'));
    assert.deepEqual(
      { year: bs2?.year, month: bs2?.month, day: bs2?.day },
      { year: 2082, month: 1, day: 1 },
    );
    assert.equal(formatBsDate('2025-04-14', 'short'), 'Baisakh 01, 2082 BS');
    assert.equal(formatBsDate('2025-04-14', 'numeric'), '2082-01-01 BS');
    assert.equal(formatBsDate('2026-12-19', 'short'), 'Poush 04, 2083 BS');
  });
});
