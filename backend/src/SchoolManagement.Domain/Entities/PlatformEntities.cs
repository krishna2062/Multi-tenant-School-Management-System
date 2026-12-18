using SchoolManagement.Domain.Common;
using SchoolManagement.Domain.Enums;

namespace SchoolManagement.Domain.Entities;

public class SchoolTenant : BaseEntity
{
    public string SchoolCode { get; set; } = string.Empty;
    public string SchoolName { get; set; } = string.Empty;
    public string PortalTitle { get; set; } = "Digital Administration Desk";
    public string Tagline { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string CurrencyCode { get; set; } = "NPR";
    public string DateCalendarMode { get; set; } = "BS";
    public string ActiveSessionName { get; set; } = "2082/2083";
    public string SubscriptionPlan { get; set; } = "Standard";
    public int MaxStudents { get; set; } = 1000;
    public SchoolStatus Status { get; set; } = SchoolStatus.Active;

    public ICollection<AppUser> Users { get; set; } = new List<AppUser>();
    public ICollection<Student> Students { get; set; } = new List<Student>();
    public ICollection<Employee> Employees { get; set; } = new List<Employee>();
    public ICollection<ClassRoom> ClassRooms { get; set; } = new List<ClassRoom>();
}

public class AppUser : BaseEntity
{
    public Guid? SchoolId { get; set; }
    public SchoolTenant? School { get; set; }

    public string Username { get; set; } = string.Empty;
    public string NormalizedUsername { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string? Phone { get; set; }
    public string PasswordHash { get; set; } = string.Empty;
    public RoleCode Role { get; set; }
    public bool IsActive { get; set; } = true;
    public bool MustChangePassword { get; set; }
    public DateTime? LastLoginAtUtc { get; set; }
    public Guid? CreatedByUserId { get; set; }

    public Student? StudentProfile { get; set; }
    public ParentGuardian? ParentProfile { get; set; }
    public Employee? EmployeeProfile { get; set; }
    public ICollection<RefreshToken> RefreshTokens { get; set; } = new List<RefreshToken>();
}

public class RefreshToken : BaseEntity
{
    public Guid UserId { get; set; }
    public AppUser User { get; set; } = null!;

    public string TokenHash { get; set; } = string.Empty;
    public DateTime ExpiresAtUtc { get; set; }
    public DateTime? RevokedAtUtc { get; set; }
    public string? ReplacedByTokenHash { get; set; }
    public string? CreatedByIp { get; set; }

    public bool IsActive => RevokedAtUtc == null && DateTime.UtcNow < ExpiresAtUtc;
}

public class SubscriptionPlan : BaseEntity
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public decimal MonthlyPrice { get; set; }
    public string CurrencyCode { get; set; } = "NPR";
    public int MaxStudents { get; set; }
    public int MaxStaff { get; set; }
    public bool IsActive { get; set; } = true;
}

public class PlatformAuditLog : BaseEntity
{
    public Guid? ActorUserId { get; set; }
    public string ActorUsername { get; set; } = string.Empty;
    public string ActorRole { get; set; } = string.Empty;
    public string Action { get; set; } = string.Empty;
    public string TargetType { get; set; } = string.Empty;
    public string TargetLabel { get; set; } = string.Empty;
    public Guid? SchoolId { get; set; }
    public string? SchoolName { get; set; }
    public string? IpAddress { get; set; }
}

public class PlatformSetting : BaseEntity
{
    public string PlatformName { get; set; } = "Digital Administration Desk";
    public string SupportEmail { get; set; } = "support@schoolplatform.local";
    public string DefaultPortalTitle { get; set; } = "Digital Administration Desk";
    public int MinPasswordLength { get; set; } = 8;
    public bool RequirePasswordChangeOnFirstLogin { get; set; } = true;
    public bool MaintenanceMode { get; set; }
}
