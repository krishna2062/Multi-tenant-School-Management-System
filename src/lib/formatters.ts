import { formatBsDate } from './nepaliDate';

export function formatCurrency(amount: number | null | undefined, currencyCode = 'NPR'): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '—';
  }
  return `${currencyCode} ${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCount(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return value.toLocaleString('en-US');
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return `${value.toFixed(1)}%`;
}

export function formatDateShort(
  isoDate: string | null | undefined,
  calendarMode?: 'AD' | 'BS',
): string {
  if (!isoDate) return '—';
  if (calendarMode === 'BS') {
    return formatBsDate(isoDate, 'short');
  }
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}

export function formatDateByMode(
  isoDate: string | null | undefined,
  calendarMode: 'AD' | 'BS' = 'AD',
  includeDual = false,
): string {
  if (!isoDate) return '—';
  if (calendarMode === 'BS') {
    const bs = formatBsDate(isoDate, 'short');
    if (includeDual) {
      return `${bs} (${formatDateShort(isoDate, 'AD')})`;
    }
    return bs;
  }
  return formatDateShort(isoDate, 'AD');
}
