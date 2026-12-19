import React, { useMemo } from 'react';
import { Clock, MapPin, User } from 'lucide-react';
import type { TimetableSlotDto } from '../../types/domain';

interface WeeklyTimetableTableProps {
  slots: TimetableSlotDto[];
  mode?: 'student' | 'teacher' | 'admin';
  emptyMessage?: string;
}

const DEFAULT_DAYS = [
  { dayOfWeek: 0, label: 'Sunday' },
  { dayOfWeek: 1, label: 'Monday' },
  { dayOfWeek: 2, label: 'Tuesday' },
  { dayOfWeek: 3, label: 'Wednesday' },
  { dayOfWeek: 4, label: 'Thursday' },
  { dayOfWeek: 5, label: 'Friday' },
];

function formatDuration(start: string, end: string, durationMinutes?: number): string {
  let mins = durationMinutes ?? 0;
  if (!mins) {
    const [sh, sm] = start.split(':').map(Number);
    const [eh, em] = end.split(':').map(Number);
    if (!Number.isNaN(sh) && !Number.isNaN(sm) && !Number.isNaN(eh) && !Number.isNaN(em)) {
      mins = eh * 60 + em - (sh * 60 + sm);
    }
  }
  if (mins <= 0) return '';
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (rem === 0) return `${hrs} hr${hrs > 1 ? 's' : ''}`;
  return `${hrs}h ${rem}m`;
}

export const WeeklyTimetableTable: React.FC<WeeklyTimetableTableProps> = ({
  slots,
  mode = 'student',
  emptyMessage = 'No class routine periods scheduled yet.',
}) => {
  const days = useMemo(() => {
    const hasSaturday = slots.some((s) => s.dayOfWeek === 6);
    if (hasSaturday) return [...DEFAULT_DAYS, { dayOfWeek: 6, label: 'Saturday' }];
    return DEFAULT_DAYS;
  }, [slots]);

  const timeRanges = useMemo(() => {
    const map = new Map<string, { start: string; end: string; duration: string }>();
    for (const s of slots) {
      const key = `${s.startTime}-${s.endTime}`;
      if (!map.has(key)) {
        map.set(key, {
          start: s.startTime,
          end: s.endTime,
          duration: formatDuration(s.startTime, s.endTime, s.durationMinutes),
        });
      }
    }
    return Array.from(map.entries())
      .map(([key, val]) => ({ key, ...val }))
      .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  }, [slots]);

  const grid = useMemo(() => {
    const m = new Map<string, TimetableSlotDto[]>();
    for (const s of slots) {
      const key = `${s.startTime}-${s.endTime}__${s.dayOfWeek}`;
      const list = m.get(key) ?? [];
      list.push(s);
      m.set(key, list);
    }
    return m;
  }, [slots]);

  if (slots.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center text-sm text-slate-500">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="min-w-[820px] w-full border-collapse text-left">
        <thead>
          <tr className="bg-slate-900 text-xs font-semibold uppercase tracking-wide text-white">
            <th className="w-36 border-r border-slate-700 px-3 py-3">Time Slot</th>
            {days.map((d) => (
              <th key={d.dayOfWeek} className="border-r border-slate-700 px-3 py-3 last:border-r-0">
                {d.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 text-xs">
          {timeRanges.map((tr) => (
            <tr key={tr.key} className="align-top hover:bg-slate-50/60">
              <td className="border-r border-slate-200 bg-slate-50 px-3 py-3 font-medium text-slate-800">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <Clock className="h-3.5 w-3.5 text-emerald-600" />
                  <span>
                    {tr.start} - {tr.end}
                  </span>
                </div>
                {tr.duration && (
                  <span className="mt-1 inline-block rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                    {tr.duration}
                  </span>
                )}
              </td>
              {days.map((d) => {
                const cellSlots = grid.get(`${tr.key}__${d.dayOfWeek}`) ?? [];
                return (
                  <td
                    key={d.dayOfWeek}
                    className="border-r border-slate-200 px-2.5 py-2.5 last:border-r-0"
                  >
                    {cellSlots.length === 0 ? (
                      <div className="py-2 text-center text-[11px] text-slate-300">—</div>
                    ) : (
                      <div className="space-y-2">
                        {cellSlots.map((slot) => (
                          <div
                            key={slot.id}
                            className="rounded-lg border border-emerald-200/80 bg-emerald-50/50 p-2"
                          >
                            <div className="font-semibold text-slate-900">{slot.subjectName}</div>
                            <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-700">
                              <User className="h-3 w-3 text-slate-400" />
                              <span className="truncate">
                                {mode === 'teacher'
                                  ? `${slot.className} (${slot.sectionName})`
                                  : mode === 'admin'
                                    ? `${slot.className} (${slot.sectionName}) · ${slot.teacherName}`
                                    : slot.teacherName}
                              </span>
                            </div>
                            {slot.roomNo && (
                              <div className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-500">
                                <MapPin className="h-2.5 w-2.5" />
                                <span>Room {slot.roomNo}</span>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
