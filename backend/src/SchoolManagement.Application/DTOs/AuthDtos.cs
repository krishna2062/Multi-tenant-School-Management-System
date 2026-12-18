namespace SchoolManagement.Application.DTOs;

public record LoginRequestDto(string Username, string Password, bool KeepSignedIn);

public record ChangePasswordRequestDto(string CurrentPassword, string NewPassword);

public record UserProfileDto(
    string Id,
    string? SchoolId,
    string? SchoolCode,
    string? SchoolName,
    string Username,
    string Email,
    string FullName,
    string? Phone,
    string Role,
    IReadOnlyList<string> Permissions,
    string? AvatarUrl,
    bool IsActive,
    bool MustChangePassword,
    DateTime? LastLoginAt);

public record AuthResponseDto(
    string AccessToken,
    DateTime ExpiresAt,
    UserProfileDto User);

public record CreateSchoolUserRequestDto(
    string Username,
    string Email,
    string FullName,
    string? Phone,
    string Role,
    string Password,
    bool MustChangePassword = true,
    string? LinkedEntityId = null);

public record UpdateSchoolUserRequestDto(
    string Username,
    string Email,
    string FullName,
    string? Phone,
    string Role);

public record ResetPasswordRequestDto(string NewPassword, bool MustChangePassword = true);

public record ToggleStatusRequestDto(bool IsActive);

public record SchoolSettingsDto(
    string Id,
    string? SchoolCode,
    string SchoolName,
    string PortalTitle,
    string Tagline,
    string Address,
    string Phone,
    string Email,
    string CurrencyCode,
    string DateCalendarMode,
    string ActiveSessionName);
