import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { ROLE_PORTALS } from '../../lib/rbac';
import { saveLastRoute, savePendingReturnPath } from '../../lib/routeMemory';
import { setAccessToken } from '../../lib/axiosClient';
import { authService } from '../../services/authService';
import type { RoleCode } from '../../types/auth';
import { BrandLogoMark, BrandSplashScreen } from '../../components/common/BrandSplashScreen';
import { useAuth } from './AuthContext';

function ForcedPasswordChangeGate() {
  const { user, schoolSettings, updateUser, logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!user) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!currentPassword) {
      setError('Please enter your temporary/current password.');
      return;
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('New password must be different from your current password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await authService.changePassword({ currentPassword, newPassword });
      if (res && res.accessToken && res.user) {
        setAccessToken(res.accessToken);
        updateUser(res.user);
      } else {
        updateUser({ ...user, mustChangePassword: false });
      }
    } catch (err) {
      setError(
        (err as { message?: string })?.message ||
          'Unable to update password. Please verify your current password.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f1f5f9] p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#0a3b54] text-white">
            <KeyRound className="h-5 w-5" />
          </div>
          <h1 className="text-lg font-semibold text-slate-900">Change Your Password</h1>
          <p className="mt-1 text-xs text-slate-600">
            For security on {schoolSettings.schoolName || 'your school portal'}, you must set a
            new password for <span className="font-semibold">@{user.username}</span> before
            continuing.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label
              htmlFor="forced-current-pw"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Temporary / Current Password
            </label>
            <div className="relative">
              <input
                id="forced-current-pw"
                type={showCurrent ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pr-9 text-sm text-slate-900 focus:border-[#3b82f6] focus:outline-none focus:ring-2 focus:ring-[#3b82f6]/20"
                required
              />
              <button
                type="button"
                onClick={() => setShowCurrent((v) => !v)}
                aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="forced-new-pw"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              New Password
            </label>
            <div className="relative">
              <input
                id="forced-new-pw"
                type={showNew ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="At least 8 characters"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pr-9 text-sm text-slate-900 focus:border-[#3b82f6] focus:outline-none focus:ring-2 focus:ring-[#3b82f6]/20"
                required
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                aria-label={showNew ? 'Hide new password' : 'Show new password'}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="forced-confirm-pw"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Confirm New Password
            </label>
            <input
              id="forced-confirm-pw"
              type={showNew ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#3b82f6] focus:outline-none focus:ring-2 focus:ring-[#3b82f6]/20"
              required
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0a3b54] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#082f44] disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" />
            {submitting ? 'Updating Password...' : 'Set New Password & Continue'}
          </button>
        </form>

        <div className="mt-5 border-t border-slate-100 pt-4 text-center">
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out instead
          </button>
        </div>
      </div>
    </main>
  );
}

export function ProtectedRoute({ allowedRoles }: { allowedRoles: RoleCode[] }) {
  const { user, schoolSettings, cachedBrand, isAuthenticated, isInitializing, sessionError, retrySessionRestore } = useAuth();
  const location = useLocation();
  const fullPath = `${location.pathname}${location.search}${location.hash}`;

  useEffect(() => {
    if (isAuthenticated && user && allowedRoles.includes(user.role)) {
      saveLastRoute(user.role, fullPath);
    }
  }, [isAuthenticated, user, allowedRoles, fullPath]);

  useEffect(() => {
    if (!isInitializing && !sessionError && (!isAuthenticated || !user)) {
      savePendingReturnPath(fullPath);
    }
  }, [isInitializing, sessionError, isAuthenticated, user, fullPath]);

  if (isInitializing && !user) {
    return (
      <BrandSplashScreen
        schoolName={cachedBrand?.schoolName || (schoolSettings.id !== 'default-school-settings' ? schoolSettings.schoolName : undefined)}
        portalTitle={cachedBrand?.portalTitle || (schoolSettings.id !== 'default-school-settings' ? schoolSettings.portalTitle : undefined)}
        logoUrl={cachedBrand?.logoUrl ?? schoolSettings.logoUrl}
      />
    );
  }

  if (sessionError && !user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f1f5f9] p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl sm:p-8">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#0a3b54]">
            <BrandLogoMark size={38} />
          </div>
          <h1 className="text-base font-semibold text-slate-900">Connection Interrupted</h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">{sessionError}</p>
          <p className="mt-2 text-[11px] text-slate-500">
            Your current page is saved. Retry to continue right where you left off.
          </p>
          <div className="mt-5 flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => void retrySessionRestore()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#082f44]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Session
            </button>
            <NavigateToLoginLink fullPath={fullPath} />
          </div>
        </div>
      </main>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace state={{ from: fullPath }} />;
  }

  if (user.mustChangePassword) {
    return <ForcedPasswordChangeGate />;
  }

  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={ROLE_PORTALS[user.role].homePath} replace />;
  }

  return <Outlet />;
}

function NavigateToLoginLink({ fullPath }: { fullPath: string }) {
  const [goLogin, setGoLogin] = useState(false);
  if (goLogin) {
    return <Navigate to="/login" replace state={{ from: fullPath }} />;
  }
  return (
    <button
      type="button"
      onClick={() => {
        savePendingReturnPath(fullPath);
        setGoLogin(true);
      }}
      className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
    >
      Go to Login
    </button>
  );
}
