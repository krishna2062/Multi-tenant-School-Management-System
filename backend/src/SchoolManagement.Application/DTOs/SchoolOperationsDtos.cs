namespace SchoolManagement.Application.DTOs;

public record PortalLoginInputDto(string Username, string? Email, string Password);

public record TeacherPortalLoginInputDto(string Username, string Password, string Role = "teacher");

public record AcademicSessionDto(string Id, string Name, string StartDate, string EndDate, bool IsCurrent);
public record CreateAcademicSessionDto(string Name, string StartDate, string EndDate, bool IsCurrent);

public record ClassRoomDto(string Id, string Name, int NumericGrade, int SectionCount, int StudentCount);
public record CreateClassRoomDto(string Name, int NumericGrade);

public record SectionDto(string Id, string ClassId, string ClassName, string Name, int Capacity);

public record SubjectDto(string Id, string Code, string Name, string Type, bool IsActive);
public record CreateSubjectDto(string Code, string Name, string Type);

public record StudentDto(
    string Id,
    string AdmissionNo,
    string FirstName,
    string LastName,
    string Gender,
    string DateOfBirth,
    string ClassName,
    string SectionName,
    string RollNo,
    string GuardianName,
    string GuardianPhone,
    string Status);

public record CreateStudentDto(
    string AdmissionNo,
    string FirstName,
    string LastName,
    string Gender,
    string DateOfBirth,
    string ClassName,
    string SectionName,
    string RollNo,
    string GuardianName,
    string GuardianPhone,
    string? GuardianEmail,
    PortalLoginInputDto? StudentPortalLogin,
    PortalLoginInputDto? ParentPortalLogin);

public record UpdateStudentDto(
    string AdmissionNo,
    string FirstName,
    string LastName,
    string Gender,
    string DateOfBirth,
    string ClassName,
    string SectionName,
    string RollNo,
    string GuardianName,
    string GuardianPhone,
    string Status);

public record ParentDto(
    string Id,
    string FullName,
    string Phone,
    string Email,
    string? Occupation,
    int LinkedStudentCount);

public record CreateParentDto(
    string FullName,
    string Phone,
    string Email,
    string? Occupation,
    PortalLoginInputDto? PortalLogin);

public record LinkedChildSummaryDto(
    string StudentId,
    string AdmissionNo,
    string FullName,
    string ClassName,
    string SectionName,
    string RollNo,
    decimal? AttendanceRate,
    decimal PendingFeeAmount);

public record EmployeeDto(
    string Id,
    string EmployeeCode,
    string FullName,
    string DepartmentName,
    string Designation,
    string Phone,
    string Email,
    string JoiningDate,
    string EmploymentType,
    string Status);

public record CreateEmployeeDto(
    string EmployeeCode,
    string FullName,
    string DepartmentName,
    string Designation,
    string Phone,
    string Email,
    string JoiningDate,
    string EmploymentType,
    TeacherPortalLoginInputDto? PortalLogin);

public record UpdateEmployeeDto(
    string EmployeeCode,
    string FullName,
    string DepartmentName,
    string Designation,
    string Phone,
    string Email,
    string JoiningDate,
    string EmploymentType,
    string Status);

public record DepartmentDto(string Id, string Name, string Description, int EmployeeCount);

public record AttendanceRecordDto(
    string Id,
    string StudentId,
    string AdmissionNo,
    string StudentName,
    string ClassName,
    string SectionName,
    string AttendanceDate,
    string Status,
    string? Remarks);

public record SaveBatchAttendanceDto(
    string AttendanceDate,
    string ClassId,
    string SectionId,
    IReadOnlyList<AttendanceEntryDto> Entries);

public record AttendanceEntryDto(string StudentId, string Status, string? Remarks);

public record TimetableSlotDto(
    string Id,
    int DayOfWeek,
    string DayLabel,
    string StartTime,
    string EndTime,
    string ClassName,
    string SectionName,
    string SubjectName,
    string TeacherName,
    string RoomNo);

public record CreateTimetableSlotDto(
    int DayOfWeek,
    string StartTime,
    string EndTime,
    string ClassId,
    string SectionId,
    string SubjectId,
    string TeacherEmployeeId,
    string RoomNo);

public record HomeworkDto(
    string Id,
    string Title,
    string ClassName,
    string SectionName,
    string SubjectName,
    string TeacherName,
    string AssignedDate,
    string DueDate,
    string Instructions);

public record CreateHomeworkDto(
    string ClassId,
    string SectionId,
    string SubjectId,
    string Title,
    string DueDate,
    string Instructions);

public record ExaminationDto(
    string Id,
    string Name,
    string ExamType,
    string AcademicSessionName,
    string StartDate,
    string EndDate,
    string Status);

public record CreateExaminationDto(string Name, string ExamType, string StartDate, string EndDate);

public record ExamResultDto(
    string Id,
    string ExaminationName,
    string StudentName,
    string AdmissionNo,
    string ClassName,
    decimal TotalMarks,
    decimal MaxTotalMarks,
    decimal Percentage,
    string Grade,
    string PassStatus,
    bool IsPublished);

public record SubmitMarksBatchDto(string ExamSubjectId, IReadOnlyList<MarkEntryDto> Entries);
public record MarkEntryDto(string StudentId, decimal MarksObtained, bool IsAbsent, string? Remarks);

public record FeeStructureDto(
    string Id,
    string ClassName,
    string FeeName,
    string Category,
    decimal Amount,
    string Frequency,
    bool IsActive);

public record CreateFeeStructureDto(
    string ClassName,
    string FeeName,
    string Category,
    decimal Amount,
    string Frequency);

public record StudentFeeInvoiceDto(
    string Id,
    string InvoiceNo,
    string StudentId,
    string StudentName,
    string AdmissionNo,
    string ClassName,
    string Title,
    string DueDate,
    decimal GrossAmount,
    decimal DiscountAmount,
    decimal NetAmount,
    decimal PaidAmount,
    decimal BalanceAmount,
    string Status);

public record CreateInvoiceDto(
    string StudentId,
    string Title,
    string DueDate,
    decimal GrossAmount,
    decimal DiscountAmount);

public record UpdateInvoiceDto(
    string Title,
    string DueDate,
    decimal GrossAmount,
    decimal DiscountAmount,
    string Status);

public record CollectPaymentDto(string InvoiceId, decimal Amount, string PaymentMethod, string? ReferenceNo);

public record PaymentRecordDto(
    string Id,
    string ReceiptNo,
    string InvoiceNo,
    string StudentName,
    decimal Amount,
    string PaymentMethod,
    DateTime PaidAt,
    string CollectedByName,
    bool IsReversed);

public record ExpenseRecordDto(
    string Id,
    string ExpenseNo,
    string Category,
    string Title,
    decimal Amount,
    string ExpenseDate,
    string VendorName,
    string PaymentMethod);

public record CreateExpenseDto(
    string Category,
    string Title,
    decimal Amount,
    string ExpenseDate,
    string VendorName,
    string PaymentMethod);

public record LeaveRequestDto(
    string Id,
    string RequesterName,
    string Scope,
    string LeaveType,
    string FromDate,
    string ToDate,
    string Reason,
    string Status);

public record SubmitLeaveRequestDto(
    string LeaveType,
    string FromDate,
    string ToDate,
    string Reason,
    string? StudentId);

public record ReviewLeaveRequestDto(string Decision, string? Remarks);

public record NoticeDto(
    string Id,
    string Title,
    string Body,
    string AudienceRole,
    DateTime PublishedAt,
    string PublishedByName,
    bool IsRead);

public record CreateNoticeDto(string Title, string Body, string AudienceRole);

public record DashboardMetricsDto(
    int? TotalStudents,
    int? TotalTeachers,
    int? TotalEmployees,
    int? TotalClasses,
    decimal? TodayAttendancePercent,
    int? PendingLeavesCount,
    decimal? MonthlyFeeCollection,
    decimal? OutstandingFeesTotal,
    decimal? MonthlyExpensesTotal,
    int? AssignedClassesCount,
    int? PendingMarksEntries,
    int? LinkedChildrenCount);
