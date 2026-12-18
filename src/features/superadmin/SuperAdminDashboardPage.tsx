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
  Bell,
  Building2,
  GraduationCap,
  KeyRound,
  Layers,
  Settings,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { StatCard } from '../../components/dashboard/StatCard';
import { AnalyticsChartCard } from '../../components/dashboard/AnalyticsChartCard';
import { EmptyState, PendingBackendBanner } from '../../components/common/StateViews';
import { formatCount } from '../../lib/formatters';
import { superAdminService } from '../../services/superAdminService';
import type { SuperAdminMetricsDto } from '../../types/domain';

export function SuperAdminDashboardPage() {
  const [metrics, setMetrics] = useState<SuperAdminMetricsDto | null>(null);
  const [apiUnavailable, setApiUnavailable] = useState(false);

  const loadSummary = useCallback(async () => {
    try {
      const data = await superAdminService.getMetrics();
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

  const chartSeries: Array<{ school: string; students: number; teachers: number }> = [];

  return (
    <DashboardLayout
      expectedRole="superadmin"
      title="Super Admin Overview"
      subtitle="Central platform governance: multi-school onboarding, School Admin credentials, subscriptions & audit oversight"
      actions={
        <>
          <Link
            to="/superadmin/school-admins"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <KeyRound className="h-3.5 w-3.5" />
            School Admin Logins
          </Link>
          <Link
            to="/superadmin/schools"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2563eb] whitespace-nowrap shrink-0"
          >
            <Building2 className="h-3.5 w-3.5" />
            Register School
          </Link>
        </>
      }
    >
      {apiUnavailable && (
        <PendingBackendBanner
          moduleLabel="Super Admin Console"
          onRetry={() => void loadSummary()}
        />
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Registered Schools"
          value={formatCount(metrics?.totalSchools)}
          helperText={`${formatCount(metrics?.activeSchools)} active · ${formatCount(metrics?.suspendedSchools)} suspended`}
          icon={<Building2 className="h-5 w-5" />}
        />
        <StatCard
          label="School Admin Accounts"
          value={formatCount(metrics?.totalSchoolAdmins)}
          helperText="Issued & controlled by Super Admin"
          icon={<KeyRound className="h-5 w-5" />}
        />
        <StatCard
          label="Platform Students"
          value={formatCount(metrics?.totalStudentsAllSchools)}
          helperText={`${formatCount(metrics?.totalParentsAllSchools)} linked parents`}
          icon={<GraduationCap className="h-5 w-5" />}
        />
        <StatCard
          label="Platform Teachers"
          value={formatCount(metrics?.totalTeachersAllSchools)}
          helperText={`${formatCount(metrics?.activeSubscriptionsCount)} active subscriptions`}
          icon={<UserCheck className="h-5 w-5" />}
        />
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-900">
          Credential Issuance Hierarchy
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Strict role-based credential provisioning enforced across every tenant school:
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold text-[#0a3b54]">1. Super Admin → School Admin</p>
            <p className="mt-1 text-xs text-slate-600">
              Super Admin registers each school tenant and issues the School Admin&apos;s username &amp; password.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold text-[#0a3b54]">2. School Admin → Teachers &amp; Staff</p>
            <p className="mt-1 text-xs text-slate-600">
              Each School Admin provisions usernames &amp; passwords for Teachers, HR Managers, and Accountants in their school.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold text-[#0a3b54]">3. School Admin → Students &amp; Parents</p>
            <p className="mt-1 text-xs text-slate-600">
              School Admin creates Student and Parent/Guardian portal usernames &amp; passwords scoped to their school.
            </p>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <AnalyticsChartCard
            title="Enrollment & Faculty Distribution Across Schools"
            subtitle="Live tenant comparison aggregated from PostgreSQL across registered schools"
            hasData={chartSeries.length > 0}
            emptyDescription="Multi-school enrollment and staff distribution charts will appear here once schools and users are saved in PostgreSQL."
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="school" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="students" fill="#0a3b54" radius={[4, 4, 0, 0]} />
                <Bar dataKey="teachers" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </AnalyticsChartCard>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">Platform Quick Actions</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Jump directly to Super Admin controls
          </p>
          <div className="mt-4 divide-y divide-slate-100">
            {[
              { label: 'Register School & Admin Login', to: '/superadmin/schools', icon: Building2 },
              { label: 'Manage School Admin Credentials', to: '/superadmin/school-admins', icon: KeyRound },
              { label: 'Subscription Plans & Quotas', to: '/superadmin/plans', icon: Layers },
              { label: 'Publish Global Notice', to: '/superadmin/notices', icon: Bell },
              { label: 'Security & Credential Audit Logs', to: '/superadmin/audit-logs', icon: ShieldCheck },
              { label: 'Global Platform Settings', to: '/superadmin/settings', icon: Settings },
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
          icon={<Building2 className="h-5 w-5" />}
          title="No schools onboarded yet"
          description="Registered schools and their primary School Admin usernames will appear here once stored in PostgreSQL."
          action={
            <Link
              to="/superadmin/schools"
              className="rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0f4b6b]"
            >
              Open Schools Directory
            </Link>
          }
        />
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="No credential events logged yet"
          description="School Admin account provisioning, password resets, and school status changes will be audited here."
          action={
            <Link
              to="/superadmin/audit-logs"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              View Audit Logs
            </Link>
          }
        />
      </div>
    </DashboardLayout>
  );
}
