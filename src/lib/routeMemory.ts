import type { RoleCode } from '../types/auth';

const LAST_ROUTE_PREFIX = 'dad_last_route_';
const PENDING_RETURN_KEY = 'dad_pending_return_path';

export function getRolePortalPrefix(role: RoleCode): string {
  return role === 'exam_section' ? '/exam' : `/${role}`;
}

export function isSafeRelativePath(path: unknown): path is string {
  if (typeof path !== 'string') return false;
  const trimmed = path.trim();
  if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//')) return false;
  if (trimmed.includes('\\') || /[\u0000-\u001f\u007f]/.test(trimmed)) return false;
  const pathname = trimmed.split(/[?#]/, 1)[0];
  if (pathname === '/' || pathname === '/login') return false;
  return true;
}

export function isSafeRoleRoute(path: unknown, role: RoleCode): path is string {
  if (!isSafeRelativePath(path)) return false;
  const pathname = path.trim().split(/[?#]/, 1)[0];
  const prefix = getRolePortalPrefix(role);
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function saveLastRoute(role: RoleCode, fullPath: string): void {
  if (!isSafeRoleRoute(fullPath, role)) return;
  try {
    window.localStorage.setItem(`${LAST_ROUTE_PREFIX}${role}`, fullPath);
  } catch {
    // Ignore storage quota/access failures
  }
  try {
    window.sessionStorage.setItem(`${LAST_ROUTE_PREFIX}${role}`, fullPath);
  } catch {
    // Ignore storage quota/access failures
  }
}

export function getLastRoute(role: RoleCode): string | null {
  try {
    const raw =
      window.localStorage.getItem(`${LAST_ROUTE_PREFIX}${role}`) ??
      window.sessionStorage.getItem(`${LAST_ROUTE_PREFIX}${role}`);
    return isSafeRoleRoute(raw, role) ? raw : null;
  } catch {
    return null;
  }
}

function clearStorePrefix(store: Storage): void {
  const keysToRemove: string[] = [];
  for (let i = 0; i < store.length; i += 1) {
    const k = store.key(i);
    if (k && k.startsWith(LAST_ROUTE_PREFIX)) {
      keysToRemove.push(k);
    }
  }
  keysToRemove.forEach((k) => store.removeItem(k));
  store.removeItem(PENDING_RETURN_KEY);
}

export function clearLastRoutes(): void {
  try {
    clearStorePrefix(window.localStorage);
  } catch {
    // Ignore storage failures
  }
  try {
    clearStorePrefix(window.sessionStorage);
  } catch {
    // Ignore storage failures
  }
}

export function savePendingReturnPath(fullPath: string): void {
  if (!isSafeRelativePath(fullPath)) return;
  try {
    window.localStorage.setItem(PENDING_RETURN_KEY, fullPath);
  } catch {
    // Ignore storage failures
  }
  try {
    window.sessionStorage.setItem(PENDING_RETURN_KEY, fullPath);
  } catch {
    // Ignore storage failures
  }
}

export function peekPendingReturnPath(): string | null {
  try {
    const raw =
      window.localStorage.getItem(PENDING_RETURN_KEY) ??
      window.sessionStorage.getItem(PENDING_RETURN_KEY);
    return isSafeRelativePath(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function consumePendingReturnPath(): string | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(PENDING_RETURN_KEY);
    window.localStorage.removeItem(PENDING_RETURN_KEY);
  } catch {
    // Ignore storage failures
  }
  try {
    if (!raw) {
      raw = window.sessionStorage.getItem(PENDING_RETURN_KEY);
    }
    window.sessionStorage.removeItem(PENDING_RETURN_KEY);
  } catch {
    // Ignore storage failures
  }
  return isSafeRelativePath(raw) ? raw : null;
}
