import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  CalendarOff,
  ClipboardCheck,
  Mail,
  Phone,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { LeaveMessageCard } from './LeaveMessageCard';
import { formatCurrency, formatDateShort, formatPercent } from '../../lib/formatters';
import { studentsService } from '../../services/studentsService';
import { hrService } from '../../services/hrService';
import { useAuth } from '../../features/auth/AuthContext';
import type { LeaveRequestDto, StudentProfileDetailDto } from '../../types/domain';

type ProfileTab = 'overview' | 'attendance' | 'results' | 'fees' | 'leaves';

interface StudentProfileModalProps {
  studentId: string | null;
  open: boolean;
  onClose: () => void;
  onLeaveUpdated?: () => void;
}

export function StudentProfileModal({
  studentId,
  open,
  onClose,
  onLeaveUpdated,
}: StudentProfileModalProps) {
  const { user, schoolSettings } = useAuth();
  const [profile, setProfile] = useState<StudentProfileDetailDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<ProfileTab>('overview');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const canReviewLeaves = Boolean(user && ['admin', 'teacher', 'hr'].includes(user.role));

  const loadProfile = useCallback(async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await studentsService.getStudentProfile(id);
      setProfile(data);
    } catch (err) {
      setError((err as { message?: string })?.message || 'Failed to load student profile.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open && studentId) {
      setTab('overview');
      setToastMsg(null);
      void loadProfile(studentId);
    } else if (!open) {
      setProfile(null);
      setError(null);
    }
  }, [open, studentId, loadProfile]);

  const handleReviewLeave = async (
    leave: LeaveRequestDto,
    decision: 'Approved' | 'Rejected',
    remarks: string,
  ) => {
    if (!studentId) return;
    await hrService.reviewLeaveRequest(leave.id, decision, remarks || undefined);
    setToastMsg(`Leave ${decision.toLowerCase()} successfully.`);
    await loadProfile(studentId);
    onLeaveUpdated?.();
  };

  if (!open) return null;

  const stu = profile?.student;
  const pendingLeavesCount = profile?.leaves.filter((l) => l.status === 'Pending').length ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Student Complete Profile</h2>
            <p className="text-xs text-slate-500">
              Personal info, parents, attendance, results, fees &amp; leave messages
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            aria-label="Close student profile"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">Loading student profile...</div>
          ) : error ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <span>{error}</span>
              {studentId && (
                <button
                  type="button"
                  onClick={() => void loadProfile(studentId)}
                  className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  Retry
                </button>
              )}
            </div>
          ) : stu && profile ? (
            <>
              {toastMsg && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
                  {toastMsg}
                </div>
              )}

              {/* Header Summary Card */}
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-5">
                <Avatar src={stu.photoUrl} name={stu.fullName} size="xl" />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-bold text-slate-900">{stu.fullName}</h3>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        stu.status === 'Active'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {stu.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Class <span className="font-semibold text-slate-900">{stu.className} · {stu.sectionName}</span>
                    {' · '}Roll <span className="font-semibold text-slate-900">{stu.rollNo}</span>
                    {' · '}Adm No <span className="font-mono font-semibold text-slate-900">{stu.admissionNo}</span>
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-500">
                    {stu.portalUsername && (
                      <span className="font-mono text-[#0a3b54]">@{stu.portalUsername}</span>
                    )}
                    {stu.classTeacherName && (
                      <span className="inline-flex items-center gap-1.5">
                        Class Teacher:
                        <Avatar src={stu.classTeacherPhotoUrl} name={stu.classTeacherName} size="xs" />
                        <span className="font-medium text-slate-800">{stu.classTeacherName}</span>
                      </span>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-center sm:flex sm:gap-3">
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Attendance</p>
                    <p className="text-sm font-bold text-slate-900">
                      {formatPercent(profile.attendance.attendanceRate)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Results</p>
                    <p className="text-sm font-bold text-slate-900">{profile.results.length}</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Leaves</p>
                    <p className="text-sm font-bold text-slate-900">
                      {profile.leaves.length}
                      {pendingLeavesCount > 0 ? (
                        <span className="ml-1 text-[10px] font-semibold text-amber-600">
                          ({pendingLeavesCount} pending)
                        </span>
                      ) : null}
                    </p>
                  </div>
                </div>
              </div>

              {/* Navigation Tabs */}
              <div className="flex flex-wrap gap-1 border-b border-slate-200 pb-2">
                {(
                  [
                    { key: 'overview', label: 'Overview', icon: User },
                    { key: 'attendance', label: 'Attendance', icon: ClipboardCheck },
                    { key: 'results', label: `Results (${profile.results.length})`, icon: Award },
                    ...(profile.canViewFinance
                      ? [{ key: 'fees' as ProfileTab, label: 'Fees & Dues', icon: Wallet }]
                      : []),
                    {
                      key: 'leaves',
                      label: `Leave Messages (${profile.leaves.length})`,
                      icon: CalendarOff,
                    },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setTab(item.key)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[#0a3b54] text-white'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {/* Tab: Overview */}
              {tab === 'overview' && (
                <div className="grid gap-5 lg:grid-cols-2">
                  <section className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                      <User className="h-3.5 w-3.5" />
                      Personal Details
                    </h4>
                    <dl className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <dt className="text-slate-400">Gender</dt>
                        <dd className="mt-0.5 font-medium text-slate-900">{stu.gender}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Date of Birth</dt>
                        <dd className="mt-0.5 font-medium text-slate-900">{formatDateShort(stu.dateOfBirth)}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Guardian Name</dt>
                        <dd className="mt-0.5 font-medium text-slate-900">{stu.guardianName}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Guardian Phone</dt>
                        <dd className="mt-0.5 font-medium text-slate-900">{stu.guardianPhone}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Admitted On</dt>
                        <dd className="mt-0.5 font-medium text-slate-900">{formatDateShort(stu.admittedAt)}</dd>
                      </div>
                      {stu.portalEmail && (
                        <div>
                          <dt className="text-slate-400">Portal Email</dt>
                          <dd className="mt-0.5 truncate font-medium text-slate-900">{stu.portalEmail}</dd>
                        </div>
                      )}
                    </dl>
                  </section>

                  <section className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                      <Users className="h-3.5 w-3.5" />
                      Linked Parents / Guardians
                    </h4>
                    {profile.parents.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No linked parent portal account yet. Primary contact: {stu.guardianName} ({stu.guardianPhone}).
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {profile.parents.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50 p-2.5"
                          >
                            <Avatar src={p.photoUrl} name={p.fullName} size="md" />
                            <div className="min-w-0 flex-1 text-xs">
                              <p className="font-semibold text-slate-900">
                                {p.fullName}{' '}
                                <span className="font-normal text-slate-500">({p.relationship})</span>
                              </p>
                              <div className="mt-0.5 flex flex-wrap gap-x-3 text-[11px] text-slate-600">
                                <span className="inline-flex items-center gap-1">
                                  <Phone className="h-3 w-3 text-slate-400" />
                                  {p.phone}
                                </span>
                                {p.email && (
                                  <span className="inline-flex items-center gap-1 truncate">
                                    <Mail className="h-3 w-3 text-slate-400" />
                                    {p.email}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {profile.leaves.length > 0 && (
                    <section className="rounded-xl border border-slate-200 p-4 space-y-3 lg:col-span-2">
                      <div className="flex items-center justify-between">
                        <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                          <CalendarOff className="h-3.5 w-3.5" />
                          Latest Leave Message
                        </h4>
                        <button
                          type="button"
                          onClick={() => setTab('leaves')}
                          className="text-xs font-semibold text-[#3b82f6] hover:underline"
                        >
                          View All ({profile.leaves.length}) →
                        </button>
                      </div>
                      <LeaveMessageCard
                        leave={profile.leaves[0]}
                        canReview={canReviewLeaves}
                        onReview={handleReviewLeave}
                      />
                    </section>
                  )}
                </div>
              )}

              {/* Tab: Attendance */}
              {tab === 'attendance' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    {[
                      { label: 'Total Days', val: profile.attendance.totalDays, cls: 'text-slate-900' },
                      { label: 'Present', val: profile.attendance.presentCount, cls: 'text-emerald-700' },
                      { label: 'Absent', val: profile.attendance.absentCount, cls: 'text-red-700' },
                      { label: 'Late', val: profile.attendance.lateCount, cls: 'text-amber-700' },
                      { label: 'Excused', val: profile.attendance.excusedCount, cls: 'text-blue-700' },
                    ].map((s) => (
                      <div key={s.label} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
                        <p className="text-[11px] text-slate-500">{s.label}</p>
                        <p className={`mt-1 text-lg font-bold ${s.cls}`}>{s.val}</p>
                      </div>
                    ))}
                  </div>
                  {profile.attendance.recent.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500">No attendance records yet.</p>
                  ) : (
                    <div className="overflow-hidden rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-500">
                          <tr>
                            <th className="px-4 py-2 font-semibold">Date</th>
                            <th className="px-4 py-2 font-semibold">Status</th>
                            <th className="px-4 py-2 font-semibold">Remarks</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {profile.attendance.recent.map((a) => (
                            <tr key={a.id}>
                              <td className="px-4 py-2 font-medium text-slate-800">{formatDateShort(a.date)}</td>
                              <td className="px-4 py-2">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                    a.status === 'Present'
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : a.status === 'Absent'
                                        ? 'bg-red-50 text-red-700'
                                        : a.status === 'Late'
                                          ? 'bg-amber-50 text-amber-700'
                                          : 'bg-blue-50 text-blue-700'
                                  }`}
                                >
                                  {a.status}
                                </span>
                              </td>
                              <td className="px-4 py-2 text-slate-500">{a.remarks || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Tab: Published Results */}
              {tab === 'results' && (
                <div className="space-y-3">
                  {profile.results.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500">
                      No published exam results yet for this student.
                    </p>
                  ) : (
                    profile.results.map((r) => (
                      <div
                        key={r.examinationId}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{r.examinationName}</p>
                          <p className="text-xs text-slate-500">
                            {r.examType} · {formatDateShort(r.examDate)}
                          </p>
                        </div>
                        <div className="flex items-center gap-4 text-xs">
                          <div className="text-right">
                            <p className="font-semibold text-slate-900">
                              {r.totalMarks} / {r.maxTotalMarks} ({r.percentage}%)
                            </p>
                            <p className="text-slate-500">Grade {r.grade}</p>
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                              r.passStatus === 'Pass'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-red-100 text-red-700'
                            }`}
                          >
                            {r.passStatus}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Tab: Fees */}
              {tab === 'fees' && profile.canViewFinance && profile.finance && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] text-slate-500">Total Billed (Net)</p>
                      <p className="mt-1 text-sm font-bold text-slate-900">
                        {formatCurrency(profile.finance.totalNet, schoolSettings.currencyCode)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                      <p className="text-[11px] text-emerald-700">Total Paid</p>
                      <p className="mt-1 text-sm font-bold text-emerald-800">
                        {formatCurrency(profile.finance.totalPaid, schoolSettings.currencyCode)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                      <p className="text-[11px] text-rose-700">Pending Due</p>
                      <p className="mt-1 text-sm font-bold text-rose-800">
                        {formatCurrency(profile.finance.totalDue, schoolSettings.currencyCode)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] text-slate-500">Fee Status</p>
                      <p className="mt-1 text-sm font-bold text-slate-900">{profile.finance.status}</p>
                    </div>
                  </div>
                  {profile.finance.recentInvoices.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-500">No fee invoices recorded yet.</p>
                  ) : (
                    <div className="overflow-hidden rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-500">
                          <tr>
                            <th className="px-4 py-2 font-semibold">Invoice No</th>
                            <th className="px-4 py-2 font-semibold">Title</th>
                            <th className="px-4 py-2 text-right font-semibold">Net</th>
                            <th className="px-4 py-2 text-right font-semibold">Paid</th>
                            <th className="px-4 py-2 text-right font-semibold">Balance</th>
                            <th className="px-4 py-2 font-semibold">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {profile.finance.recentInvoices.map((inv) => (
                            <tr key={inv.id}>
                              <td className="px-4 py-2 font-mono">{inv.invoiceNo}</td>
                              <td className="px-4 py-2 text-slate-800">{inv.title}</td>
                              <td className="px-4 py-2 text-right">
                                {formatCurrency(inv.netAmount, schoolSettings.currencyCode)}
                              </td>
                              <td className="px-4 py-2 text-right text-emerald-700">
                                {formatCurrency(inv.paidAmount, schoolSettings.currencyCode)}
                              </td>
                              <td className="px-4 py-2 text-right text-rose-700">
                                {formatCurrency(inv.balanceAmount, schoolSettings.currencyCode)}
                              </td>
                              <td className="px-4 py-2 font-medium">{inv.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Tab: Leave Messages */}
              {tab === 'leaves' && (
                <div className="space-y-3">
                  {profile.leaves.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">
                      No leave messages submitted for this student yet.
                    </p>
                  ) : (
                    profile.leaves.map((l) => (
                      <LeaveMessageCard
                        key={l.id}
                        leave={l}
                        canReview={canReviewLeaves}
                        onReview={handleReviewLeave}
                      />
                    ))
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
