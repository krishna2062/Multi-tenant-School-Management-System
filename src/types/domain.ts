export interface AcademicSessionDto {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}

export interface ClassRoomDto {
  id: string;
  name: string;
  numericGrade: number;
  sectionCount: number;
  studentCount: number;
}

export interface SectionDto {
  id: string;
  classId: string;
  className: string;
  name: string;
  capacity: number;
}

export interface SubjectDto {
  id: string;
  code: string;
  name: string;
  type: 'Core' | 'Elective' | 'Lab';
  isActive: boolean;
}

export interface StudentDto {
  id: string;
  userId?: string | null;
  portalUsername?: string | null;
  hasPortalLogin?: boolean;
  admissionNo: string;
  firstName: string;
  lastName: string;
  gender: 'Male' | 'Female' | 'Other';
  dateOfBirth: string;
  className: string;
  sectionName: string;
  rollNo: string;
  guardianName: string;
  guardianPhone: string;
  status: 'Active' | 'Transferred' | 'Graduated' | 'Archived';
}

export interface ParentDto {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  occupation?: string;
  linkedStudentCount: number;
}

export interface LinkedChildSummaryDto {
  studentId: string;
  admissionNo: string;
  fullName: string;
  className: string;
  sectionName: string;
  rollNo: string;
  attendanceRate: number | null;
  pendingFeeAmount: number;
}

export interface EmployeeDto {
  id: string;
  userId?: string | null;
  portalUsername?: string | null;
  portalRole?: 'teacher' | 'hr' | 'accountant' | null;
  portalIsActive?: boolean | null;
  employeeCode: string;
  fullName: string;
  departmentName: string;
  designation: string;
  phone: string;
  email: string;
  joiningDate: string;
  employmentType: 'Full-Time' | 'Part-Time' | 'Contract';
  status: 'Active' | 'OnLeave' | 'Resigned' | 'Terminated';
}

export interface DepartmentDto {
  id: string;
  name: string;
  description: string;
  employeeCount: number;
}

export interface AttendanceRecordDto {
  id: string;
  studentId: string;
  admissionNo: string;
  studentName: string;
  className: string;
  sectionName: string;
  attendanceDate: string;
  status: 'Present' | 'Absent' | 'Late' | 'Excused';
  remarks?: string;
}

export interface TimetableSlotDto {
  id: string;
  dayOfWeek: number;
  dayLabel: string;
  startTime: string;
  endTime: string;
  className: string;
  sectionName: string;
  subjectName: string;
  teacherName: string;
  roomNo: string;
}

export interface ExaminationDto {
  id: string;
  name: string;
  examType: string;
  academicSessionName: string;
  startDate: string;
  endDate: string;
  status: 'Draft' | 'Scheduled' | 'MarksEntry' | 'Published';
}

export interface ExamResultDto {
  id: string;
  examinationName: string;
  studentName: string;
  admissionNo: string;
  className: string;
  totalMarks: number;
  maxTotalMarks: number;
  percentage: number;
  grade: string;
  passStatus: 'Pass' | 'Fail';
  isPublished: boolean;
}

export interface HomeworkDto {
  id: string;
  title: string;
  className: string;
  sectionName: string;
  subjectName: string;
  teacherName: string;
  assignedDate: string;
  dueDate: string;
  instructions: string;
}

export interface FeeStructureDto {
  id: string;
  className: string;
  feeName: string;
  category: string;
  amount: number;
  frequency: 'OneTime' | 'Monthly' | 'Quarterly' | 'Annual';
  isActive: boolean;
}

export interface StudentFeeInvoiceDto {
  id: string;
  invoiceNo: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  className: string;
  title: string;
  dueDate: string;
  grossAmount: number;
  discountAmount: number;
  netAmount: number;
  paidAmount: number;
  balanceAmount: number;
  status: 'Unpaid' | 'Partial' | 'Paid' | 'Void';
}

export interface PaymentRecordDto {
  id: string;
  receiptNo: string;
  invoiceNo: string;
  studentName: string;
  amount: number;
  paymentMethod: string;
  paidAt: string;
  collectedByName: string;
  isReversed: boolean;
}

export interface ExpenseRecordDto {
  id: string;
  expenseNo: string;
  category: string;
  title: string;
  amount: number;
  expenseDate: string;
  vendorName: string;
  paymentMethod: string;
}

export interface FinanceTotalsDto {
  totalBilled: number;
  totalCollected: number;
  totalPending: number;
  totalDiscounts: number;
  totalExpenses: number;
  netBalance: number;
  totalInvoices: number;
  paidInvoicesCount: number;
  partialInvoicesCount: number;
  unpaidInvoicesCount: number;
  activeStudentCount: number;
}

export interface ExpenseCategorySummaryDto {
  category: string;
  totalAmount: number;
  count: number;
}

export interface StudentFeeLedgerDto {
  studentId: string;
  admissionNo: string;
  studentName: string;
  className: string;
  sectionName: string;
  rollNo: string;
  totalGross: number;
  totalDiscount: number;
  totalNet: number;
  totalPaid: number;
  totalDue: number;
  invoiceCount: number;
  status: 'Paid' | 'Partial' | 'Unpaid' | 'No Invoices';
  lastPaymentDate: string | null;
}

export interface FinanceSummaryDto {
  totals: FinanceTotalsDto;
  expensesByCategory: ExpenseCategorySummaryDto[];
  studentLedgers: StudentFeeLedgerDto[];
}

export interface LeaveRequestDto {
  id: string;
  requesterName: string;
  scope: 'Staff' | 'Student';
  leaveType: string;
  fromDate: string;
  toDate: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';
}

export interface NoticeDto {
  id: string;
  title: string;
  body: string;
  audienceRole: string;
  publishedAt: string;
  publishedByName: string;
  isRead?: boolean;
}

export interface DashboardMetricsDto {
  totalStudents: number | null;
  totalTeachers: number | null;
  totalEmployees: number | null;
  totalClasses: number | null;
  todayAttendancePercent: number | null;
  pendingLeavesCount: number | null;
  monthlyFeeCollection: number | null;
  outstandingFeesTotal: number | null;
  monthlyExpensesTotal: number | null;
  assignedClassesCount: number | null;
  pendingMarksEntries: number | null;
  linkedChildrenCount: number | null;
}

export interface SchoolTenantDto {
  id: string;
  schoolCode: string;
  schoolName: string;
  portalTitle: string;
  address: string;
  phone: string;
  email: string;
  subscriptionPlan: string;
  maxStudents: number;
  dateCalendarMode: 'AD' | 'BS';
  activeSessionName: string;
  primaryAdminUsername: string;
  primaryAdminName: string;
  primaryAdminEmail: string;
  studentCount: number;
  teacherCount: number;
  parentCount: number;
  status: 'Active' | 'Suspended' | 'Trial';
  createdAt: string;
}

export interface SuperAdminMetricsDto {
  totalSchools: number | null;
  activeSchools: number | null;
  suspendedSchools: number | null;
  totalSchoolAdmins: number | null;
  totalStudentsAllSchools: number | null;
  totalTeachersAllSchools: number | null;
  totalParentsAllSchools: number | null;
  activeSubscriptionsCount: number | null;
}

export interface SubscriptionPlanDto {
  id: string;
  code: string;
  name: string;
  monthlyPrice: number;
  currencyCode: string;
  maxStudents: number;
  maxStaff: number;
  activeSchoolCount: number;
  isActive: boolean;
}

export interface PlatformAuditLogDto {
  id: string;
  actorUsername: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetLabel: string;
  schoolName?: string;
  ipAddress?: string;
  occurredAt: string;
}

export interface PlatformSettingsDto {
  platformName: string;
  supportEmail: string;
  defaultPortalTitle: string;
  minPasswordLength: number;
  requirePasswordChangeOnFirstLogin: boolean;
  maintenanceMode: boolean;
}
