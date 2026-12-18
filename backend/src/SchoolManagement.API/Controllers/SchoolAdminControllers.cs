using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SchoolManagement.Application.Common;
using SchoolManagement.Application.DTOs;
using SchoolManagement.Application.Interfaces;

namespace SchoolManagement.API.Controllers;

[ApiController]
[Route("api/v1/users")]
[Authorize(Roles = "admin")]
public class UsersController(
    ISchoolAdminService schoolAdminService,
    ICurrentUserContext currentUser) : ControllerBase
{
    private Guid RequireSchoolId()
        => currentUser.SchoolId ?? throw new ForbiddenException("School context is required.");

    [HttpGet]
    public async Task<ActionResult<PaginatedResponse<UserProfileDto>>> ListUsers(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        [FromQuery] string? search = null,
        [FromQuery] string? role = null,
        CancellationToken ct = default)
        => Ok(await schoolAdminService.ListSchoolUsersAsync(RequireSchoolId(), page, pageSize, search, role, ct));

    [HttpPost]
    public async Task<ActionResult<UserProfileDto>> CreateUser(
        [FromBody] CreateSchoolUserRequestDto request,
        CancellationToken ct)
        => Ok(await schoolAdminService.CreateSchoolUserAsync(RequireSchoolId(), request, currentUser, ct));

    [HttpPut("{userId:guid}")]
    public async Task<ActionResult<UserProfileDto>> UpdateUser(
        Guid userId,
        [FromBody] UpdateSchoolUserRequestDto request,
        CancellationToken ct)
        => Ok(await schoolAdminService.UpdateSchoolUserAsync(RequireSchoolId(), userId, request, currentUser, ct));

    [HttpDelete("{userId:guid}")]
    public async Task<IActionResult> DeleteUser(Guid userId, CancellationToken ct)
    {
        await schoolAdminService.DeleteSchoolUserAsync(RequireSchoolId(), userId, currentUser, ct);
        return NoContent();
    }

    [HttpPatch("{userId:guid}/reset-password")]
    public async Task<IActionResult> ResetPassword(
        Guid userId,
        [FromBody] ResetPasswordRequestDto request,
        CancellationToken ct)
    {
        await schoolAdminService.ResetSchoolUserPasswordAsync(RequireSchoolId(), userId, request, currentUser, ct);
        return NoContent();
    }

    [HttpPatch("{userId:guid}/status")]
    public async Task<IActionResult> ToggleStatus(
        Guid userId,
        [FromBody] ToggleStatusRequestDto request,
        CancellationToken ct)
    {
        await schoolAdminService.ToggleSchoolUserStatusAsync(RequireSchoolId(), userId, request.IsActive, currentUser, ct);
        return NoContent();
    }
}

[ApiController]
[Route("api/v1/settings")]
[Authorize]
public class SettingsController(
    ISchoolAdminService schoolAdminService,
    ICurrentUserContext currentUser) : ControllerBase
{
    [HttpGet("school")]
    public async Task<ActionResult<SchoolSettingsDto>> GetSchoolSettings(CancellationToken ct)
    {
        if (!currentUser.SchoolId.HasValue)
        {
            return Ok(new SchoolSettingsDto(
                Guid.Empty.ToString(),
                "PLATFORM",
                "Digital Administration Desk",
                "Digital Administration Desk",
                "Multi-School Academic Platform",
                "Central Platform",
                "—",
                "support@schoolplatform.local",
                "NPR",
                "BS",
                "2082/2083"));
        }

        return Ok(await schoolAdminService.GetSchoolSettingsAsync(currentUser.SchoolId.Value, ct));
    }

    [HttpPut("school")]
    [Authorize(Roles = "admin")]
    public async Task<ActionResult<SchoolSettingsDto>> UpdateSchoolSettings(
        [FromBody] SchoolSettingsDto request,
        CancellationToken ct)
    {
        var schoolId = currentUser.SchoolId ?? throw new ForbiddenException("School context is required.");
        return Ok(await schoolAdminService.UpdateSchoolSettingsAsync(schoolId, request, ct));
    }
}

[ApiController]
[Route("api/v1/dashboard")]
[Authorize]
public class DashboardController(
    ISchoolAdminService schoolAdminService,
    ICurrentUserContext currentUser) : ControllerBase
{
    [HttpGet("{role}/summary")]
    public async Task<ActionResult<DashboardMetricsDto>> GetRoleSummary(string role, CancellationToken ct)
    {
        if (!currentUser.Role.Equals(role, StringComparison.OrdinalIgnoreCase) &&
            !currentUser.Role.Equals("admin", StringComparison.OrdinalIgnoreCase))
        {
            throw new ForbiddenException("You do not have permission to view another role's dashboard summary.");
        }

        return Ok(await schoolAdminService.GetDashboardMetricsAsync(currentUser, role, ct));
    }
}
