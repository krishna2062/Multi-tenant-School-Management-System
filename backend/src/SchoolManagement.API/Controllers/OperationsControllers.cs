using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SchoolManagement.Application.Common;
using SchoolManagement.Application.DTOs;
using SchoolManagement.Application.Interfaces;

namespace SchoolManagement.API.Controllers;

[ApiController]
[Route("api/v1/students")]
[Authorize]
public class StudentsController(IOperationsService ops, ICurrentUserContext currentUser) : ControllerBase
{
    private Guid SchoolId => currentUser.SchoolId ?? throw new ForbiddenException("School context required.");

    [HttpGet]
    [Authorize(Roles = "admin,teacher,hr,accountant")]
    public async Task<ActionResult<PaginatedResponse<StudentDto>>> List(
        [FromQuery] int page = 1, [FromQuery] int pageSize = 10,
        [FromQuery] string? search = null, [FromQuery] string? className = null, [FromQuery] string? status = null,
        CancellationToken ct = default)
        => Ok(await ops.ListStudentsAsync(SchoolId, page, pageSize, search, className, status, ct));

    [HttpPost]
    [Authorize(Roles = "admin")]
    public async Task<ActionResult<StudentDto>> Create([FromBody] CreateStudentDto dto, CancellationToken ct)
        => Ok(await ops.CreateStudentAsync(SchoolId, dto, currentUser, ct));

    [HttpPut("{studentId:guid}")]
    [Authorize(Roles = "admin")]
    public async Task<ActionResult<StudentDto>> Update(Guid studentId, [FromBody] UpdateStudentDto dto, CancellationToken ct)
        => Ok(await ops.UpdateStudentAsync(SchoolId, studentId, dto, ct));

    [HttpDelete("{studentId:guid}")]
    [Authorize(Roles = "admin")]
    public async Task<IActionResult> Delete(Guid studentId, CancellationToken ct)
    {
        await ops.DeleteStudentAsync(SchoolId, studentId, ct);
        return NoContent();
    }
}

[ApiController]
[Route("api/v1/parents")]
[Authorize]
public class ParentsController(IOperationsService ops, ICurrentUserContext currentUser) : ControllerBase
{
    private Guid SchoolId => currentUser.SchoolId ?? throw new ForbiddenException("School context required.");

    [HttpGet]
    [Authorize(Roles = "admin")]
    public async Task<ActionResult<PaginatedResponse<ParentDto>>> List(
        [FromQuery] int page = 1, [FromQuery] int pageSize = 10, [FromQuery] string? search = null,
        CancellationToken ct = default)
        => Ok(await ops.ListParentsAsync(SchoolId, page, pageSize, search, ct));

    [HttpPost]
    [Authorize(Roles = "admin")]
    public async Task<ActionResult<ParentDto>> Create([FromBody] CreateParentDto dto, CancellationToken ct)
        => Ok(await ops.CreateParentAsync(SchoolId, dto, currentUser, ct));

    [HttpPut("{parentId:guid}")]
    [Authorize(Roles = "admin")]
    public async Task<ActionResult<ParentDto>> Update(Guid parentId, [FromBody] CreateParentDto dto, CancellationToken ct)
        => Ok(await ops.UpdateParentAsync(SchoolId, parentId, dto, ct));

    [HttpDelete("{parentId:guid}")]
    [Authorize(Roles = "admin")]
    public async Task<IActionResult> Delete(Guid parentId, CancellationToken ct)
    {
        await ops.DeleteParentAsync(SchoolId, parentId, ct);
        return NoContent();
    }

    [HttpGet("me/children")]
    [Authorize(Roles = "parent")]
    public async Task<ActionResult<IReadOnlyList<LinkedChildSummaryDto>>> MyChildren(CancellationToken ct)
        => Ok(await ops.ListLinkedChildrenAsync(SchoolId, currentUser.UserId, ct));
}

[ApiController]
[Route("api/v1/academics")]
[Authorize]
public class AcademicsController(IOperationsService ops, ICurrentUserContext currentUser) : ControllerBase
{
    private Guid SchoolId => currentUser.SchoolId ?? throw new ForbiddenException("School context required.");

    [HttpGet("sessions")]
    public async Task<ActionResult<IReadOnlyList<AcademicSessionDto>>> ListSessions(CancellationToken ct)
        => Ok(await ops.ListSessionsAsync(SchoolId, ct));

    [HttpPost("sessions")]
    [Authorize(Roles = "admin")]
    public async Task<ActionResult<AcademicSessionDto>> CreateSession([FromBody] CreateAcademicSessionDto dto, CancellationToken ct)
        => Ok(await ops.CreateSessionAsync(SchoolId, dto, ct));

    [HttpPut("sessions/{sessionId:guid}")]
    [Authorize(Roles = "admin")]
    public async Task<ActionResult<AcademicSessionDto>> UpdateSession(Guid sessionId, [FromBody] CreateAcademicSessionDto dto, CancellationToken ct)
        => Ok(await ops.UpdateSessionAsync(SchoolId, sessionId, dto, ct));

    [HttpDelete("sessions/{sessionId:guid}")]
    [Authorize(Roles = "admin")]
    public async Task<IActionResult> DeleteSession(Guid sessionId, CancellationToken ct)
    {
        await ops.DeleteSessionAsync(SchoolId, sessionId, ct);
        return NoContent();
    }

    [HttpGet("classes")]
    public async Task<ActionResult<IReadOnlyList<ClassRoomDto>>> ListClasses(CancellationToken ct)
        => Ok(await ops.ListClassesAsync(SchoolId, ct));

    [HttpPost("classes")]
    [Authorize(Roles = "admin")]
    public async Task<ActionResult<ClassRoomDto>> CreateClass([FromBody] CreateClassRoomDto dto, CancellationToken ct)
        => Ok(await ops.CreateClassAsync(SchoolId, dto, ct));

    [HttpPut("classes/{classId:guid}")]
    [Authorize(Roles = "admin")]
    public async Task<ActionResult<ClassRoomDto>> UpdateClass(Guid classId, [FromBody] CreateClassRoomDto dto, CancellationToken ct)
        => Ok(await ops.UpdateClassAsync(SchoolId, classId, dto, ct));

    [HttpDelete("classes/{classId:guid}")]
    [Authorize(Roles = "admin")]
    public async Task<IActionResult> DeleteClass(Guid classId, CancellationToken ct)
    {
        await ops.DeleteClassAsync(SchoolId, classId, ct);
        return NoContent();
    }

    [HttpGet("sections")]
    public async Task<ActionResult<IReadOnlyList<SectionDto>>> ListSections([FromQuery] Guid? classId, CancellationToken ct)
        => Ok(await ops.ListSectionsAsync(SchoolId, classId, ct));

    [HttpGet("subjects")]
    public async Task<ActionResult<IReadOnlyList<SubjectDto>>> ListSubjects(CancellationToken ct)
        => Ok(await ops.ListSubjectsAsync(SchoolId, ct));

    [HttpPost("subjects")]
    [Authorize(Roles = "admin")]
    public async Task<ActionResult<SubjectDto>> CreateSubject([FromBody] CreateSubjectDto dto, CancellationToken ct)
        => Ok(await ops.CreateSubjectAsync(SchoolId, dto, ct));

    [HttpPut("subjects/{subjectId:guid}")]
    [Authorize(Roles = "admin")]
    public async Task<ActionResult<SubjectDto>> UpdateSubject(Guid subjectId, [FromBody] CreateSubjectDto dto, CancellationToken ct)
        => Ok(await ops.UpdateSubjectAsync(SchoolId, subjectId, dto, ct));

    [HttpDelete("subjects/{subjectId:guid}")]
    [Authorize(Roles = "admin")]
    public async Task<IActionResult> DeleteSubject(Guid subjectId, CancellationToken ct)
    {
        await ops.DeleteSubjectAsync(SchoolId, subjectId, ct);
        return NoContent();
    }

    [HttpGet("timetable")]
    public async Task<ActionResult<IReadOnlyList<TimetableSlotDto>>> ListTimetable(
        [FromQuery] Guid? classId, [FromQuery] Guid? sectionId, [FromQuery] Guid? studentId, CancellationToken ct)
        => Ok(await ops.ListTimetableAsync(SchoolId, classId, sectionId, studentId, ct));

    [HttpPost("timetable")]
    [Authorize(Roles = "admin")]
    public async Task<ActionResult<TimetableSlotDto>> CreateTimetableSlot([FromBody] CreateTimetableSlotDto dto, CancellationToken ct)
        => Ok(await ops.CreateTimetableSlotAsync(SchoolId, dto, ct));

    [HttpPut("timetable/{slotId:guid}")]
    [Authorize(Roles = "admin")]
    public async Task<ActionResult<TimetableSlotDto>> UpdateTimetableSlot(Guid slotId, [FromBody] CreateTimetableSlotDto dto, CancellationToken ct)
        => Ok(await ops.UpdateTimetableSlotAsync(SchoolId, slotId, dto, ct));

    [HttpDelete("timetable/{slotId:guid}")]
    [Authorize(Roles = "admin")]
    public async Task<IActionResult> DeleteTimetableSlot(Guid slotId, CancellationToken ct)
    {
        await ops.DeleteTimetableSlotAsync(SchoolId, slotId, ct);
        return NoContent();
    }
}

[ApiController]
[Route("api/v1/homework")]
[Authorize]
public class HomeworkController(IOperationsService ops, ICurrentUserContext currentUser) : ControllerBase
{
    private Guid SchoolId => currentUser.SchoolId ?? throw new ForbiddenException("School context required.");

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<HomeworkDto>>> List(
        [FromQuery] Guid? classId, [FromQuery] Guid? studentId, CancellationToken ct)
        => Ok(await ops.ListHomeworkAsync(SchoolId, classId, studentId, ct));

    [HttpPost]
    [Authorize(Roles = "admin,teacher")]
    public async Task<ActionResult<HomeworkDto>> Create([FromBody] CreateHomeworkDto dto, CancellationToken ct)
        => Ok(await ops.CreateHomeworkAsync(SchoolId, currentUser.UserId, dto, ct));

    [HttpPut("{homeworkId:guid}")]
    [Authorize(Roles = "admin,teacher")]
    public async Task<ActionResult<HomeworkDto>> Update(Guid homeworkId, [FromBody] CreateHomeworkDto dto, CancellationToken ct)
        => Ok(await ops.UpdateHomeworkAsync(SchoolId, homeworkId, dto, ct));

    [HttpDelete("{homeworkId:guid}")]
    [Authorize(Roles = "admin,teacher")]
    public async Task<IActionResult> Delete(Guid homeworkId, CancellationToken ct)
    {
        await ops.DeleteHomeworkAsync(SchoolId, homeworkId, ct);
        return NoContent();
    }
}

[ApiController]
[Route("api/v1/attendance")]
[Authorize]
public class AttendanceController(IOperationsService ops, ICurrentUserContext currentUser) : ControllerBase
{
    private Guid SchoolId => currentUser.SchoolId ?? throw new ForbiddenException("School context required.");

    [HttpGet("students")]
    public async Task<ActionResult<IReadOnlyList<AttendanceRecordDto>>> List(
        [FromQuery] string? date, [FromQuery] Guid? classId, [FromQuery] Guid? sectionId, [FromQuery] Guid? studentId, CancellationToken ct)
        => Ok(await ops.ListStudentAttendanceAsync(SchoolId, date, classId, sectionId, studentId, ct));

    [HttpPost("students/batch")]
    [Authorize(Roles = "admin,teacher")]
    public async Task<IActionResult> SaveBatch([FromBody] SaveBatchAttendanceDto dto, CancellationToken ct)
    {
        await ops.SaveBatchAttendanceAsync(SchoolId, currentUser.UserId, dto, ct);
        return NoContent();
    }
}

[ApiController]
[Route("api/v1")]
[Authorize]
public class ExaminationsController(IOperationsService ops, ICurrentUserContext currentUser) : ControllerBase
{
    private Guid SchoolId => currentUser.SchoolId ?? throw new ForbiddenException("School context required.");

    [HttpGet("examinations")]
    public async Task<ActionResult<IReadOnlyList<ExaminationDto>>> ListExaminations(CancellationToken ct)
        => Ok(await ops.ListExaminationsAsync(SchoolId, ct));

    [HttpPost("examinations")]
    [Authorize(Roles = "admin")]
    public async Task<ActionResult<ExaminationDto>> CreateExamination([FromBody] CreateExaminationDto dto, CancellationToken ct)
        => Ok(await ops.CreateExaminationAsync(SchoolId, dto, ct));

    [HttpPut("examinations/{examinationId:guid}")]
    [Authorize(Roles = "admin")]
    public async Task<ActionResult<ExaminationDto>> UpdateExamination(Guid examinationId, [FromBody] CreateExaminationDto dto, CancellationToken ct)
        => Ok(await ops.UpdateExaminationAsync(SchoolId, examinationId, dto, ct));

    [HttpDelete("examinations/{examinationId:guid}")]
    [Authorize(Roles = "admin")]
    public async Task<IActionResult> DeleteExamination(Guid examinationId, CancellationToken ct)
    {
        await ops.DeleteExaminationAsync(SchoolId, examinationId, ct);
        return NoContent();
    }

    [HttpPost("examinations/{examinationId:guid}/publish")]
    [Authorize(Roles = "admin")]
    public async Task<IActionResult> PublishResults(Guid examinationId, CancellationToken ct)
    {
        await ops.PublishResultsAsync(SchoolId, examinationId, ct);
        return NoContent();
    }

    [HttpGet("results")]
    public async Task<ActionResult<IReadOnlyList<ExamResultDto>>> ListResults(
        [FromQuery] Guid? examinationId, [FromQuery] Guid? studentId, CancellationToken ct)
    {
        var onlyPublished = currentUser.Role is "student" or "parent";
        return Ok(await ops.ListResultsAsync(SchoolId, examinationId, studentId, onlyPublished, ct));
    }

    [HttpPost("marks/batch")]
    [Authorize(Roles = "admin,teacher")]
    public async Task<IActionResult> SubmitMarks([FromBody] SubmitMarksBatchDto dto, CancellationToken ct)
    {
        await ops.SubmitMarksBatchAsync(SchoolId, currentUser.UserId, dto, ct);
        return NoContent();
    }
}

[ApiController]
[Route("api/v1/finance")]
[Authorize]
public class FinanceController(IOperationsService ops, ICurrentUserContext currentUser) : ControllerBase
{
    private Guid SchoolId => currentUser.SchoolId ?? throw new ForbiddenException("School context required.");

    [HttpGet("fee-structures")]
    [Authorize(Roles = "admin,accountant")]
    public async Task<ActionResult<IReadOnlyList<FeeStructureDto>>> ListFeeStructures(CancellationToken ct)
        => Ok(await ops.ListFeeStructuresAsync(SchoolId, ct));

    [HttpPost("fee-structures")]
    [Authorize(Roles = "admin,accountant")]
    public async Task<ActionResult<FeeStructureDto>> CreateFeeStructure([FromBody] CreateFeeStructureDto dto, CancellationToken ct)
        => Ok(await ops.CreateFeeStructureAsync(SchoolId, dto, ct));

    [HttpPut("fee-structures/{feeStructureId:guid}")]
    [Authorize(Roles = "admin,accountant")]
    public async Task<ActionResult<FeeStructureDto>> UpdateFeeStructure(Guid feeStructureId, [FromBody] CreateFeeStructureDto dto, CancellationToken ct)
        => Ok(await ops.UpdateFeeStructureAsync(SchoolId, feeStructureId, dto, ct));

    [HttpDelete("fee-structures/{feeStructureId:guid}")]
    [Authorize(Roles = "admin,accountant")]
    public async Task<IActionResult> DeleteFeeStructure(Guid feeStructureId, CancellationToken ct)
    {
        await ops.DeleteFeeStructureAsync(SchoolId, feeStructureId, ct);
        return NoContent();
    }

    [HttpGet("invoices")]
    [Authorize(Roles = "admin,accountant,student,parent")]
    public async Task<ActionResult<PaginatedResponse<StudentFeeInvoiceDto>>> ListInvoices(
        [FromQuery] int page = 1, [FromQuery] int pageSize = 10,
        [FromQuery] string? status = null, [FromQuery] Guid? studentId = null, [FromQuery] string? search = null,
        CancellationToken ct = default)
        => Ok(await ops.ListInvoicesAsync(SchoolId, page, pageSize, status, studentId, search, ct));

    [HttpPost("invoices")]
    [Authorize(Roles = "admin,accountant")]
    public async Task<ActionResult<StudentFeeInvoiceDto>> CreateInvoice([FromBody] CreateInvoiceDto dto, CancellationToken ct)
        => Ok(await ops.CreateInvoiceAsync(SchoolId, dto, ct));

    [HttpPut("invoices/{invoiceId:guid}")]
    [Authorize(Roles = "admin,accountant")]
    public async Task<ActionResult<StudentFeeInvoiceDto>> UpdateInvoice(Guid invoiceId, [FromBody] UpdateInvoiceDto dto, CancellationToken ct)
        => Ok(await ops.UpdateInvoiceAsync(SchoolId, invoiceId, dto, ct));

    [HttpDelete("invoices/{invoiceId:guid}")]
    [Authorize(Roles = "admin,accountant")]
    public async Task<IActionResult> DeleteInvoice(Guid invoiceId, CancellationToken ct)
    {
        await ops.DeleteInvoiceAsync(SchoolId, invoiceId, ct);
        return NoContent();
    }

    [HttpPost("payments")]
    [Authorize(Roles = "admin,accountant")]
    public async Task<ActionResult<PaymentRecordDto>> CollectPayment([FromBody] CollectPaymentDto dto, CancellationToken ct)
        => Ok(await ops.CollectPaymentAsync(SchoolId, currentUser, dto, ct));

    [HttpGet("payments")]
    [Authorize(Roles = "admin,accountant,student,parent")]
    public async Task<ActionResult<IReadOnlyList<PaymentRecordDto>>> ListPayments([FromQuery] Guid? studentId, CancellationToken ct)
        => Ok(await ops.ListPaymentsAsync(SchoolId, studentId, ct));

    [HttpGet("expenses")]
    [Authorize(Roles = "admin,accountant")]
    public async Task<ActionResult<IReadOnlyList<ExpenseRecordDto>>> ListExpenses(CancellationToken ct)
        => Ok(await ops.ListExpensesAsync(SchoolId, ct));

    [HttpPost("expenses")]
    [Authorize(Roles = "admin,accountant")]
    public async Task<ActionResult<ExpenseRecordDto>> CreateExpense([FromBody] CreateExpenseDto dto, CancellationToken ct)
        => Ok(await ops.CreateExpenseAsync(SchoolId, currentUser.UserId, dto, ct));

    [HttpPut("expenses/{expenseId:guid}")]
    [Authorize(Roles = "admin,accountant")]
    public async Task<ActionResult<ExpenseRecordDto>> UpdateExpense(Guid expenseId, [FromBody] CreateExpenseDto dto, CancellationToken ct)
        => Ok(await ops.UpdateExpenseAsync(SchoolId, expenseId, dto, ct));

    [HttpDelete("expenses/{expenseId:guid}")]
    [Authorize(Roles = "admin,accountant")]
    public async Task<IActionResult> DeleteExpense(Guid expenseId, CancellationToken ct)
    {
        await ops.DeleteExpenseAsync(SchoolId, expenseId, ct);
        return NoContent();
    }
}

[ApiController]
[Route("api/v1/hr")]
[Authorize]
public class HrController(IOperationsService ops, ICurrentUserContext currentUser) : ControllerBase
{
    private Guid SchoolId => currentUser.SchoolId ?? throw new ForbiddenException("School context required.");

    [HttpGet("employees")]
    [Authorize(Roles = "admin,hr")]
    public async Task<ActionResult<PaginatedResponse<EmployeeDto>>> ListEmployees(
        [FromQuery] int page = 1, [FromQuery] int pageSize = 10,
        [FromQuery] string? search = null, [FromQuery] string? department = null, [FromQuery] string? status = null,
        CancellationToken ct = default)
        => Ok(await ops.ListEmployeesAsync(SchoolId, page, pageSize, search, department, status, ct));

    [HttpPost("employees")]
    [Authorize(Roles = "admin,hr")]
    public async Task<ActionResult<EmployeeDto>> CreateEmployee([FromBody] CreateEmployeeDto dto, CancellationToken ct)
        => Ok(await ops.CreateEmployeeAsync(SchoolId, dto, currentUser, ct));

    [HttpPut("employees/{employeeId:guid}")]
    [Authorize(Roles = "admin,hr")]
    public async Task<ActionResult<EmployeeDto>> UpdateEmployee(Guid employeeId, [FromBody] UpdateEmployeeDto dto, CancellationToken ct)
        => Ok(await ops.UpdateEmployeeAsync(SchoolId, employeeId, dto, ct));

    [HttpDelete("employees/{employeeId:guid}")]
    [Authorize(Roles = "admin,hr")]
    public async Task<IActionResult> DeleteEmployee(Guid employeeId, CancellationToken ct)
    {
        await ops.DeleteEmployeeAsync(SchoolId, employeeId, ct);
        return NoContent();
    }

    [HttpGet("departments")]
    [Authorize(Roles = "admin,hr")]
    public async Task<ActionResult<IReadOnlyList<DepartmentDto>>> ListDepartments(CancellationToken ct)
        => Ok(await ops.ListDepartmentsAsync(SchoolId, ct));

    [HttpGet("leaves")]
    public async Task<ActionResult<IReadOnlyList<LeaveRequestDto>>> ListLeaves(
        [FromQuery] string? scope, [FromQuery] string? status, CancellationToken ct)
        => Ok(await ops.ListLeaveRequestsAsync(SchoolId, scope, status, ct));

    [HttpPost("leaves")]
    public async Task<ActionResult<LeaveRequestDto>> SubmitLeave([FromBody] SubmitLeaveRequestDto dto, CancellationToken ct)
        => Ok(await ops.SubmitLeaveRequestAsync(SchoolId, currentUser, dto, ct));

    [HttpPatch("leaves/{leaveId:guid}/review")]
    [Authorize(Roles = "admin,hr,teacher")]
    public async Task<IActionResult> ReviewLeave(Guid leaveId, [FromBody] ReviewLeaveRequestDto dto, CancellationToken ct)
    {
        await ops.ReviewLeaveRequestAsync(SchoolId, leaveId, currentUser.UserId, dto, ct);
        return NoContent();
    }
}

[ApiController]
[Route("api/v1/notices")]
[Authorize]
public class NoticesController(IOperationsService ops, ICurrentUserContext currentUser) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<NoticeDto>>> List(CancellationToken ct)
        => Ok(await ops.ListNoticesAsync(currentUser.SchoolId, currentUser.Role, ct));

    [HttpPost]
    [Authorize(Roles = "admin,hr,teacher")]
    public async Task<ActionResult<NoticeDto>> Create([FromBody] CreateNoticeDto dto, CancellationToken ct)
    {
        var schoolId = currentUser.SchoolId ?? throw new ForbiddenException("School context required.");
        return Ok(await ops.CreateNoticeAsync(schoolId, currentUser, dto, ct));
    }

    [HttpPut("{noticeId:guid}")]
    [Authorize(Roles = "admin,hr,teacher")]
    public async Task<ActionResult<NoticeDto>> Update(Guid noticeId, [FromBody] CreateNoticeDto dto, CancellationToken ct)
    {
        var schoolId = currentUser.SchoolId ?? throw new ForbiddenException("School context required.");
        return Ok(await ops.UpdateNoticeAsync(schoolId, noticeId, dto, ct));
    }

    [HttpDelete("{noticeId:guid}")]
    [Authorize(Roles = "admin,hr,teacher")]
    public async Task<IActionResult> Delete(Guid noticeId, CancellationToken ct)
    {
        var schoolId = currentUser.SchoolId ?? throw new ForbiddenException("School context required.");
        await ops.DeleteNoticeAsync(schoolId, noticeId, ct);
        return NoContent();
    }
}
