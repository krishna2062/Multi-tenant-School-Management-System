import type { ReactNode } from 'react';

interface StatCardProps {
  label: string;
  value: string;
  helperText?: string;
  icon: ReactNode;
}

export function StatCard({ label, value, helperText, icon }: StatCardProps) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
          {value}
        </p>
        {helperText && (
          <p className="mt-1.5 text-xs text-slate-500">{helperText}</p>
        )}
      </div>
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0a3b54]/10 text-[#0a3b54]">
        {icon}
      </div>
    </div>
  );
}
