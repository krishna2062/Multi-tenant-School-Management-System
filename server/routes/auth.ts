import crypto from 'node:crypto';
import { type Request, type Response, Router } from 'express';
import { query, queryOne, withTransaction } from '../db.ts';
import {
  assertPasswordPolicy,
  assertSafeCsrfOnCookieMutation,
  asyncHandler,
  type AuthenticatedRequest,
  checkRateLimit,
  clearRateLimitKey,
  createRateLimiter,
  type DbUserJoinedRow,
  generateRefreshToken,
  getRequestIp,
  hashPassword,
  hashRefreshToken,
  HttpError,
  invalidateUserAuthCache,
  logEvent,
  mapUserProfile,
  requireAuth,
  revokeAllUserRefreshTokens,
  signAccessToken,
  toRoleKey,
  validateImageDataUrl,
  verifyPassword,
} from '../security.ts';

const USER_PROFILE_SELECT = `
  SELECT u."Id", u."SchoolId", s."SchoolCode", s."SchoolName", s."Status" AS "SchoolStatus",
         u."Username", u."NormalizedUsername", u."Email", u."FullName", u."Phone",
         COALESCE(
           NULLIF(u."PhotoUrl", ''),
           (SELECT st."PhotoUrl" FROM students st WHERE st."UserId" = u."Id" AND NULLIF(st."PhotoUrl", '') IS NOT NULL LIMIT 1),
           (SELECT p."PhotoUrl" FROM parents p WHERE p."UserId" = u."Id" AND NULLIF(p."PhotoUrl", '') IS NOT NULL LIMIT 1),
           (SELECT e."PhotoUrl" FROM employees e WHERE e."UserId" = u."Id" AND NULLIF(e."PhotoUrl", '') IS NOT NULL LIMIT 1)
         ) AS "PhotoUrl",
         u."PasswordHash", u."Role", u."IsActive", u."MustChangePassword", u."LastLoginAtUtc"
    FROM app_users u
    LEFT JOIN school_tenants s ON s."Id" = u."SchoolId"
`;

const REFRESH_COOKIE_NAME = 'dad_refresh_token';
const DUMMY_BCRYPT_HASH = '$2a$11$012345678901234567890uQ5r8W5uQ5r8W5uQ5r8W5uQ5r8W5uQ5r';

const authIpRateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 60,
  keyPrefix: 'auth_ip',
  message: 'Too many authentication requests. Please wait a minute and try again.',
});

const passwordChangeRateLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 15,
  keyPrefix: 'auth_pw_change',
  message: 'Too many password change attempts. Please try again later.',
});

function isHttpsRequest(req: Request): boolean {
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string' && forwardedProto.toLowerCase().includes('https')) {
    return true;
  }
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.toLowerCase().startsWith('https://')) {
    return true;
  }
  const referer = req.headers.referer;
  if (typeof referer === 'string' && referer.toLowerCase().startsWith('https://')) {
    return true;
  }
  return Boolean(req.secure);
}

function serializeRefreshCookie(
  req: Request,
  value: string,
  expiresAt: Date,
  maxAge?: number,
): string {
  const isHttps = isHttpsRequest(req);
  const parts = [
    `${REFRESH_COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/api/v1/auth',
    `Expires=${expiresAt.toUTCString()}`,
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (typeof maxAge === 'number') {
    parts.push(`Max-Age=${Math.max(0, Math.floor(maxAge))}`);
  }
  if (isHttps) {
    parts.push('Secure', 'Partitioned');
  }
  return parts.join('; ');
}

const REFRESH_ROTATION_GRACE_MS = 30_000;

function setRefreshCookie(req: Request, res: Response, rawToken: string, expiresAt: Date): void {
  const maxAgeSec = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  res.append('Set-Cookie', serializeRefreshCookie(req, rawToken, expiresAt, maxAgeSec));
}

function clearRefreshCookie(req: Request, res: Response): void {
  res.append('Set-Cookie', serializeRefreshCookie(req, '', new Date(0), 0));
}

async function ensureAccountCanSignIn(user: DbUserJoinedRow): Promise<void> {
  if (!user.IsActive) {
    throw new HttpError(403, 'This user account has been suspended.', 'ACCOUNT_SUSPENDED');
  }

  if (toRoleKey(user.Role) !== 'superadmin') {
    const setting = await queryOne<{ MaintenanceMode: boolean }>(
      'SELECT "MaintenanceMode" FROM platform_settings LIMIT 1',
    );
    if (setting?.MaintenanceMode) {
      throw new HttpError(
        403,
        'Platform is currently in maintenance mode.',
        'MAINTENANCE_MODE',
      );
    }

    if (!user.SchoolId || user.SchoolStatus === 'Suspended') {
      throw new HttpError(
        403,
        "Your school's subscription is suspended. Please contact the Super Admin.",
        'SCHOOL_SUSPENDED',
      );
    }
  }
}

export const authRouter = Router();

authRouter.post(
  '/login',
  authIpRateLimiter,
  asyncHandler(async (req, res) => {
    const rawUsername = req.body?.username;
    const rawPassword = req.body?.password;
    const username = typeof rawUsername === 'string' ? rawUsername.trim() : '';
    const password = typeof rawPassword === 'string' ? rawPassword : '';
    const keepSignedIn = Boolean(req.body?.keepSignedIn);

    if (!username || !password || username.length > 64 || password.length > 128) {
      throw new HttpError(
        401,
        'Invalid username or password.',
        'INVALID_CREDENTIALS',
      );
    }

    const ip = getRequestIp(req) || 'unknown';
    const normalized = username.toUpperCase();
    const failKey = `${ip}:${normalized}`;
    const rate = checkRateLimit('login_fail', failKey, 15 * 60_000, 15);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      throw new HttpError(
        429,
        'Too many login attempts for this account. Please try again later.',
        'RATE_LIMITED',
      );
    }

    const user = await queryOne<DbUserJoinedRow>(
      `${USER_PROFILE_SELECT}
        WHERE u."NormalizedUsername" = $1
        LIMIT 1`,
      [normalized],
    );

    const passwordOk = user
      ? await verifyPassword(password, user.PasswordHash)
      : await verifyPassword(password, DUMMY_BCRYPT_HASH);

    if (!user || !passwordOk) {
      throw new HttpError(401, 'Invalid username or password.', 'INVALID_CREDENTIALS');
    }

    clearRateLimitKey('login_fail', failKey);
    await ensureAccountCanSignIn(user);

    const now = new Date();
    const { rawToken, tokenHash, expiresAtUtc } = generateRefreshToken(keepSignedIn);

    await withTransaction(async (client) => {
      await query(
        'UPDATE app_users SET "LastLoginAtUtc" = $1, "UpdatedAtUtc" = $1 WHERE "Id" = $2',
        [now, user.Id],
        client,
      );
      await query(
        `INSERT INTO refresh_tokens (
          "Id", "UserId", "TokenHash", "ExpiresAtUtc", "CreatedByIp", "CreatedAtUtc"
        ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [crypto.randomUUID(), user.Id, tokenHash, expiresAtUtc, ip, now],
        client,
      );
    });

    user.LastLoginAtUtc = now;
    const roleKey = toRoleKey(user.Role);
    const { token: accessToken, expiresAt } = signAccessToken({
      id: user.Id,
      username: user.Username,
      email: user.Email,
      fullName: user.FullName,
      role: roleKey,
      schoolId: user.SchoolId,
      schoolCode: user.SchoolCode,
      schoolName: user.SchoolName,
    });

    setRefreshCookie(req, res, rawToken, expiresAtUtc);
    res.json({
      accessToken,
      expiresAt,
      user: mapUserProfile(user),
    });
  }),
);

authRouter.post(
  '/refresh',
  authIpRateLimiter,
  asyncHandler(async (req, res) => {
    assertSafeCsrfOnCookieMutation(req);
    const rawToken = typeof req.cookies?.[REFRESH_COOKIE_NAME] === 'string'
      ? req.cookies[REFRESH_COOKIE_NAME]
      : '';
    if (!rawToken) {
      logEvent('warn', 'auth_refresh_cookie_missing', {
        requestId: String(res.locals.requestId || ''),
        hasOrigin: Boolean(req.headers.origin),
        isHttps: isHttpsRequest(req),
      });
      throw new HttpError(401, 'Refresh token is missing.', 'REFRESH_MISSING');
    }

    const tokenHash = hashRefreshToken(rawToken);
    const tokenRow = await queryOne<{
      Id: string;
      UserId: string;
      ExpiresAtUtc: Date;
      RevokedAtUtc: Date | null;
      ReplacedByTokenHash: string | null;
      CreatedAtUtc: Date;
    }>(
      `SELECT "Id", "UserId", "ExpiresAtUtc", "RevokedAtUtc", "ReplacedByTokenHash", "CreatedAtUtc"
         FROM refresh_tokens
        WHERE "TokenHash" = $1
        LIMIT 1`,
      [tokenHash],
    );

    const now = new Date();
    if (!tokenRow) {
      clearRefreshCookie(req, res);
      logEvent('warn', 'auth_refresh_token_unknown', {
        requestId: String(res.locals.requestId || ''),
      });
      throw new HttpError(
        401,
        'Session expired. Please sign in again.',
        'REFRESH_INVALID',
      );
    }

    if (tokenRow.RevokedAtUtc !== null) {
      const revokedAgeMs = now.getTime() - new Date(tokenRow.RevokedAtUtc).getTime();
      const withinRotationGrace =
        Boolean(tokenRow.ReplacedByTokenHash) &&
        revokedAgeMs >= 0 &&
        revokedAgeMs <= REFRESH_ROTATION_GRACE_MS &&
        new Date(tokenRow.ExpiresAtUtc).getTime() > now.getTime();

      if (withinRotationGrace) {
        const graceUser = await queryOne<DbUserJoinedRow>(
          `${USER_PROFILE_SELECT}
            WHERE u."Id" = $1
            LIMIT 1`,
          [tokenRow.UserId],
        );
        if (!graceUser) {
          clearRefreshCookie(req, res);
          throw new HttpError(401, 'Session user not found.', 'REFRESH_INVALID');
        }
        await ensureAccountCanSignIn(graceUser);
        const roleKey = toRoleKey(graceUser.Role);
        const { token: accessToken, expiresAt } = signAccessToken({
          id: graceUser.Id,
          username: graceUser.Username,
          email: graceUser.Email,
          fullName: graceUser.FullName,
          role: roleKey,
          schoolId: graceUser.SchoolId,
          schoolCode: graceUser.SchoolCode,
          schoolName: graceUser.SchoolName,
        });
        // Do NOT overwrite the newer refresh cookie already issued by the winning request.
        res.json({
          accessToken,
          expiresAt,
          user: mapUserProfile(graceUser),
        });
        return;
      }

      // Reuse outside the rotation grace window or after explicit logout/revocation invalidates all active sessions.
      await revokeAllUserRefreshTokens(tokenRow.UserId);
      clearRefreshCookie(req, res);
      logEvent('warn', 'auth_refresh_reuse_detected', {
        requestId: String(res.locals.requestId || ''),
        wasRotated: Boolean(tokenRow.ReplacedByTokenHash),
        revokedAgeMs,
      });
      throw new HttpError(
        401,
        'Session invalidated for security. Please sign in again.',
        'REFRESH_REUSE_DETECTED',
      );
    }

    if (new Date(tokenRow.ExpiresAtUtc).getTime() <= now.getTime()) {
      clearRefreshCookie(req, res);
      throw new HttpError(
        401,
        'Session expired. Please sign in again.',
        'REFRESH_INVALID',
      );
    }

    const user = await queryOne<DbUserJoinedRow>(
      `${USER_PROFILE_SELECT}
        WHERE u."Id" = $1
        LIMIT 1`,
      [tokenRow.UserId],
    );

    if (!user) {
      clearRefreshCookie(req, res);
      throw new HttpError(401, 'Session user not found.', 'REFRESH_INVALID');
    }

    await ensureAccountCanSignIn(user);

    const ttlDays =
      (new Date(tokenRow.ExpiresAtUtc).getTime() -
        new Date(tokenRow.CreatedAtUtc).getTime()) /
      (24 * 60 * 60 * 1000);
    const keepSignedIn = ttlDays > 14;
    const next = generateRefreshToken(keepSignedIn);
    const ip = getRequestIp(req);

    await withTransaction(async (client) => {
      const revoked = await queryOne<{ Id: string }>(
        `UPDATE refresh_tokens
            SET "RevokedAtUtc" = $1, "ReplacedByTokenHash" = $2, "UpdatedAtUtc" = $1
          WHERE "Id" = $3 AND "RevokedAtUtc" IS NULL
          RETURNING "Id"`,
        [now, next.tokenHash, tokenRow.Id],
        client,
      );
      if (!revoked) {
        // Concurrent rotation won the race just milliseconds ago; return a fresh access token without destroying the winning session.
        const roleKey = toRoleKey(user.Role);
        const { token: accessToken, expiresAt } = signAccessToken({
          id: user.Id,
          username: user.Username,
          email: user.Email,
          fullName: user.FullName,
          role: roleKey,
          schoolId: user.SchoolId,
          schoolCode: user.SchoolCode,
          schoolName: user.SchoolName,
        });
        res.json({
          accessToken,
          expiresAt,
          user: mapUserProfile(user),
        });
        return;
      }
      await query(
        `INSERT INTO refresh_tokens (
          "Id", "UserId", "TokenHash", "ExpiresAtUtc", "CreatedByIp", "CreatedAtUtc"
        ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [crypto.randomUUID(), user.Id, next.tokenHash, next.expiresAtUtc, ip, now],
        client,
      );
    });

    const roleKey = toRoleKey(user.Role);
    const { token: accessToken, expiresAt } = signAccessToken({
      id: user.Id,
      username: user.Username,
      email: user.Email,
      fullName: user.FullName,
      role: roleKey,
      schoolId: user.SchoolId,
      schoolCode: user.SchoolCode,
      schoolName: user.SchoolName,
    });

    setRefreshCookie(req, res, next.rawToken, next.expiresAtUtc);
    res.json({
      accessToken,
      expiresAt,
      user: mapUserProfile(user),
    });
  }),
);

authRouter.post(
  '/logout',
  authIpRateLimiter,
  asyncHandler(async (req, res) => {
    assertSafeCsrfOnCookieMutation(req);
    const rawToken = typeof req.cookies?.[REFRESH_COOKIE_NAME] === 'string'
      ? req.cookies[REFRESH_COOKIE_NAME]
      : '';
    if (rawToken) {
      const hash = hashRefreshToken(rawToken);
      await query(
        `UPDATE refresh_tokens
            SET "RevokedAtUtc" = $1, "UpdatedAtUtc" = $1
          WHERE "TokenHash" = $2 AND "RevokedAtUtc" IS NULL`,
        [new Date(), hash],
      );
    }

    clearRefreshCookie(req, res);
    res.status(204).send();
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const userId = req.currentUser?.userId;
    const user = await queryOne<DbUserJoinedRow>(
      `${USER_PROFILE_SELECT}
        WHERE u."Id" = $1
        LIMIT 1`,
      [userId],
    );

    if (!user) {
      throw new HttpError(404, 'User account not found.', 'NOT_FOUND');
    }

    res.json(mapUserProfile(user));
  }),
);

authRouter.patch(
  '/me/photo',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const userId = req.currentUser!.userId;
    const photoUrl = validateImageDataUrl(req.body?.photoUrl, 'Profile photo');
    const now = new Date();

    await withTransaction(async (client) => {
      await query(
        'UPDATE app_users SET "PhotoUrl" = $1, "UpdatedAtUtc" = $2 WHERE "Id" = $3',
        [photoUrl, now, userId],
        client,
      );
      await query(
        'UPDATE students SET "PhotoUrl" = $1, "UpdatedAtUtc" = $2 WHERE "UserId" = $3',
        [photoUrl, now, userId],
        client,
      );
      await query(
        'UPDATE parents SET "PhotoUrl" = $1, "UpdatedAtUtc" = $2 WHERE "UserId" = $3',
        [photoUrl, now, userId],
        client,
      );
      await query(
        'UPDATE employees SET "PhotoUrl" = $1, "UpdatedAtUtc" = $2 WHERE "UserId" = $3',
        [photoUrl, now, userId],
        client,
      );
    });

    const user = await queryOne<DbUserJoinedRow>(
      `${USER_PROFILE_SELECT}
        WHERE u."Id" = $1
        LIMIT 1`,
      [userId],
    );
    if (!user) {
      throw new HttpError(404, 'User account not found.', 'NOT_FOUND');
    }
    res.json(mapUserProfile(user));
  }),
);

authRouter.post(
  '/change-password',
  passwordChangeRateLimiter,
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const userId = req.currentUser?.userId;
    const currentPassword = typeof req.body?.currentPassword === 'string'
      ? req.body.currentPassword
      : '';
    const newPassword = assertPasswordPolicy(
      typeof req.body?.newPassword === 'string' ? req.body.newPassword : '',
      8,
    );

    if (!currentPassword || currentPassword.length > 128) {
      throw new HttpError(
        400,
        'Current password is incorrect.',
        'INVALID_CURRENT_PASSWORD',
      );
    }

    const user = await queryOne<{ Id: string; PasswordHash: string }>(
      'SELECT "Id", "PasswordHash" FROM app_users WHERE "Id" = $1 LIMIT 1',
      [userId],
    );
    if (!user) {
      throw new HttpError(404, 'User account not found.', 'NOT_FOUND');
    }

    if (!(await verifyPassword(currentPassword, user.PasswordHash))) {
      throw new HttpError(
        400,
        'Current password is incorrect.',
        'INVALID_CURRENT_PASSWORD',
      );
    }

    if (newPassword === currentPassword) {
      throw new HttpError(
        400,
        'New password must be different from your current password.',
        'PASSWORD_UNCHANGED',
      );
    }

    const now = new Date();
    const nextRefresh = generateRefreshToken(false);
    const ip = getRequestIp(req);
    const nextHash = await hashPassword(newPassword);

    await withTransaction(async (client) => {
      await query(
        `UPDATE app_users
            SET "PasswordHash" = $1, "MustChangePassword" = false, "UpdatedAtUtc" = $2
          WHERE "Id" = $3`,
        [nextHash, now, user.Id],
        client,
      );
      await revokeAllUserRefreshTokens(user.Id, client);
      await query(
        `INSERT INTO refresh_tokens (
          "Id", "UserId", "TokenHash", "ExpiresAtUtc", "CreatedByIp", "CreatedAtUtc"
        ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [crypto.randomUUID(), user.Id, nextRefresh.tokenHash, nextRefresh.expiresAtUtc, ip, now],
        client,
      );
    });

    invalidateUserAuthCache(user.Id);
    const refreshedUser = await queryOne<DbUserJoinedRow>(
      `${USER_PROFILE_SELECT}
        WHERE u."Id" = $1
        LIMIT 1`,
      [user.Id],
    );
    if (!refreshedUser) {
      clearRefreshCookie(req, res);
      res.status(204).send();
      return;
    }

    const roleKey = toRoleKey(refreshedUser.Role);
    const { token: accessToken, expiresAt } = signAccessToken({
      id: refreshedUser.Id,
      username: refreshedUser.Username,
      email: refreshedUser.Email,
      fullName: refreshedUser.FullName,
      role: roleKey,
      schoolId: refreshedUser.SchoolId,
      schoolCode: refreshedUser.SchoolCode,
      schoolName: refreshedUser.SchoolName,
    });

    setRefreshCookie(req, res, nextRefresh.rawToken, nextRefresh.expiresAtUtc);
    res.json({
      accessToken,
      expiresAt,
      user: mapUserProfile(refreshedUser),
    });
  }),
);
