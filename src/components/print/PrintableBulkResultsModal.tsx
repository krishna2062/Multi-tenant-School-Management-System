import React from 'react';
import { Printer, X } from 'lucide-react';
import type { SchoolSettingsDto } from '../../types/auth';
import type { ExamResultDto } from '../../types/domain';
import { Avatar } from '../common/Avatar';
import { formatDateByMode } from '../../lib/formatters';

interface PrintableBulkResultsModalProps {
  open: boolean;
  onClose: () => void;
  results: ExamResultDto[];
  school: SchoolSettingsDto | null;
}

export const PrintableBulkResultsModal: React.FC<PrintableBulkResultsModalProps> = ({
  open,
  onClose,
  results,
  school,
}) => {
  if (!open || results.length === 0) return null;

  const format = school?.resultFormat || 'standard';
  const isDetailed = format === 'detailed';
  const isCompact = format === 'compact';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 print:static print:bg-white print:p-0">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl print:max-h-none print:max-w-none print:rounded-none print:shadow-none">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3 print:hidden">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Bulk Report Cards / Grade Sheets ({results.length})
            </h3>
            <p className="text-xs text-slate-500">
              Format: <span className="font-medium capitalize">{format}</span> — each student prints on a separate page.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
            >
              <Printer className="h-3.5 w-3.5" />
              Print All Report Cards
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-6 print:overflow-visible print:p-0">
          {results.map((result, idx) => (
            <div
              key={`${result.examinationId}-${result.studentId}`}
              className={`print-area mx-auto mb-6 border-2 border-slate-800 bg-white text-slate-900 print:mb-0 ${
                isCompact ? 'p-4 text-xs' : 'p-7 text-sm'
              } ${idx < results.length - 1 ? 'print:break-after-page' : ''}`}
            >
              {/* School Header */}
              <div className="flex items-center gap-4 border-b-2 border-slate-800 pb-4">
                {school?.logoUrl && (
                  <img
                    src={school.logoUrl}
                    alt={school.schoolName}
                    className={`${
                      isCompact ? 'h-14 w-14' : 'h-20 w-20'
                    } shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-1`}
                  />
                )}
                <div className="min-w-0 flex-1 text-center">
                  <h1 className={`${isCompact ? 'text-lg' : 'text-2xl'} font-extrabold uppercase tracking-wide`}>
                    {school?.schoolName || 'School'}
                  </h1>
                  {school?.address && <p className="text-xs text-slate-600">{school.address}</p>}
                  <div className="mt-0.5 flex flex-wrap justify-center gap-x-4 text-[11px] text-slate-600">
                    {school?.phone && <span>Phone: {school.phone}</span>}
                    {school?.email && <span>Email: {school.email}</span>}
                    {school?.panNo && <span className="font-semibold">PAN No: {school.panNo}</span>}
                  </div>
                  {school?.resultHeaderNote && (
                    <p className="mt-1 text-[11px] italic text-slate-600">{school.resultHeaderNote}</p>
                  )}
                  <div className="mt-2 inline-block border border-slate-900 bg-slate-900 px-4 py-0.5 text-[11px] font-bold uppercase tracking-widest text-white">
                    {result.examinationName} — Progress Report
                  </div>
                </div>
                {!isCompact && (
                  <div className="shrink-0">
                    <Avatar
                      src={result.studentPhotoUrl}
                      name={result.studentName}
                      size="xl"
                      shape="rounded"
                      className="border-slate-400"
                    />
                  </div>
                )}
              </div>

              {/* Student Metadata */}
              <div className="my-4 grid grid-cols-2 gap-x-6 gap-y-1.5 rounded-lg border border-slate-300 bg-slate-50 px-4 py-3 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-slate-500">Student Name:</span>{' '}
                  <span className="font-bold text-slate-900">{result.studentName}</span>
                </div>
                <div>
                  <span className="text-slate-500">Class / Section:</span>{' '}
                  <span className="font-semibold">
                    {result.className}
                    {result.sectionName ? ` (${result.sectionName})` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Roll No:</span>{' '}
                  <span className="font-semibold">{result.rollNo || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-500">Admission No:</span>{' '}
                  <span className="font-mono font-semibold">{result.admissionNo}</span>
                </div>
                {result.examType && (
                  <div>
                    <span className="text-slate-500">Exam Type:</span>{' '}
                    <span className="font-semibold">{result.examType}</span>
                  </div>
                )}
                {result.examDate && (
                  <div>
                    <span className="text-slate-500">Exam Date:</span>{' '}
                    <span className="font-semibold">
                      {formatDateByMode(result.examDate, school?.dateCalendarMode, true)}
                    </span>
                  </div>
                )}
              </div>

              {/* Subject Marks Table */}
              <table className="w-full border-collapse border border-slate-400 text-left text-xs">
                <thead>
                  <tr className="bg-slate-100 font-bold uppercase text-slate-800">
                    <th className="border border-slate-400 px-2.5 py-2">Code</th>
                    <th className="border border-slate-400 px-2.5 py-2">Subject</th>
                    <th className="border border-slate-400 px-2.5 py-2 text-center">Full Marks</th>
                    <th className="border border-slate-400 px-2.5 py-2 text-center">Pass Marks</th>
                    <th className="border border-slate-400 px-2.5 py-2 text-center">Obtained</th>
                    <th className="border border-slate-400 px-2.5 py-2 text-center">Grade</th>
                    {isDetailed && (
                      <>
                        <th className="border border-slate-400 px-2.5 py-2 text-center">Status</th>
                        <th className="border border-slate-400 px-2.5 py-2">Remarks</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {(result.subjects ?? []).length > 0 ? (
                    result.subjects!.map((s) => (
                      <tr key={s.subjectId}>
                        <td className="border border-slate-400 px-2.5 py-2 font-mono">{s.subjectCode}</td>
                        <td className="border border-slate-400 px-2.5 py-2 font-medium">{s.subjectName}</td>
                        <td className="border border-slate-400 px-2.5 py-2 text-center">{s.maxMarks}</td>
                        <td className="border border-slate-400 px-2.5 py-2 text-center">{s.passMarks}</td>
                        <td className="border border-slate-400 px-2.5 py-2 text-center font-semibold">
                          {s.isAbsent ? 'AB' : s.marksObtained}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-2 text-center font-bold">
                          {s.grade}
                        </td>
                        {isDetailed && (
                          <>
                            <td className="border border-slate-400 px-2.5 py-2 text-center">
                              <span
                                className={`font-semibold ${
                                  s.status === 'Pass' ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {s.status}
                              </span>
                            </td>
                            <td className="border border-slate-400 px-2.5 py-2 text-slate-600">
                              {s.remarks || '—'}
                            </td>
                          </>
                        )}
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td
                        colSpan={isDetailed ? 8 : 6}
                        className="border border-slate-400 px-3 py-4 text-center text-slate-500"
                      >
                        Summary record — total marks listed below.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              {/* Summary Strip */}
              <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-slate-400 bg-slate-50 p-3 text-center text-xs sm:grid-cols-5">
                <div>
                  <div className="text-[10px] uppercase text-slate-500">Total Marks</div>
                  <div className="font-bold text-slate-900">
                    {result.totalMarks} / {result.maxTotalMarks}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-500">Percentage</div>
                  <div className="font-bold text-slate-900">{result.percentage.toFixed(2)}%</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-500">GPA</div>
                  <div className="font-bold text-slate-900">{(result.gpa ?? 0).toFixed(2)}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-500">Grade</div>
                  <div className="font-bold text-slate-900">{result.grade}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-500">Result</div>
                  <div
                    className={`font-extrabold uppercase ${
                      result.passStatus === 'Pass' ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {result.passStatus}
                  </div>
                </div>
              </div>

              {isDetailed && (
                <div className="mt-3 text-[10px] text-slate-500">
                  Grading Scale: A+ (90-100%, 4.0) · A (80-89%, 3.6) · B+ (70-79%, 3.2) · B (60-69%, 2.8) ·
                  C+ (50-59%, 2.4) · C (40-49%, 2.0) · F (&lt;40%, 0.0)
                </div>
              )}

              {/* Signatures */}
              <div className="mt-10 grid grid-cols-3 gap-6 text-center text-xs text-slate-700">
                <div>
                  <div className="mx-auto mb-1 h-8 w-32 border-b border-slate-500" />
                  <div className="font-medium">Class Teacher</div>
                </div>
                <div>
                  <div className="mx-auto mb-1 h-8 w-32 border-b border-slate-500" />
                  <div className="font-medium">Exam Controller</div>
                </div>
                <div>
                  <div className="mx-auto mb-1 h-8 w-32 border-b border-slate-500" />
                  <div className="font-medium">
                    {school?.principalName ? `${school.principalName} (Principal)` : 'Principal'}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
