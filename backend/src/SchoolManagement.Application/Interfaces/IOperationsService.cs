using SchoolManagement.Application.Common;
using SchoolManagement.Application.DTOs;

namespace SchoolManagement.Application.Interfaces;

public interface IOperationsService
{
    // Academics & Homework
    Task<IReadOnlyList<AcademicSessionDto>> ListSessionsAsync(Guid schoolId, CancellationToken ct);
    Task<AcademicSessionDto> CreateSessionAsync(Guid schoolId, CreateAcademicSessionDto dto, CancellationToken ct);
    Task<AcademicSessionDto> UpdateSessionAsync(Guid schoolId, Guid sessionId, CreateAcademicSessionDto dto, CancellationToken ct);
    Task DeleteSessionAsync(Guid schoolId, Guid sessionId, CancellationToken ct);

    Task<IReadOnlyList<ClassRoomDto>> ListClassesAsync(Guid schoolId, CancellationToken ct);
    Task<ClassRoomDto> CreateClassAsync(Guid schoolId, CreateClassRoomDto dto, CancellationToken ct);
    Task<ClassRoomDto> UpdateClassAsync(Guid schoolId, Guid classId, CreateClassRoomDto dto, CancellationToken ct);
    Task DeleteClassAsync(Guid schoolId, Guid classId, CancellationToken ct);

    Task<IReadOnlyList<SectionDto>> ListSectionsAsync(Guid schoolId, Guid? classId, CancellationToken ct);

    Task<IReadOnlyList<SubjectDto>> ListSubjectsAsync(Guid schoolId, CancellationToken ct);
    Task<SubjectDto> CreateSubjectAsync(Guid schoolId, CreateSubjectDto dto, CancellationToken ct);
    Task<SubjectDto> UpdateSubjectAsync(Guid schoolId, Guid subjectId, CreateSubjectDto dto, CancellationToken ct);
    Task DeleteSubjectAsync(Guid schoolId, Guid subjectId, CancellationToken ct);

    Task<IReadOnlyList<TimetableSlotDto>> ListTimetableAsync(Guid schoolId, Guid? classId, Guid? sectionId, Guid? studentId, CancellationToken ct);
    Task<TimetableSlotDto> CreateTimetableSlotAsync(Guid schoolId, CreateTimetableSlotDto dto, CancellationToken ct);
    Task<TimetableSlotDto> UpdateTimetableSlotAsync(Guid schoolId, Guid slotId, CreateTimetableSlotDto dto, CancellationToken ct);
    Task DeleteTimetableSlotAsync(Guid schoolId, Guid slotId, CancellationToken ct);

    Task<IReadOnlyList<HomeworkDto>> ListHomeworkAsync(Guid schoolId, Guid? classId, Guid? studentId, CancellationToken ct);
    Task<HomeworkDto> CreateHomeworkAsync(Guid schoolId, Guid actorUserId, CreateHomeworkDto dto, CancellationToken ct);
    Task<HomeworkDto> UpdateHomeworkAsync(Guid schoolId, Guid homeworkId, CreateHomeworkDto dto, CancellationToken ct);
    Task DeleteHomeworkAsync(Guid schoolId, Guid homeworkId, CancellationToken ct);

    // Students & Parents
    Task<PaginatedResponse<StudentDto>> ListStudentsAsync(Guid schoolId, int page, int pageSize, string? search, string? className, string? status, CancellationToken ct);
    Task<StudentDto> CreateStudentAsync(Guid schoolId, CreateStudentDto dto, ICurrentUserContext actor, CancellationToken ct);
    Task<StudentDto> UpdateStudentAsync(Guid schoolId, Guid studentId, UpdateStudentDto dto, CancellationToken ct);
    Task DeleteStudentAsync(Guid schoolId, Guid studentId, CancellationToken ct);

    Task<PaginatedResponse<ParentDto>> ListParentsAsync(Guid schoolId, int page, int pageSize, string? search, CancellationToken ct);
    Task<ParentDto> CreateParentAsync(Guid schoolId, CreateParentDto dto, ICurrentUserContext actor, CancellationToken ct);
    Task<ParentDto> UpdateParentAsync(Guid schoolId, Guid parentId, CreateParentDto dto, CancellationToken ct);
    Task DeleteParentAsync(Guid schoolId, Guid parentId, CancellationToken ct);
    Task<IReadOnlyList<LinkedChildSummaryDto>> ListLinkedChildrenAsync(Guid schoolId, Guid parentUserId, CancellationToken ct);

    // Attendance
    Task<IReadOnlyList<AttendanceRecordDto>> ListStudentAttendanceAsync(Guid schoolId, string? date, Guid? classId, Guid? sectionId, Guid? studentId, CancellationToken ct);
    Task SaveBatchAttendanceAsync(Guid schoolId, Guid actorUserId, SaveBatchAttendanceDto dto, CancellationToken ct);

    // Examinations & Results
    Task<IReadOnlyList<ExaminationDto>> ListExaminationsAsync(Guid schoolId, CancellationToken ct);
    Task<ExaminationDto> CreateExaminationAsync(Guid schoolId, CreateExaminationDto dto, CancellationToken ct);
    Task<ExaminationDto> UpdateExaminationAsync(Guid schoolId, Guid examinationId, CreateExaminationDto dto, CancellationToken ct);
    Task DeleteExaminationAsync(Guid schoolId, Guid examinationId, CancellationToken ct);
    Task PublishResultsAsync(Guid schoolId, Guid examinationId, CancellationToken ct);
    Task<IReadOnlyList<ExamResultDto>> ListResultsAsync(Guid schoolId, Guid? examinationId, Guid? studentId, bool onlyPublished, CancellationToken ct);
    Task SubmitMarksBatchAsync(Guid schoolId, Guid actorUserId, SubmitMarksBatchDto dto, CancellationToken ct);

    // Finance
    Task<IReadOnlyList<FeeStructureDto>> ListFeeStructuresAsync(Guid schoolId, CancellationToken ct);
    Task<FeeStructureDto> CreateFeeStructureAsync(Guid schoolId, CreateFeeStructureDto dto, CancellationToken ct);
    Task<FeeStructureDto> UpdateFeeStructureAsync(Guid schoolId, Guid feeStructureId, CreateFeeStructureDto dto, CancellationToken ct);
    Task DeleteFeeStructureAsync(Guid schoolId, Guid feeStructureId, CancellationToken ct);

    Task<PaginatedResponse<StudentFeeInvoiceDto>> ListInvoicesAsync(Guid schoolId, int page, int pageSize, string? status, Guid? studentId, string? search, CancellationToken ct);
    Task<StudentFeeInvoiceDto> CreateInvoiceAsync(Guid schoolId, CreateInvoiceDto dto, CancellationToken ct);
    Task<StudentFeeInvoiceDto> UpdateInvoiceAsync(Guid schoolId, Guid invoiceId, UpdateInvoiceDto dto, CancellationToken ct);
    Task DeleteInvoiceAsync(Guid schoolId, Guid invoiceId, CancellationToken ct);

    Task<PaymentRecordDto> CollectPaymentAsync(Guid schoolId, ICurrentUserContext actor, CollectPaymentDto dto, CancellationToken ct);
    Task<IReadOnlyList<PaymentRecordDto>> ListPaymentsAsync(Guid schoolId, Guid? studentId, CancellationToken ct);

    Task<IReadOnlyList<ExpenseRecordDto>> ListExpensesAsync(Guid schoolId, CancellationToken ct);
    Task<ExpenseRecordDto> CreateExpenseAsync(Guid schoolId, Guid actorUserId, CreateExpenseDto dto, CancellationToken ct);
    Task<ExpenseRecordDto> UpdateExpenseAsync(Guid schoolId, Guid expenseId, CreateExpenseDto dto, CancellationToken ct);
    Task DeleteExpenseAsync(Guid schoolId, Guid expenseId, CancellationToken ct);

    // HR & Leaves
    Task<PaginatedResponse<EmployeeDto>> ListEmployeesAsync(Guid schoolId, int page, int pageSize, string? search, string? department, string? status, CancellationToken ct);
    Task<EmployeeDto> CreateEmployeeAsync(Guid schoolId, CreateEmployeeDto dto, ICurrentUserContext actor, CancellationToken ct);
    Task<EmployeeDto> UpdateEmployeeAsync(Guid schoolId, Guid employeeId, UpdateEmployeeDto dto, CancellationToken ct);
    Task DeleteEmployeeAsync(Guid schoolId, Guid employeeId, CancellationToken ct);
    Task<IReadOnlyList<DepartmentDto>> ListDepartmentsAsync(Guid schoolId, CancellationToken ct);

    Task<IReadOnlyList<LeaveRequestDto>> ListLeaveRequestsAsync(Guid schoolId, string? scope, string? status, CancellationToken ct);
    Task<LeaveRequestDto> SubmitLeaveRequestAsync(Guid schoolId, ICurrentUserContext actor, SubmitLeaveRequestDto dto, CancellationToken ct);
    Task ReviewLeaveRequestAsync(Guid schoolId, Guid leaveId, Guid reviewerUserId, ReviewLeaveRequestDto dto, CancellationToken ct);

    // Notices
    Task<IReadOnlyList<NoticeDto>> ListNoticesAsync(Guid? schoolId, string role, CancellationToken ct);
    Task<NoticeDto> CreateNoticeAsync(Guid schoolId, ICurrentUserContext actor, CreateNoticeDto dto, CancellationToken ct);
    Task<NoticeDto> UpdateNoticeAsync(Guid schoolId, Guid noticeId, CreateNoticeDto dto, CancellationToken ct);
    Task DeleteNoticeAsync(Guid schoolId, Guid noticeId, CancellationToken ct);
}
