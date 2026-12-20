import { useState, type ReactNode } from 'react';
import type { RoleCode } from '../../types/auth';
import { useAuth } from '../../features/auth/AuthContext';
import { Header } from './Header';
import { Sidebar } from './Sidebar';

interface DashboardLayoutProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  expectedRole?: RoleCode;
}

export function DashboardLayout({
  title,
  subtitle,
  actions,
  children,
  expectedRole,
}: DashboardLayoutProps) {
  const { user, schoolSettings, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!user) return null;

  const activeRole = expectedRole ?? user.role;

  return (
    <div className="dad-fade-in flex min-h-screen bg-[#f1f5f9]">
      <Sidebar
        role={activeRole}
        schoolSettings={schoolSettings}
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onToggleCollapse={() => setCollapsed((v) => !v)}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          user={user}
          role={activeRole}
          schoolSettings={schoolSettings}
          onOpenMobileMenu={() => setMobileOpen(true)}
          onLogout={() => void logout()}
        />

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl space-y-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
                  {title}
                </h1>
                {subtitle && (
                  <p className="mt-1 text-sm text-slate-600">{subtitle}</p>
                )}
              </div>
              {actions && (
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {actions}
                </div>
              )}
            </div>

            {children}
          </div>
        </main>

        <footer className="border-t border-slate-200 bg-white px-4 py-3 text-xs text-slate-500 sm:px-6">
          <div className="mx-auto flex max-w-7xl flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <span>
              {schoolSettings.schoolName} · {schoolSettings.portalTitle}
            </span>
            <span>Role-Isolated Academic & Administration Platform</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
