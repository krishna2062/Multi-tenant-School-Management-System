import { Menu } from 'lucide-react';
import type { RoleCode, SchoolSettingsDto, UserProfile } from '../../types/auth';
import { Breadcrumbs } from './Breadcrumbs';
import { NotificationPanel } from './NotificationPanel';
import { ProfileDropdown } from './ProfileDropdown';

interface HeaderProps {
  user: UserProfile;
  role: RoleCode;
  schoolSettings: SchoolSettingsDto;
  onOpenMobileMenu: () => void;
  onLogout: () => void;
}

export function Header({
  user,
  role,
  schoolSettings,
  onOpenMobileMenu,
  onLogout,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        {role !== 'superadmin' && schoolSettings.logoUrl && (
          <img
            src={schoolSettings.logoUrl}
            alt={schoolSettings.schoolName}
            className="h-8 w-8 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-0.5 lg:hidden"
          />
        )}

        <div className="min-w-0">
          <Breadcrumbs role={role} />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <span className="hidden text-xs text-slate-500 md:inline whitespace-nowrap">
          {schoolSettings.activeSessionName}
        </span>
        <NotificationPanel />
        <ProfileDropdown
          user={user}
          schoolSettings={schoolSettings}
          onLogout={onLogout}
        />
      </div>
    </header>
  );
}
