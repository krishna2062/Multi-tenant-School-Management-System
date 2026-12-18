import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart,
  Bar,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BookOpen,
  Briefcase,
  ClipboardCheck,
  GraduationCap,
  KeyRound,
  Plus,
  Settings,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { StatCard } from '../../components/dashboard/StatCard';
import { AnalyticsChartCard } from '../../components/dashboard/AnalyticsChartCard';
import { PendingBackendBanner } from '../../components/common/StateViews';
import { ToastContainer } from '../../components/common/ToastContainer';
import { useToastState } from '../../hooks/useToast';
import { formatCount, formatCurrency, formatPercent } from '../../lib/formatters';
import { financeService } from '../../services/financeService';
import { schoolService } from '../../services/schoolService';
import { studentsService } from '../../services/studentsService';
import type {
  DashboardMetricsDto,
  FinanceSummaryDto,
  StudentDto,
} from '../../types/domain';
import { useAuth } from '../auth/AuthContext';
import { StudentAdmissionModal } from './StudentAdmissionModal';

export function AdminDashboardPage() {
  const { schoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const [metrics, setMetrics] = useState<DashboardMetricsDto | null>(null);
  const [recentStudents, setRecentStudents] = useState<StudentDto[]>([]);
  const [financeSummary, setFinanceSummary] = useState<FinanceSummaryDto | null>(null);
  const [apiUnavailable, setApiUnavailable] = useState(false);
  const [admissionOpen, setAdmissionOpen] = useState(false);

  const loadSummary = useCallback(async () => {
    try {
      const [metricsData, studentsRes, finData] = await Promise.all([
        schoolService.getDashboardMetrics('admin'),
        studentsService.listStudents({ page: 1, pageSize: 6 }),
        financeService.getSummary(),
      ]);
      setMetrics(metricsData);
      setRecentStudents(studentsRes.items);
      setFinanceSummary(finData);
      setApiUnavailable(false);
    } catch {
      setMetrics(null);
      setApiUnavailable(true);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const totals = financeSummary?.totals;
  const hasFinanceData = Boolean(
    totals &&
      (totals.totalBilled > 0 || totals.totalCollected > 0 || totals.totalExpenses > 0),
  );

  const chartSeries = hasFinanceData && totals
    ? [
        { label: 'Billed', amount: totals.totalBilled },
        { label: 'Collected', amount: totals.totalCollected },
        { label: 'Pending Dues', amount: totals.totalPending },
        { label: 'Expenses', amount: totals.totalExpenses },
      ]
    : [];

  return (
    <DashboardLayout
      expectedRole="admin"
      title="Admin Overview"
      subtitle={`${schoolSettings.schoolName} · School-wide metrics, student admissions, and staff oversight`}
      actions={
        <>
          <button
            type="button"
            onClick={() => setAdmissionOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2563eb] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Admit Student
          </button>
          <Link
            to="/admin/students"
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Student Directory
          </Link>
          <Link
            to="/admin/settings"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Settings className="h-3.5 w-3.5" />
            Settings
          </Link>
        </>
      }
    >
      {apiUnavailable && (
        <PendingBackendBanner
          moduleLabel="Admin Dashboard"
          onRetry={() => void loadSummary()}
        />
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Enrolled Students"
          value={formatCount(metrics?.totalStudents)}
          helperText="Active session enrollment"
          icon={<GraduationCap className="h-5 w-5" />}
        />
        <StatCard
          label="Teaching & Non-Teaching Staff"
          value={formatCount(metrics?.totalEmployees)}
          helperText={`${formatCount(metrics?.totalTeachers)} teachers assigned`}
          icon={<UserCheck className="h-5 w-5" />}
        />
        <StatCard
          label="Today's Attendance"
          value={formatPercent(metrics?.todayAttendancePercent)}
          helperText={`${formatCount(metrics?.totalClasses)} active classes`}
          icon={<ClipboardCheck className="h-5 w-5" />}
        />
        <StatCard
          label="Total Fee Collection"
          value={formatCurrency(
            totals?.totalCollected ?? metrics?.monthlyFeeCollection,
            schoolSettings.currencyCode,
          )}
          helperText={`Pending: ${formatCurrency(
            totals?.totalPending ?? metrics?.outstandingFeesTotal,
            schoolSettings.currencyCode,
          )}`}
          icon={<Wallet className="h-5 w-5" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <AnalyticsChartCard
            title="School Financial Summary (Billed vs. Collected vs. Expenses)"
            subtitle="Live totals computed from student invoices, payment receipts, and expense vouchers"
            hasData={chartSeries.length > 0}
            emptyDescription="Collection, pending dues, and expense charts will appear automatically as invoices, payments, and expenses are recorded."
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="amount" fill="#0a3b54" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </AnalyticsChartCard>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">Quick Administration</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Jump directly to core school setup &amp; login workflows
          </p>
          <div className="mt-4 divide-y divide-slate-100">
            {[
              { label: 'Admit Students & Issue Accounts', to: '/admin/students', icon: GraduationCap },
              { label: 'Staff, HR & Accountant Logins', to: '/admin/hr', icon: Briefcase },
              { label: 'Teachers & Faculty Logins', to: '/admin/teachers', icon: UserCheck },
              { label: 'Fees, Dues & Expense Ledger', to: '/admin/finance', icon: Wallet },
              { label: 'Configure Classes & Subjects', to: '/admin/academics', icon: BookOpen },
              { label: 'Parent Accounts & Logins', to: '/admin/parents', icon: Users },
              { label: 'Manage All User Accounts', to: '/admin/users', icon: KeyRound },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className="flex items-center justify-between py-2.5 text-xs font-medium text-slate-700 transition-colors hover:text-[#3b82f6]"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 text-[#0a3b54]" />
                    {item.label}
                  </span>
                  <span aria-hidden="true" className="text-slate-400">
                    →
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Student Admission Section directly on School Admin Dashboard */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Student Admission &amp; Portal Accounts
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Admit students directly, create student/parent logins, and track recent enrollments
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAdmissionOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#3b82f6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2563eb]"
              >
                <Plus className="h-3.5 w-3.5" />
                New Admission
              </button>
              <Link
                to="/admin/students"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                View All
              </Link>
            </div>
          </div>

          {recentStudents.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-xs font-medium text-slate-700">No students admitted yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Click &ldquo;New Admission&rdquo; above to admit your first student and create their portal account.
              </p>
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3">Adm No</th>
                    <th className="py-2 pr-3">Student</th>
                    <th className="py-2 pr-3">Class</th>
                    <th className="py-2 pr-3">Student Account</th>
                    <th className="py-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentStudents.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-600">
                        {s.admissionNo}
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">
                        {s.firstName} {s.lastName}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600">
                        {s.className} · {s.sectionName}
                      </td>
                      <td className="py-2.5 pr-3">
                        {s.portalUsername ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700">
                            @{s.portalUsername}
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">No login</span>
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        <span
                          className={`text-[11px] font-semibold ${
                            s.status === 'Active' ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Financial & Expense Breakdown Snapshot */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                School Cashflow &amp; Expense Breakdown
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Collections, pending student dues, expenses by category, and net school balance
              </p>
            </div>
            <Link
              to="/admin/finance"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Open Finance Ledger
            </Link>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
              <p className="text-[11px] font-medium text-slate-500">Total Billed</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {formatCurrency(totals?.totalBilled, schoolSettings.currencyCode)}
              </p>
            </div>
            <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 p-3">
              <p className="text-[11px] font-medium text-emerald-700">Total Collected</p>
              <p className="mt-1 text-sm font-semibold text-emerald-800">
                {formatCurrency(totals?.totalCollected, schoolSettings.currencyCode)}
              </p>
            </div>
            <div className="rounded-lg border border-amber-100 bg-amber-50/60 p-3">
              <p className="text-[11px] font-medium text-amber-700">Pending Dues</p>
              <p className="mt-1 text-sm font-semibold text-amber-800">
                {formatCurrency(totals?.totalPending, schoolSettings.currencyCode)}
              </p>
            </div>
            <div className="rounded-lg border border-rose-100 bg-rose-50/60 p-3">
              <p className="text-[11px] font-medium text-rose-700">Total Expenses</p>
              <p className="mt-1 text-sm font-semibold text-rose-800">
                {formatCurrency(totals?.totalExpenses, schoolSettings.currencyCode)}
              </p>
            </div>
            <div className="col-span-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:col-span-2">
              <p className="text-[11px] font-medium text-slate-500">
                Net Balance (Collected − Expenses)
              </p>
              <p className="mt-1 text-sm font-semibold text-[#0a3b54]">
                {formatCurrency(totals?.netBalance, schoolSettings.currencyCode)}
              </p>
            </div>
          </div>

          <div className="mt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Expense Breakdown (Where Spent)
            </p>
            {!financeSummary || financeSummary.expensesByCategory.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No expenses recorded yet. Record vouchers in Finance or Accountant portal to track spending by category.
              </p>
            ) : (
              <div className="mt-2 divide-y divide-slate-100">
                {financeSummary.expensesByCategory.slice(0, 5).map((cat) => (
                  <div
                    key={cat.category}
                    className="flex items-center justify-between py-2 text-xs"
                  >
                    <span className="font-medium text-slate-700">
                      {cat.category}{' '}
                      <span className="text-[11px] text-slate-400">({cat.count} vouchers)</span>
                    </span>
                    <span className="font-semibold text-slate-900">
                      {formatCurrency(cat.totalAmount, schoolSettings.currencyCode)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      <StudentAdmissionModal
        isOpen={admissionOpen}
        onClose={() => setAdmissionOpen(false)}
        onSuccess={(student) => {
          pushToast({
            variant: 'success',
            title: 'Student Admitted',
            description: `${student.firstName} ${student.lastName} (${student.admissionNo}) admitted${
              student.portalUsername ? ` with login @${student.portalUsername}` : ''
            }.`,
          });
          void loadSummary();
        }}
        onError={(message) => {
          pushToast({
            variant: 'error',
            title: 'Admission Failed',
            description: message,
          });
        }}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
