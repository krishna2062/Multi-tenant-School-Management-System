import type { PermissionCode, RoleCode } from '../types/auth';
import type { NavGroup, RolePortalMeta } from '../types/navigation';

export const SCHOOL_CREATABLE_ROLES: Array<{
  role: 'teacher' | 'student' | 'parent' | 'hr' | 'accountant' | 'exam_section';
  label: string;
}> = [
  { role: 'teacher', label: 'Teacher' },
  { role: 'student', label: 'Student' },
  { role: 'parent', label: 'Parent / Guardian' },
  { role: 'hr', label: 'HR Manager' },
  { role: 'accountant', label: 'Accountant' },
  { role: 'exam_section', label: 'Exam Section' },
];

export const ROLE_PORTALS: Record<RoleCode, RolePortalMeta> = {
  superadmin: {
    role: 'superadmin',
    label: 'Super Admin',
    portalName: 'Super Admin Console',
    homePath: '/superadmin/dashboard',
    accentNote: 'Multi-school provisioning, school admin credentials, plans & platform governance',
  },
  admin: {
    role: 'admin',
    label: 'School Admin',
    portalName: 'Admin Control Desk',
    homePath: '/admin/dashboard',
    accentNote: 'School-wide administration, teacher/student/parent accounts, academics & settings',
  },
  teacher: {
    role: 'teacher',
    label: 'Teacher',
    portalName: 'Faculty & Class Desk',
    homePath: '/teacher/dashboard',
    accentNote: 'Assigned classes, attendance, homework & marks entry',
  },
  student: {
    role: 'student',
    label: 'Student',
    portalName: 'Student Portal',
    homePath: '/student/dashboard',
    accentNote: 'Personal attendance, routine, homework, results & fees',
  },
  parent: {
    role: 'parent',
    label: 'Parent / Guardian',
    portalName: 'Parent Portal',
    homePath: '/parent/dashboard',
    accentNote: 'Linked children progress, attendance, fees & notices',
  },
  hr: {
    role: 'hr',
    label: 'HR Manager',
    portalName: 'HR & Staff Desk',
    homePath: '/hr/dashboard',
    accentNote: 'Employees, departments, staff attendance & leave approvals',
  },
  accountant: {
    role: 'accountant',
    label: 'Accountant',
    portalName: 'Accounts & Billing Desk',
    homePath: '/accountant/dashboard',
    accentNote: 'Fee structures, invoices, receipts, dues & expenses',
  },
  exam_section: {
    role: 'exam_section',
    label: 'Exam Section',
    portalName: 'Examination Controller Desk',
    homePath: '/exam/dashboard',
    accentNote: 'Exam notices, exam routines, student details, marks recheck & final result publishing',
  },
};

export const ROLE_PERMISSIONS: Record<RoleCode, PermissionCode[]> = {
  superadmin: [
    'platform.schools.manage',
    'platform.admins.manage',
    'platform.plans.manage',
    'platform.notices.manage',
    'platform.audit.read',
    'platform.settings.manage',
    'users.manage',
    'roles.manage',
    'audit.read',
    'reports.view',
  ],
  admin: [
    'users.manage',
    'roles.manage',
    'settings.manage',
    'audit.read',
    'sessions.manage',
    'classes.manage',
    'subjects.manage',
    'timetable.manage',
    'student.read',
    'student.create',
    'student.update',
    'student.delete',
    'parent.manage',
    'attendance.read',
    'attendance.create',
    'attendance.update',
    'exam.manage',
    'marks.enter',
    'results.publish',
    'results.read',
    'homework.manage',
    'fees.structure.manage',
    'fees.read',
    'fees.collect',
    'fees.refund',
    'expenses.manage',
    'hr.manage',
    'employee.attendance',
    'leave.request',
    'leave.approve',
    'payroll.manage',
    'notices.manage',
    'events.manage',
    'reports.view',
    'alumni.manage',
    'certificates.issue',
  ],
  teacher: [
    'classes.manage',
    'subjects.manage',
    'timetable.manage',
    'student.read',
    'attendance.read',
    'attendance.create',
    'attendance.update',
    'marks.enter',
    'results.read',
    'homework.manage',
    'leave.request',
    'leave.approve',
    'notices.manage',
    'reports.view',
  ],
  student: [
    'student.read',
    'attendance.read',
    'results.read',
    'assignment.submit',
    'fees.read',
    'leave.request',
    'reports.view',
  ],
  parent: [
    'student.read',
    'parent.manage',
    'attendance.read',
    'results.read',
    'fees.read',
    'leave.request',
    'reports.view',
  ],
  hr: [
    'hr.manage',
    'employee.attendance',
    'leave.request',
    'leave.approve',
    'payroll.manage',
    'notices.manage',
    'reports.view',
  ],
  accountant: [
    'audit.read',
    'student.read',
    'fees.structure.manage',
    'fees.read',
    'fees.collect',
    'fees.refund',
    'expenses.manage',
    'payroll.manage',
    'leave.request',
    'reports.view',
  ],
  exam_section: [
    'student.read',
    'exam.manage',
    'marks.enter',
    'results.publish',
    'results.read',
    'notices.manage',
    'leave.request',
    'reports.view',
  ],
};

export function hasPermission(role: RoleCode | undefined, permission: PermissionCode): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role].includes(permission);
}

export const ROLE_NAVIGATION: Record<RoleCode, NavGroup[]> = {
  superadmin: [
    {
      groupLabel: 'Platform Control',
      items: [
        { id: 'sa-dashboard', label: 'Overview', path: '/superadmin/dashboard', icon: 'LayoutDashboard' },
        { id: 'sa-schools', label: 'Schools & Onboarding', path: '/superadmin/schools', icon: 'Building2' },
        { id: 'sa-admins', label: 'School Admin Logins', path: '/superadmin/school-admins', icon: 'KeyRound' },
      ],
    },
    {
      groupLabel: 'Subscriptions & Oversight',
      items: [
        { id: 'sa-plans', label: 'Plans & Quotas', path: '/superadmin/plans', icon: 'Layers' },
        { id: 'sa-notices', label: 'Global Notices', path: '/superadmin/notices', icon: 'Bell' },
        { id: 'sa-audit', label: 'Audit Logs', path: '/superadmin/audit-logs', icon: 'ShieldCheck' },
      ],
    },
    {
      groupLabel: 'System',
      items: [
        { id: 'sa-settings', label: 'Platform Settings', path: '/superadmin/settings', icon: 'Settings' },
        { id: 'sa-profile', label: 'My Profile', path: '/superadmin/profile', icon: 'UserCircle' },
      ],
    },
  ],
  admin: [
    {
      groupLabel: 'Overview',
      items: [
        { id: 'admin-dashboard', label: 'Dashboard', path: '/admin/dashboard', icon: 'LayoutDashboard' },
      ],
    },
    {
      groupLabel: 'Student Management',
      items: [
        { id: 'admin-students', label: 'Active Students', path: '/admin/students', icon: 'GraduationCap' },
        { id: 'admin-promotions', label: 'Yearly Promotion', path: '/admin/promotions', icon: 'ArrowUpRight' },
        { id: 'admin-alumni', label: 'Alumni & Former Students', path: '/admin/alumni', icon: 'Archive' },
        { id: 'admin-student-history', label: 'Student Academic History', path: '/admin/student-history', icon: 'History' },
        { id: 'admin-certificates', label: 'Certificates & Transcripts', path: '/admin/certificates', icon: 'FileBadge' },
        { id: 'admin-batches', label: 'Batch Management', path: '/admin/batches', icon: 'FolderKanban' },
      ],
    },
    {
      groupLabel: 'People & Staff',
      items: [
        { id: 'admin-parents', label: 'Parents', path: '/admin/parents', icon: 'Users' },
        { id: 'admin-teachers', label: 'Teachers', path: '/admin/teachers', icon: 'UserCheck' },
        { id: 'admin-hr', label: 'Staff & HR', path: '/admin/hr', icon: 'Briefcase' },
      ],
    },
    {
      groupLabel: 'Academics',
      items: [
        { id: 'admin-academics', label: 'Classes & Subjects', path: '/admin/academics', icon: 'BookOpen' },
        { id: 'admin-attendance', label: 'Attendance', path: '/admin/attendance', icon: 'ClipboardCheck' },
        { id: 'admin-timetable', label: 'Class Routine', path: '/admin/timetable', icon: 'CalendarClock' },
        { id: 'admin-exams', label: 'Exams & Results', path: '/admin/exams', icon: 'FileSpreadsheet' },
        { id: 'admin-homework', label: 'Homework', path: '/admin/homework', icon: 'NotebookPen' },
      ],
    },
    {
      groupLabel: 'Finance & Communication',
      items: [
        { id: 'admin-finance', label: 'Fees & Accounts', path: '/admin/finance', icon: 'Wallet' },
        { id: 'admin-leaves', label: 'Leave Messages', path: '/admin/leaves', icon: 'CalendarOff' },
        { id: 'admin-notices', label: 'Notices & Events', path: '/admin/notices', icon: 'Bell' },
        { id: 'admin-reports', label: 'Reports', path: '/admin/reports', icon: 'BarChart3' },
      ],
    },
    {
      groupLabel: 'Administration',
      items: [
        { id: 'admin-users', label: 'Users & Credentials', path: '/admin/users', icon: 'KeyRound' },
        { id: 'admin-settings', label: 'School Settings', path: '/admin/settings', icon: 'Settings' },
        { id: 'admin-profile', label: 'My Profile', path: '/admin/profile', icon: 'UserCircle' },
      ],
    },
  ],
  teacher: [
    {
      groupLabel: 'Teaching Desk',
      items: [
        { id: 'teacher-dashboard', label: 'Dashboard', path: '/teacher/dashboard', icon: 'LayoutDashboard' },
        { id: 'teacher-classes', label: 'My Classes & Subjects', path: '/teacher/classes', icon: 'BookOpen' },
        { id: 'teacher-students', label: 'Student Lists', path: '/teacher/students', icon: 'GraduationCap' },
        { id: 'teacher-routine', label: 'Class Routine', path: '/teacher/routine', icon: 'CalendarClock' },
      ],
    },
    {
      groupLabel: 'Daily Operations',
      items: [
        { id: 'teacher-attendance', label: 'Attendance Entry', path: '/teacher/attendance', icon: 'ClipboardCheck' },
        { id: 'teacher-homework', label: 'Homework & Assignments', path: '/teacher/homework', icon: 'NotebookPen' },
        { id: 'teacher-marks', label: 'Exam Marks Entry', path: '/teacher/marks', icon: 'FileSpreadsheet' },
        { id: 'teacher-performance', label: 'Student Performance', path: '/teacher/performance', icon: 'TrendingUp' },
      ],
    },
    {
      groupLabel: 'Personal',
      items: [
        { id: 'teacher-notices', label: 'Notices', path: '/teacher/notices', icon: 'Bell' },
        { id: 'teacher-leaves', label: 'Leave Requests', path: '/teacher/leaves', icon: 'CalendarOff' },
        { id: 'teacher-profile', label: 'My Profile', path: '/teacher/profile', icon: 'UserCircle' },
      ],
    },
  ],
  student: [
    {
      groupLabel: 'My Academics',
      items: [
        { id: 'student-dashboard', label: 'Dashboard', path: '/student/dashboard', icon: 'LayoutDashboard' },
        { id: 'student-academics', label: 'Class & Subjects', path: '/student/academics', icon: 'BookOpen' },
        { id: 'student-routine', label: 'Class Routine', path: '/student/routine', icon: 'CalendarClock' },
        { id: 'student-attendance', label: 'Attendance History', path: '/student/attendance', icon: 'ClipboardCheck' },
      ],
    },
    {
      groupLabel: 'Coursework & Exams',
      items: [
        { id: 'student-homework', label: 'Homework & Assignments', path: '/student/homework', icon: 'NotebookPen' },
        { id: 'student-exams', label: 'Exam Schedule & Results', path: '/student/exams', icon: 'Award' },
      ],
    },
    {
      groupLabel: 'Finance & Personal',
      items: [
        { id: 'student-fees', label: 'Fee Status', path: '/student/fees', icon: 'Wallet' },
        { id: 'student-notices', label: 'Notices & Events', path: '/student/notices', icon: 'Bell' },
        { id: 'student-leaves', label: 'Leave Requests', path: '/student/leaves', icon: 'CalendarOff' },
        { id: 'student-profile', label: 'Account Settings', path: '/student/profile', icon: 'UserCircle' },
      ],
    },
  ],
  parent: [
    {
      groupLabel: 'Family Portal',
      items: [
        { id: 'parent-dashboard', label: 'Dashboard', path: '/parent/dashboard', icon: 'LayoutDashboard' },
        { id: 'parent-children', label: 'Linked Children', path: '/parent/children', icon: 'Users' },
      ],
    },
    {
      groupLabel: 'Child Progress',
      items: [
        { id: 'parent-academics', label: 'Academics & Routine', path: '/parent/academics', icon: 'BookOpen' },
        { id: 'parent-attendance', label: 'Attendance Overview', path: '/parent/attendance', icon: 'ClipboardCheck' },
        { id: 'parent-homework', label: 'Homework', path: '/parent/homework', icon: 'NotebookPen' },
        { id: 'parent-results', label: 'Results & Marks', path: '/parent/results', icon: 'Award' },
      ],
    },
    {
      groupLabel: 'Fees & Updates',
      items: [
        { id: 'parent-fees', label: 'Fees & Payment History', path: '/parent/fees', icon: 'Wallet' },
        { id: 'parent-leaves', label: 'Leave Requests', path: '/parent/leaves', icon: 'CalendarOff' },
        { id: 'parent-notices', label: 'School Notices', path: '/parent/notices', icon: 'Bell' },
        { id: 'parent-profile', label: 'Parent Profile', path: '/parent/profile', icon: 'UserCircle' },
      ],
    },
  ],
  hr: [
    {
      groupLabel: 'Human Resources',
      items: [
        { id: 'hr-dashboard', label: 'Dashboard', path: '/hr/dashboard', icon: 'LayoutDashboard' },
        { id: 'hr-staff', label: 'Staff Directory', path: '/hr/staff', icon: 'Briefcase' },
        { id: 'hr-departments', label: 'Departments', path: '/hr/departments', icon: 'Building2' },
        { id: 'hr-documents', label: 'Employee Documents', path: '/hr/documents', icon: 'FolderOpen' },
      ],
    },
    {
      groupLabel: 'Attendance & Payroll',
      items: [
        { id: 'hr-attendance', label: 'Employee Attendance', path: '/hr/attendance', icon: 'ClipboardCheck' },
        { id: 'hr-leaves', label: 'Leave Management', path: '/hr/leaves', icon: 'CalendarOff' },
        { id: 'hr-payroll', label: 'Payroll Coordination', path: '/hr/payroll', icon: 'Banknote' },
        { id: 'hr-reports', label: 'Staff Reports', path: '/hr/reports', icon: 'BarChart3' },
      ],
    },
    {
      groupLabel: 'Communication',
      items: [
        { id: 'hr-notices', label: 'HR Announcements', path: '/hr/notices', icon: 'Bell' },
        { id: 'hr-profile', label: 'My Profile', path: '/hr/profile', icon: 'UserCircle' },
      ],
    },
  ],
  accountant: [
    {
      groupLabel: 'Accounting Desk',
      items: [
        { id: 'acc-dashboard', label: 'Financial Overview', path: '/accountant/dashboard', icon: 'LayoutDashboard' },
        { id: 'acc-structures', label: 'Fee Structures', path: '/accountant/structures', icon: 'Layers' },
        { id: 'acc-student-fees', label: 'Student Fee Records', path: '/accountant/student-fees', icon: 'GraduationCap' },
      ],
    },
    {
      groupLabel: 'Collection & Ledger',
      items: [
        { id: 'acc-collect', label: 'Collect Payment', path: '/accountant/collect', icon: 'CreditCard' },
        { id: 'acc-history', label: 'Payments & Receipts', path: '/accountant/payments', icon: 'Receipt' },
        { id: 'acc-dues', label: 'Pending Dues', path: '/accountant/dues', icon: 'AlertCircle' },
        { id: 'acc-discounts', label: 'Discounts & Adjustments', path: '/accountant/discounts', icon: 'Percent' },
        { id: 'acc-expenses', label: 'Expense Records', path: '/accountant/expenses', icon: 'TrendingDown' },
      ],
    },
    {
      groupLabel: 'Reporting',
      items: [
        { id: 'acc-reports', label: 'Financial Reports', path: '/accountant/reports', icon: 'BarChart3' },
        { id: 'acc-profile', label: 'My Profile', path: '/accountant/profile', icon: 'UserCircle' },
      ],
    },
  ],
  exam_section: [
    {
      groupLabel: 'Examination Control',
      items: [
        { id: 'exam-dashboard', label: 'Dashboard', path: '/exam/dashboard', icon: 'LayoutDashboard' },
        { id: 'exam-notices', label: 'Exam Notices', path: '/exam/notices', icon: 'Bell' },
        { id: 'exam-exams', label: 'Examinations', path: '/exam/examinations', icon: 'FileSpreadsheet' },
        { id: 'exam-routine', label: 'Exam Routine', path: '/exam/routine', icon: 'CalendarClock' },
      ],
    },
    {
      groupLabel: 'Recheck & Publishing',
      items: [
        { id: 'exam-review', label: 'Marks Review & Publish', path: '/exam/marks-review', icon: 'ClipboardCheck' },
        { id: 'exam-results', label: 'Results & Certificates', path: '/exam/results', icon: 'Award' },
      ],
    },
    {
      groupLabel: 'Directory & Account',
      items: [
        { id: 'exam-students', label: 'All Students', path: '/exam/students', icon: 'GraduationCap' },
        { id: 'exam-profile', label: 'My Profile', path: '/exam/profile', icon: 'UserCircle' },
      ],
    },
  ],
};
