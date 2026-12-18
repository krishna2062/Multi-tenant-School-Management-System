import { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, RefreshCw, X } from 'lucide-react';
import type { NoticeDto } from '../../types/domain';
import { noticesService } from '../../services/noticesService';
import { formatDateShort } from '../../lib/formatters';

export function NotificationPanel() {
  const [open, setOpen] = useState(false);
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [notices, setNotices] = useState<NoticeDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const fetchNotices = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await noticesService.listNotices();
      setNotices(data);
    } catch (err) {
      const msg =
        (err as { message?: string })?.message ||
        'Could not load notices. Backend API connection pending.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void fetchNotices();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Notices and alerts"
        aria-expanded={open}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50"
      >
        <Bell className="h-4 w-4" />
      </button>

      {open && (
        <div
          className="absolute right-0 z-40 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
          role="dialog"
          aria-label="School Notices"
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <span className="text-sm font-semibold text-slate-900">Notices</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAlertsEnabled((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md bg-[#3b82f6] px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-[#2563eb] whitespace-nowrap"
              >
                {alertsEnabled ? (
                  <>
                    <Bell className="h-3 w-3" />
                    Alerts On
                  </>
                ) : (
                  <>
                    <BellOff className="h-3 w-3" />
                    Turn On Alerts
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notices panel"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto p-3">
            {loading ? (
              <div className="space-y-2 py-2">
                <div className="h-10 rounded-lg bg-slate-100" />
                <div className="h-10 rounded-lg bg-slate-100" />
              </div>
            ) : error ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center">
                <p className="text-xs text-slate-600">{error}</p>
                <button
                  type="button"
                  onClick={() => void fetchNotices()}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#3b82f6] hover:underline"
                >
                  <RefreshCw className="h-3 w-3" />
                  Try again
                </button>
              </div>
            ) : notices.length === 0 ? (
              <div className="py-6 text-center">
                <p className="text-xs font-medium text-slate-700">No notices yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  New notices from the school will appear here.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {notices.map((n) => (
                  <li key={n.id} className="py-2.5 first:pt-0 last:pb-0">
                    <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{n.body}</p>
                    <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
                      {n.audienceRole} · {formatDateShort(n.publishedAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
