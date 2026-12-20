export interface AcademicSessionDto {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}

export interface ClassSubjectSummaryDto {
  id: string;
  code: string;
  name: string;
  type: 'Core' | 'Elective' | 'Lab' | string;
  fullMarks: number;
  passMarks: number;
}

export interface ClassRoomDto {
  id: string;
  name: string;
  numericGrade: number;
  classTeacherEmployeeId?: string | null;
  classTeacherName?: string | null;
  sectionCount: number;
  studentCount: number;
  subjects?: ClassSubjectSummaryDto[];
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
  fullMarks?: number;
  passMarks?: number;
  assignedClassCount?: number;
  isActive: boolean;
}

export type StudentLifecycleStatus =
  | 'Active'
  | 'Graduated'
  | 'Passed Out'
  | 'Transferred'
  | 'Dropped Out'
  | 'Discontinued'
  | 'Completed Academic Level'
  | 'Archived';

export interface StudentDto {
  id: string;
  userId?: string | null;
  portalUsername?: string | null;
  hasPortalLogin?: boolean;
  portalIsActive?: boolean | null;
  admissionNo: string;
  registrationNo?: string | null;
  firstName: string;
  lastName: string;
  gender: 'Male' | 'Female' | 'Other';
  dateOfBirth: string;
  className: string;
  sectionName: string;
  rollNo: string;
  guardianName: string;
  guardianPhone: string;
  photoUrl?: string | null;
  status: StudentLifecycleStatus;
  batchId?: string | null;
  batchName?: string | null;
  admissionYear?: number | null;
  admissionDate?: string | null;
}

export interface ParentDto {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  occupation?: string;
  photoUrl?: string | null;
  linkedStudentCount: number;
}

export interface LinkedChildSummaryDto {
  studentId: string;
  admissionNo: string;
  fullName: string;
  className: string;
  sectionName: string;
  rollNo: string;
  photoUrl?: string | null;
  attendanceRate: number | null;
  pendingFeeAmount: number;
}

export interface EmployeeDto {
  id: string;
  userId?: string | null;
  portalUsername?: string | null;
  portalRole?: 'teacher' | 'hr' | 'accountant' | 'exam_section' | null;
  portalIsActive?: boolean | null;
  employeeCode: string;
  fullName: string;
  departmentName: string;
  designation: string;
  phone: string;
  email: string;
  photoUrl?: string | null;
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

export type EmployeeAttendanceStatus = 'Present' | 'Absent' | 'Late' | 'HalfDay' | 'OnLeave';

export interface EmployeeAttendanceEntryDto {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  departmentName: string;
  designation: string;
  photoUrl?: string | null;
  attendanceDate: string;
  status: EmployeeAttendanceStatus;
  checkInTime: string;
  checkOutTime: string;
  remarks: string;
  isMarked: boolean;
}

export interface EmployeeDocumentDto {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentName: string;
  title: string;
  documentType: 'Contract' | 'Identity' | 'Certificate' | 'AppointmentLetter' | 'Resume' | 'Other';
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  uploadedByName: string;
  uploadedAt: string;
}

export type PayrollStatus = 'Draft' | 'SubmittedToAccounts' | 'Paid';

export interface PayrollRecordDto {
  id: string;
  employeeId: string;
  employeeCode: string;
  fullName: string;
  departmentName: string;
  designation: string;
  photoUrl?: string | null;
  payrollMonth: string;
  workingDays: number;
  presentDays: number;
  absentDays: number;
  leaveDays: number;
  baseSalary: number;
  allowanceAmount: number;
  deductionAmount: number;
  netSalary: number;
  status: PayrollStatus;
  remarks: string;
  paidAt: string | null;
  expenseRecordId?: string | null;
}

export interface HrReportSummaryDto {
  month: string;
  headcount: {
    total: number;
    active: number;
    onLeave: number;
    resigned: number;
    terminated: number;
    fullTime: number;
    partTime: number;
    contract: number;
  };
  departments: Array<{
    departmentName: string;
    total: number;
    active: number;
  }>;
  attendance: {
    totalLogs: number;
    presentCount: number;
    absentCount: number;
    lateCount: number;
    halfDayCount: number;
    onLeaveCount: number;
    attendanceRate: number;
  };
  leaves: {
    pending: number;
    approved: number;
    rejected: number;
    staffLeaves: number;
    studentLeaves: number;
  };
  payroll: {
    recordCount: number;
    draftCount: number;
    submittedCount: number;
    paidCount: number;
    totalBase: number;
    totalAllowances: number;
    totalDeductions: number;
    totalNet: number;
  };
  documentCount: number;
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
  durationMinutes?: number;
  classId?: string;
  sectionId?: string;
  subjectId?: string;
  teacherEmployeeId?: string;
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

export interface ExamResultSubjectDto {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  marksObtained: number;
  maxMarks: number;
  passMarks: number;
  isAbsent: boolean;
  grade: string;
  status: 'Pass' | 'Fail' | 'Absent';
  remarks?: string;
}

export type ExamReviewStatus = 'Draft' | 'Submitted' | 'Returned' | 'Verified' | 'Published';

export interface ExamRoutineDto {
  id: string;
  examinationId: string;
  examinationName: string;
  classId: string;
  className: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  examDate: string;
  startTime: string;
  endTime: string;
  roomNo: string;
  fullMarks: number;
  passMarks: number;
  instructions: string;
}

export interface ExamReviewQueueItemDto {
  examinationId: string;
  examinationName: string;
  examType: string;
  examDate: string;
  examStatus: string;
  classId: string;
  className: string;
  classTeacherName: string | null;
  studentCount: number;
  subjectCount: number;
  totalMarkCount: number;
  draftCount: number;
  submittedCount: number;
  returnedCount: number;
  verifiedCount: number;
  publishedCount: number;
  reviewStatus: ExamReviewStatus;
  submittedByName: string | null;
  submittedAt: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  publishedByName: string | null;
  publishedAt: string | null;
  reviewRemarks: string | null;
}

export interface ExamResultDto {
  id: string;
  examinationId?: string;
  examinationName: string;
  examType?: string;
  examDate?: string;
  studentId?: string;
  studentName: string;
  studentPhotoUrl?: string | null;
  admissionNo: string;
  rollNo?: string;
  classId?: string;
  className: string;
  sectionName?: string;
  totalMarks: number;
  maxTotalMarks: number;
  percentage: number;
  grade: string;
  gpa?: number;
  passStatus: 'Pass' | 'Fail';
  isPublished: boolean;
  reviewStatus?: ExamReviewStatus;
  submittedByName?: string | null;
  submittedAt?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  reviewRemarks?: string | null;
  publishedByName?: string | null;
  publishedAt?: string | null;
  subjects?: ExamResultSubjectDto[];
}

export interface MarksSheetDto {
  examinationId: string;
  examinationName: string;
  examType: string;
  examStatus: string;
  classId: string;
  className: string;
  classTeacherEmployeeId: string | null;
  classTeacherName: string | null;
  isClassTeacher: boolean;
  canEdit: boolean;
  canPublish: boolean;
  isClassPublished: boolean;
  reviewStatus: ExamReviewStatus;
  draftCount: number;
  submittedCount: number;
  returnedCount: number;
  verifiedCount: number;
  publishedMarkCount: number;
  totalMarkCount: number;
  submittedByName?: string | null;
  submittedAt?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  reviewRemarks?: string | null;
  publishedByName?: string | null;
  publishedAt?: string | null;
  subjects: ClassSubjectSummaryDto[];
  students: Array<{
    id: string;
    admissionNo: string;
    rollNo: string;
    fullName: string;
    sectionId: string;
    sectionName: string;
    photoUrl?: string | null;
  }>;
  marks: Record<
    string,
    Record<
      string,
      {
        marksObtained: number;
        isAbsent: boolean;
        remarks: string;
        isPublished: boolean;
        reviewStatus?: string;
      }
    >
  >;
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
  invoiceTitle?: string;
  admissionNo?: string;
  className?: string;
  studentName: string;
  amount: number;
  paymentMethod: string;
  paidAt: string;
  collectedByName: string;
  isReversed: boolean;
  reversalReason?: string | null;
  reversedAt?: string | null;
}

export interface DiscountRuleDto {
  id: string;
  name: string;
  category: string;
  discountType: 'Percentage' | 'Fixed';
  value: number;
  description: string;
  isActive: boolean;
  createdAt: string;
}

export interface AppliedDiscountDto {
  id: string;
  invoiceNo: string;
  studentName: string;
  admissionNo: string;
  className: string;
  title: string;
  grossAmount: number;
  discountAmount: number;
  netAmount: number;
  status: string;
  dueDate: string;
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
  requesterUserId?: string;
  requesterName: string;
  requesterRole?: string;
  requesterPhotoUrl?: string | null;
  scope: 'Staff' | 'Student';
  studentId?: string | null;
  studentName?: string | null;
  studentPhotoUrl?: string | null;
  studentClass?: string | null;
  leaveType: string;
  fromDate: string;
  toDate: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';
  reviewedByName?: string | null;
  reviewedByRole?: string | null;
  reviewedByPhotoUrl?: string | null;
  reviewRemarks?: string | null;
  reviewedAt?: string | null;
  createdAt?: string | null;
}

export interface StudentProfileDetailDto {
  student: {
    id: string;
    userId?: string | null;
    portalUsername?: string | null;
    portalEmail?: string | null;
    admissionNo: string;
    firstName: string;
    lastName: string;
    fullName: string;
    gender: string;
    dateOfBirth: string;
    className: string;
    sectionName: string;
    rollNo: string;
    guardianName: string;
    guardianPhone: string;
    photoUrl?: string | null;
    status: string;
    classTeacherName?: string | null;
    classTeacherPhotoUrl?: string | null;
    admittedAt: string;
  };
  parents: Array<{
    id: string;
    fullName: string;
    phone: string;
    email: string;
    occupation?: string;
    relationship: string;
    isPrimary: boolean;
    photoUrl?: string | null;
  }>;
  attendance: {
    totalDays: number;
    presentCount: number;
    absentCount: number;
    lateCount: number;
    excusedCount: number;
    attendanceRate: number | null;
    recent: Array<{
      id: string;
      date: string;
      status: string;
      remarks?: string;
    }>;
  };
  canViewFinance: boolean;
  finance: {
    totalGross: number;
    totalDiscount: number;
    totalNet: number;
    totalPaid: number;
    totalDue: number;
    status: string;
    recentInvoices: Array<{
      id: string;
      invoiceNo: string;
      title: string;
      dueDate: string;
      netAmount: number;
      paidAmount: number;
      balanceAmount: number;
      status: string;
    }>;
  } | null;
  results: Array<{
    examinationId: string;
    examinationName: string;
    examType: string;
    examDate: string;
    totalMarks: number;
    maxTotalMarks: number;
    percentage: number;
    grade: string;
    passStatus: 'Pass' | 'Fail';
  }>;
  leaves: LeaveRequestDto[];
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

export type CertificateDocumentType =
  | 'AcademicTranscript'
  | 'ClassMarksheet'
  | 'CharacterCertificate'
  | 'TransferCertificate'
  | 'ProvisionalCertificate'
  | 'GraduationCertificate';

export interface AlumniStudentDto {
  id: string;
  userId?: string | null;
  portalUsername?: string | null;
  hasPortalLogin: boolean;
  portalIsActive: boolean | null;
  admissionNo: string;
  registrationNo: string | null;
  firstName: string;
  lastName: string;
  fullName: string;
  gender: string;
  dateOfBirth: string;
  className: string;
  sectionName: string;
  lastClassName: string;
  lastSectionName: string;
  lastAcademicYear: string | null;
  rollNo: string;
  guardianName: string;
  guardianPhone: string;
  photoUrl: string | null;
  status: StudentLifecycleStatus;
  batchId: string | null;
  batchName: string | null;
  admissionYear: number | null;
  admissionDate: string | null;
  passedOutYear: number | null;
  graduationYear: number | null;
  leavingDate: string | null;
  leavingReason: string | null;
  transferToSchool: string | null;
  transferCertificateNo: string | null;
  finalResultSummary: string | null;
}

export interface StudentBatchDto {
  id: string;
  batchCode: string;
  name: string;
  admissionYear: number;
  expectedGraduationYear: number | null;
  description: string;
  status: 'Active' | 'Completed' | 'Archived';
  totalStudents: number;
  activeStudents: number;
  graduatedStudents: number;
  transferredStudents: number;
  discontinuedStudents: number;
  createdAt?: string;
}

export interface BatchProgressionDto {
  batch: {
    id: string;
    batchCode: string;
    name: string;
    admissionYear: number;
    expectedGraduationYear: number | null;
    status: string;
  };
  students: Array<{
    id: string;
    admissionNo: string;
    registrationNo: string | null;
    fullName: string;
    photoUrl: string | null;
    status: StudentLifecycleStatus;
    currentClass: string;
    lastClassName: string;
    lastAcademicYear: string | null;
    passedOutYear: number | null;
    progression: Array<{
      academicYear: string;
      className: string;
      sectionName: string | null;
      enrollmentType: string;
      grade: string | null;
      resultStatus: string | null;
    }>;
  }>;
}

export interface AcademicHistoryRecordDto {
  id: string;
  studentId?: string;
  admissionNo?: string;
  registrationNo?: string | null;
  studentName?: string;
  studentStatus?: StudentLifecycleStatus;
  photoUrl?: string | null;
  academicSessionId?: string | null;
  academicYear: string;
  className: string;
  sectionName: string | null;
  rollNo: string | null;
  enrollmentType: string;
  totalMarksObtained: number | null;
  totalMaxMarks: number | null;
  percentage: number | null;
  gpa: number | null;
  grade: string | null;
  resultStatus: string | null;
  attendanceRate: number | null;
  totalAttendanceDays?: number | null;
  presentDays?: number | null;
  subjectsSnapshot?: Array<{ code: string; name: string }>;
  promotedToClass: string | null;
  promotionDate: string | null;
  previousSchoolName: string | null;
  remarks: string | null;
  isLocked: boolean;
  createdAt: string;
}

export interface StudentLifecycleEventDto {
  id: string;
  fromStatus: string;
  toStatus: string;
  effectiveDate: string;
  reason: string | null;
  lastClassName: string | null;
  lastSectionName: string | null;
  lastAcademicYear: string | null;
  passedOutYear: number | null;
  graduationYear: number | null;
  finalResultSummary: string | null;
  transferToSchool: string | null;
  transferAddress: string | null;
  transferCertificateNo: string | null;
  portalAccessDisabled: boolean;
  remarks: string | null;
  changedByName: string | null;
  createdAt: string;
}

export interface CertificateSnapshotExamDto {
  examinationId: string;
  examinationName: string;
  examType: string;
  examDate: string;
  academicYear: string | null;
  className: string;
  publishedAt: string | null;
  totalMarks: number;
  maxTotalMarks: number;
  percentage: number;
  grade: string;
  gpa: number;
  passStatus: 'Pass' | 'Fail';
  subjects: Array<{
    subjectId: string;
    subjectCode: string;
    subjectName: string;
    maxMarks: number;
    passMarks: number;
    marksObtained: number;
    isAbsent: boolean;
    grade: string;
    gpa: number;
    status: 'Pass' | 'Fail' | 'Absent';
    remarks: string | null;
  }>;
}

export interface StudentCertificateDto {
  id: string;
  studentId: string;
  admissionNo?: string;
  registrationNo?: string | null;
  studentName?: string;
  studentStatus?: StudentLifecycleStatus;
  photoUrl?: string | null;
  documentType: CertificateDocumentType;
  certificateNo: string;
  academicYear: string | null;
  className: string | null;
  examinationId?: string | null;
  issueDate: string;
  issuedByName: string;
  verificationStatus: 'Valid' | 'Superseded' | 'Revoked';
  reissuedFromId: string | null;
  reissueReason: string | null;
  remarks: string | null;
  createdAt: string;
}

export interface CertificateDetailDto extends StudentCertificateDto {
  snapshot: {
    school: {
      schoolName: string;
      address: string;
      phone: string;
      email: string;
      logoUrl: string | null;
      principalName: string | null;
      panNo: string | null;
      dateCalendarMode: 'AD' | 'BS';
      resultHeaderNote: string | null;
    };
    student: {
      id: string;
      admissionNo: string;
      registrationNo: string | null;
      fullName: string;
      gender: string;
      dateOfBirth: string | null;
      guardianName: string;
      guardianPhone: string;
      photoUrl: string | null;
      status: string;
      className: string;
      sectionName: string;
      rollNo: string;
      academicYear: string | null;
      admissionDate: string | null;
      leavingDate: string | null;
      leavingReason: string | null;
      transferToSchool: string | null;
      passedOutYear: number | null;
      graduationYear: number | null;
      finalResultSummary: string | null;
    };
    issueDate: string;
    remarks: string | null;
    exams: CertificateSnapshotExamDto[];
  };
}

export interface AlumniHistoricalRecordDto {
  student: {
    id: string;
    userId: string | null;
    portalUsername: string | null;
    portalEmail: string | null;
    portalIsActive: boolean | null;
    portalLastLoginAt: string | null;
    admissionNo: string;
    registrationNo: string | null;
    firstName: string;
    lastName: string;
    fullName: string;
    gender: string;
    dateOfBirth: string;
    className: string;
    sectionName: string;
    rollNo: string;
    guardianName: string;
    guardianPhone: string;
    photoUrl: string | null;
    status: StudentLifecycleStatus;
    admissionDate: string | null;
    admissionClassName: string | null;
    admissionSessionName: string | null;
    batchId: string | null;
    batchName: string | null;
    batchCode: string | null;
    admissionYear: number | null;
    lastClassName: string;
    lastSectionName: string;
    lastAcademicYear: string | null;
    passedOutYear: number | null;
    graduationYear: number | null;
    leavingDate: string | null;
    leavingReason: string | null;
    transferToSchool: string | null;
    transferCertificateNo: string | null;
    previousSchoolName: string | null;
    previousSchoolAddress: string | null;
    finalResultSummary: string | null;
    completionRemarks: string | null;
    lifecycleUpdatedAt: string | null;
    createdAt: string;
  };
  parents: Array<{
    id: string;
    fullName: string;
    phone: string;
    email: string;
    occupation: string | null;
    relationship: string;
    isPrimary: boolean;
    photoUrl: string | null;
  }>;
  academicHistory: AcademicHistoryRecordDto[];
  examResults: CertificateSnapshotExamDto[];
  attendance: {
    totalDays: number;
    presentCount: number;
    absentCount: number;
    lateCount: number;
    excusedCount: number;
    attendanceRate: number | null;
    monthly: Array<{
      month: string;
      total: number;
      present: number;
      absent: number;
      late: number;
    }>;
    recent: Array<{
      id: string;
      date: string;
      status: string;
      remarks: string | null;
    }>;
  };
  finance: {
    totalNet: number;
    totalPaid: number;
    totalDue: number;
    status: string;
    invoices: Array<{
      id: string;
      invoiceNo: string;
      title: string;
      dueDate: string;
      grossAmount: number;
      discountAmount: number;
      netAmount: number;
      paidAmount: number;
      balanceAmount: number;
      status: string;
    }>;
    payments: Array<{
      id: string;
      receiptNo: string;
      invoiceNo: string;
      amount: number;
      paymentMethod: string;
      paidAt: string;
      collectedByName: string;
      isReversed: boolean;
      reversalReason: string | null;
    }>;
  };
  certificates: StudentCertificateDto[];
  lifecycleEvents: StudentLifecycleEventDto[];
  auditLogs: Array<{
    id: string;
    actorUsername: string;
    actorRole: string;
    action: string;
    targetType: string;
    targetLabel: string;
    ipAddress: string | null;
    occurredAt: string;
  }>;
}

export interface AlumniStatsDto {
  counts: {
    totalStudents: number;
    active: number;
    formerTotal: number;
    graduated: number;
    passedOut: number;
    transferred: number;
    droppedOut: number;
    discontinued: number;
    completedLevel: number;
    archived: number;
  };
  certificates: {
    totalIssued: number;
    validCount: number;
    reissuedCount: number;
    byType: Array<{
      documentType: CertificateDocumentType;
      validCount: number;
      supersededCount: number;
      revokedCount: number;
      total: number;
    }>;
  };
  byBatch: Array<{
    batchYear: number;
    label: string;
    total: number;
    active: number;
    graduated: number;
    transferred: number;
    discontinued: number;
  }>;
  passedOutByYear: Array<{
    year: number;
    count: number;
  }>;
  classCompletion: Array<{
    className: string;
    graduated: number;
    transferred: number;
    discontinued: number;
  }>;
}

export type PromotionOutcome = 'Promoted' | 'Retained' | 'Transferred' | 'Discontinued' | 'Graduated';
export type EnrollmentStatus = 'Active' | 'Completed' | 'Retained' | 'Transferred' | 'Discontinued' | 'Graduated';

export interface AcademicSessionOverviewDto {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  enrollmentCount: number;
  pendingPromotionCount: number;
}

export interface StudentEnrollmentDto {
  id: string;
  studentId: string;
  admissionNo: string;
  registrationNo: string | null;
  studentName: string;
  photoUrl: string | null;
  studentStatus: string;
  admissionYear: number | null;
  academicSessionId: string;
  academicYear: string;
  classRoomId: string;
  className: string;
  numericGrade: number;
  sectionId: string;
  sectionName: string;
  rollNo: string;
  enrollmentStatus: EnrollmentStatus;
  promotionStatus: string;
  enrollmentDate: string;
  previousClassName: string | null;
  previousSectionName: string | null;
  isCurrent: boolean;
  isLocked: boolean;
  decisionRemarks: string | null;
  decidedAt: string | null;
  latestExamStatus: 'Pass' | 'Fail' | 'None';
  latestExamPercentage: number | null;
  latestExamGrade: string | null;
}

export interface PromotionSummaryDto {
  academicSessionId: string | null;
  academicYear: string | null;
  previousAcademicYear: string | null;
  finalGrade: number;
  totals: {
    currentYearTotal: number;
    previousYearTotal: number;
    promoted: number;
    retained: number;
    transferred: number;
    discontinued: number;
    graduated: number;
    pending: number;
  };
  byClass: Array<{
    classRoomId: string;
    className: string;
    numericGrade: number;
    total: number;
    promoted: number;
    retained: number;
    transferred: number;
    discontinued: number;
    graduated: number;
    pending: number;
  }>;
}

export interface PromotionDecisionInputDto {
  enrollmentId: string;
  outcome: PromotionOutcome;
  targetClassRoomId?: string | null;
  targetSectionId?: string | null;
  targetRollNo?: string | null;
  remarks?: string | null;
  overrideFailedGuard?: boolean;
  transferToSchool?: string | null;
  transferCertificateNo?: string | null;
  leavingReason?: string | null;
}

export interface PromotionPreviewItemDto {
  enrollmentId: string;
  studentId: string;
  admissionNo: string;
  studentName: string;
  photoUrl: string | null;
  currentClassName: string;
  currentSectionName: string;
  currentGrade: number;
  currentRollNo: string;
  outcome: PromotionOutcome;
  targetClassRoomId: string | null;
  targetClassName: string | null;
  targetSectionId: string | null;
  targetSectionName: string | null;
  targetGrade: number | null;
  targetRollNo: string | null;
  latestExamStatus: 'Pass' | 'Fail' | 'None';
  latestExamPercentage: number | null;
  latestExamGrade: string | null;
  createsNewEnrollment: boolean;
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface PromotionPreviewResponseDto {
  finalGrade: number;
  items: PromotionPreviewItemDto[];
  hasBlockingErrors: boolean;
  summary: {
    total: number;
    valid: number;
    blocked: number;
    promoted: number;
    retained: number;
    transferred: number;
    discontinued: number;
    graduated: number;
  };
}

export interface PromotionOperationDto {
  id: string;
  studentId: string;
  admissionNo: string;
  studentName: string;
  fromAcademicYear: string | null;
  toAcademicYear: string | null;
  fromEnrollmentId: string | null;
  toEnrollmentId: string | null;
  actionType: 'Promote' | 'Retain' | 'Transfer' | 'Discontinue' | 'Graduate' | 'Correction';
  reason: string | null;
  beforeSnapshot: Record<string, unknown> | null;
  afterSnapshot: Record<string, unknown> | null;
  actorName: string;
  createdAt: string;
}

export interface StudentEnrollmentTimelineDto {
  student: {
    id: string;
    admissionNo: string;
    registrationNo: string | null;
    fullName: string;
    status: string;
    admissionDate: string | null;
    admissionClassName: string | null;
  };
  enrollments: Array<{
    id: string;
    academicSessionId: string;
    academicYear: string;
    className: string;
    sectionName: string;
    rollNo: string;
    enrollmentStatus: string;
    promotionStatus: string;
    enrollmentDate: string;
    previousClassName: string | null;
    previousSectionName: string | null;
    isCurrent: boolean;
    isLocked: boolean;
    decisionRemarks: string | null;
    decidedAt: string | null;
  }>;
}
