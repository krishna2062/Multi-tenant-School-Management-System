import { Navigate, Outlet } from 'react-router-dom';
import { ROLE_PORTALS } from '../../lib/rbac';
import type { RoleCode } from '../../types/auth';
import { useAuth } from './AuthContext';

export function ProtectedRoute({ allowedRoles }: { allowedRoles: RoleCode[] }) {
  const { user, isAuthenticated, isInitializing } = useAuth();

  if (isInitializing && !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f1f5f9] text-sm font-medium text-slate-600">
        Restoring session...
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={ROLE_PORTALS[user.role].homePath} replace />;
  }

  return <Outlet />;
}
