namespace SchoolManagement.Application.DTOs;

public record CreateSchoolWithAdminRequestDto(
    string SchoolCode,
    string SchoolName,
    string PortalTitle,
    string Address,
    string Phone,
    string Email,
    string SubscriptionPlan,
    int MaxStudents,
    string DateCalendarMode,
    string ActiveSessionName,
    string AdminFullName,
    string AdminUsername,
    string AdminEmail,
    string? AdminPhone,
    string AdminPassword,
    bool MustChangePassword = true);

public record SchoolTenantDto(
    string Id,
    string SchoolCode,
    string SchoolName,
    string PortalTitle,
    string Address,
    string Phone,
    string Email,
    string SubscriptionPlan,
    int MaxStudents,
    string DateCalendarMode,
    string ActiveSessionName,
    string PrimaryAdminUsername,
    string PrimaryAdminName,
    string PrimaryAdminEmail,
    int StudentCount,
    int TeacherCount,
    int ParentCount,
    string Status,
    DateTime CreatedAt);

public record UpdateSchoolStatusRequestDto(string Status);

public record UpdateSchoolRequestDto(
    string SchoolName,
    string PortalTitle,
    string Address,
    string Phone,
    string Email,
    string SubscriptionPlan,
    int MaxStudents,
    string DateCalendarMode,
    string ActiveSessionName);

public record CreateSchoolAdminRequestDto(
    string SchoolId,
    string FullName,
    string Username,
    string Email,
    string? Phone,
    string Password,
    bool MustChangePassword = true);

public record UpdateSchoolAdminRequestDto(
    string FullName,
    string Username,
    string Email,
    string? Phone);

public record SuperAdminMetricsDto(
    int TotalSchools,
    int ActiveSchools,
    int SuspendedSchools,
    int TotalSchoolAdmins,
    int TotalStudentsAllSchools,
    int TotalTeachersAllSchools,
    int TotalParentsAllSchools,
    int ActiveSubscriptionsCount);

public record SubscriptionPlanDto(
    string Id,
    string Code,
    string Name,
    decimal MonthlyPrice,
    string CurrencyCode,
    int MaxStudents,
    int MaxStaff,
    int ActiveSchoolCount,
    bool IsActive);

public record CreatePlanRequestDto(
    string Code,
    string Name,
    decimal MonthlyPrice,
    string CurrencyCode,
    int MaxStudents,
    int MaxStaff);

public record PlatformAuditLogDto(
    string Id,
    string ActorUsername,
    string ActorRole,
    string Action,
    string TargetType,
    string TargetLabel,
    string? SchoolName,
    string? IpAddress,
    DateTime OccurredAt);

public record PlatformSettingsDto(
    string PlatformName,
    string SupportEmail,
    string DefaultPortalTitle,
    int MinPasswordLength,
    bool RequirePasswordChangeOnFirstLogin,
    bool MaintenanceMode);
