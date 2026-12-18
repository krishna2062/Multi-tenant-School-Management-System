import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

function loadEnvFallbacks() {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), 'backend/.env'),
    path.resolve(process.cwd(), 'backend/.env.example'),
  ];

  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      dotenv.config({ path: filePath, override: false, quiet: true });
    }
  }
}

loadEnvFallbacks();

function isPostgresCandidate(raw: string): boolean {
  const t = raw.trim().toLowerCase();
  if (!t) return false;
  if (t.startsWith('http://') || t.startsWith('https://')) return false;
  return (
    t.startsWith('postgres://') ||
    t.startsWith('postgresql://') ||
    /(^|;)\s*(host|server)\s*=/.test(t)
  );
}

function parsePostgresConnectionString(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('postgres://') || trimmed.startsWith('postgresql://')) {
    return trimmed;
  }

  // Convert ADO.NET key=value; format (Host=...;Port=...;Database=...;Username=...;Password=...)
  const parts: Record<string, string> = {};
  for (const segment of trimmed.split(';')) {
    const idx = segment.indexOf('=');
    if (idx <= 0) continue;
    const key = segment.slice(0, idx).trim().toLowerCase();
    const val = segment.slice(idx + 1).trim();
    parts[key] = val;
  }

  const host = parts['host'] || parts['server'];
  const port = parts['port'] || '5432';
  const database = parts['database'] || 'postgres';
  const username = parts['username'] || parts['user id'] || parts['user'] || 'postgres';
  const password = parts['password'] || '';

  if (!host) return trimmed;
  const auth = `${encodeURIComponent(username)}:${encodeURIComponent(password)}`;
  return `postgresql://${auth}@${host}:${port}/${encodeURIComponent(database)}`;
}

const rawDbConn =
  [
    process.env.ConnectionStrings__DefaultConnection,
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.SUPABASE_DB_URL,
  ].find((val) => typeof val === 'string' && isPostgresCandidate(val)) || '';

export const DATABASE_URL = parsePostgresConnectionString(rawDbConn);

const envSigningKey =
  process.env.JWT_SIGNING_KEY?.trim() ||
  process.env.Jwt__SigningKey?.trim() ||
  '';

function resolveJwtSigningKey(): string {
  if (envSigningKey.length >= 32) {
    return envSigningKey;
  }
  if (DATABASE_URL) {
    // Derive a deterministic runtime key from the private DB secret so serverless cold starts share signing keys if JWT_SIGNING_KEY was omitted.
    return crypto
      .createHmac('sha256', DATABASE_URL)
      .update(process.env.VERCEL_PROJECT_ID || 'school-management-jwt')
      .digest('hex');
  }
  return crypto.randomBytes(32).toString('hex');
}

export const JWT_CONFIG = {
  issuer: process.env.Jwt__Issuer?.trim() || 'SchoolManagement.API',
  audience: process.env.Jwt__Audience?.trim() || 'SchoolManagement.Client',
  signingKey: resolveJwtSigningKey(),
  accessTokenMinutes: Math.max(5, Number(process.env.Jwt__AccessTokenMinutes) || 15),
  refreshTokenDays: Math.max(1, Number(process.env.Jwt__RefreshTokenDays) || 7),
  rememberedRefreshTokenDays: Math.max(
    7,
    Number(process.env.Jwt__RememberedRefreshTokenDays) || 30,
  ),
};

export const SEED_SUPERADMIN = {
  username: process.env.SeedSuperAdmin__Username?.trim() || 'superadmin',
  email: process.env.SeedSuperAdmin__Email?.trim() || 'superadmin@dadplatform.local',
  fullName: process.env.SeedSuperAdmin__FullName?.trim() || 'Platform Super Administrator',
  password: process.env.SeedSuperAdmin__Password?.trim() || '',
};

export const SERVER_PORT = Number(process.env.PORT) || 3000;
