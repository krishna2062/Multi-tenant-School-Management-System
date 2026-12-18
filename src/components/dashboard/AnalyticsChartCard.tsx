import type { ReactNode } from 'react';
import { BarChart3 } from 'lucide-react';
import { EmptyState } from '../common/StateViews';

interface AnalyticsChartCardProps {
  title: string;
  subtitle?: string;
  hasData: boolean;
  emptyDescription: string;
  children: ReactNode;
  action?: ReactNode;
}

export function AnalyticsChartCard({
  title,
  subtitle,
  hasData,
  emptyDescription,
  children,
  action,
}: AnalyticsChartCardProps) {
  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          {subtitle && (
            <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>

      {hasData ? (
        <div className="h-64 w-full">{children}</div>
      ) : (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="No analytics records yet"
          description={emptyDescription}
        />
      )}
    </div>
  );
}
