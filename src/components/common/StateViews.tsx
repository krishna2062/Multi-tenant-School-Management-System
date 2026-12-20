import type { ReactNode } from 'react';
import { AlertTriangle, Database, RefreshCw } from 'lucide-react';

import { BrandLogoMark } from './BrandSplashScreen';

export function LoadingState({
  rows = 4,
  label = 'Loading records...',
}: {
  rows?: number;
  label?: string;
}) {
  return (
    <div
      className="rounded-xl border border-slate-200 bg-white p-6"
      role="status"
      aria-live="polite"
    >
      <div className="mb-4 flex items-center gap-2.5">
        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0a3b54]">
          <BrandLogoMark size={18} className="dad-splash-breathe" />
        </div>
        <p className="text-xs font-medium text-slate-600">{label}</p>
      </div>
      <div className="space-y-3 animate-pulse motion-reduce:animate-none">
        {Array.from({ length: rows }).map((_, idx) => (
          <div
            key={idx}
            className="h-9 w-full rounded-lg bg-slate-100"
          />
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
      {icon && (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
          {icon}
        </div>
      )}
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-slate-600">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'Unable to load data',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      className="rounded-xl border border-red-200 bg-red-50/70 p-6 text-red-900"
      role="alert"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
        <div className="flex-1">
          <h3 className="text-sm font-semibold">{title}</h3>
          <p className="mt-1 text-sm text-red-800">{message}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 inline-flex items-center gap-2 rounded-lg border border-red-300 bg-white px-3.5 py-1.5 text-xs font-medium text-red-800 transition-colors hover:bg-red-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Request
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function PendingBackendBanner({
  moduleLabel,
  onRetry,
}: {
  moduleLabel: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 sm:flex-row sm:items-center">
      <div className="flex items-start gap-3 sm:items-center">
        <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#0a3b54] sm:mt-0" />
        <p className="text-xs leading-relaxed text-slate-700">
          <span className="font-semibold text-slate-900">{moduleLabel}:</span>{' '}
          Stage C UI preview active. Live records and persistence connect once the ASP.NET Core 8 API and PostgreSQL migrations are approved in Stages E–F.
        </p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Check API
        </button>
      )}
    </div>
  );
}
