import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { PoolClient } from 'pg';
import { JWT_CONFIG } from './config.ts';
import { query } from './db.ts';

export type RoleKey =
  | 'superadmin'
  | 'admin'
  | 'teacher'
  | 'student'
  | 'parent'
  | 'hr'
  | 'accountant'
  | 'exam_section';

export type DbRole =
  | 'SuperAdmin'
  | 'Admin'
  | 'Teacher'
  | 'Student'
  | 'Parent'
  | 'Hr'
  | 'Accountant'
  | 'ExamSection';

export const ROLE_TO_DB: Record<RoleKey, DbRole> = {
  superadmin: 'SuperAdmin',
  admin: 'Admin',
  teacher: 'Teacher',
  student: 'Student',
  parent: 'Parent',
  hr: 'Hr',
  accountant: 'Accountant',
  exam_section: 'ExamSection',
};

export const DB_TO_ROLE: Record<string, RoleKey> = {
  SuperAdmin: 'superadmin',
  Admin: 'admin',
  Teacher: 'teacher',
  Student: 'student',
  Parent: 'parent',
  Hr: 'hr',
  Accountant: 'accountant',
  ExamSection: 'exam_section',
};

export const ROLE_PERMISSIONS: Record<RoleKey, string[]> = {
  superadmin: [
    'platform.schools.manage',
    'platform.admins.manage',
    'platform.plans.manage',
    'platform.notices.manage',
    'platform.audit.read',
    'platform.settings.manage',
    'users.manage',
    'roles.manage',
    'audit.read',
    'reports.view',
  ],
  admin: [
    'users.manage',
    'roles.manage',
    'settings.manage',
    'audit.read',
    'sessions.manage',
    'classes.manage',
    'subjects.manage',
    'timetable.manage',
    'student.read',
    'student.create',
    'student.update',
    'student.delete',
    'parent.manage',
    'attendance.read',
    'attendance.create',
    'attendance.update',
    'exam.manage',
    'marks.enter',
    'results.publish',
    'results.read',
    'homework.manage',
    'fees.structure.manage',
    'fees.read',
    'fees.collect',
    'fees.refund',
    'expenses.manage',
    'hr.manage',
    'employee.attendance',
    'leave.request',
    'leave.approve',
    'payroll.manage',
    'notices.manage',
    'events.manage',
    'reports.view',
  ],
  teacher: [
    'classes.manage',
    'subjects.manage',
    'timetable.manage',
    'student.read',
    'attendance.read',
    'attendance.create',
    'attendance.update',
    'marks.enter',
    'results.read',
    'homework.manage',
    'leave.request',
    'leave.approve',
    'notices.manage',
    'reports.view',
  ],
  student: [
    'student.read',
    'attendance.read',
    'results.read',
    'assignment.submit',
    'fees.read',
    'leave.request',
    'reports.view',
  ],
  parent: [
    'student.read',
    'parent.manage',
    'attendance.read',
    'results.read',
    'fees.read',
    'leave.request',
    'reports.view',
  ],
  hr: [
    'hr.manage',
    'employee.attendance',
    'leave.request',
    'leave.approve',
    'payroll.manage',
    'notices.manage',
    'reports.view',
  ],
  accountant: [
    'audit.read',
    'student.read',
    'fees.structure.manage',
    'fees.read',
    'fees.collect',
    'fees.refund',
    'expenses.manage',
    'payroll.manage',
    'leave.request',
    'reports.view',
  ],
  exam_section: [
    'student.read',
    'classes.manage',
    'subjects.manage',
    'exam.manage',
    'marks.enter',
    'results.publish',
    'results.read',
    'notices.manage',
    'leave.request',
    'reports.view',
  ],
};

export function toRoleKey(dbRole: string): RoleKey {
  return DB_TO_ROLE[dbRole] ?? (dbRole.toLowerCase() as RoleKey);
}

export function parseRoleKey(roleKey: string): DbRole {
  const key = roleKey.trim().toLowerCase() as RoleKey;
  const mapped = ROLE_TO_DB[key];
  if (!mapped) {
    throw new HttpError(400, `Unsupported role '${roleKey}'.`, 'INVALID_ROLE');
  }
  return mapped;
}

export class HttpError extends Error {
  status: number;
  code: string;
  details?: Record<string, string[]>;

  constructor(
    status: number,
    message: string,
    code = 'APP_ERROR',
    details?: Record<string, string[]>,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 11);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  if (!plain || !hash) return false;
  return bcrypt.compare(plain, hash);
}

export function hashRefreshToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex').toUpperCase();
}

export function generateRefreshToken(keepSignedIn: boolean): {
  rawToken: string;
  tokenHash: string;
  expiresAtUtc: Date;
} {
  const rawToken = crypto.randomBytes(64).toString('base64');
  const tokenHash = hashRefreshToken(rawToken);
  const days = keepSignedIn
    ? JWT_CONFIG.rememberedRefreshTokenDays
    : JWT_CONFIG.refreshTokenDays;
  const expiresAtUtc = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return { rawToken, tokenHash, expiresAtUtc };
}

export interface AccessUserInput {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: RoleKey;
  schoolId?: string | null;
  schoolCode?: string | null;
  schoolName?: string | null;
}

export function signAccessToken(user: AccessUserInput): {
  token: string;
  expiresAt: string;
} {
  const expiresInSeconds = JWT_CONFIG.accessTokenMinutes * 60;
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();
  const payload = {
    sub: user.id,
    username: user.username,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    schoolId: user.schoolId ?? null,
    schoolCode: user.schoolCode ?? null,
    schoolName: user.schoolName ?? null,
    perms: ROLE_PERMISSIONS[user.role] ?? [],
  };

  const token = jwt.sign(payload, JWT_CONFIG.signingKey, {
    algorithm: 'HS256',
    issuer: JWT_CONFIG.issuer,
    audience: JWT_CONFIG.audience,
    expiresIn: expiresInSeconds,
  });

  return { token, expiresAt };
}

export interface CurrentUserContext {
  userId: string;
  username: string;
  role: RoleKey;
  schoolId: string | null;
  ipAddress: string | null;
}

export interface AuthenticatedRequest extends Request {
  currentUser?: CurrentUserContext;
}

export function getRequestIp(req: Request): string | null {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || null;
}

export function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(new HttpError(401, 'Authentication required.', 'UNAUTHORIZED'));
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    next(new HttpError(401, 'Authentication required.', 'UNAUTHORIZED'));
    return;
  }
  try {
    const decoded = jwt.verify(token, JWT_CONFIG.signingKey, {
      algorithms: ['HS256'],
      issuer: JWT_CONFIG.issuer,
      audience: JWT_CONFIG.audience,
    }) as jwt.JwtPayload;

    const userId = String(decoded.sub || '');
    const role = String(decoded.role || '') as RoleKey;
    if (!userId || !(role in ROLE_TO_DB)) {
      next(new HttpError(401, 'Invalid or expired access token.', 'TOKEN_INVALID'));
      return;
    }

    req.currentUser = {
      userId,
      username: String(decoded.username || ''),
      role,
      schoolId: decoded.schoolId ? String(decoded.schoolId) : null,
      ipAddress: getRequestIp(req),
    };
    next();
  } catch {
    next(new HttpError(401, 'Invalid or expired access token.', 'TOKEN_INVALID'));
  }
}

export function requireRoles(...allowed: RoleKey[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    const user = req.currentUser;
    if (!user) {
      next(new HttpError(401, 'Authentication required.', 'UNAUTHORIZED'));
      return;
    }
    if (!allowed.includes(user.role)) {
      next(new HttpError(403, 'You do not have permission to perform this action.', 'FORBIDDEN'));
      return;
    }
    next();
  };
}

export function requireSchoolId(req: AuthenticatedRequest): string {
  const schoolId = req.currentUser?.schoolId;
  if (!schoolId) {
    throw new HttpError(403, 'School context is required.', 'SCHOOL_CONTEXT_REQUIRED');
  }
  return schoolId;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertUuid(value: string, label = 'identifier'): string {
  if (!UUID_REGEX.test(value)) {
    throw new HttpError(400, `Invalid ${label}.`, 'INVALID_UUID');
  }
  return value;
}

const SAFE_IMAGE_DATA_URL_REGEX =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\r\n]+$/;

export function validateImageDataUrl(value: unknown, label = 'image'): string | null {
  if (value === undefined || value === null) return null;
  const raw = String(value).trim();
  if (!raw) return null;

  if (raw.startsWith('data:')) {
    if (raw.length > 750_000) {
      throw new HttpError(
        400,
        `${label} is too large. Please upload a smaller image (max ~500KB).`,
        'IMAGE_TOO_LARGE',
      );
    }
    if (!SAFE_IMAGE_DATA_URL_REGEX.test(raw)) {
      throw new HttpError(
        400,
        `Invalid ${label} format. Only PNG, JPG, WEBP, or GIF images are allowed.`,
        'INVALID_IMAGE_FORMAT',
      );
    }
    return raw;
  }

  if (raw.startsWith('https://') || raw.startsWith('http://')) {
    if (raw.length > 1024) {
      throw new HttpError(400, `${label} URL is too long.`, 'INVALID_IMAGE_URL');
    }
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return raw;
      }
    } catch {
      // fall through
    }
  }

  throw new HttpError(
    400,
    `Invalid ${label}. Upload a PNG/JPG/WEBP/GIF image or provide a valid https:// URL.`,
    'INVALID_IMAGE_URL',
  );
}

export function assertSafeCsrfOnCookieMutation(req: Request): void {
  const origin = req.headers.origin;
  const referer = req.headers.referer;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '')
    .toString()
    .split(',')[0]
    .trim();
  const hasAjaxHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';

  if (origin) {
    if (host) {
      try {
        const originHost = new URL(origin).host;
        if (originHost === host) return;
      } catch {
        throw new HttpError(403, 'Cross-site request blocked.', 'CSRF_BLOCKED');
      }
    }
    throw new HttpError(403, 'Cross-site request blocked.', 'CSRF_BLOCKED');
  }

  if (referer && host) {
    try {
      const refHost = new URL(referer).host;
      if (refHost === host) return;
    } catch {
      throw new HttpError(403, 'Cross-site request blocked.', 'CSRF_BLOCKED');
    }
    throw new HttpError(403, 'Cross-site request blocked.', 'CSRF_BLOCKED');
  }

  if (hasAjaxHeader) return;

  throw new HttpError(403, 'Missing CSRF protection header.', 'CSRF_BLOCKED');
}

export function assertPasswordPolicy(password: string, minLength = 8): string {
  const raw = String(password ?? '');
  if (raw.trim().length < minLength) {
    throw new HttpError(
      400,
      `Password must be at least ${minLength} characters.`,
      'WEAK_PASSWORD',
    );
  }
  if (raw.length > 128) {
    throw new HttpError(
      400,
      'Password must not exceed 128 characters.',
      'PASSWORD_TOO_LONG',
    );
  }
  return raw;
}

export function assertValidUsername(username: string): string {
  const trimmed = String(username ?? '').trim();
  if (trimmed.length < 3 || trimmed.length > 64) {
    throw new HttpError(
      400,
      'Username must be between 3 and 64 characters.',
      'INVALID_USERNAME',
    );
  }
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) {
    throw new HttpError(
      400,
      'Username contains invalid control characters.',
      'INVALID_USERNAME',
    );
  }
  return trimmed;
}

export function sanitizeFileName(raw: string): string {
  const base = String(raw ?? '')
    .replace(/\\/g, '/')
    .split('/')
    .pop() || 'document';
  const cleaned = base.replace(/[\u0000-\u001f\u007f"<>:|?*]/g, '_').trim();
  return (cleaned || 'document').slice(0, 180);
}

export function assertNonNegativeFiniteAmount(
  value: unknown,
  label: string,
  { allowZero = true }: { allowZero?: boolean } = {},
): number {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new HttpError(400, `${label} must be a valid number.`, 'INVALID_AMOUNT');
  }
  if (allowZero ? num < 0 : num <= 0) {
    throw new HttpError(
      400,
      allowZero ? `${label} cannot be negative.` : `${label} must be greater than zero.`,
      'INVALID_AMOUNT',
    );
  }
  if (num > 1_000_000_000) {
    throw new HttpError(400, `${label} exceeds the allowed limit.`, 'INVALID_AMOUNT');
  }
  return Math.round(num * 100) / 100;
}

export async function revokeAllUserRefreshTokens(
  userId: string,
  client?: PoolClient,
): Promise<void> {
  await query(
    `UPDATE refresh_tokens
        SET "RevokedAtUtc" = $1, "UpdatedAtUtc" = $1
      WHERE "UserId" = $2 AND "RevokedAtUtc" IS NULL`,
    [new Date(), userId],
    client,
  );
}

export async function revokeAllSchoolRefreshTokens(
  schoolId: string,
  client?: PoolClient,
): Promise<void> {
  await query(
    `UPDATE refresh_tokens
        SET "RevokedAtUtc" = $1, "UpdatedAtUtc" = $1
      WHERE "RevokedAtUtc" IS NULL
        AND "UserId" IN (SELECT "Id" FROM app_users WHERE "SchoolId" = $2)`,
    [new Date(), schoolId],
    client,
  );
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const rateLimitStores = new Map<string, Map<string, RateLimitBucket>>();

export function getRateLimitStore(prefix: string): Map<string, RateLimitBucket> {
  let store = rateLimitStores.get(prefix);
  if (!store) {
    store = new Map<string, RateLimitBucket>();
    rateLimitStores.set(prefix, store);
  }
  return store;
}

function pruneExpiredBuckets(store: Map<string, RateLimitBucket>, now: number): void {
  if (store.size < 2000) return;
  for (const [k, v] of store.entries()) {
    if (v.resetAt <= now) {
      store.delete(k);
    }
  }
}

export function checkRateLimit(
  prefix: string,
  key: string,
  windowMs: number,
  max: number,
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const store = getRateLimitStore(prefix);
  pruneExpiredBuckets(store, now);
  const existing = store.get(key);
  if (!existing || existing.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  existing.count += 1;
  if (existing.count > max) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function clearRateLimitKey(prefix: string, key: string): void {
  rateLimitStores.get(prefix)?.delete(key);
}

export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  keyPrefix: string;
  message?: string;
}) {
  const {
    windowMs,
    max,
    keyPrefix,
    message = 'Too many requests. Please try again later.',
  } = options;
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = getRequestIp(req) || 'unknown';
    const result = checkRateLimit(keyPrefix, ip, windowMs, max);
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      res.status(429).json({
        code: 'RATE_LIMITED',
        message,
      });
      return;
    }
    next();
  };
}

export interface DbUserJoinedRow {
  Id: string;
  SchoolId: string | null;
  SchoolCode: string | null;
  SchoolName: string | null;
  SchoolStatus: string | null;
  Username: string;
  NormalizedUsername: string;
  Email: string;
  FullName: string;
  Phone: string | null;
  PhotoUrl?: string | null;
  PasswordHash: string;
  Role: string;
  IsActive: boolean;
  MustChangePassword: boolean;
  LastLoginAtUtc: Date | string | null;
}

export function mapUserProfile(row: DbUserJoinedRow) {
  const roleKey = toRoleKey(row.Role);
  return {
    id: row.Id,
    schoolId: row.SchoolId ?? null,
    schoolCode: row.SchoolCode ?? null,
    schoolName: row.SchoolName ?? null,
    username: row.Username,
    email: row.Email,
    fullName: row.FullName,
    phone: row.Phone ?? undefined,
    role: roleKey,
    permissions: ROLE_PERMISSIONS[roleKey] ?? [],
    avatarUrl: row.PhotoUrl ?? undefined,
    isActive: row.IsActive,
    mustChangePassword: row.MustChangePassword,
    lastLoginAt: row.LastLoginAtUtc
      ? new Date(row.LastLoginAtUtc).toISOString()
      : undefined,
  };
}

export async function writeAuditLog(
  params: {
    actorUserId: string | null;
    actorUsername: string;
    actorRole: string;
    action: string;
    targetType: string;
    targetLabel: string;
    schoolId?: string | null;
    schoolName?: string | null;
    ipAddress?: string | null;
  },
  client?: PoolClient,
): Promise<void> {
  await query(
    `INSERT INTO platform_audit_logs (
      "Id", "ActorUserId", "ActorUsername", "ActorRole", "Action",
      "TargetType", "TargetLabel", "SchoolId", "SchoolName", "IpAddress", "CreatedAtUtc"
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      crypto.randomUUID(),
      params.actorUserId,
      params.actorUsername,
      params.actorRole,
      params.action,
      params.targetType,
      params.targetLabel,
      params.schoolId ?? null,
      params.schoolName ?? null,
      params.ipAddress ?? null,
      new Date(),
    ],
    client,
  );
}

export function asyncHandler<T extends Request = AuthenticatedRequest>(
  fn: (req: T, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req as T, res, next)).catch(next);
  };
}
