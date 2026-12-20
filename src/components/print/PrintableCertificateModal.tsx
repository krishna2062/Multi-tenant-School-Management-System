import React from 'react';
import { Printer, X } from 'lucide-react';
import { Avatar } from '../common/Avatar';
import { formatDateByMode } from '../../lib/formatters';
import type { CertificateDetailDto, CertificateDocumentType } from '../../types/domain';

export const CERTIFICATE_TYPE_LABELS: Record<CertificateDocumentType, string> = {
  AcademicTranscript: 'Academic Transcript',
  ClassMarksheet: 'Class-wise Marksheet',
  CharacterCertificate: 'Character Certificate',
  TransferCertificate: 'Transfer Certificate',
  ProvisionalCertificate: 'Provisional Certificate',
  GraduationCertificate: 'Graduation / Completion Certificate',
};

interface PrintableCertificateModalProps {
  open: boolean;
  onClose: () => void;
  certificate: CertificateDetailDto | null;
}

export const PrintableCertificateModal: React.FC<PrintableCertificateModalProps> = ({
  open,
  onClose,
  certificate,
}) => {
  if (!open || !certificate) return null;

  const { snapshot } = certificate;
  const { school, student, exams } = snapshot;
  const docLabel = CERTIFICATE_TYPE_LABELS[certificate.documentType] ?? certificate.documentType;
  const isAcademicMarksDoc =
    certificate.documentType === 'AcademicTranscript' ||
    certificate.documentType === 'ClassMarksheet';
  const mode = school.dateCalendarMode || 'AD';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4 print:static print:bg-white print:p-0">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl print:max-h-none print:max-w-none print:rounded-none print:shadow-none">
        {/* Toolbar (hidden in print) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3 print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900">{docLabel}</h3>
            <span className="rounded bg-slate-200 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
              {certificate.certificateNo}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                certificate.verificationStatus === 'Valid'
                  ? 'bg-emerald-100 text-emerald-700'
                  : certificate.verificationStatus === 'Superseded'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-rose-100 text-rose-700'
              }`}
            >
              {certificate.verificationStatus}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0a3b54] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0f4b6b]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close certificate preview"
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Document */}
        <div className="overflow-y-auto p-6 print:overflow-visible print:p-2">
          <div className="print-area mx-auto border-4 border-double border-slate-800 bg-white p-7 text-slate-900 sm:p-9">
            {/* Reissue / Revoked Watermark Banner */}
            {certificate.verificationStatus === 'Revoked' && (
              <div className="mb-4 rounded border border-rose-300 bg-rose-50 px-3 py-1.5 text-center text-xs font-bold uppercase tracking-wider text-rose-700">
                Revoked — This document is no longer valid
              </div>
            )}
            {certificate.verificationStatus === 'Superseded' && (
              <div className="mb-4 rounded border border-amber-300 bg-amber-50 px-3 py-1.5 text-center text-xs font-bold uppercase tracking-wider text-amber-800">
                Superseded — A newer reissued certificate replaces this copy
              </div>
            )}

            {/* Header */}
            <div className="flex items-center gap-4 border-b-2 border-slate-800 pb-4">
              {school.logoUrl && (
                <img
                  src={school.logoUrl}
                  alt={school.schoolName}
                  className="h-20 w-20 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-1"
                />
              )}
              <div className="min-w-0 flex-1 text-center">
                <h1 className="text-2xl font-extrabold uppercase tracking-wide text-slate-900">
                  {school.schoolName}
                </h1>
                {school.address && <p className="mt-0.5 text-xs text-slate-600">{school.address}</p>}
                <div className="mt-0.5 flex flex-wrap justify-center gap-x-4 text-[11px] text-slate-600">
                  {school.phone && <span>Phone: {school.phone}</span>}
                  {school.email && <span>Email: {school.email}</span>}
                  {school.panNo && <span>PAN: {school.panNo}</span>}
                </div>
                {school.resultHeaderNote && (
                  <p className="mt-1 text-[11px] italic text-slate-600">{school.resultHeaderNote}</p>
                )}
                <div className="mt-3 inline-block border border-slate-900 bg-slate-900 px-5 py-1 text-xs font-bold uppercase tracking-[0.18em] text-white">
                  {docLabel}
                </div>
              </div>
              <div className="shrink-0">
                <Avatar
                  src={student.photoUrl}
                  name={student.fullName}
                  size="xl"
                  shape="rounded"
                  className="border border-slate-400"
                />
              </div>
            </div>

            {/* Reference Line */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
              <div>
                <span className="font-semibold">Certificate No:</span>{' '}
                <span className="font-mono font-bold text-slate-900">{certificate.certificateNo}</span>
              </div>
              <div>
                <span className="font-semibold">Issue Date:</span>{' '}
                <span>{formatDateByMode(certificate.issueDate, mode, true)}</span>
              </div>
            </div>

            {certificate.reissueReason && (
              <p className="mt-1 text-[11px] italic text-slate-600">
                Reissued copy — Reason: {certificate.reissueReason}
              </p>
            )}

            {/* Student Details Grid */}
            <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 rounded-lg border border-slate-300 bg-slate-50 px-4 py-3 text-xs sm:grid-cols-3">
              <div>
                <span className="text-slate-500">Student Name:</span>{' '}
                <span className="font-bold text-slate-900">{student.fullName}</span>
              </div>
              <div>
                <span className="text-slate-500">Student ID / Adm No:</span>{' '}
                <span className="font-mono font-semibold text-slate-900">{student.admissionNo}</span>
              </div>
              <div>
                <span className="text-slate-500">Registration No:</span>{' '}
                <span className="font-mono font-semibold text-slate-900">{student.registrationNo || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500">Class / Grade:</span>{' '}
                <span className="font-semibold text-slate-900">
                  {student.className}
                  {student.sectionName ? ` (${student.sectionName})` : ''}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Academic Year:</span>{' '}
                <span className="font-semibold text-slate-900">{student.academicYear || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500">Date of Birth:</span>{' '}
                <span className="font-semibold text-slate-900">
                  {student.dateOfBirth ? formatDateByMode(student.dateOfBirth, mode, false) : '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Guardian:</span>{' '}
                <span className="font-semibold text-slate-900">{student.guardianName}</span>
              </div>
              <div>
                <span className="text-slate-500">Status:</span>{' '}
                <span className="font-semibold text-slate-900">{student.status}</span>
              </div>
              <div>
                <span className="text-slate-500">Passed Out Year:</span>{' '}
                <span className="font-semibold text-slate-900">
                  {student.passedOutYear || student.graduationYear || '—'}
                </span>
              </div>
            </div>

            {/* Body Copy for Non-Marksheet Certificates */}
            {certificate.documentType === 'CharacterCertificate' && (
              <div className="mt-6 space-y-3 text-sm leading-relaxed text-slate-800">
                <p>
                  This is to certify that <strong className="uppercase">{student.fullName}</strong>,
                  bearing Student ID <span className="font-mono font-semibold">{student.admissionNo}</span>
                  {student.registrationNo ? (
                    <> and Registration No <span className="font-mono font-semibold">{student.registrationNo}</span></>
                  ) : null}
                  , son/daughter of <strong>{student.guardianName}</strong>, was a bonafide student of{' '}
                  <strong>{school.schoolName}</strong> and studied up to{' '}
                  <strong>{student.className}</strong>
                  {student.academicYear ? <> during the academic year <strong>{student.academicYear}</strong></> : null}.
                </p>
                <p>
                  During the period of study at this institution, his/her conduct and moral character
                  have been recorded as <strong>good and satisfactory</strong>. To the best of our
                  knowledge, he/she did not participate in any activity contrary to school discipline.
                </p>
                <p>We wish him/her every success in future academic and personal endeavors.</p>
              </div>
            )}

            {certificate.documentType === 'TransferCertificate' && (
              <div className="mt-6 space-y-3 text-sm leading-relaxed text-slate-800">
                <p>
                  This is to certify that <strong className="uppercase">{student.fullName}</strong>{' '}
                  (Student ID <span className="font-mono font-semibold">{student.admissionNo}</span>)
                  has been formally released from <strong>{school.schoolName}</strong>. All school
                  records confirm enrollment up to <strong>{student.className}</strong>.
                </p>
                <dl className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-slate-500">Admission Date</dt>
                    <dd className="font-semibold text-slate-900">
                      {student.admissionDate ? formatDateByMode(student.admissionDate, mode, false) : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Leaving Date</dt>
                    <dd className="font-semibold text-slate-900">
                      {student.leavingDate ? formatDateByMode(student.leavingDate, mode, false) : formatDateByMode(certificate.issueDate, mode, false)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Reason for Leaving</dt>
                    <dd className="font-semibold text-slate-900">{student.leavingReason || 'Transfer / Completion'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Transfer To Institution</dt>
                    <dd className="font-semibold text-slate-900">{student.transferToSchool || '—'}</dd>
                  </div>
                  {student.finalResultSummary && (
                    <div className="sm:col-span-2">
                      <dt className="text-slate-500">Final Examination Summary</dt>
                      <dd className="font-semibold text-slate-900">{student.finalResultSummary}</dd>
                    </div>
                  )}
                </dl>
              </div>
            )}

            {certificate.documentType === 'ProvisionalCertificate' && (
              <div className="mt-6 space-y-3 text-sm leading-relaxed text-slate-800">
                <p>
                  This provisional certificate certifies that{' '}
                  <strong className="uppercase">{student.fullName}</strong> (Student ID{' '}
                  <span className="font-mono font-semibold">{student.admissionNo}</span>
                  {student.registrationNo ? <>, Reg No <span className="font-mono font-semibold">{student.registrationNo}</span></> : null})
                  has fulfilled the academic requirements of <strong>{student.className}</strong>
                  {student.academicYear ? <> for the academic year <strong>{student.academicYear}</strong></> : null}
                  {student.finalResultSummary ? <> with result: <strong>{student.finalResultSummary}</strong></> : null}.
                </p>
                <p>
                  This certificate is issued provisionally pending issuance of the final consolidated
                  academic credential and is valid upon official verification.
                </p>
              </div>
            )}

            {certificate.documentType === 'GraduationCertificate' && (
              <div className="mt-6 space-y-3 text-center text-sm leading-relaxed text-slate-800">
                <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Certificate of Completion</p>
                <p className="text-lg font-bold uppercase text-slate-900">{student.fullName}</p>
                <p className="mx-auto max-w-xl">
                  has successfully completed <strong>{student.className}</strong> at{' '}
                  <strong>{school.schoolName}</strong>
                  {student.graduationYear || student.passedOutYear ? (
                    <> in the year <strong>{student.graduationYear || student.passedOutYear}</strong></>
                  ) : null}
                  {student.finalResultSummary ? <> ({student.finalResultSummary})</> : null}.
                </p>
              </div>
            )}

            {/* Verified Examination Tables */}
            {(isAcademicMarksDoc || (exams.length > 0 && certificate.documentType === 'ProvisionalCertificate')) && (
              <div className="mt-6 space-y-5">
                {exams.length === 0 ? (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-center text-xs text-amber-800">
                    No published examination records found for this student.
                  </p>
                ) : (
                  exams.map((exam) => (
                    <div key={exam.examinationId} className="break-inside-avoid">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <h4 className="font-bold text-slate-900">
                          {exam.examinationName}{' '}
                          <span className="font-normal text-slate-500">
                            ({exam.examType} · {exam.className}
                            {exam.academicYear ? ` · ${exam.academicYear}` : ''})
                          </span>
                        </h4>
                        <span className="text-slate-600">
                          Exam Date: {formatDateByMode(exam.examDate, mode, false)}
                        </span>
                      </div>
                      <table className="w-full border-collapse border border-slate-400 text-xs">
                        <thead>
                          <tr className="bg-slate-100 text-slate-800">
                            <th className="border border-slate-400 px-2.5 py-1.5 text-left">Code</th>
                            <th className="border border-slate-400 px-2.5 py-1.5 text-left">Subject</th>
                            <th className="border border-slate-400 px-2.5 py-1.5 text-center">Full</th>
                            <th className="border border-slate-400 px-2.5 py-1.5 text-center">Pass</th>
                            <th className="border border-slate-400 px-2.5 py-1.5 text-center">Obtained</th>
                            <th className="border border-slate-400 px-2.5 py-1.5 text-center">Grade</th>
                            <th className="border border-slate-400 px-2.5 py-1.5 text-center">GPA</th>
                            <th className="border border-slate-400 px-2.5 py-1.5 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {exam.subjects.map((sub) => (
                            <tr key={sub.subjectId}>
                              <td className="border border-slate-400 px-2.5 py-1.5 font-mono">
                                {sub.subjectCode}
                              </td>
                              <td className="border border-slate-400 px-2.5 py-1.5 font-medium">
                                {sub.subjectName}
                              </td>
                              <td className="border border-slate-400 px-2.5 py-1.5 text-center">
                                {sub.maxMarks}
                              </td>
                              <td className="border border-slate-400 px-2.5 py-1.5 text-center">
                                {sub.passMarks}
                              </td>
                              <td className="border border-slate-400 px-2.5 py-1.5 text-center font-semibold">
                                {sub.isAbsent ? 'AB' : sub.marksObtained}
                              </td>
                              <td className="border border-slate-400 px-2.5 py-1.5 text-center font-bold">
                                {sub.grade}
                              </td>
                              <td className="border border-slate-400 px-2.5 py-1.5 text-center">
                                {sub.gpa.toFixed(1)}
                              </td>
                              <td
                                className={`border border-slate-400 px-2.5 py-1.5 text-center font-semibold ${
                                  sub.status === 'Pass' ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {sub.status}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <div className="mt-2 grid grid-cols-2 gap-2 rounded border border-slate-300 bg-slate-50 px-3 py-2 text-center text-xs sm:grid-cols-5">
                        <div>
                          <span className="text-[10px] uppercase text-slate-500">Total</span>
                          <p className="font-bold">{exam.totalMarks} / {exam.maxTotalMarks}</p>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase text-slate-500">Percentage</span>
                          <p className="font-bold">{exam.percentage.toFixed(2)}%</p>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase text-slate-500">GPA</span>
                          <p className="font-bold">{exam.gpa.toFixed(2)}</p>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase text-slate-500">Grade</span>
                          <p className="font-bold">{exam.grade}</p>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase text-slate-500">Result</span>
                          <p
                            className={`font-extrabold uppercase ${
                              exam.passStatus === 'Pass' ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {exam.passStatus}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {snapshot.remarks && (
              <p className="mt-5 text-xs text-slate-600">
                <span className="font-semibold text-slate-800">Remarks:</span> {snapshot.remarks}
              </p>
            )}

            {/* Grading Scale Footer */}
            {isAcademicMarksDoc && (
              <p className="mt-4 text-[10px] text-slate-500">
                Grading Scale: A+ (90-100%, 4.0) · A (80-89%, 3.6) · B+ (70-79%, 3.2) · B (60-69%, 2.8) ·
                C+ (50-59%, 2.4) · C (40-49%, 2.0) · F (&lt;40%, 0.0). Verified strictly from published examination records.
              </p>
            )}

            {/* Signatures */}
            <div className="mt-12 grid grid-cols-3 gap-6 text-center text-xs text-slate-700">
              <div>
                <div className="mx-auto mb-1 h-8 w-36 border-b border-slate-500" />
                <div className="font-medium">Prepared By</div>
                <div className="text-[10px] text-slate-500">{certificate.issuedByName}</div>
              </div>
              <div>
                <div className="mx-auto mb-1 h-8 w-36 border-b border-slate-500" />
                <div className="font-medium">Exam Controller / Registrar</div>
              </div>
              <div>
                <div className="mx-auto mb-1 h-8 w-36 border-b border-slate-500" />
                <div className="font-medium">
                  {school.principalName ? `${school.principalName} (Principal)` : 'Principal / Head'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
