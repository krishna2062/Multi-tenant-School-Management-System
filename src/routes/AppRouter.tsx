import { Navigate, Route, Routes } from 'react-router-dom';
import { LoginPage } from '../features/auth/LoginPage';
import { ProtectedRoute } from '../features/auth/ProtectedRoute';
import { useAuth } from '../features/auth/AuthContext';
import { ROLE_PORTALS } from '../lib/rbac';
import { getLastRoute } from '../lib/routeMemory';
import { BrandSplashScreen } from '../components/common/BrandSplashScreen';
import { ProfileSettingsPage } from '../features/shared/ProfileSettingsPage';
import { SuperAdminDashboardPage } from '../features/superadmin/SuperAdminDashboardPage';
import { SuperAdminSchoolsPage } from '../features/superadmin/SuperAdminSchoolsPage';
import { SuperAdminSchoolAdminsPage } from '../features/superadmin/SuperAdminSchoolAdminsPage';
import {
  SuperAdminAuditLogsPage,
  SuperAdminNoticesPage,
  SuperAdminPlansPage,
  SuperAdminSettingsPage,
} from '../features/superadmin/SuperAdminOperationsPages';
import { AdminDashboardPage } from '../features/admin/AdminDashboardPage';
import { StudentsModulePage } from '../features/admin/StudentsModulePage';
import { AcademicsModulePage } from '../features/admin/AcademicsModulePage';
import { AdminLeavesPage } from '../features/admin/AdminLeavesPage';
import { UsersRolesPage } from '../features/admin/UsersRolesPage';
import { SchoolSettingsPage } from '../features/admin/SchoolSettingsPage';
import {
  AdminAlumniPage,
  AdminBatchesPage,
  AdminCertificatesPage,
  AdminStudentHistoryPage,
} from '../features/admin/AlumniManagementPages';
import { YearlyPromotionPage } from '../features/admin/YearlyPromotionPage';
import {
  AdminAttendancePage,
  AdminExamsPage,
  AdminFinancePage,
  AdminHomeworkPage,
  AdminHrPage,
  AdminNoticesPage,
  AdminParentsPage,
  AdminReportsPage,
  AdminTeachersPage,
  AdminTimetablePage,
} from '../features/admin/AdminOperationsPages';
import {
  TeacherAttendancePage,
  TeacherClassesPage,
  TeacherDashboardPage,
  TeacherHomeworkPage,
  TeacherLeavesPage,
  TeacherMarksPage,
  TeacherNoticesPage,
  TeacherPerformancePage,
  TeacherRoutinePage,
  TeacherStudentsPage,
} from '../features/teacher/TeacherPages';
import {
  StudentAcademicsPage,
  StudentAttendancePage,
  StudentDashboardPage,
  StudentExamsResultsPage,
  StudentFeesPage,
  StudentHomeworkPage,
  StudentLeavesPage,
  StudentNoticesPage,
  StudentRoutinePage,
} from '../features/student/StudentPages';
import {
  ParentAcademicsPage,
  ParentAttendancePage,
  ParentChildrenPage,
  ParentDashboardPage,
  ParentFeesPage,
  ParentHomeworkPage,
  ParentLeavesPage,
  ParentNoticesPage,
  ParentResultsPage,
} from '../features/parent/ParentPages';
import {
  HrAttendancePage,
  HrDashboardPage,
  HrDepartmentsPage,
  HrDocumentsPage,
  HrLeavesPage,
  HrNoticesPage,
  HrPayrollPage,
  HrReportsPage,
  HrStaffDirectoryPage,
} from '../features/hr/HrPages';
import {
  AccountantCollectionPage,
  AccountantDashboardPage,
  AccountantDiscountsPage,
  AccountantDuesPage,
  AccountantExpensesPage,
  AccountantFeeStructuresPage,
  AccountantPaymentsPage,
  AccountantReportsPage,
  AccountantStudentFeesPage,
} from '../features/accountant/AccountantPages';
import {
  ExamDashboardPage,
  ExamExaminationsPage,
  ExamMarksReviewPage,
  ExamNoticesPage,
  ExamResultsPage,
  ExamRoutinePage,
  ExamStudentsPage,
} from '../features/exam/ExamSectionPages';

function RootRedirect() {
  const { isAuthenticated, isInitializing, user, schoolSettings, cachedBrand } = useAuth();
  if (isInitializing && !user) {
    return (
      <BrandSplashScreen
        schoolName={cachedBrand?.schoolName || (schoolSettings.id !== 'default-school-settings' ? schoolSettings.schoolName : undefined)}
        portalTitle={cachedBrand?.portalTitle || (schoolSettings.id !== 'default-school-settings' ? schoolSettings.portalTitle : undefined)}
        logoUrl={cachedBrand?.logoUrl ?? schoolSettings.logoUrl}
      />
    );
  }
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }
  return (
    <Navigate
      to={getLastRoute(user.role) || ROLE_PORTALS[user.role].homePath}
      replace
    />
  );
}

export function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route path="/login" element={<LoginPage />} />

      {/* Super Admin Portal */}
      <Route element={<ProtectedRoute allowedRoles={['superadmin']} />}>
        <Route path="/superadmin/dashboard" element={<SuperAdminDashboardPage />} />
        <Route path="/superadmin/schools" element={<SuperAdminSchoolsPage />} />
        <Route path="/superadmin/school-admins" element={<SuperAdminSchoolAdminsPage />} />
        <Route path="/superadmin/plans" element={<SuperAdminPlansPage />} />
        <Route path="/superadmin/notices" element={<SuperAdminNoticesPage />} />
        <Route path="/superadmin/audit-logs" element={<SuperAdminAuditLogsPage />} />
        <Route path="/superadmin/settings" element={<SuperAdminSettingsPage />} />
        <Route path="/superadmin/profile" element={<ProfileSettingsPage />} />
      </Route>

      {/* Admin Portal */}
      <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
        <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
        <Route path="/admin/students" element={<StudentsModulePage />} />
        <Route path="/admin/promotions" element={<YearlyPromotionPage />} />
        <Route path="/admin/alumni" element={<AdminAlumniPage />} />
        <Route path="/admin/student-history" element={<AdminStudentHistoryPage />} />
        <Route path="/admin/certificates" element={<AdminCertificatesPage />} />
        <Route path="/admin/batches" element={<AdminBatchesPage />} />
        <Route path="/admin/parents" element={<AdminParentsPage />} />
        <Route path="/admin/teachers" element={<AdminTeachersPage />} />
        <Route path="/admin/hr" element={<AdminHrPage />} />
        <Route path="/admin/academics" element={<AcademicsModulePage />} />
        <Route path="/admin/attendance" element={<AdminAttendancePage />} />
        <Route path="/admin/timetable" element={<AdminTimetablePage />} />
        <Route path="/admin/exams" element={<AdminExamsPage />} />
        <Route path="/admin/homework" element={<AdminHomeworkPage />} />
        <Route path="/admin/finance" element={<AdminFinancePage />} />
        <Route path="/admin/leaves" element={<AdminLeavesPage />} />
        <Route path="/admin/notices" element={<AdminNoticesPage />} />
        <Route path="/admin/reports" element={<AdminReportsPage />} />
        <Route path="/admin/users" element={<UsersRolesPage />} />
        <Route path="/admin/settings" element={<SchoolSettingsPage />} />
        <Route path="/admin/profile" element={<ProfileSettingsPage />} />
      </Route>

      {/* Teacher Portal */}
      <Route element={<ProtectedRoute allowedRoles={['teacher']} />}>
        <Route path="/teacher/dashboard" element={<TeacherDashboardPage />} />
        <Route path="/teacher/classes" element={<TeacherClassesPage />} />
        <Route path="/teacher/students" element={<TeacherStudentsPage />} />
        <Route path="/teacher/routine" element={<TeacherRoutinePage />} />
        <Route path="/teacher/attendance" element={<TeacherAttendancePage />} />
        <Route path="/teacher/homework" element={<TeacherHomeworkPage />} />
        <Route path="/teacher/marks" element={<TeacherMarksPage />} />
        <Route path="/teacher/performance" element={<TeacherPerformancePage />} />
        <Route path="/teacher/notices" element={<TeacherNoticesPage />} />
        <Route path="/teacher/leaves" element={<TeacherLeavesPage />} />
        <Route path="/teacher/profile" element={<ProfileSettingsPage />} />
      </Route>

      {/* Student Portal */}
      <Route element={<ProtectedRoute allowedRoles={['student']} />}>
        <Route path="/student/dashboard" element={<StudentDashboardPage />} />
        <Route path="/student/academics" element={<StudentAcademicsPage />} />
        <Route path="/student/routine" element={<StudentRoutinePage />} />
        <Route path="/student/attendance" element={<StudentAttendancePage />} />
        <Route path="/student/homework" element={<StudentHomeworkPage />} />
        <Route path="/student/exams" element={<StudentExamsResultsPage />} />
        <Route path="/student/fees" element={<StudentFeesPage />} />
        <Route path="/student/notices" element={<StudentNoticesPage />} />
        <Route path="/student/leaves" element={<StudentLeavesPage />} />
        <Route path="/student/profile" element={<ProfileSettingsPage />} />
      </Route>

      {/* Parent Portal */}
      <Route element={<ProtectedRoute allowedRoles={['parent']} />}>
        <Route path="/parent/dashboard" element={<ParentDashboardPage />} />
        <Route path="/parent/children" element={<ParentChildrenPage />} />
        <Route path="/parent/academics" element={<ParentAcademicsPage />} />
        <Route path="/parent/attendance" element={<ParentAttendancePage />} />
        <Route path="/parent/homework" element={<ParentHomeworkPage />} />
        <Route path="/parent/results" element={<ParentResultsPage />} />
        <Route path="/parent/fees" element={<ParentFeesPage />} />
        <Route path="/parent/leaves" element={<ParentLeavesPage />} />
        <Route path="/parent/notices" element={<ParentNoticesPage />} />
        <Route path="/parent/profile" element={<ProfileSettingsPage />} />
      </Route>

      {/* HR Portal */}
      <Route element={<ProtectedRoute allowedRoles={['hr']} />}>
        <Route path="/hr/dashboard" element={<HrDashboardPage />} />
        <Route path="/hr/staff" element={<HrStaffDirectoryPage />} />
        <Route path="/hr/departments" element={<HrDepartmentsPage />} />
        <Route path="/hr/documents" element={<HrDocumentsPage />} />
        <Route path="/hr/attendance" element={<HrAttendancePage />} />
        <Route path="/hr/leaves" element={<HrLeavesPage />} />
        <Route path="/hr/payroll" element={<HrPayrollPage />} />
        <Route path="/hr/reports" element={<HrReportsPage />} />
        <Route path="/hr/notices" element={<HrNoticesPage />} />
        <Route path="/hr/profile" element={<ProfileSettingsPage />} />
      </Route>

      {/* Accountant Portal */}
      <Route element={<ProtectedRoute allowedRoles={['accountant']} />}>
        <Route path="/accountant/dashboard" element={<AccountantDashboardPage />} />
        <Route path="/accountant/structures" element={<AccountantFeeStructuresPage />} />
        <Route path="/accountant/student-fees" element={<AccountantStudentFeesPage />} />
        <Route path="/accountant/collect" element={<AccountantCollectionPage />} />
        <Route path="/accountant/payments" element={<AccountantPaymentsPage />} />
        <Route path="/accountant/dues" element={<AccountantDuesPage />} />
        <Route path="/accountant/discounts" element={<AccountantDiscountsPage />} />
        <Route path="/accountant/expenses" element={<AccountantExpensesPage />} />
        <Route path="/accountant/reports" element={<AccountantReportsPage />} />
        <Route path="/accountant/profile" element={<ProfileSettingsPage />} />
      </Route>

      {/* Exam Section Portal */}
      <Route element={<ProtectedRoute allowedRoles={['exam_section']} />}>
        <Route path="/exam/dashboard" element={<ExamDashboardPage />} />
        <Route path="/exam/notices" element={<ExamNoticesPage />} />
        <Route path="/exam/examinations" element={<ExamExaminationsPage />} />
        <Route path="/exam/routine" element={<ExamRoutinePage />} />
        <Route path="/exam/students" element={<ExamStudentsPage />} />
        <Route path="/exam/marks-review" element={<ExamMarksReviewPage />} />
        <Route path="/exam/results" element={<ExamResultsPage />} />
        <Route path="/exam/profile" element={<ProfileSettingsPage />} />
      </Route>

      <Route path="*" element={<RootRedirect />} />
    </Routes>
  );
}
