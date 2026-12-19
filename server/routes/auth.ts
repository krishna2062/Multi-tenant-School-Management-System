import crypto from 'node:crypto';
import { type CookieOptions, type Request, Router } from 'express';
import { query, queryOne, withTransaction } from '../db.ts';
import {
  assertSafeCsrfOnCookieMutation,
  asyncHandler,
  type AuthenticatedRequest,
  type DbUserJoinedRow,
  generateRefreshToken,
  getRequestIp,
  hashPassword,
  hashRefreshToken,
  HttpError,
  mapUserProfile,
  requireAuth,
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

function buildRefreshCookieOptions(req: Request, expiresAt: Date): CookieOptions {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const isHttps =
    req.secure ||
    (typeof forwardedProto === 'string' && forwardedProto.includes('https'));
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    expires: expiresAt,
    path: '/api/v1/auth',
  };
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
  asyncHandler(async (req, res) => {
    const username = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    const keepSignedIn = Boolean(req.body?.keepSignedIn);

    if (!username || !password) {
      throw new HttpError(
        401,
        'Username and password are required.',
        'INVALID_CREDENTIALS',
      );
    }

    const normalized = username.toUpperCase();
    const user = await queryOne<DbUserJoinedRow>(
      `${USER_PROFILE_SELECT}
        WHERE u."NormalizedUsername" = $1
        LIMIT 1`,
      [normalized],
    );

    if (!user || !(await verifyPassword(password, user.PasswordHash))) {
      throw new HttpError(401, 'Invalid username or password.', 'INVALID_CREDENTIALS');
    }

    await ensureAccountCanSignIn(user);

    const now = new Date();
    const { rawToken, tokenHash, expiresAtUtc } = generateRefreshToken(keepSignedIn);
    const ip = getRequestIp(req);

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

    res.cookie(
      REFRESH_COOKIE_NAME,
      rawToken,
      buildRefreshCookieOptions(req, expiresAtUtc),
    );
    res.json({
      accessToken,
      expiresAt,
      user: mapUserProfile(user),
    });
  }),
);

authRouter.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    assertSafeCsrfOnCookieMutation(req);
    const rawToken = String(req.cookies?.[REFRESH_COOKIE_NAME] ?? '');
    if (!rawToken) {
      throw new HttpError(401, 'Refresh token is missing.', 'REFRESH_MISSING');
    }

    const tokenHash = hashRefreshToken(rawToken);
    const tokenRow = await queryOne<{
      Id: string;
      UserId: string;
      ExpiresAtUtc: Date;
      RevokedAtUtc: Date | null;
      CreatedAtUtc: Date;
    }>(
      `SELECT "Id", "UserId", "ExpiresAtUtc", "RevokedAtUtc", "CreatedAtUtc"
         FROM refresh_tokens
        WHERE "TokenHash" = $1
        LIMIT 1`,
      [tokenHash],
    );

    const now = new Date();
    if (
      !tokenRow ||
      tokenRow.RevokedAtUtc !== null ||
      new Date(tokenRow.ExpiresAtUtc).getTime() <= now.getTime()
    ) {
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
      await query(
        `UPDATE refresh_tokens
            SET "RevokedAtUtc" = $1, "ReplacedByTokenHash" = $2, "UpdatedAtUtc" = $1
          WHERE "Id" = $3`,
        [now, next.tokenHash, tokenRow.Id],
        client,
      );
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

    res.cookie(
      REFRESH_COOKIE_NAME,
      next.rawToken,
      buildRefreshCookieOptions(req, next.expiresAtUtc),
    );
    res.json({
      accessToken,
      expiresAt,
      user: mapUserProfile(user),
    });
  }),
);

authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    assertSafeCsrfOnCookieMutation(req);
    const rawToken = String(req.cookies?.[REFRESH_COOKIE_NAME] ?? '');
    if (rawToken) {
      const hash = hashRefreshToken(rawToken);
      await query(
        `UPDATE refresh_tokens
            SET "RevokedAtUtc" = $1, "UpdatedAtUtc" = $1
          WHERE "TokenHash" = $2 AND "RevokedAtUtc" IS NULL`,
        [new Date(), hash],
      );
    }

    res.clearCookie(
      REFRESH_COOKIE_NAME,
      buildRefreshCookieOptions(req, new Date(0)),
    );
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
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const userId = req.currentUser?.userId;
    const currentPassword = String(req.body?.currentPassword ?? '');
    const newPassword = String(req.body?.newPassword ?? '');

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

    if (newPassword.trim().length < 8) {
      throw new HttpError(
        400,
        'New password must be at least 8 characters.',
        'WEAK_PASSWORD',
      );
    }

    const nextHash = await hashPassword(newPassword);
    await query(
      `UPDATE app_users
          SET "PasswordHash" = $1, "MustChangePassword" = false, "UpdatedAtUtc" = $2
        WHERE "Id" = $3`,
      [nextHash, new Date(), user.Id],
    );

    res.status(204).send();
  }),
);
