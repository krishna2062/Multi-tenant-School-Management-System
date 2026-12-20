import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  ClipboardCheck,
  FileBadge,
  History,
  Lock,
  LogOut,
  Plus,
  Printer,
  ShieldCheck,
  Unlock,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { LifecycleTransitionModal } from './LifecycleTransitionModal';
import {
  CERTIFICATE_TYPE_LABELS,
  PrintableCertificateModal,
} from '../print/PrintableCertificateModal';
import { formatCurrency, formatDateByMode, formatPercent } from '../../lib/formatters';
import { alumniService } from '../../services/alumniService';
import { useAuth } from '../../features/auth/AuthContext';
import type {
  AlumniHistoricalRecordDto,
  CertificateDetailDto,
  CertificateDocumentType,
} from '../../types/domain';

type HistTab =
  | 'personal'
  | 'admission'
  | 'academic'
  | 'exams'
  | 'attendance'
  | 'finance'
  | 'certificates'
  | 'leaving'
  | 'audit';

interface AlumniHistoricalProfileModalProps {
  studentId: string | null;
  open: boolean;
  onClose: () => void;
  onUpdated?: () => void;
}

export function AlumniHistoricalProfileModal({
  studentId,
  open,
  onClose,
  onUpdated,
}: AlumniHistoricalProfileModalProps) {
  const { schoolSettings } = useAuth();
  const mode = schoolSettings.dateCalendarMode || 'AD';

  const [data, setData] = useState<AlumniHistoricalRecordDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<HistTab>('personal');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [lifecycleOpen, setLifecycleOpen] = useState(false);
  const [previewCert, setPreviewCert] = useState<CertificateDetailDto | null>(null);
  const [issueDocType, setIssueDocType] = useState<CertificateDocumentType>('CharacterCertificate');
  const [issueRemarks, setIssueRemarks] = useState('');
  const [issuing, setIssuing] = useState(false);

  const loadRecord = useCallback(async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await alumniService.getHistoricalRecord(id);
      setData(res);
    } catch (err) {
      setError((err as { message?: string })?.message || 'Failed to load student historical record.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open && studentId) {
      setTab('personal');
      setFeedback(null);
      void loadRecord(studentId);
    } else if (!open) {
      setData(null);
      setError(null);
    }
  }, [open, studentId, loadRecord]);

  if (!open) return null;

  const stu = data?.student;

  const handleTogglePortalAccess = async () => {
    if (!stu || stu.portalIsActive === null) return;
    setFeedback(null);
    try {
      const nextActive = !stu.portalIsActive;
      await alumniService.setPortalAccess(
        stu.id,
        nextActive,
        nextActive ? 'Admin restored access' : 'Admin disabled access',
      );
      setFeedback({
        type: 'success',
        text: nextActive
          ? 'Student portal access restored.'
          : 'Student portal access deactivated without deleting records.',
      });
      await loadRecord(stu.id);
      onUpdated?.();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: (err as { message?: string })?.message || 'Could not update portal access.',
      });
    }
  };

  const handleIssueCertificate = async () => {
    if (!stu) return;
    setIssuing(true);
    setFeedback(null);
    try {
      const issued = await alumniService.issueCertificate({
        studentId: stu.id,
        documentType: issueDocType,
        academicYear: stu.lastAcademicYear || undefined,
        className: stu.lastClassName || stu.className,
        remarks: issueRemarks.trim() || undefined,
      });
      setIssueRemarks('');
      setFeedback({
        type: 'success',
        text: `${CERTIFICATE_TYPE_LABELS[issueDocType]} issued (${issued.certificateNo}).`,
      });
      setPreviewCert(issued);
      await loadRecord(stu.id);
      onUpdated?.();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: (err as { message?: string })?.message || 'Could not issue document.',
      });
    } finally {
      setIssuing(false);
    }
  };

  const handleSnapshotHistory = async () => {
    if (!stu) return;
    try {
      await alumniService.addAcademicHistory(stu.id, {
        academicYear: stu.lastAcademicYear || schoolSettings.activeSessionName || String(new Date().getFullYear()),
        className: stu.className,
        sectionName: stu.sectionName,
        rollNo: stu.rollNo,
        enrollmentType: stu.status === 'Active' ? 'Enrolled' : 'Completed',
        autoSnapshot: true,
        isLocked: false,
      });
      setFeedback({ type: 'success', text: 'Academic history snapshot saved.' });
      await loadRecord(stu.id);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: (err as { message?: string })?.message || 'Failed to save snapshot.',
      });
    }
  };

  const handleOpenCert = async (certId: string) => {
    try {
      const detail = await alumniService.getCertificate(certId);
      setPreviewCert(detail);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: (err as { message?: string })?.message || 'Could not load certificate preview.',
      });
    }
  };

  const tabs: Array<{ key: HistTab; label: string; icon: typeof User }> = [
    { key: 'personal', label: 'Personal Info', icon: User },
    { key: 'admission', label: 'Admission History', icon: Plus },
    { key: 'academic', label: `Academic History (${data?.academicHistory.length ?? 0})`, icon: History },
    { key: 'exams', label: `Exam Results (${data?.examResults.length ?? 0})`, icon: Award },
    { key: 'attendance', label: 'Attendance', icon: ClipboardCheck },
    { key: 'finance', label: 'Fee History', icon: Wallet },
    { key: 'certificates', label: `Certificates (${data?.certificates.length ?? 0})`, icon: FileBadge },
    { key: 'leaving', label: 'Leaving / Transfer', icon: LogOut },
    { key: 'audit', label: `Audit (${data?.auditLogs.length ?? 0})`, icon: ShieldCheck },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Student Complete Historical Record</h2>
            <p className="text-xs text-slate-500">
              Permanent academic archive, certificates, leaving records &amp; audit trail
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close historical record"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">Loading historical record...</div>
          ) : error ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <span>{error}</span>
              {studentId && (
                <button
                  type="button"
                  onClick={() => void loadRecord(studentId)}
                  className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700"
                >
                  Retry
                </button>
              )}
            </div>
          ) : stu && data ? (
            <>
              {feedback && (
                <div
                  className={`rounded-lg border px-3.5 py-2 text-xs font-medium ${
                    feedback.type === 'success'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-rose-200 bg-rose-50 text-rose-700'
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              {/* Summary Strip */}
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <Avatar src={stu.photoUrl} name={stu.fullName} size="xl" />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-bold text-slate-900">{stu.fullName}</h3>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        stu.status === 'Active'
                          ? 'bg-emerald-100 text-emerald-700'
                          : stu.status === 'Graduated' || stu.status === 'Passed Out'
                            ? 'bg-blue-100 text-blue-700'
                            : stu.status === 'Transferred'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {stu.status}
                    </span>
                    {stu.portalUsername && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          stu.portalIsActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        Login: {stu.portalIsActive ? 'Active' : 'Deactivated'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">
                    Adm No: <span className="font-mono font-semibold text-slate-900">{stu.admissionNo}</span>
                    {stu.registrationNo ? (
                      <> · Reg No: <span className="font-mono font-semibold text-slate-900">{stu.registrationNo}</span></>
                    ) : null}
                    {' · '}Batch: <span className="font-semibold text-slate-900">{stu.batchName || '—'}</span>
                    {' · '}Last Class: <span className="font-semibold text-slate-900">{stu.lastClassName} · {stu.lastSectionName}</span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLifecycleOpen(true)}
                    className="rounded-lg bg-[#0a3b54] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0f4b6b]"
                  >
                    Change Status
                  </button>
                  {stu.portalUsername && (
                    <button
                      type="button"
                      onClick={() => void handleTogglePortalAccess()}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                        stu.portalIsActive
                          ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      {stu.portalIsActive ? 'Disable Login' : 'Restore Login'}
                    </button>
                  )}
                </div>
              </div>

              {/* Tabs */}
              <div className="flex flex-wrap gap-1 border-b border-slate-200 pb-2">
                {tabs.map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setTab(t.key)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                        tab === t.key
                          ? 'bg-[#0a3b54] text-white'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {/* Personal */}
              {tab === 'personal' && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <section className="rounded-xl border border-slate-200 p-4">
                    <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">
                      Personal &amp; Portal Account
                    </h4>
                    <dl className="grid grid-cols-2 gap-3 text-xs">
                      <div><dt className="text-slate-400">Full Name</dt><dd className="font-semibold text-slate-900">{stu.fullName}</dd></div>
                      <div><dt className="text-slate-400">Gender</dt><dd className="font-medium text-slate-900">{stu.gender}</dd></div>
                      <div><dt className="text-slate-400">Date of Birth</dt><dd className="font-medium text-slate-900">{formatDateByMode(stu.dateOfBirth, mode, true)}</dd></div>
                      <div><dt className="text-slate-400">Guardian</dt><dd className="font-medium text-slate-900">{stu.guardianName}</dd></div>
                      <div><dt className="text-slate-400">Guardian Phone</dt><dd className="font-medium text-slate-900">{stu.guardianPhone}</dd></div>
                      <div><dt className="text-slate-400">Portal Username</dt><dd className="font-mono font-medium text-slate-900">{stu.portalUsername || 'No Login'}</dd></div>
                      <div><dt className="text-slate-400">Portal Status</dt><dd className="font-medium text-slate-900">{stu.portalUsername ? (stu.portalIsActive ? 'Active' : 'Deactivated (Retained)') : '—'}</dd></div>
                      <div><dt className="text-slate-400">Last Login</dt><dd className="font-medium text-slate-900">{stu.portalLastLoginAt ? formatDateByMode(stu.portalLastLoginAt, mode) : 'Never'}</dd></div>
                    </dl>
                  </section>
                  <section className="rounded-xl border border-slate-200 p-4">
                    <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">
                      Linked Parents / Guardians
                    </h4>
                    {data.parents.length === 0 ? (
                      <p className="text-xs text-slate-500">No linked parent portal account. Primary: {stu.guardianName} ({stu.guardianPhone}).</p>
                    ) : (
                      <div className="space-y-2">
                        {data.parents.map((p) => (
                          <div key={p.id} className="flex items-center gap-3 rounded-lg bg-slate-50 p-2.5 text-xs">
                            <Avatar src={p.photoUrl} name={p.fullName} size="sm" />
                            <div>
                              <p className="font-semibold text-slate-900">{p.fullName} ({p.relationship})</p>
                              <p className="text-slate-500">{p.phone} · {p.email}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* Admission */}
              {tab === 'admission' && (
                <section className="rounded-xl border border-slate-200 p-4">
                  <dl className="grid grid-cols-2 gap-4 text-xs sm:grid-cols-3">
                    <div><dt className="text-slate-400">Admission Date</dt><dd className="mt-0.5 font-semibold text-slate-900">{formatDateByMode(stu.admissionDate, mode, true)}</dd></div>
                    <div><dt className="text-slate-400">Admission Class</dt><dd className="mt-0.5 font-semibold text-slate-900">{stu.admissionClassName || stu.className}</dd></div>
                    <div><dt className="text-slate-400">Admission Session</dt><dd className="mt-0.5 font-semibold text-slate-900">{stu.admissionSessionName || '—'}</dd></div>
                    <div><dt className="text-slate-400">Batch / Cohort</dt><dd className="mt-0.5 font-semibold text-slate-900">{stu.batchName || '—'}{stu.batchCode ? ` (${stu.batchCode})` : ''}</dd></div>
                    <div><dt className="text-slate-400">Admission Batch Year</dt><dd className="mt-0.5 font-semibold text-slate-900">{stu.admissionYear || '—'}</dd></div>
                    <div><dt className="text-slate-400">Registration No</dt><dd className="mt-0.5 font-mono font-semibold text-slate-900">{stu.registrationNo || '—'}</dd></div>
                    <div className="sm:col-span-2"><dt className="text-slate-400">Previous School</dt><dd className="mt-0.5 font-medium text-slate-900">{stu.previousSchoolName || '—'}</dd></div>
                    <div><dt className="text-slate-400">Previous School Address</dt><dd className="mt-0.5 font-medium text-slate-900">{stu.previousSchoolAddress || '—'}</dd></div>
                  </dl>
                </section>
              )}

              {/* Academic History */}
              {tab === 'academic' && (
                <div className="space-y-3">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => void handleSnapshotHistory()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Snapshot Current Class History
                    </button>
                  </div>
                  {data.academicHistory.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500">No historical class records saved yet.</p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-600">
                          <tr>
                            <th className="px-3 py-2 font-semibold">Academic Year</th>
                            <th className="px-3 py-2 font-semibold">Class / Section</th>
                            <th className="px-3 py-2 font-semibold">Roll</th>
                            <th className="px-3 py-2 font-semibold">Type</th>
                            <th className="px-3 py-2 font-semibold">Marks / Grade</th>
                            <th className="px-3 py-2 font-semibold">Attendance</th>
                            <th className="px-3 py-2 font-semibold">Promoted To</th>
                            <th className="px-3 py-2 font-semibold">Lock</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.academicHistory.map((h) => (
                            <tr key={h.id}>
                              <td className="px-3 py-2 font-medium">{h.academicYear}</td>
                              <td className="px-3 py-2">{h.className}{h.sectionName ? ` · ${h.sectionName}` : ''}</td>
                              <td className="px-3 py-2">{h.rollNo || '—'}</td>
                              <td className="px-3 py-2">{h.enrollmentType}</td>
                              <td className="px-3 py-2">
                                {h.percentage !== null ? `${h.percentage}% (${h.grade || '—'}, GPA ${h.gpa ?? '—'})` : '—'}
                              </td>
                              <td className="px-3 py-2">{h.attendanceRate !== null ? `${h.attendanceRate}%` : '—'}</td>
                              <td className="px-3 py-2">{h.promotedToClass || '—'}</td>
                              <td className="px-3 py-2">
                                {h.isLocked ? (
                                  <span className="inline-flex items-center gap-1 text-emerald-700"><Lock className="h-3 w-3" /> Locked</span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-slate-400"><Unlock className="h-3 w-3" /> Open</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Exam Results */}
              {tab === 'exams' && (
                <div className="space-y-4">
                  {data.examResults.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">
                      No published examination records found for this student.
                    </p>
                  ) : (
                    data.examResults.map((exam) => (
                      <div key={exam.examinationId} className="rounded-xl border border-slate-200 p-4">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-900">{exam.examinationName}</h4>
                            <p className="text-xs text-slate-500">
                              {exam.examType} · {exam.className} · {formatDateByMode(exam.examDate, mode)}
                            </p>
                          </div>
                          <div className="text-right text-xs">
                            <p className="font-bold text-slate-900">
                              {exam.totalMarks} / {exam.maxTotalMarks} ({exam.percentage.toFixed(1)}%)
                            </p>
                            <p className={exam.passStatus === 'Pass' ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                              Grade {exam.grade} · GPA {exam.gpa.toFixed(2)} · {exam.passStatus}
                            </p>
                          </div>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 text-slate-600">
                              <tr>
                                <th className="px-3 py-1.5">Code</th>
                                <th className="px-3 py-1.5">Subject</th>
                                <th className="px-3 py-1.5 text-center">Full</th>
                                <th className="px-3 py-1.5 text-center">Obtained</th>
                                <th className="px-3 py-1.5 text-center">Grade</th>
                                <th className="px-3 py-1.5 text-center">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {exam.subjects.map((sub) => (
                                <tr key={sub.subjectId}>
                                  <td className="px-3 py-1.5 font-mono">{sub.subjectCode}</td>
                                  <td className="px-3 py-1.5">{sub.subjectName}</td>
                                  <td className="px-3 py-1.5 text-center">{sub.maxMarks}</td>
                                  <td className="px-3 py-1.5 text-center font-semibold">{sub.isAbsent ? 'AB' : sub.marksObtained}</td>
                                  <td className="px-3 py-1.5 text-center font-semibold">{sub.grade}</td>
                                  <td className="px-3 py-1.5 text-center">{sub.status}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Attendance */}
              {tab === 'attendance' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    {[
                      { label: 'Total Days', value: data.attendance.totalDays },
                      { label: 'Present', value: data.attendance.presentCount },
                      { label: 'Absent', value: data.attendance.absentCount },
                      { label: 'Late', value: data.attendance.lateCount },
                      { label: 'Rate', value: formatPercent(data.attendance.attendanceRate) },
                    ].map((s) => (
                      <div key={s.label} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
                        <p className="text-[11px] text-slate-500">{s.label}</p>
                        <p className="mt-1 text-base font-bold text-slate-900">{s.value}</p>
                      </div>
                    ))}
                  </div>
                  {data.attendance.monthly.length > 0 && (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-600">
                          <tr>
                            <th className="px-3 py-2">Month</th>
                            <th className="px-3 py-2 text-center">Total</th>
                            <th className="px-3 py-2 text-center">Present</th>
                            <th className="px-3 py-2 text-center">Absent</th>
                            <th className="px-3 py-2 text-center">Late</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.attendance.monthly.map((m) => (
                            <tr key={m.month}>
                              <td className="px-3 py-2 font-mono font-medium">{m.month}</td>
                              <td className="px-3 py-2 text-center">{m.total}</td>
                              <td className="px-3 py-2 text-center text-emerald-700">{m.present}</td>
                              <td className="px-3 py-2 text-center text-rose-700">{m.absent}</td>
                              <td className="px-3 py-2 text-center text-amber-700">{m.late}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Finance */}
              {tab === 'finance' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] text-slate-500">Total Billed</p>
                      <p className="mt-1 text-sm font-bold">{formatCurrency(data.finance.totalNet, schoolSettings.currencyCode)}</p>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                      <p className="text-[11px] text-emerald-700">Total Paid</p>
                      <p className="mt-1 text-sm font-bold text-emerald-800">{formatCurrency(data.finance.totalPaid, schoolSettings.currencyCode)}</p>
                    </div>
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                      <p className="text-[11px] text-rose-700">Balance Due</p>
                      <p className="mt-1 text-sm font-bold text-rose-800">{formatCurrency(data.finance.totalDue, schoolSettings.currencyCode)}</p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] text-slate-500">Ledger Status</p>
                      <p className="mt-1 text-sm font-bold">{data.finance.status}</p>
                    </div>
                  </div>
                  {data.finance.payments.length > 0 && (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-600">
                          <tr>
                            <th className="px-3 py-2">Receipt</th>
                            <th className="px-3 py-2">Invoice</th>
                            <th className="px-3 py-2">Method</th>
                            <th className="px-3 py-2 text-right">Amount</th>
                            <th className="px-3 py-2">Date</th>
                            <th className="px-3 py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.finance.payments.map((p) => (
                            <tr key={p.id}>
                              <td className="px-3 py-2 font-mono">{p.receiptNo}</td>
                              <td className="px-3 py-2 font-mono">{p.invoiceNo}</td>
                              <td className="px-3 py-2">{p.paymentMethod}</td>
                              <td className="px-3 py-2 text-right font-semibold">{formatCurrency(p.amount, schoolSettings.currencyCode)}</td>
                              <td className="px-3 py-2">{formatDateByMode(p.paidAt, mode)}</td>
                              <td className="px-3 py-2">{p.isReversed ? 'Reversed' : 'Paid'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Certificates */}
              {tab === 'certificates' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="min-w-[200px] flex-1">
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">Document Type</label>
                      <select
                        value={issueDocType}
                        onChange={(e) => setIssueDocType(e.target.value as CertificateDocumentType)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      >
                        {(Object.keys(CERTIFICATE_TYPE_LABELS) as CertificateDocumentType[]).map((k) => (
                          <option key={k} value={k}>
                            {CERTIFICATE_TYPE_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="min-w-[180px] flex-1">
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">Remarks (Optional)</label>
                      <input
                        type="text"
                        value={issueRemarks}
                        onChange={(e) => setIssueRemarks(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={issuing}
                      onClick={() => void handleIssueCertificate()}
                      className="rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0f4b6b] disabled:opacity-60"
                    >
                      {issuing ? 'Issuing...' : 'Issue & Preview'}
                    </button>
                  </div>
                  {data.certificates.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500">No certificates issued for this student yet.</p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-600">
                          <tr>
                            <th className="px-3 py-2">Certificate No</th>
                            <th className="px-3 py-2">Type</th>
                            <th className="px-3 py-2">Issue Date</th>
                            <th className="px-3 py-2">Issued By</th>
                            <th className="px-3 py-2">Status</th>
                            <th className="px-3 py-2 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.certificates.map((c) => (
                            <tr key={c.id}>
                              <td className="px-3 py-2 font-mono font-semibold">{c.certificateNo}</td>
                              <td className="px-3 py-2">{CERTIFICATE_TYPE_LABELS[c.documentType]}</td>
                              <td className="px-3 py-2">{formatDateByMode(c.issueDate, mode)}</td>
                              <td className="px-3 py-2">{c.issuedByName}</td>
                              <td className="px-3 py-2">{c.verificationStatus}</td>
                              <td className="px-3 py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => void handleOpenCert(c.id)}
                                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50"
                                >
                                  <Printer className="h-3 w-3" /> Preview / Print
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Leaving / Transfer */}
              {tab === 'leaving' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-3">
                    <div><span className="text-slate-400">Current Status</span><p className="font-semibold">{stu.status}</p></div>
                    <div><span className="text-slate-400">Leaving Date</span><p className="font-semibold">{stu.leavingDate ? formatDateByMode(stu.leavingDate, mode) : '—'}</p></div>
                    <div><span className="text-slate-400">Passed Out / Graduation</span><p className="font-semibold">{stu.passedOutYear || stu.graduationYear || '—'}</p></div>
                    <div><span className="text-slate-400">Transfer To</span><p className="font-semibold">{stu.transferToSchool || '—'}</p></div>
                    <div><span className="text-slate-400">TC Number</span><p className="font-mono font-semibold">{stu.transferCertificateNo || '—'}</p></div>
                    <div><span className="text-slate-400">Leaving Reason</span><p className="font-semibold">{stu.leavingReason || '—'}</p></div>
                    {stu.finalResultSummary && (
                      <div className="sm:col-span-3"><span className="text-slate-400">Final Result Summary</span><p className="font-semibold">{stu.finalResultSummary}</p></div>
                    )}
                  </div>
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Lifecycle History</h4>
                    {data.lifecycleEvents.length === 0 ? (
                      <p className="text-xs text-slate-500">No lifecycle status changes recorded yet.</p>
                    ) : (
                      data.lifecycleEvents.map((ev) => (
                        <div key={ev.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900">
                              {ev.fromStatus} → {ev.toStatus}
                            </span>
                            <span className="text-slate-500">
                              {formatDateByMode(ev.effectiveDate, mode)} · by {ev.changedByName || 'System'}
                            </span>
                          </div>
                          {ev.reason && <p className="mt-1 text-slate-600">Reason: {ev.reason}</p>}
                          {ev.transferToSchool && <p className="mt-0.5 text-slate-600">Transfer To: {ev.transferToSchool}</p>}
                          {ev.portalAccessDisabled && (
                            <p className="mt-0.5 text-amber-700">Student portal login deactivated on transition.</p>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* Audit */}
              {tab === 'audit' && (
                <div className="space-y-2">
                  {data.auditLogs.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500">No audit entries matched this student.</p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-600">
                          <tr>
                            <th className="px-3 py-2">When</th>
                            <th className="px-3 py-2">Actor</th>
                            <th className="px-3 py-2">Action</th>
                            <th className="px-3 py-2">Details</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.auditLogs.map((a) => (
                            <tr key={a.id}>
                              <td className="px-3 py-2 whitespace-nowrap">{formatDateByMode(a.occurredAt, mode)}</td>
                              <td className="px-3 py-2">{a.actorUsername} ({a.actorRole})</td>
                              <td className="px-3 py-2 font-mono text-[11px]">{a.action}</td>
                              <td className="px-3 py-2 text-slate-600">{a.targetLabel}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>

      {stu && (
        <LifecycleTransitionModal
          open={lifecycleOpen}
          onClose={() => setLifecycleOpen(false)}
          student={{
            id: stu.id,
            fullName: stu.fullName,
            admissionNo: stu.admissionNo,
            registrationNo: stu.registrationNo,
            status: stu.status,
            className: stu.lastClassName || stu.className,
            sectionName: stu.lastSectionName || stu.sectionName,
            lastAcademicYear: stu.lastAcademicYear,
          }}
          onSuccess={(r) => {
            setFeedback({
              type: 'success',
              text: `Status updated to ${r.status}${r.portalAccessDisabled ? ' (portal login deactivated)' : ''}.`,
            });
            void loadRecord(stu.id);
            onUpdated?.();
          }}
          onError={(msg) => setFeedback({ type: 'error', text: msg })}
        />
      )}

      <PrintableCertificateModal
        open={Boolean(previewCert)}
        onClose={() => setPreviewCert(null)}
        certificate={previewCert}
      />
    </div>
  );
}
