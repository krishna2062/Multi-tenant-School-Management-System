import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  registerUnauthorizedHandler,
  setAccessToken,
} from '../../lib/axiosClient';
import { ROLE_PORTALS } from '../../lib/rbac';
import {
  clearLastRoutes,
  consumePendingReturnPath,
  getLastRoute,
  isSafeRoleRoute,
  savePendingReturnPath,
} from '../../lib/routeMemory';
import { DEFAULT_SCHOOL_SETTINGS } from '../../lib/schoolSettings';
import { authService } from '../../services/authService';
import { schoolService } from '../../services/schoolService';
import type {
  LoginRequestDto,
  SchoolSettingsDto,
  UserProfile,
} from '../../types/auth';

interface BrandDisplayHint {
  schoolName: string;
  portalTitle: string;
  logoUrl: string | null;
}

interface AuthContextValue {
  user: UserProfile | null;
  schoolSettings: SchoolSettingsDto;
  cachedBrand: BrandDisplayHint | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  sessionError: string | null;
  retrySessionRestore: () => Promise<void>;
  login: (payload: LoginRequestDto, redirectTo?: string | null) => Promise<void>;
  logout: () => Promise<void>;
  updateUser: (next: UserProfile) => void;
  updateLocalSchoolSettings: (next: SchoolSettingsDto) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const SESSION_HINT_KEY = 'dad_has_session';
const BRAND_CACHE_KEY = 'dad_brand_cache';
const SETTINGS_TIMEOUT_MS = 4000;
const MIN_SPLASH_MS = 500;

function readSessionHint(): boolean {
  try {
    return window.localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSessionHint(active: boolean): void {
  try {
    if (active) {
      window.localStorage.setItem(SESSION_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // Ignore storage failures
  }
}

function readBrandCache(): BrandDisplayHint | null {
  try {
    const raw = window.localStorage.getItem(BRAND_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BrandDisplayHint>;
    if (!parsed || typeof parsed.schoolName !== 'string') return null;
    return {
      schoolName: parsed.schoolName,
      portalTitle: typeof parsed.portalTitle === 'string' ? parsed.portalTitle : '',
      logoUrl: typeof parsed.logoUrl === 'string' ? parsed.logoUrl : null,
    };
  } catch {
    return null;
  }
}

function writeBrandCache(hint: BrandDisplayHint | null): void {
  try {
    if (hint) {
      window.localStorage.setItem(BRAND_CACHE_KEY, JSON.stringify(hint));
    } else {
      window.localStorage.removeItem(BRAND_CACHE_KEY);
    }
  } catch {
    // Ignore storage failures
  }
}

async function fetchSchoolSettingsSafe(): Promise<SchoolSettingsDto | null> {
  try {
    return await Promise.race([
      schoolService.getSchoolSettings(),
      new Promise<null>((resolve) => {
        window.setTimeout(() => resolve(null), SETTINGS_TIMEOUT_MS);
      }),
    ]);
  } catch {
    return null;
  }
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function isProtectedPath(pathname: string): boolean {
  return pathname !== '/login';
}

function isHardAuthError(err: unknown): boolean {
  const status = (err as { status?: number })?.status ?? 0;
  const code = (err as { code?: string })?.code ?? '';
  if (status === 401) return true;
  if (
    status === 403 &&
    (code === 'ACCOUNT_SUSPENDED' ||
      code === 'SCHOOL_SUSPENDED' ||
      code === 'MAINTENANCE_MODE')
  ) {
    return true;
  }
  return false;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [cachedBrand, setCachedBrand] = useState<BrandDisplayHint | null>(() =>
    typeof window !== 'undefined' ? readBrandCache() : null,
  );
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettingsDto>(
    DEFAULT_SCHOOL_SETTINGS,
  );
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(() => {
    const initialPath = typeof window !== 'undefined' ? window.location.pathname : '/login';
    return readSessionHint() || isProtectedPath(initialPath);
  });

  const applySchoolSettings = useCallback((settings: SchoolSettingsDto, role?: string) => {
    setSchoolSettings(settings);
    if (role === 'superadmin') {
      writeBrandCache(null);
      setCachedBrand(null);
    } else {
      const hint: BrandDisplayHint = {
        schoolName: settings.schoolName,
        portalTitle: settings.portalTitle || '',
        logoUrl: settings.logoUrl ?? null,
      };
      writeBrandCache(hint);
      setCachedBrand(hint);
    }
  }, []);

  const handleForceLogout = useCallback(() => {
    const currentFullPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (window.location.pathname !== '/login') {
      savePendingReturnPath(currentFullPath);
    }
    writeSessionHint(false);
    setAccessToken(null);
    setUser(null);
    setSessionError(null);
    navigate('/login', {
      replace: true,
      state:
        window.location.pathname !== '/login'
          ? { from: currentFullPath }
          : undefined,
    });
  }, [navigate]);

  useEffect(() => {
    registerUnauthorizedHandler(handleForceLogout);
  }, [handleForceLogout]);

  const restoreSession = useCallback(async () => {
    const startedAt = Date.now();
    setIsInitializing(true);
    setSessionError(null);
    try {
      const res = await authService.refresh();
      writeSessionHint(true);
      setAccessToken(res.accessToken);
      const settings = await fetchSchoolSettingsSafe();
      if (settings) {
        applySchoolSettings(settings, res.user.role);
      } else if (res.user.role === 'superadmin') {
        writeBrandCache(null);
        setCachedBrand(null);
      }
      setUser(res.user);
      setSessionError(null);
    } catch (err) {
      if (isHardAuthError(err)) {
        writeSessionHint(false);
        setAccessToken(null);
        setUser(null);
        setSessionError(null);
      } else {
        // Keep session hint and current URL intact during transient server/proxy/network issues.
        setSessionError(
          (err as { message?: string })?.message ||
            'Unable to verify your session right now. Please retry.',
        );
      }
    } finally {
      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_SPLASH_MS) {
        await waitMs(MIN_SPLASH_MS - elapsed);
      }
      setIsInitializing(false);
    }
  }, [applySchoolSettings]);

  useEffect(() => {
    const shouldCheck = readSessionHint() || isProtectedPath(location.pathname);
    if (!shouldCheck) {
      setIsInitializing(false);
      return;
    }

    let active = true;
    const startedAt = Date.now();
    (async () => {
      try {
        const res = await authService.refresh();
        if (!active) return;
        writeSessionHint(true);
        setAccessToken(res.accessToken);
        const settings = await fetchSchoolSettingsSafe();
        if (!active) return;
        if (settings) {
          applySchoolSettings(settings, res.user.role);
        } else if (res.user.role === 'superadmin') {
          writeBrandCache(null);
          setCachedBrand(null);
        }
        setUser(res.user);
        setSessionError(null);
      } catch (err) {
        if (!active) return;
        if (isHardAuthError(err)) {
          writeSessionHint(false);
          setAccessToken(null);
          setUser(null);
          setSessionError(null);
        } else {
          setSessionError(
            (err as { message?: string })?.message ||
              'Unable to verify your session right now. Please retry.',
          );
        }
      } finally {
        const elapsed = Date.now() - startedAt;
        if (active && elapsed < MIN_SPLASH_MS) {
          await waitMs(MIN_SPLASH_MS - elapsed);
        }
        if (active) setIsInitializing(false);
      }
    })();

    return () => {
      active = false;
    };
    // Run session bootstrap once on initial mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!user) {
      setSchoolSettings(DEFAULT_SCHOOL_SETTINGS);
      return;
    }
    let active = true;
    schoolService
      .getSchoolSettings()
      .then((settings) => {
        if (active) applySchoolSettings(settings, user.role);
      })
      .catch(() => {
        // Keep configurable SchoolSettings defaults if unavailable.
      });
    return () => {
      active = false;
    };
  }, [user?.id, user?.schoolId, user?.role, applySchoolSettings]);

  const login = useCallback(
    async (payload: LoginRequestDto, redirectTo?: string | null) => {
      setSessionError(null);
      const res = await authService.login(payload);
      setIsInitializing(true);
      const startedAt = Date.now();
      try {
        writeSessionHint(true);
        setAccessToken(res.accessToken);
        const settings = await fetchSchoolSettingsSafe();
        if (settings) {
          applySchoolSettings(settings, res.user.role);
        } else if (res.user.role === 'superadmin') {
          writeBrandCache(null);
          setCachedBrand(null);
        }
        const pendingPath = consumePendingReturnPath();
        const lastRoute = getLastRoute(res.user.role);
        const candidate = redirectTo ?? pendingPath ?? lastRoute;
        const nextPath = isSafeRoleRoute(candidate, res.user.role)
          ? candidate
          : ROLE_PORTALS[res.user.role].homePath;
        const elapsed = Date.now() - startedAt;
        if (elapsed < MIN_SPLASH_MS) {
          await waitMs(MIN_SPLASH_MS - elapsed);
        }
        setUser(res.user);
        navigate(nextPath, { replace: true });
      } finally {
        setIsInitializing(false);
      }
    },
    [applySchoolSettings, navigate],
  );

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      // Always clear client session state on sign-out.
    }
    writeSessionHint(false);
    writeBrandCache(null);
    setCachedBrand(null);
    clearLastRoutes();
    setAccessToken(null);
    setUser(null);
    setSessionError(null);
    navigate('/login', { replace: true });
  }, [navigate]);

  const updateUser = useCallback((next: UserProfile) => {
    setUser(next);
  }, []);

  const updateLocalSchoolSettings = useCallback(
    (next: SchoolSettingsDto) => {
      applySchoolSettings(next, user?.role);
    },
    [applySchoolSettings, user?.role],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        schoolSettings,
        cachedBrand,
        isAuthenticated: Boolean(user),
        isInitializing,
        sessionError,
        retrySessionRestore: restoreSession,
        login,
        logout,
        updateUser,
        updateLocalSchoolSettings,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
