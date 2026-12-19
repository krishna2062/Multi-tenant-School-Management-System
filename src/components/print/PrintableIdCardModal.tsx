import { Printer, X } from 'lucide-react';
import { Avatar } from '../common/Avatar';
import { formatDateByMode } from '../../lib/formatters';
import type { SchoolSettingsDto } from '../../types/auth';
import type { StudentDto } from '../../types/domain';

interface PrintableIdCardModalProps {
  open: boolean;
  onClose: () => void;
  students: StudentDto[];
  school: SchoolSettingsDto;
  title?: string;
}

export function PrintableIdCardModal({
  open,
  onClose,
  students,
  school,
  title,
}: PrintableIdCardModalProps) {
  if (!open || students.length === 0) return null;

  const isBulk = students.length > 1;
  const heading = title || (isBulk ? `Student ID Cards (${students.length})` : 'Student ID Card');

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-xs print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label={heading}
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl rounded-2xl border border-slate-200 bg-white shadow-2xl print:max-w-none print:rounded-none print:border-0 print:shadow-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4 print:hidden">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{heading}</h2>
            <p className="text-xs text-slate-500">
              Optimized for A4 printing (2 cards per row). Use Save as PDF or Print.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0a3b54] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#082f44]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print {isBulk ? 'All Cards' : 'ID Card'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close ID card preview"
              className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-6 print:p-2">
          <div
            className={`grid gap-6 ${
              isBulk ? 'sm:grid-cols-2' : 'mx-auto max-w-sm grid-cols-1'
            } print:grid-cols-2 print:gap-4`}
          >
            {students.map((student) => (
              <article
                key={student.id}
                className="overflow-hidden rounded-xl border-2 border-[#0a3b54] bg-white shadow-sm break-inside-avoid print:shadow-none"
              >
                {/* Card Header */}
                <div className="flex items-center gap-3 bg-[#0a3b54] px-4 py-3 text-white">
                  {school.logoUrl ? (
                    <img
                      src={school.logoUrl}
                      alt={school.schoolName}
                      className="h-10 w-10 shrink-0 rounded-full border border-white/40 bg-white object-contain p-0.5"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/30 bg-[#145272] text-xs font-bold">
                      {(school.schoolName || 'SC').slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-bold leading-tight">
                      {school.schoolName}
                    </h3>
                    {school.address && (
                      <p className="truncate text-[10px] text-slate-200">{school.address}</p>
                    )}
                    {school.phone && (
                      <p className="truncate text-[10px] text-[#93c5fd]">Ph: {school.phone}</p>
                    )}
                  </div>
                </div>

                {/* Ribbon */}
                <div className="bg-[#3b82f6] py-1 text-center text-[10px] font-bold tracking-widest text-white uppercase">
                  Student Identity Card · {school.activeSessionName}
                </div>

                {/* Body */}
                <div className="p-4">
                  <div className="flex items-center gap-3.5">
                    <div className="shrink-0 overflow-hidden rounded-lg border-2 border-slate-200 bg-slate-50 p-0.5">
                      {student.photoUrl ? (
                        <img
                          src={student.photoUrl}
                          alt={`${student.firstName} ${student.lastName}`}
                          className="h-20 w-16 rounded object-cover"
                        />
                      ) : (
                        <div className="flex h-20 w-16 items-center justify-center bg-slate-100">
                          <Avatar
                            src={null}
                            name={`${student.firstName} ${student.lastName}`}
                            size="lg"
                          />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {student.firstName} {student.lastName}
                      </p>
                      <p className="text-[11px] font-semibold text-[#0a3b54] tabular-nums">
                        Adm No: {student.admissionNo}
                      </p>
                      <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 pt-0.5 text-[11px] text-slate-600">
                        <span>
                          <strong className="text-slate-800">Class:</strong> {student.className}
                        </span>
                        <span>
                          <strong className="text-slate-800">Sec:</strong> {student.sectionName}
                        </span>
                        <span>
                          <strong className="text-slate-800">Roll:</strong> {student.rollNo}
                        </span>
                        <span>
                          <strong className="text-slate-800">Sex:</strong> {student.gender}
                        </span>
                      </div>
                    </div>
                  </div>

                  <dl className="mt-3 grid grid-cols-1 gap-1 border-t border-slate-100 pt-2.5 text-[11px] text-slate-700">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="font-medium text-slate-500">DOB</dt>
                      <dd className="font-semibold tabular-nums">
                        {formatDateByMode(student.dateOfBirth, school.dateCalendarMode)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="font-medium text-slate-500">Guardian</dt>
                      <dd className="truncate font-semibold">{student.guardianName}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="font-medium text-slate-500">Contact</dt>
                      <dd className="font-semibold tabular-nums">{student.guardianPhone}</dd>
                    </div>
                  </dl>

                  <div className="mt-3 flex items-end justify-between border-t border-dashed border-slate-200 pt-2 text-[10px] text-slate-500">
                    <span>Status: {student.status}</span>
                    <div className="text-center">
                      <div className="mx-auto mb-0.5 w-20 border-b border-slate-400" />
                      <span className="font-semibold text-slate-700">
                        {school.principalName || 'Principal'}
                      </span>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
