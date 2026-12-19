import React from 'react';
import { Printer, X } from 'lucide-react';
import type { SchoolSettingsDto } from '../../types/auth';
import type { ExamRoutineDto } from '../../types/domain';
import { Avatar } from '../common/Avatar';
import { formatDateByMode } from '../../lib/formatters';

export interface AdmitCardStudentInfo {
  id: string;
  fullName: string;
  admissionNo: string;
  rollNo: string;
  className: string;
  sectionName?: string;
  photoUrl?: string | null;
  guardianName?: string | null;
}

interface PrintableAdmitCardModalProps {
  open: boolean;
  onClose: () => void;
  school: SchoolSettingsDto | null;
  examinationName: string;
  students: AdmitCardStudentInfo[];
  routines: ExamRoutineDto[];
}

export const PrintableAdmitCardModal: React.FC<PrintableAdmitCardModalProps> = ({
  open,
  onClose,
  school,
  examinationName,
  students,
  routines,
}) => {
  if (!open || students.length === 0) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 print:static print:bg-white print:p-0">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl print:max-h-none print:max-w-none print:rounded-none print:shadow-none">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3 print:hidden">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Admit Card (Pravesh Patra) — {examinationName}
            </h3>
            <p className="text-xs text-slate-500">
              Ready to print {students.length} admit card{students.length === 1 ? '' : 's'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Admit Card{students.length > 1 ? 's' : ''}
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
          {students.map((student, idx) => {
            const studentRoutines = routines
              .filter(
                (r) =>
                  r.className.toLowerCase() === student.className.toLowerCase(),
              )
              .sort((a, b) => {
                const dateCmp = a.examDate.localeCompare(b.examDate);
                if (dateCmp !== 0) return dateCmp;
                return a.startTime.localeCompare(b.startTime);
              });

            return (
              <div
                key={student.id}
                className={`print-area mx-auto mb-6 border-2 border-slate-800 bg-white p-6 text-sm text-slate-900 print:mb-0 ${
                  idx < students.length - 1 ? 'print:break-after-page' : ''
                }`}
              >
                {/* School Header */}
                <div className="flex items-center gap-4 border-b-2 border-slate-800 pb-4">
                  {school?.logoUrl && (
                    <img
                      src={school.logoUrl}
                      alt={school.schoolName}
                      className="h-16 w-16 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-1"
                    />
                  )}
                  <div className="min-w-0 flex-1 text-center">
                    <h1 className="text-xl font-extrabold uppercase tracking-wide">
                      {school?.schoolName || 'School'}
                    </h1>
                    {school?.address && <p className="text-xs text-slate-600">{school.address}</p>}
                    <div className="mt-0.5 flex flex-wrap justify-center gap-x-4 text-[11px] text-slate-600">
                      {school?.phone && <span>Phone: {school.phone}</span>}
                      {school?.email && <span>Email: {school.email}</span>}
                      {school?.panNo && <span className="font-semibold">PAN No: {school.panNo}</span>}
                    </div>
                    <div className="mt-2 inline-block border border-slate-900 bg-slate-900 px-4 py-0.5 text-[11px] font-bold uppercase tracking-widest text-white">
                      {examinationName} — Admit Card (Pravesh Patra)
                    </div>
                  </div>
                  <div className="shrink-0">
                    <Avatar
                      src={student.photoUrl}
                      name={student.fullName}
                      size="xl"
                      shape="rounded"
                      className="border-slate-400"
                    />
                  </div>
                </div>

                {/* Student Metadata */}
                <div className="my-4 grid grid-cols-2 gap-x-6 gap-y-2 rounded-lg border border-slate-300 bg-slate-50 px-4 py-3 text-xs sm:grid-cols-3">
                  <div>
                    <span className="text-slate-500">Student Name:</span>{' '}
                    <span className="font-bold text-slate-900">{student.fullName}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Class / Section:</span>{' '}
                    <span className="font-semibold">
                      {student.className}
                      {student.sectionName ? ` (${student.sectionName})` : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Roll No:</span>{' '}
                    <span className="font-semibold">{student.rollNo || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Admission No:</span>{' '}
                    <span className="font-mono font-semibold">{student.admissionNo}</span>
                  </div>
                  {student.guardianName && (
                    <div className="sm:col-span-2">
                      <span className="text-slate-500">Guardian:</span>{' '}
                      <span className="font-semibold">{student.guardianName}</span>
                    </div>
                  )}
                </div>

                {/* Exam Schedule */}
                <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-700">
                  Examination Schedule
                </div>
                <table className="w-full border-collapse border border-slate-400 text-left text-xs">
                  <thead>
                    <tr className="bg-slate-100 font-bold uppercase text-slate-800">
                      <th className="border border-slate-400 px-2.5 py-1.5">Date</th>
                      <th className="border border-slate-400 px-2.5 py-1.5">Time</th>
                      <th className="border border-slate-400 px-2.5 py-1.5">Code</th>
                      <th className="border border-slate-400 px-2.5 py-1.5">Subject</th>
                      <th className="border border-slate-400 px-2.5 py-1.5 text-center">Room</th>
                      <th className="border border-slate-400 px-2.5 py-1.5 text-center">Invigilator Sign</th>
                    </tr>
                  </thead>
                  <tbody>
                    {studentRoutines.length > 0 ? (
                      studentRoutines.map((r) => (
                        <tr key={r.id}>
                          <td className="border border-slate-400 px-2.5 py-1.5 font-medium">
                            {formatDateByMode(r.examDate, school?.dateCalendarMode, true)}
                          </td>
                          <td className="border border-slate-400 px-2.5 py-1.5">
                            {r.startTime} – {r.endTime}
                          </td>
                          <td className="border border-slate-400 px-2.5 py-1.5 font-mono">
                            {r.subjectCode}
                          </td>
                          <td className="border border-slate-400 px-2.5 py-1.5 font-medium">
                            {r.subjectName}
                          </td>
                          <td className="border border-slate-400 px-2.5 py-1.5 text-center">
                            {r.roomNo || 'TBA'}
                          </td>
                          <td className="border border-slate-400 px-2.5 py-1.5" />
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td
                          colSpan={6}
                          className="border border-slate-400 px-3 py-4 text-center text-slate-500"
                        >
                          No subject exam schedule has been added for {student.className} yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>

                {/* Rules */}
                <div className="mt-4 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-700">
                  <div className="mb-1 font-bold uppercase text-slate-800">Important Instructions</div>
                  <ul className="list-disc space-y-0.5 pl-4">
                    <li>Students must bring this Admit Card to every examination session.</li>
                    <li>Arrive at the examination hall at least 15 minutes before the scheduled start time.</li>
                    <li>Electronic gadgets, notes, and unauthorized materials are strictly prohibited.</li>
                  </ul>
                </div>

                {/* Signatures */}
                <div className="mt-10 grid grid-cols-2 gap-12 text-center text-xs text-slate-700">
                  <div>
                    <div className="mx-auto mb-1 h-8 w-40 border-b border-slate-500" />
                    <div className="font-medium">Exam Controller</div>
                  </div>
                  <div>
                    <div className="mx-auto mb-1 h-8 w-40 border-b border-slate-500" />
                    <div className="font-medium">
                      {school?.principalName ? `${school.principalName} (Principal)` : 'Principal'}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
