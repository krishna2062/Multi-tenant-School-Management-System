import { Link, useLocation } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import type { RoleCode } from '../../types/auth';
import { ROLE_PORTALS } from '../../lib/rbac';

const SEGMENT_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  students: 'Students',
  parents: 'Parents',
  teachers: 'Teachers',
  hr: 'Staff & HR',
  academics: 'Classes & Subjects',
  attendance: 'Attendance',
  timetable: 'Class Routine',
  routine: 'Class Routine',
  exams: 'Exams & Results',
  homework: 'Homework & Assignments',
  finance: 'Fees & Accounts',
  notices: 'Notices & Events',
  reports: 'Reports',
  users: 'Users & Roles',
  settings: 'School Settings',
  profile: 'Profile & Account',
  classes: 'My Classes & Subjects',
  marks: 'Exam Marks Entry',
  performance: 'Student Performance',
  leaves: 'Leave Requests',
  fees: 'Fee Status',
  children: 'Linked Children',
  results: 'Results & Marks',
  staff: 'Staff Directory',
  departments: 'Departments',
  documents: 'Employee Documents',
  payroll: 'Payroll Coordination',
  structures: 'Fee Structures',
  'student-fees': 'Student Fee Records',
  collect: 'Collect Payment',
  payments: 'Payments & Receipts',
  dues: 'Pending Dues',
  discounts: 'Discounts & Adjustments',
  expenses: 'Expense Records',
  schools: 'Schools & Onboarding',
  'school-admins': 'School Admin Logins',
  plans: 'Plans & Quotas',
  'audit-logs': 'Audit Logs',
};

export function Breadcrumbs({ role }: { role: RoleCode }) {
  const location = useLocation();
  const segments = location.pathname.split('/').filter(Boolean);
  const portal = ROLE_PORTALS[role];

  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500">
      <Link
        to={portal.homePath}
        className="font-medium text-slate-600 transition-colors hover:text-slate-900 whitespace-nowrap"
      >
        {portal.portalName}
      </Link>
      {segments.slice(1).map((seg, index) => {
        const path = `/${segments.slice(0, index + 2).join('/')}`;
        const label = SEGMENT_LABELS[seg] ?? seg;
        const isLast = index === segments.slice(1).length - 1;
        return (
          <span key={path} className="flex items-center gap-1.5">
            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
            {isLast ? (
              <span className="font-medium text-slate-900 whitespace-nowrap">{label}</span>
            ) : (
              <Link
                to={path}
                className="hover:text-slate-900 whitespace-nowrap"
              >
                {label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
