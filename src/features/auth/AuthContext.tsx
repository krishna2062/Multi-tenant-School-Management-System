import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router-dom';
import {
  registerUnauthorizedHandler,
  setAccessToken,
} from '../../lib/axiosClient';
import { ROLE_PORTALS } from '../../lib/rbac';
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
  login: (payload: LoginRequestDto) => Promise<void>;
  logout: () => Promise<void>;
  updateUser: (next: UserProfile) => void;
  updateLocalSchoolSettings: (next: SchoolSettingsDto) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const SESSION_HINT_KEY = 'dad_has_session';

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettingsDto>(
    DEFAULT_SCHOOL_SETTINGS,
  );
  const [isInitializing, setIsInitializing] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SESSION_HINT_KEY) === '1';
    } catch {
      return false;
    }
  });

  const handleForceLogout = useCallback(() => {
    try {
      window.localStorage.removeItem(SESSION_HINT_KEY);
    } catch {
      // Ignore storage failures
    }
    setAccessToken(null);
    setUser(null);
    navigate('/login', { replace: true });
  }, [navigate]);

  useEffect(() => {
    registerUnauthorizedHandler(handleForceLogout);
  }, [handleForceLogout]);

  useEffect(() => {
    let hasHint = false;
    try {
      hasHint = window.localStorage.getItem(SESSION_HINT_KEY) === '1';
    } catch {
      hasHint = false;
    }
    if (!hasHint) {
      setIsInitializing(false);
      return;
    }

    let active = true;
    authService
      .refresh()
      .then((res) => {
        if (!active) return;
        setAccessToken(res.accessToken);
        setUser(res.user);
      })
      .catch(() => {
        try {
          window.localStorage.removeItem(SESSION_HINT_KEY);
        } catch {
          // Ignore storage failures
        }
        if (active) {
          setAccessToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (active) setIsInitializing(false);
      });

    return () => {
      active = false;
    };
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
    async (payload: LoginRequestDto) => {
      setIsInitializing(true);
      try {
        const res = await authService.login(payload);
        try {
          window.localStorage.setItem(SESSION_HINT_KEY, '1');
        } catch {
          // Ignore storage failures
        }
        setAccessToken(res.accessToken);
        setUser(res.user);
        navigate(ROLE_PORTALS[res.user.role].homePath, { replace: true });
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
    try {
      window.localStorage.removeItem(SESSION_HINT_KEY);
    } catch {
      // Ignore storage failures
    }
    setAccessToken(null);
    setUser(null);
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
