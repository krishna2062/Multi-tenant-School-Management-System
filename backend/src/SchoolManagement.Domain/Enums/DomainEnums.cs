namespace SchoolManagement.Domain.Enums;

public enum RoleCode
{
    SuperAdmin,
    Admin,
    Teacher,
    Student,
    Parent,
    Hr,
    Accountant
}

public enum SchoolStatus
{
    Active,
    Trial,
    Suspended
}

public enum StudentStatus
{
    Active,
    Transferred,
    Graduated,
    Archived
}

public enum EmploymentType
{
    FullTime,
    PartTime,
    Contract
}

public enum EmployeeStatus
{
    Active,
    OnLeave,
    Resigned,
    Terminated
}

public enum AttendanceStatus
{
    Present,
    Absent,
    Late,
    Excused
}

public enum ExamStatus
{
    Draft,
    Scheduled,
    MarksEntry,
    Published
}

public enum InvoiceStatus
{
    Unpaid,
    Partial,
    Paid,
    Void
}

public enum LeaveStatus
{
    Pending,
    Approved,
    Rejected,
    Cancelled
}

public enum FeeFrequency
{
    OneTime,
    Monthly,
    Quarterly,
    Annual
}
