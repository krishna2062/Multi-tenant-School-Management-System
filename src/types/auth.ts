export type RoleCode =
  | 'superadmin'
  | 'admin'
  | 'teacher'
  | 'student'
  | 'parent'
  | 'hr'
  | 'accountant'
  | 'exam_section';

export type SchoolCreatableRoleCode =
  | 'teacher'
  | 'student'
  | 'parent'
  | 'hr'
  | 'accountant'
  | 'exam_section';

export type PermissionCode =
  | 'platform.schools.manage'
  | 'platform.admins.manage'
  | 'platform.plans.manage'
  | 'platform.notices.manage'
  | 'platform.audit.read'
  | 'platform.settings.manage'
  | 'users.manage'
  | 'roles.manage'
  | 'settings.manage'
  | 'audit.read'
  | 'sessions.manage'
  | 'classes.manage'
  | 'subjects.manage'
  | 'timetable.manage'
  | 'student.read'
  | 'student.create'
  | 'student.update'
  | 'student.delete'
  | 'parent.manage'
  | 'attendance.read'
  | 'attendance.create'
  | 'attendance.update'
  | 'exam.manage'
  | 'marks.enter'
  | 'results.publish'
  | 'results.read'
  | 'homework.manage'
  | 'assignment.submit'
  | 'fees.structure.manage'
  | 'fees.read'
  | 'fees.collect'
  | 'fees.refund'
  | 'expenses.manage'
  | 'hr.manage'
  | 'employee.attendance'
  | 'leave.request'
  | 'leave.approve'
  | 'payroll.manage'
  | 'notices.manage'
  | 'events.manage'
  | 'reports.view'
  | 'alumni.manage'
  | 'certificates.issue';

export interface UserProfile {
  id: string;
  schoolId?: string | null;
  schoolCode?: string | null;
  schoolName?: string | null;
  username: string;
  email: string;
  fullName: string;
  phone?: string;
  role: RoleCode;
  permissions: PermissionCode[];
  avatarUrl?: string;
  isActive: boolean;
  mustChangePassword?: boolean;
  lastLoginAt?: string;
}

export interface AuthResponseDto {
  accessToken: string;
  expiresAt: string;
  user: UserProfile;
}

export interface LoginRequestDto {
  username: string;
  password: string;
  keepSignedIn: boolean;
}

export interface SchoolSettingsDto {
  id: string;
  schoolCode?: string;
  schoolName: string;
  portalTitle: string;
  tagline: string;
  logoUrl?: string | null;
  panNo?: string;
  billPrefix?: string;
  billFormat?: 'standard' | 'modern' | 'compact';
  resultFormat?: 'standard' | 'detailed' | 'compact';
  resultHeaderNote?: string;
  principalName?: string;
  address: string;
  phone: string;
  email: string;
  currencyCode: string;
  dateCalendarMode: 'AD' | 'BS';
  activeSessionName: string;
  finalGrade?: number | null;
}
