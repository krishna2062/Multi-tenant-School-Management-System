import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, LogOut, UserCircle } from 'lucide-react';
import type { UserProfile } from '../../types/auth';
import { ROLE_PORTALS } from '../../lib/rbac';

interface ProfileDropdownProps {
  user: UserProfile;
  onLogout: () => void;
}

export function ProfileDropdown({
  user,
  onLogout,
}: ProfileDropdownProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const portal = ROLE_PORTALS[user.role];

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const profileRoute =
    user.role === 'admin' ? '/admin/settings' : `/${user.role}/profile`;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left transition-colors hover:bg-slate-50"
      >
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#0a3b54] text-xs font-semibold text-white">
          {user.fullName
            .split(' ')
            .map((part) => part[0])
            .slice(0, 2)
            .join('')
            .toUpperCase()}
        </div>
        <div className="hidden min-w-0 sm:block">
          <p className="max-w-[130px] truncate text-xs font-semibold text-slate-900">
            {user.fullName}
          </p>
          <p className="text-[11px] text-slate-500">
            {portal.label}
          </p>
        </div>
        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="truncate text-xs font-semibold text-slate-900">{user.fullName}</p>
            <p className="truncate text-xs text-slate-500">
              {user.username} · {portal.label}
            </p>
          </div>
          <div className="p-1.5">
            <Link
              to={profileRoute}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
            >
              <UserCircle className="h-4 w-4 text-slate-500" />
              Profile & Account
            </Link>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onLogout();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-red-700 transition-colors hover:bg-red-50"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
