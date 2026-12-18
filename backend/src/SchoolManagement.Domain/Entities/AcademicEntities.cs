using SchoolManagement.Domain.Common;
using SchoolManagement.Domain.Enums;

namespace SchoolManagement.Domain.Entities;

public class AcademicSession : SchoolScopedEntity
{
    public string Name { get; set; } = string.Empty;
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public bool IsCurrent { get; set; }
}

public class ClassRoom : SchoolScopedEntity
{
    public string Name { get; set; } = string.Empty;
    public int NumericGrade { get; set; }

    public ICollection<Section> Sections { get; set; } = new List<Section>();
    public ICollection<Student> Students { get; set; } = new List<Student>();
}

public class Section : SchoolScopedEntity
{
    public Guid ClassRoomId { get; set; }
    public ClassRoom ClassRoom { get; set; } = null!;

    public string Name { get; set; } = string.Empty;
    public int Capacity { get; set; } = 40;
    public Guid? ClassTeacherEmployeeId { get; set; }
    public Employee? ClassTeacher { get; set; }
}

public class Subject : SchoolScopedEntity
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Type { get; set; } = "Core";
    public bool IsActive { get; set; } = true;
}

public class Department : SchoolScopedEntity
{
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public ICollection<Employee> Employees { get; set; } = new List<Employee>();
}

public class Employee : SchoolScopedEntity
{
    public Guid? UserId { get; set; }
    public AppUser? User { get; set; }

    public Guid DepartmentId { get; set; }
    public Department Department { get; set; } = null!;

    public string EmployeeCode { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string Designation { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public DateOnly JoiningDate { get; set; }
    public EmploymentType EmploymentType { get; set; } = EmploymentType.FullTime;
    public EmployeeStatus Status { get; set; } = EmployeeStatus.Active;
}

public class Student : SchoolScopedEntity
{
    public Guid? UserId { get; set; }
    public AppUser? User { get; set; }

    public Guid ClassRoomId { get; set; }
    public ClassRoom ClassRoom { get; set; } = null!;

    public Guid SectionId { get; set; }
    public Section Section { get; set; } = null!;

    public string AdmissionNo { get; set; } = string.Empty;
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public string Gender { get; set; } = "Male";
    public DateOnly DateOfBirth { get; set; }
    public string RollNo { get; set; } = string.Empty;
    public string GuardianName { get; set; } = string.Empty;
    public string GuardianPhone { get; set; } = string.Empty;
    public StudentStatus Status { get; set; } = StudentStatus.Active;

    public ICollection<StudentParent> StudentParents { get; set; } = new List<StudentParent>();
    public ICollection<AttendanceRecord> AttendanceRecords { get; set; } = new List<AttendanceRecord>();
    public ICollection<StudentFeeInvoice> FeeInvoices { get; set; } = new List<StudentFeeInvoice>();
}

public class ParentGuardian : SchoolScopedEntity
{
    public Guid? UserId { get; set; }
    public AppUser? User { get; set; }

    public string FullName { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? Occupation { get; set; }

    public ICollection<StudentParent> StudentParents { get; set; } = new List<StudentParent>();
}

public class StudentParent : SchoolScopedEntity
{
    public Guid StudentId { get; set; }
    public Student Student { get; set; } = null!;

    public Guid ParentId { get; set; }
    public ParentGuardian Parent { get; set; } = null!;

    public string Relationship { get; set; } = "Guardian";
    public bool IsPrimary { get; set; } = true;
}
