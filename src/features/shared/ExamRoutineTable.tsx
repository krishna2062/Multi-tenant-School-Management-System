import React, { useMemo, useState } from 'react';
import { CalendarDays, Clock, Printer } from 'lucide-react';
import type { ExamRoutineDto } from '../../types/domain';
import { EmptyState } from '../../components/common/StateViews';

interface ExamRoutineTableProps {
  routines: ExamRoutineDto[];
  title?: string;
  showClassColumn?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
}

export const ExamRoutineTable: React.FC<ExamRoutineTableProps> = ({
  routines,
  title = 'Exam Routine / Timetable',
  showClassColumn = true,
  emptyTitle = 'No exam routine published yet',
  emptyDescription = 'Once the Exam Section schedules dates and rooms, your exam timetable will appear here.',
}) => {
  const [selectedExam, setSelectedExam] = useState<string>('all');

  const exams = useMemo(() => {
    const map = new Map<string, string>();
    routines.forEach((r) => map.set(r.examinationId, r.examinationName));
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [routines]);

  const filtered = useMemo(() => {
    const list =
      selectedExam === 'all'
        ? routines
        : routines.filter((r) => r.examinationId === selectedExam);
    return [...list].sort((a, b) => {
      const dateCmp = a.examDate.localeCompare(b.examDate);
      if (dateCmp !== 0) return dateCmp;
      return a.startTime.localeCompare(b.startTime);
    });
  }, [routines, selectedExam]);

  if (routines.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <EmptyState
          icon={<CalendarDays className="h-6 w-6" />}
          title={emptyTitle}
          description={emptyDescription}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm print:border-0 print:p-0 print:shadow-none">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500">
            Showing {filtered.length} scheduled exam paper{filtered.length === 1 ? '' : 's'}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {exams.length > 1 && (
            <select
              value={selectedExam}
              onChange={(e) => setSelectedExam(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value="all">All Examinations</option>
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Routine
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full min-w-[680px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              <th className="px-3 py-2.5">Date</th>
              <th className="px-3 py-2.5">Time</th>
              <th className="px-3 py-2.5">Examination</th>
              {showClassColumn && <th className="px-3 py-2.5">Class</th>}
              <th className="px-3 py-2.5">Subject</th>
              <th className="px-3 py-2.5">Room</th>
              <th className="px-3 py-2.5 text-center">FM / PM</th>
              <th className="px-3 py-2.5">Instructions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50/70">
                <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-slate-900">
                  {r.examDate}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3 text-slate-400" />
                    {r.startTime} – {r.endTime}
                  </span>
                </td>
                <td className="px-3 py-2.5 font-medium text-slate-700">{r.examinationName}</td>
                {showClassColumn && (
                  <td className="whitespace-nowrap px-3 py-2.5 font-medium text-slate-700">
                    {r.className}
                  </td>
                )}
                <td className="px-3 py-2.5">
                  <div className="font-semibold text-slate-900">{r.subjectName}</div>
                  <div className="font-mono text-[10px] text-slate-500">{r.subjectCode}</div>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                  {r.roomNo || 'TBA'}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-center font-medium text-slate-700">
                  {r.fullMarks} / {r.passMarks}
                </td>
                <td className="max-w-[200px] px-3 py-2.5 text-slate-600">
                  {r.instructions || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
