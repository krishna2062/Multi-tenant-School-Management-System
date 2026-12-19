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

interface AuthContextValue {
  user: UserProfile | null;
  schoolSettings: SchoolSettingsDto;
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

function isProtectedPath(pathname: string): boolean {
  return pathname !== '/login';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettingsDto>(
    DEFAULT_SCHOOL_SETTINGS,
  );
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(() => {
    const initialPath = typeof window !== 'undefined' ? window.location.pathname : '/login';
    return readSessionHint() || isProtectedPath(initialPath);
  });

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
    setIsInitializing(true);
    setSessionError(null);
    try {
      const res = await authService.refresh();
      writeSessionHint(true);
      setAccessToken(res.accessToken);
      setUser(res.user);
      setSessionError(null);
    } catch (err) {
      const status = (err as { status?: number })?.status ?? 0;
      if (status === 401 || status === 403) {
        writeSessionHint(false);
        setAccessToken(null);
        setUser(null);
        setSessionError(null);
      } else {
        // Keep session hint and current URL intact during transient server/network issues.
        setSessionError(
          (err as { message?: string })?.message ||
            'Unable to verify your session right now. Please retry.',
        );
      }
    } finally {
      setIsInitializing(false);
    }
  }, []);

  useEffect(() => {
    const shouldCheck = readSessionHint() || isProtectedPath(location.pathname);
    if (!shouldCheck) {
      setIsInitializing(false);
      return;
    }

    let active = true;
    authService
      .refresh()
      .then((res) => {
        if (!active) return;
        writeSessionHint(true);
        setAccessToken(res.accessToken);
        setUser(res.user);
        setSessionError(null);
      })
      .catch((err) => {
        if (!active) return;
        const status = (err as { status?: number })?.status ?? 0;
        if (status === 401 || status === 403) {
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
      })
      .finally(() => {
        if (active) setIsInitializing(false);
      });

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
        if (active) setSchoolSettings(settings);
      })
      .catch(() => {
        // Keep configurable SchoolSettings defaults if unavailable.
      });
    return () => {
      active = false;
    };
  }, [user?.id, user?.schoolId]);

  const login = useCallback(
    async (payload: LoginRequestDto, redirectTo?: string | null) => {
      setIsInitializing(true);
      setSessionError(null);
      try {
        const res = await authService.login(payload);
        writeSessionHint(true);
        setAccessToken(res.accessToken);
        setUser(res.user);
        const pendingPath = consumePendingReturnPath();
        const candidate = redirectTo ?? pendingPath;
        const nextPath = isSafeRoleRoute(candidate, res.user.role)
          ? candidate
          : ROLE_PORTALS[res.user.role].homePath;
        navigate(nextPath, { replace: true });
      } finally {
        setIsInitializing(false);
      }
    },
    [navigate],
  );

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      // Always clear client session state on sign-out.
    }
    writeSessionHint(false);
    clearLastRoutes();
    setAccessToken(null);
    setUser(null);
    setSessionError(null);
    navigate('/login', { replace: true });
  }, [navigate]);

  const updateUser = useCallback((next: UserProfile) => {
    setUser(next);
  }, []);

  const updateLocalSchoolSettings = useCallback((next: SchoolSettingsDto) => {
    setSchoolSettings(next);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        schoolSettings,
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
