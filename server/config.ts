import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import tls from 'node:tls';
import dotenv from 'dotenv';

function loadEnvFallbacks() {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), 'backend/.env'),
  ];

  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      dotenv.config({ path: filePath, override: false, quiet: true });
    }
  }
}

loadEnvFallbacks();

export interface PgConnectionConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  ssl: false | { rejectUnauthorized: boolean; ca?: string | string[] };
  isLocalHost: boolean;
}

function stripOuterQuotes(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return trimmed.slice(1, -1).trim();
    }
  }
  return trimmed;
}

export function sanitizeEnvValue(raw: string | undefined): string {
  if (typeof raw !== 'string') return '';
  let val = stripOuterQuotes(raw);
  // Handle accidental copy-paste of "DATABASE_URL=..." or "=postgresql://..." into Vercel Env UI
  const eqPrefixMatch = val.match(
    /^(?:DATABASE_URL|POSTGRES_URL|POSTGRES_PRISMA_URL|POSTGRES_URL_NON_POOLING|SUPABASE_DB_URL|ConnectionStrings__DefaultConnection)?\s*=\s*(.+)$/i,
  );
  if (eqPrefixMatch && eqPrefixMatch[1]) {
    const candidate = stripOuterQuotes(eqPrefixMatch[1]);
    if (
      /^(postgres(ql)?|https?):\/\//i.test(candidate) ||
      /(^|;)\s*(host|server)\s*=/i.test(candidate)
    ) {
      val = candidate;
    }
  }
  return val;
}

function safeDecodeURIComponent(value: string): string {
  if (!value.includes('%')) return value;
  try {
    return decodeURIComponent(value);
  } catch {
    // Preserve literal '%' in passwords like 'pass%word'
    return value;
  }
}

function isPlaceholderValue(value: string): boolean {
  return /<(?:PROJECT_REF|YOUR_DB_PASSWORD|PASSWORD|REGION|CHANGE_ME[^>]*)>/i.test(value);
}

function isPostgresCandidate(raw: string): boolean {
  const cleaned = sanitizeEnvValue(raw);
  const lower = cleaned.toLowerCase();
  if (!lower) return false;
  if (isPlaceholderValue(cleaned)) return false;
  if (lower.startsWith('http://') || lower.startsWith('https://')) return false;
  return (
    lower.startsWith('postgres://') ||
    lower.startsWith('postgresql://') ||
    /(^|;)\s*(host|server)\s*=/.test(lower)
  );
}

function parseQueryParams(queryStr: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!queryStr) return out;
  for (const pair of queryStr.split('&')) {
    if (!pair) continue;
    const idx = pair.indexOf('=');
    const k = (idx >= 0 ? pair.slice(0, idx) : pair).trim().toLowerCase();
    const v = idx >= 0 ? safeDecodeURIComponent(pair.slice(idx + 1).trim()) : '';
    if (k) out[k] = v;
  }
  return out;
}

function normalizePemCa(raw: string): string | undefined {
  const unescaped = raw.replace(/\\n/g, '\n').trim();
  if (!unescaped.includes('-----BEGIN CERTIFICATE-----')) {
    return undefined;
  }
  return unescaped;
}

function loadOptionalCaCert(): string | undefined {
  const inlineCa = sanitizeEnvValue(process.env.DATABASE_CA_CERT);
  if (inlineCa) {
    const normalized = normalizePemCa(inlineCa);
    if (normalized) return normalized;
    if (fs.existsSync(inlineCa)) {
      try {
        return normalizePemCa(fs.readFileSync(inlineCa, 'utf8'));
      } catch {
        return undefined;
      }
    }
    return undefined;
  }
  const certPath = sanitizeEnvValue(process.env.PGSSLROOTCERT);
  if (certPath && fs.existsSync(certPath)) {
    try {
      return normalizePemCa(fs.readFileSync(certPath, 'utf8'));
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function buildCaBundle(ca: string): string[] {
  return [...tls.rootCertificates, ca];
}

function buildSslConfig(
  host: string,
  sslMode?: string,
): { isLocalHost: boolean; ssl: false | { rejectUnauthorized: boolean; ca?: string | string[] } } {
  const normalizedHost = host.trim().toLowerCase().replace(/\.+$/, '');
  const isLocalHost =
    normalizedHost === 'localhost' ||
    normalizedHost === '127.0.0.1' ||
    normalizedHost === '::1';
  const mode = (sslMode || '').trim().toLowerCase();

  if (mode === 'disable') {
    return { isLocalHost, ssl: false };
  }
  if (
    isLocalHost &&
    mode !== 'require' &&
    mode !== 'verify-full' &&
    mode !== 'verify-ca' &&
    mode !== 'no-verify'
  ) {
    return { isLocalHost, ssl: false };
  }

  const ca = loadOptionalCaCert();
  const caOption = ca ? { ca: buildCaBundle(ca) } : {};
  if (mode === 'no-verify') {
    return { isLocalHost, ssl: { rejectUnauthorized: false, ...caOption } };
  }

  if (mode === 'verify-full' || mode === 'verify-ca') {
    return { isLocalHost, ssl: { rejectUnauthorized: true, ...caOption } };
  }

  if (Boolean(ca)) {
    return { isLocalHost, ssl: { rejectUnauthorized: true, ...caOption } };
  }

  const explicitVerify = sanitizeEnvValue(process.env.DATABASE_SSL_REJECT_UNAUTHORIZED).toLowerCase();
  if (explicitVerify === 'false') {
    return { isLocalHost, ssl: { rejectUnauthorized: false } };
  }

  // Node's bundled root CAs do not include Supabase's pooler CA chain. Without DATABASE_CA_CERT
  // or explicit sslmode=verify-full/verify-ca, keep TLS encrypted without failing every query on
  // SELF_SIGNED_CERT_IN_CHAIN (even if DATABASE_SSL_REJECT_UNAUTHORIZED=true was copied from .env.example).
  const isSupabasePooler =
    normalizedHost.endsWith('.supabase.com') || normalizedHost.endsWith('.supabase.co');
  if (isSupabasePooler) {
    return { isLocalHost, ssl: { rejectUnauthorized: false } };
  }

  if (explicitVerify === 'true') {
    return { isLocalHost, ssl: { rejectUnauthorized: true } };
  }

  // Standard PostgreSQL libpq semantics: sslmode=require encrypts TLS without CA pinning when no CA cert is provided.
  if (mode === 'require') {
    return { isLocalHost, ssl: { rejectUnauthorized: false } };
  }

  return { isLocalHost, ssl: { rejectUnauthorized: true } };
}

export function parsePostgresConfig(rawInput: string): PgConnectionConfig | null {
  const cleaned = sanitizeEnvValue(rawInput);
  if (!cleaned) return null;

  const lower = cleaned.toLowerCase();
  if (lower.startsWith('postgres://') || lower.startsWith('postgresql://')) {
    const schemeSep = cleaned.indexOf('://');
    const rest = cleaned.slice(schemeSep + 3);

    // Split on the LAST '@' so unencoded '@', '#', '?', '/' inside passwords never break parsing
    const atIdx = rest.lastIndexOf('@');
    const userInfo = atIdx >= 0 ? rest.slice(0, atIdx) : '';
    const location = atIdx >= 0 ? rest.slice(atIdx + 1) : rest;

    let user = 'postgres';
    let password = '';
    if (userInfo) {
      const colonIdx = userInfo.indexOf(':');
      if (colonIdx >= 0) {
        user = safeDecodeURIComponent(userInfo.slice(0, colonIdx)) || 'postgres';
        password = safeDecodeURIComponent(userInfo.slice(colonIdx + 1));
      } else {
        user = safeDecodeURIComponent(userInfo) || 'postgres';
      }
    }

    const qIdx = location.indexOf('?');
    const hostPortPath = qIdx >= 0 ? location.slice(0, qIdx) : location;
    const queryStr = qIdx >= 0 ? location.slice(qIdx + 1) : '';
    const queryParams = parseQueryParams(queryStr);

    const slashIdx = hostPortPath.indexOf('/');
    const hostPort = slashIdx >= 0 ? hostPortPath.slice(0, slashIdx) : hostPortPath;
    const dbSegment = slashIdx >= 0 ? hostPortPath.slice(slashIdx + 1) : '';
    const database = safeDecodeURIComponent(dbSegment.replace(/\/+$/, '')) || 'postgres';

    let host = '';
    let port = 5432;
    if (hostPort.startsWith('[')) {
      const closeBracket = hostPort.indexOf(']');
      if (closeBracket > 0) {
        host = hostPort.slice(1, closeBracket).trim();
        const afterBracket = hostPort.slice(closeBracket + 1);
        if (afterBracket.startsWith(':')) {
          const parsedPort = Number(afterBracket.slice(1));
          if (Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535) {
            port = parsedPort;
          }
        }
      }
    } else {
      const lastColon = hostPort.lastIndexOf(':');
      if (lastColon > 0) {
        const candidatePort = Number(hostPort.slice(lastColon + 1));
        if (Number.isInteger(candidatePort) && candidatePort > 0 && candidatePort <= 65535) {
          host = hostPort.slice(0, lastColon).trim();
          port = candidatePort;
        } else {
          host = hostPort.trim();
        }
      } else {
        host = hostPort.trim();
      }
    }

    if (!host) return null;
    const { isLocalHost, ssl } = buildSslConfig(host, queryParams['sslmode']);
    return {
      host,
      port,
      database,
      user,
      password,
      ssl,
      isLocalHost,
    };
  }

  // ADO.NET key=value; format (Host=...;Port=...;Database=...;Username=...;Password=...)
  const parts: Record<string, string> = {};
  for (const segment of cleaned.split(';')) {
    const idx = segment.indexOf('=');
    if (idx <= 0) continue;
    const key = segment.slice(0, idx).trim().toLowerCase();
    const val = stripOuterQuotes(segment.slice(idx + 1));
    parts[key] = val;
  }

  const host = (parts['host'] || parts['server'] || '').trim();
  if (!host) return null;

  const parsedPort = Number(parts['port'] || 5432);
  const port = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 5432;
  const database = (parts['database'] || 'postgres').trim() || 'postgres';
  const user = (parts['username'] || parts['user id'] || parts['user'] || 'postgres').trim() || 'postgres';
  const password = parts['password'] ?? '';
  const { isLocalHost, ssl } = buildSslConfig(host, parts['ssl mode'] || parts['sslmode']);

  return {
    host,
    port,
    database,
    user,
    password,
    ssl,
    isLocalHost,
  };
}

function resolveDiscretePgConfig(): PgConnectionConfig | null {
  const host = sanitizeEnvValue(process.env.POSTGRES_HOST);
  if (!host) return null;
  const parsedPort = Number(sanitizeEnvValue(process.env.POSTGRES_PORT) || 5432);
  const port = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 5432;
  const database = sanitizeEnvValue(process.env.POSTGRES_DATABASE) || 'postgres';
  const user = sanitizeEnvValue(process.env.POSTGRES_USER) || 'postgres';
  const password = sanitizeEnvValue(process.env.POSTGRES_PASSWORD);
  const { isLocalHost, ssl } = buildSslConfig(host);
  return {
    host,
    port,
    database,
    user,
    password,
    ssl,
    isLocalHost,
  };
}

const rawDbConn =
  [
    process.env.ConnectionStrings__DefaultConnection,
    process.env.DATABASE_URL,
    process.env.POSTGRES_PRISMA_URL,
    process.env.POSTGRES_URL,
    process.env.POSTGRES_URL_NON_POOLING,
    process.env.SUPABASE_DB_URL,
  ].find((val) => typeof val === 'string' && isPostgresCandidate(val)) || '';

export const PG_CONFIG: PgConnectionConfig | null =
  parsePostgresConfig(rawDbConn) ?? resolveDiscretePgConfig();

export const DATABASE_CONFIGURED = Boolean(PG_CONFIG);

const envSigningKey =
  sanitizeEnvValue(process.env.JWT_SIGNING_KEY) ||
  sanitizeEnvValue(process.env.Jwt__SigningKey) ||
  '';

function resolveJwtSigningKey(): string {
  if (envSigningKey.length >= 32) {
    return envSigningKey;
  }
  const isProdOrServerless =
    process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  if (isProdOrServerless) {
    console.warn(
      '[Config Warning] JWT_SIGNING_KEY is missing or shorter than 32 characters. Generating an ephemeral in-memory signing key; sessions will reset on restart/cold start. Set JWT_SIGNING_KEY (>= 32 chars) in your environment.',
    );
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
  username: sanitizeEnvValue(process.env.SeedSuperAdmin__Username) || 'superadmin',
  email: sanitizeEnvValue(process.env.SeedSuperAdmin__Email) || 'superadmin@dadplatform.local',
  fullName: sanitizeEnvValue(process.env.SeedSuperAdmin__FullName) || 'Platform Super Administrator',
  password: sanitizeEnvValue(process.env.SeedSuperAdmin__Password) || '',
};

const rawTrustProxy = sanitizeEnvValue(process.env.TRUST_PROXY_HOPS);
export const TRUST_PROXY_HOPS: number | boolean = (() => {
  if (!rawTrustProxy) return 1;
  if (rawTrustProxy.toLowerCase() === 'false') return false;
  const parsed = Number(rawTrustProxy);
  if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 10) return parsed;
  return 1;
})();

export const ALLOWED_ORIGINS: string[] = sanitizeEnvValue(process.env.ALLOWED_ORIGINS)
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

export const IS_PRODUCTION =
  process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

export const SERVER_PORT = Number(process.env.PORT) || 3000;
