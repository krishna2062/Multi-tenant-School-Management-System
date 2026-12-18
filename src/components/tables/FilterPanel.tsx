import type { SelectOption } from '../../types/common';

export interface FilterConfig {
  id: string;
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
}

export function FilterPanel({
  filters,
  onReset,
}: {
  filters: FilterConfig[];
  onReset?: () => void;
}) {
  const hasActive = filters.some((f) => f.value !== '');

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {filters.map((filter) => (
        <select
          key={filter.id}
          aria-label={filter.label}
          value={filter.value}
          onChange={(e) => filter.onChange(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#3b82f6] focus:outline-none focus:ring-2 focus:ring-blue-100"
        >
          <option value="">{filter.label}: All</option>
          {filter.options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      ))}
      {hasActive && onReset && (
        <button
          type="button"
          onClick={onReset}
          className="rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap shrink-0"
        >
          Reset Filters
        </button>
      )}
    </div>
  );
}
