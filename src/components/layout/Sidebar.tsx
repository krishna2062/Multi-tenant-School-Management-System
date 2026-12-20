import { Link, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  Archive,
  ArrowUpRight,
  Award,
  Banknote,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  CalendarClock,
  CalendarOff,
  ClipboardCheck,
  CreditCard,
  FileBadge,
  FileSpreadsheet,
  FolderKanban,
  FolderOpen,
  GraduationCap,
  History,
  KeyRound,
  Layers,
  LayoutDashboard,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Percent,
  Receipt,
  Settings,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  UserCheck,
  UserCircle,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { ComponentType } from 'react';
import type { RoleCode, SchoolSettingsDto } from '../../types/auth';
import { ROLE_NAVIGATION, ROLE_PORTALS } from '../../lib/rbac';

const ICON_MAP: Record<string, ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  GraduationCap,
  Archive,
  ArrowUpRight,
  History,
  FileBadge,
  FolderKanban,
  Users,
  UserCheck,
  Briefcase,
  BookOpen,
  ClipboardCheck,
  CalendarClock,
  FileSpreadsheet,
  NotebookPen,
  Wallet,
  Bell,
  BarChart3,
  ShieldCheck,
  Settings,
  TrendingUp,
  CalendarOff,
  UserCircle,
  Award,
  Building2,
  FolderOpen,
  Banknote,
  Layers,
  CreditCard,
  Receipt,
  AlertCircle,
  Percent,
  TrendingDown,
  KeyRound,
};

interface SidebarProps {
  role: RoleCode;
  schoolSettings: SchoolSettingsDto;
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
}

export function Sidebar({
  role,
  schoolSettings,
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
}: SidebarProps) {
  const location = useLocation();
  const groups = ROLE_NAVIGATION[role];
  const portal = ROLE_PORTALS[role];

  const renderNavContent = (isMobileDrawer: boolean) => (
    <div className="flex h-full flex-col bg-[#0a3b54] text-white">
      <div className="flex h-16 items-center justify-between gap-2 border-b border-white/10 px-4">
        <Link
          to={portal.homePath}
          onClick={onCloseMobile}
          className="flex min-w-0 items-center gap-2.5"
        >
          {role !== 'superadmin' && schoolSettings.logoUrl ? (
            <img
              src={schoolSettings.logoUrl}
              alt={schoolSettings.schoolName}
              className="h-9 w-9 shrink-0 rounded-lg border border-white/20 bg-white object-contain p-0.5"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#3b82f6] text-xs font-bold text-white">
              {role === 'superadmin'
                ? 'SA'
                : (schoolSettings.schoolName || 'SC')
                    .split(/\s+/)
                    .map((w) => w[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase()}
            </div>
          )}
          {(!collapsed || isMobileDrawer) && (
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold tracking-tight text-white">
                {role === 'superadmin' ? 'Platform Admin' : schoolSettings.schoolName}
              </p>
              <p className="truncate text-[11px] text-slate-300">{portal.portalName}</p>
            </div>
          )}
        </Link>

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white lg:inline-flex"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      <nav
        aria-label={`${portal.label} navigation`}
        className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
      >
        {groups.map((group) => (
          <div key={group.groupLabel}>
            {(!collapsed || isMobileDrawer) && (
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold text-slate-400">
                {group.groupLabel}
              </p>
            )}
            <ul className="space-y-1">
              {group.items.map((item) => {
                const IconComponent = ICON_MAP[item.icon] ?? LayoutDashboard;
                const isActive = location.pathname === item.path;
                return (
                  <li key={item.id}>
                    <Link
                      to={item.path}
                      onClick={onCloseMobile}
                      title={collapsed && !isMobileDrawer ? item.label : undefined}
                      className={`flex items-center gap-3 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-[#3b82f6] text-white'
                          : 'text-slate-200 hover:bg-[#0f4b6b] hover:text-white'
                      }`}
                    >
                      <IconComponent className="h-4 w-4 shrink-0" />
                      {(!collapsed || isMobileDrawer) && (
                        <span className="truncate">{item.label}</span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {(!collapsed || isMobileDrawer) && (
        <div className="border-t border-white/10 px-4 py-3 text-[11px] text-slate-300">
          <p className="truncate font-medium text-white">
            {role === 'superadmin' ? 'Platform Administration' : schoolSettings.schoolName}
          </p>
          <p className="mt-0.5 truncate text-slate-400">
            {role === 'superadmin'
              ? 'All Registered Schools'
              : `Session: ${schoolSettings.activeSessionName}`}
          </p>
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside
        className={`hidden shrink-0 transition-[width] duration-200 lg:block ${
          collapsed ? 'w-[72px]' : 'w-[260px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderNavContent(false)}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw]">
            {renderNavContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
