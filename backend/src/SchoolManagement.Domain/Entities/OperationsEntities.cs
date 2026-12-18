using SchoolManagement.Domain.Common;
using SchoolManagement.Domain.Enums;

namespace SchoolManagement.Domain.Entities;

public class AttendanceRecord : SchoolScopedEntity
{
    public Guid StudentId { get; set; }
    public Student Student { get; set; } = null!;

    public Guid ClassRoomId { get; set; }
    public Guid SectionId { get; set; }
    public DateOnly AttendanceDate { get; set; }
    public AttendanceStatus Status { get; set; } = AttendanceStatus.Present;
    public string? Remarks { get; set; }
    public Guid MarkedByUserId { get; set; }
}

public class TimetableSlot : SchoolScopedEntity
{
    public int DayOfWeek { get; set; }
    public string StartTime { get; set; } = string.Empty;
    public string EndTime { get; set; } = string.Empty;

    public Guid ClassRoomId { get; set; }
    public ClassRoom ClassRoom { get; set; } = null!;

    public Guid SectionId { get; set; }
    public Section Section { get; set; } = null!;

    public Guid SubjectId { get; set; }
    public Subject Subject { get; set; } = null!;

    public Guid TeacherEmployeeId { get; set; }
    public Employee Teacher { get; set; } = null!;

    public string RoomNo { get; set; } = string.Empty;
}

public class Homework : SchoolScopedEntity
{
    public Guid ClassRoomId { get; set; }
    public ClassRoom ClassRoom { get; set; } = null!;

    public Guid SectionId { get; set; }
    public Section Section { get; set; } = null!;

    public Guid SubjectId { get; set; }
    public Subject Subject { get; set; } = null!;

    public Guid? TeacherEmployeeId { get; set; }
    public Employee? Teacher { get; set; }

    public string Title { get; set; } = string.Empty;
    public string Instructions { get; set; } = string.Empty;
    public DateOnly AssignedDate { get; set; }
    public DateOnly DueDate { get; set; }
}

public class Examination : SchoolScopedEntity
{
    public Guid? AcademicSessionId { get; set; }
    public AcademicSession? AcademicSession { get; set; }

    public string Name { get; set; } = string.Empty;
    public string ExamType { get; set; } = "Term";
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public ExamStatus Status { get; set; } = ExamStatus.Draft;

    public ICollection<ExamSubject> ExamSubjects { get; set; } = new List<ExamSubject>();
}

public class ExamSubject : SchoolScopedEntity
{
    public Guid ExaminationId { get; set; }
    public Examination Examination { get; set; } = null!;

    public Guid ClassRoomId { get; set; }
    public ClassRoom ClassRoom { get; set; } = null!;

    public Guid SubjectId { get; set; }
    public Subject Subject { get; set; } = null!;

    public decimal MaxMarks { get; set; } = 100;
    public decimal PassMarks { get; set; } = 40;

    public ICollection<ExamMark> Marks { get; set; } = new List<ExamMark>();
}

public class ExamMark : SchoolScopedEntity
{
    public Guid ExamSubjectId { get; set; }
    public ExamSubject ExamSubject { get; set; } = null!;

    public Guid StudentId { get; set; }
    public Student Student { get; set; } = null!;

    public decimal MarksObtained { get; set; }
    public bool IsAbsent { get; set; }
    public string? Remarks { get; set; }
    public Guid EnteredByUserId { get; set; }
}

public class FeeStructure : SchoolScopedEntity
{
    public string ClassName { get; set; } = string.Empty;
    public string FeeName { get; set; } = string.Empty;
    public string Category { get; set; } = "Tuition";
    public decimal Amount { get; set; }
    public FeeFrequency Frequency { get; set; } = FeeFrequency.Monthly;
    public bool IsActive { get; set; } = true;
}

public class StudentFeeInvoice : SchoolScopedEntity
{
    public string InvoiceNo { get; set; } = string.Empty;

    public Guid StudentId { get; set; }
    public Student Student { get; set; } = null!;

    public string Title { get; set; } = string.Empty;
    public DateOnly DueDate { get; set; }
    public decimal GrossAmount { get; set; }
    public decimal DiscountAmount { get; set; }
    public decimal NetAmount { get; set; }
    public decimal PaidAmount { get; set; }
    public decimal BalanceAmount { get; set; }
    public InvoiceStatus Status { get; set; } = InvoiceStatus.Unpaid;

    public ICollection<PaymentRecord> Payments { get; set; } = new List<PaymentRecord>();
}

public class PaymentRecord : SchoolScopedEntity
{
    public string ReceiptNo { get; set; } = string.Empty;

    public Guid InvoiceId { get; set; }
    public StudentFeeInvoice Invoice { get; set; } = null!;

    public Guid StudentId { get; set; }
    public decimal Amount { get; set; }
    public string PaymentMethod { get; set; } = "Cash";
    public string? ReferenceNo { get; set; }
    public DateTime PaidAtUtc { get; set; } = DateTime.UtcNow;
    public Guid CollectedByUserId { get; set; }
    public string CollectedByName { get; set; } = string.Empty;
    public bool IsReversed { get; set; }
}

public class ExpenseRecord : SchoolScopedEntity
{
    public string ExpenseNo { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public decimal Amount { get; set; }
    public DateOnly ExpenseDate { get; set; }
    public string VendorName { get; set; } = string.Empty;
    public string PaymentMethod { get; set; } = "Cash";
    public Guid RecordedByUserId { get; set; }
}

public class LeaveRequest : SchoolScopedEntity
{
    public Guid RequesterUserId { get; set; }
    public string RequesterName { get; set; } = string.Empty;
    public string Scope { get; set; } = "Staff";
    public Guid? StudentId { get; set; }
    public string LeaveType { get; set; } = string.Empty;
    public DateOnly FromDate { get; set; }
    public DateOnly ToDate { get; set; }
    public string Reason { get; set; } = string.Empty;
    public LeaveStatus Status { get; set; } = LeaveStatus.Pending;
    public Guid? ReviewedByUserId { get; set; }
    public string? ReviewRemarks { get; set; }
}

public class Notice : BaseEntity
{
    public Guid? SchoolId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    public string AudienceRole { get; set; } = "all";
    public DateTime PublishedAtUtc { get; set; } = DateTime.UtcNow;
    public Guid PublishedByUserId { get; set; }
    public string PublishedByName { get; set; } = string.Empty;
}
