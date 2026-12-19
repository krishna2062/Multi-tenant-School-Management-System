import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, BellOff, CheckCheck, RefreshCw, X } from 'lucide-react';
import type { NoticeDto } from '../../types/domain';
import { noticesService } from '../../services/noticesService';
import { formatDateByMode } from '../../lib/formatters';
import { useAuth } from '../../features/auth/AuthContext';

export function NotificationPanel() {
  const { schoolSettings, user } = useAuth();
  const [open, setOpen] = useState(false);
  const [notices, setNotices] = useState<NoticeDto[]>([]);
  const [selectedNotice, setSelectedNotice] = useState<NoticeDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [alertStatusMessage, setAlertStatusMessage] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<string>(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return window.Notification.permission;
    }
    return 'unsupported';
  });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastUnreadCountRef = useRef<number>(0);

  const unreadCount = useMemo(
    () => notices.filter((n) => n.isRead === false).length,
    [notices],
  );

  const fetchNotices = useCallback(async (showSpinner = true) => {
    if (!user) return;
    if (showSpinner) setLoading(true);
    setError(null);
    try {
      const data = await noticesService.listNotices();
      setNotices(data);

      const newUnread = data.filter((n) => n.isRead === false).length;
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted' &&
        newUnread > lastUnreadCountRef.current &&
        lastUnreadCountRef.current > 0
      ) {
        const latest = data.find((n) => n.isRead === false);
        if (latest) {
          try {
            new window.Notification(latest.title, {
              body: latest.body.slice(0, 120),
            });
          } catch {
            // Browser may block notifications in iframe contexts
          }
        }
      }
      lastUnreadCountRef.current = newUnread;
    } catch (err) {
      const msg =
        (err as { message?: string })?.message ||
        'Could not load notices right now.';
      setError(msg);
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    void fetchNotices(false);
    const interval = window.setInterval(() => {
      void fetchNotices(false);
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [user, fetchNotices]);

  useEffect(() => {
    if (!open) return;
    void fetchNotices(notices.length === 0);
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

  const handleEnableAlerts = async () => {
    setAlertStatusMessage(null);
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationPermission('unsupported');
      setAlertStatusMessage('Desktop alerts are not supported in this browser.');
      return;
    }
    try {
      const permission = await window.Notification.requestPermission();
      setNotificationPermission(permission);
      if (permission === 'granted') {
        setAlertStatusMessage('Desktop notice alerts enabled.');
      } else if (permission === 'denied') {
        setAlertStatusMessage('Alerts blocked in browser settings.');
      }
    } catch {
      setAlertStatusMessage('Enable alerts in your browser settings to receive popups.');
    }
  };

  const handleOpenNotice = async (notice: NoticeDto) => {
    setSelectedNotice(notice);
    setOpen(false);
    if (notice.isRead === false) {
      setNotices((prev) =>
        prev.map((item) => (item.id === notice.id ? { ...item, isRead: true } : item)),
      );
      lastUnreadCountRef.current = Math.max(0, lastUnreadCountRef.current - 1);
      try {
        await noticesService.markAsRead(notice.id);
      } catch {
        // Keep optimistic state unless reload
      }
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await noticesService.markAllAsRead();
      setNotices((prev) => prev.map((item) => ({ ...item, isRead: true })));
      lastUnreadCountRef.current = 0;
    } catch (err) {
      setError((err as { message?: string })?.message || 'Unable to mark notices as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const alertsGranted = notificationPermission === 'granted';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={unreadCount > 0 ? `Notices (${unreadCount} unread)` : 'Notices and alerts'}
        aria-expanded={open}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="absolute right-0 z-40 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl sm:w-96"
          role="dialog"
          aria-label="School Notices"
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div>
              <span className="text-sm font-semibold text-slate-900">Notices</span>
              {unreadCount > 0 && (
                <span className="ml-2 text-[11px] font-medium text-blue-600 tabular-nums">
                  {unreadCount} unread
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={markingAll}
                  onClick={() => void handleMarkAllRead()}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <CheckCheck className="h-3 w-3" />
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleEnableAlerts()}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-[#3b82f6] px-2 py-1 text-[11px] font-medium text-white transition-colors hover:bg-[#2563eb]"
                title="Browser desktop notifications"
              >
                {alertsGranted ? (
                  <>
                    <Bell className="h-3 w-3" />
                    Alerts On
                  </>
                ) : (
                  <>
                    <BellOff className="h-3 w-3" />
                    Alerts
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

          {alertStatusMessage && (
            <div className="border-b border-slate-100 bg-blue-50/70 px-4 py-1.5 text-[11px] text-blue-700">
              {alertStatusMessage}
            </div>
          )}

          <div className="max-h-80 overflow-y-auto p-2">
            {loading ? (
              <div className="space-y-2 p-2">
                <div className="h-12 rounded-lg bg-slate-100" />
                <div className="h-12 rounded-lg bg-slate-100" />
              </div>
            ) : error ? (
              <div className="m-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-center">
                <p className="text-xs text-slate-600">{error}</p>
                <button
                  type="button"
                  onClick={() => void fetchNotices(true)}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#3b82f6] hover:underline"
                >
                  <RefreshCw className="h-3 w-3" />
                  Try again
                </button>
              </div>
            ) : notices.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-xs font-medium text-slate-700">No notices yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  New notices from the school will appear here.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {notices.map((n) => {
                  const isUnread = n.isRead === false;
                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => void handleOpenNotice(n)}
                        className={`w-full rounded-lg px-2.5 py-2.5 text-left transition-colors hover:bg-slate-50 ${
                          isUnread ? 'bg-blue-50/50' : ''
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <span
                            className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                              isUnread ? 'bg-blue-600' : 'bg-transparent'
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-xs ${
                                isUnread
                                  ? 'font-semibold text-slate-900'
                                  : 'font-medium text-slate-700'
                              }`}
                            >
                              {n.title}
                            </p>
                            <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{n.body}</p>
                            <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
                              {n.audienceRole} ·{' '}
                              {formatDateByMode(n.publishedAt, schoolSettings.dateCalendarMode)}
                            </p>
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}

      {selectedNotice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Notice detail"
          onClick={() => setSelectedNotice(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {selectedNotice.title}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Audience: {selectedNotice.audienceRole} · Posted by{' '}
                  {selectedNotice.publishedByName} ·{' '}
                  {formatDateByMode(
                    selectedNotice.publishedAt,
                    schoolSettings.dateCalendarMode,
                    true,
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNotice(null)}
                aria-label="Close notice detail"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 max-h-[60vh] overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
              {selectedNotice.body}
            </div>
            <div className="mt-5 flex justify-end border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setSelectedNotice(null)}
                className="rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#082f44]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
