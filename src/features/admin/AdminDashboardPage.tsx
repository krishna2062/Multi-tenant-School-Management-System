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
  ClipboardCheck,
  GraduationCap,
  Settings,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { StatCard } from '../../components/dashboard/StatCard';
import { AnalyticsChartCard } from '../../components/dashboard/AnalyticsChartCard';
import { EmptyState, PendingBackendBanner } from '../../components/common/StateViews';
import { formatCount, formatCurrency, formatPercent } from '../../lib/formatters';
import { schoolService } from '../../services/schoolService';
import type { DashboardMetricsDto } from '../../types/domain';
import { useAuth } from '../auth/AuthContext';

export function AdminDashboardPage() {
  const { schoolSettings } = useAuth();
  const [metrics, setMetrics] = useState<DashboardMetricsDto | null>(null);
  const [apiUnavailable, setApiUnavailable] = useState(false);

  const loadSummary = useCallback(async () => {
    try {
      const data = await schoolService.getDashboardMetrics('admin');
      setMetrics(data);
      setApiUnavailable(false);
    } catch {
      setMetrics(null);
      setApiUnavailable(true);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const chartSeries: Array<{ label: string; collected: number; pending: number }> = [];

  return (
    <DashboardLayout
      expectedRole="admin"
      title="Admin Overview"
      subtitle={`${schoolSettings.schoolName} · School-wide metrics and operational controls`}
      actions={
        <>
          <Link
            to="/admin/students"
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Manage Students
          </Link>
          <Link
            to="/admin/settings"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2563eb] whitespace-nowrap shrink-0"
          >
            <Settings className="h-3.5 w-3.5" />
            School Settings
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
          label="Monthly Fee Collection"
          value={formatCurrency(metrics?.monthlyFeeCollection, schoolSettings.currencyCode)}
          helperText={`Outstanding: ${formatCurrency(metrics?.outstandingFeesTotal, schoolSettings.currencyCode)}`}
          icon={<Wallet className="h-5 w-5" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <AnalyticsChartCard
            title="Fee Collection vs. Outstanding Dues"
            subtitle="Monthly financial summary computed from verified payment & invoice records"
            hasData={chartSeries.length > 0}
            emptyDescription="Monthly collection and pending fee analytics will appear here once invoices and payments are recorded in PostgreSQL."
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="collected" fill="#0a3b54" radius={[4, 4, 0, 0]} />
                <Bar dataKey="pending" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </AnalyticsChartCard>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">Quick Administration</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Jump directly to core administrative workflows
          </p>
          <div className="mt-4 divide-y divide-slate-100">
            {[
              { label: 'Admit Students & Issue Logins', to: '/admin/students', icon: GraduationCap },
              { label: 'Configure Classes & Subjects', to: '/admin/academics', icon: BookOpen },
              { label: 'Parent Accounts & Logins', to: '/admin/parents', icon: Users },
              { label: 'Teachers & Staff Logins', to: '/admin/teachers', icon: UserCheck },
              { label: 'Issue User Credentials', to: '/admin/users', icon: Settings },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className="flex items-center justify-between py-3 text-xs font-medium text-slate-700 transition-colors hover:text-[#3b82f6]"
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
        <EmptyState
          icon={<GraduationCap className="h-5 w-5" />}
          title="No recent admissions recorded"
          description="Newly registered students for the active academic session will be listed here from the Students table."
          action={
            <Link
              to="/admin/students"
              className="rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0f4b6b]"
            >
              Open Student Directory
            </Link>
          }
        />
        <EmptyState
          icon={<Wallet className="h-5 w-5" />}
          title="No recent financial transactions"
          description="Verified fee receipts and expense entries will appear here once accounting transactions are recorded."
          action={
            <Link
              to="/admin/finance"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              Open Fees & Accounts
            </Link>
          }
        />
      </div>
    </DashboardLayout>
  );
}
