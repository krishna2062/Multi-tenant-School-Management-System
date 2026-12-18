using SchoolManagement.Application.Common;
using SchoolManagement.Application.DTOs;
using SchoolManagement.Domain.Entities;

namespace SchoolManagement.Application.Interfaces;

public interface ICurrentUserContext
{
    Guid UserId { get; }
    Guid? SchoolId { get; }
    string Username { get; }
    string Role { get; }
    string? IpAddress { get; }
}

public interface IPasswordHasherService
{
    string HashPassword(string plainPassword);
    bool VerifyPassword(string plainPassword, string passwordHash);
}

public interface IJwtTokenService
{
    (string Token, DateTime ExpiresAtUtc) GenerateAccessToken(AppUser user, SchoolTenant? school);
    (string RawToken, string TokenHash, DateTime ExpiresAtUtc) GenerateRefreshToken(bool keepSignedIn);
    string HashToken(string rawToken);
}

public interface IAuthService
{
    Task<(AuthResponseDto Response, string RefreshToken, DateTime RefreshExpiresAtUtc)> LoginAsync(
        LoginRequestDto request, string? ipAddress, CancellationToken ct);
    Task<(AuthResponseDto Response, string RefreshToken, DateTime RefreshExpiresAtUtc)> RefreshAsync(
        string rawRefreshToken, string? ipAddress, CancellationToken ct);
    Task LogoutAsync(string? rawRefreshToken, CancellationToken ct);
    Task<UserProfileDto> GetMeAsync(Guid userId, CancellationToken ct);
    Task ChangePasswordAsync(Guid userId, ChangePasswordRequestDto request, CancellationToken ct);
}

public interface ISuperAdminService
{
    Task<SuperAdminMetricsDto> GetMetricsAsync(CancellationToken ct);
    Task<PaginatedResponse<SchoolTenantDto>> ListSchoolsAsync(int page, int pageSize, string? search, string? status, CancellationToken ct);
    Task<SchoolTenantDto> CreateSchoolWithAdminAsync(CreateSchoolWithAdminRequestDto request, ICurrentUserContext actor, CancellationToken ct);
    Task<SchoolTenantDto> UpdateSchoolAsync(Guid schoolId, UpdateSchoolRequestDto request, ICurrentUserContext actor, CancellationToken ct);
    Task DeleteSchoolAsync(Guid schoolId, ICurrentUserContext actor, CancellationToken ct);
    Task UpdateSchoolStatusAsync(Guid schoolId, string status, ICurrentUserContext actor, CancellationToken ct);
    Task<PaginatedResponse<UserProfileDto>> ListSchoolAdminsAsync(int page, int pageSize, string? search, Guid? schoolId, CancellationToken ct);
    Task<UserProfileDto> CreateSchoolAdminAsync(CreateSchoolAdminRequestDto request, ICurrentUserContext actor, CancellationToken ct);
    Task<UserProfileDto> UpdateSchoolAdminAsync(Guid userId, UpdateSchoolAdminRequestDto request, ICurrentUserContext actor, CancellationToken ct);
    Task DeleteSchoolAdminAsync(Guid userId, ICurrentUserContext actor, CancellationToken ct);
    Task ResetSchoolAdminPasswordAsync(Guid userId, ResetPasswordRequestDto request, ICurrentUserContext actor, CancellationToken ct);
    Task ToggleSchoolAdminStatusAsync(Guid userId, bool isActive, ICurrentUserContext actor, CancellationToken ct);
    Task<IReadOnlyList<SubscriptionPlanDto>> ListPlansAsync(CancellationToken ct);
    Task<SubscriptionPlanDto> CreatePlanAsync(CreatePlanRequestDto request, CancellationToken ct);
    Task<SubscriptionPlanDto> UpdatePlanAsync(Guid planId, CreatePlanRequestDto request, CancellationToken ct);
    Task DeletePlanAsync(Guid planId, CancellationToken ct);
    Task<IReadOnlyList<NoticeDto>> ListGlobalNoticesAsync(CancellationToken ct);
    Task<NoticeDto> CreateGlobalNoticeAsync(CreateNoticeDto request, ICurrentUserContext actor, CancellationToken ct);
    Task<NoticeDto> UpdateGlobalNoticeAsync(Guid noticeId, CreateNoticeDto request, CancellationToken ct);
    Task DeleteGlobalNoticeAsync(Guid noticeId, CancellationToken ct);
    Task<PaginatedResponse<PlatformAuditLogDto>> ListAuditLogsAsync(int page, int pageSize, string? search, CancellationToken ct);
    Task<PlatformSettingsDto> GetPlatformSettingsAsync(CancellationToken ct);
    Task<PlatformSettingsDto> UpdatePlatformSettingsAsync(PlatformSettingsDto request, ICurrentUserContext actor, CancellationToken ct);
}

public interface ISchoolAdminService
{
    Task<SchoolSettingsDto> GetSchoolSettingsAsync(Guid schoolId, CancellationToken ct);
    Task<SchoolSettingsDto> UpdateSchoolSettingsAsync(Guid schoolId, SchoolSettingsDto request, CancellationToken ct);
    Task<DashboardMetricsDto> GetDashboardMetricsAsync(ICurrentUserContext user, string role, CancellationToken ct);
    Task<PaginatedResponse<UserProfileDto>> ListSchoolUsersAsync(Guid schoolId, int page, int pageSize, string? search, string? role, CancellationToken ct);
    Task<UserProfileDto> CreateSchoolUserAsync(Guid schoolId, CreateSchoolUserRequestDto request, ICurrentUserContext actor, CancellationToken ct);
    Task<UserProfileDto> UpdateSchoolUserAsync(Guid schoolId, Guid userId, UpdateSchoolUserRequestDto request, ICurrentUserContext actor, CancellationToken ct);
    Task DeleteSchoolUserAsync(Guid schoolId, Guid userId, ICurrentUserContext actor, CancellationToken ct);
    Task ResetSchoolUserPasswordAsync(Guid schoolId, Guid userId, ResetPasswordRequestDto request, ICurrentUserContext actor, CancellationToken ct);
    Task ToggleSchoolUserStatusAsync(Guid schoolId, Guid userId, bool isActive, ICurrentUserContext actor, CancellationToken ct);
}
