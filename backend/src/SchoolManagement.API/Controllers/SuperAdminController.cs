using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SchoolManagement.Application.Common;
using SchoolManagement.Application.DTOs;
using SchoolManagement.Application.Interfaces;

namespace SchoolManagement.API.Controllers;

[ApiController]
[Route("api/v1/superadmin")]
[Authorize(Roles = "superadmin")]
public class SuperAdminController(
    ISuperAdminService superAdminService,
    ICurrentUserContext currentUser) : ControllerBase
{
    [HttpGet("dashboard/summary")]
    public async Task<ActionResult<SuperAdminMetricsDto>> GetDashboardSummary(CancellationToken ct)
        => Ok(await superAdminService.GetMetricsAsync(ct));

    [HttpGet("schools")]
    public async Task<ActionResult<PaginatedResponse<SchoolTenantDto>>> ListSchools(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        [FromQuery] string? search = null,
        [FromQuery] string? status = null,
        CancellationToken ct = default)
        => Ok(await superAdminService.ListSchoolsAsync(page, pageSize, search, status, ct));

    [HttpPost("schools")]
    public async Task<ActionResult<SchoolTenantDto>> CreateSchoolWithAdmin(
        [FromBody] CreateSchoolWithAdminRequestDto request,
        CancellationToken ct)
        => Ok(await superAdminService.CreateSchoolWithAdminAsync(request, currentUser, ct));

    [HttpPut("schools/{schoolId:guid}")]
    public async Task<ActionResult<SchoolTenantDto>> UpdateSchool(
        Guid schoolId,
        [FromBody] UpdateSchoolRequestDto request,
        CancellationToken ct)
        => Ok(await superAdminService.UpdateSchoolAsync(schoolId, request, currentUser, ct));

    [HttpDelete("schools/{schoolId:guid}")]
    public async Task<IActionResult> DeleteSchool(Guid schoolId, CancellationToken ct)
    {
        await superAdminService.DeleteSchoolAsync(schoolId, currentUser, ct);
        return NoContent();
    }

    [HttpPatch("schools/{schoolId:guid}/status")]
    public async Task<IActionResult> UpdateSchoolStatus(
        Guid schoolId,
        [FromBody] UpdateSchoolStatusRequestDto request,
        CancellationToken ct)
    {
        await superAdminService.UpdateSchoolStatusAsync(schoolId, request.Status, currentUser, ct);
        return NoContent();
    }

    [HttpGet("school-admins")]
    public async Task<ActionResult<PaginatedResponse<UserProfileDto>>> ListSchoolAdmins(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        [FromQuery] string? search = null,
        [FromQuery] Guid? schoolId = null,
        CancellationToken ct = default)
        => Ok(await superAdminService.ListSchoolAdminsAsync(page, pageSize, search, schoolId, ct));

    [HttpPost("school-admins")]
    public async Task<ActionResult<UserProfileDto>> CreateSchoolAdmin(
        [FromBody] CreateSchoolAdminRequestDto request,
        CancellationToken ct)
        => Ok(await superAdminService.CreateSchoolAdminAsync(request, currentUser, ct));

    [HttpPut("school-admins/{userId:guid}")]
    public async Task<ActionResult<UserProfileDto>> UpdateSchoolAdmin(
        Guid userId,
        [FromBody] UpdateSchoolAdminRequestDto request,
        CancellationToken ct)
        => Ok(await superAdminService.UpdateSchoolAdminAsync(userId, request, currentUser, ct));

    [HttpDelete("school-admins/{userId:guid}")]
    public async Task<IActionResult> DeleteSchoolAdmin(Guid userId, CancellationToken ct)
    {
        await superAdminService.DeleteSchoolAdminAsync(userId, currentUser, ct);
        return NoContent();
    }

    [HttpPatch("school-admins/{userId:guid}/reset-password")]
    public async Task<IActionResult> ResetSchoolAdminPassword(
        Guid userId,
        [FromBody] ResetPasswordRequestDto request,
        CancellationToken ct)
    {
        await superAdminService.ResetSchoolAdminPasswordAsync(userId, request, currentUser, ct);
        return NoContent();
    }

    [HttpPatch("school-admins/{userId:guid}/status")]
    public async Task<IActionResult> ToggleSchoolAdminStatus(
        Guid userId,
        [FromBody] ToggleStatusRequestDto request,
        CancellationToken ct)
    {
        await superAdminService.ToggleSchoolAdminStatusAsync(userId, request.IsActive, currentUser, ct);
        return NoContent();
    }

    [HttpGet("plans")]
    public async Task<ActionResult<IReadOnlyList<SubscriptionPlanDto>>> ListPlans(CancellationToken ct)
        => Ok(await superAdminService.ListPlansAsync(ct));

    [HttpPost("plans")]
    public async Task<ActionResult<SubscriptionPlanDto>> CreatePlan(
        [FromBody] CreatePlanRequestDto request,
        CancellationToken ct)
        => Ok(await superAdminService.CreatePlanAsync(request, ct));

    [HttpPut("plans/{planId:guid}")]
    public async Task<ActionResult<SubscriptionPlanDto>> UpdatePlan(
        Guid planId,
        [FromBody] CreatePlanRequestDto request,
        CancellationToken ct)
        => Ok(await superAdminService.UpdatePlanAsync(planId, request, ct));

    [HttpDelete("plans/{planId:guid}")]
    public async Task<IActionResult> DeletePlan(Guid planId, CancellationToken ct)
    {
        await superAdminService.DeletePlanAsync(planId, ct);
        return NoContent();
    }

    [HttpGet("notices")]
    public async Task<ActionResult<IReadOnlyList<NoticeDto>>> ListGlobalNotices(CancellationToken ct)
        => Ok(await superAdminService.ListGlobalNoticesAsync(ct));

    [HttpPost("notices")]
    public async Task<ActionResult<NoticeDto>> CreateGlobalNotice(
        [FromBody] CreateNoticeDto request,
        CancellationToken ct)
        => Ok(await superAdminService.CreateGlobalNoticeAsync(request, currentUser, ct));

    [HttpPut("notices/{noticeId:guid}")]
    public async Task<ActionResult<NoticeDto>> UpdateGlobalNotice(
        Guid noticeId,
        [FromBody] CreateNoticeDto request,
        CancellationToken ct)
        => Ok(await superAdminService.UpdateGlobalNoticeAsync(noticeId, request, ct));

    [HttpDelete("notices/{noticeId:guid}")]
    public async Task<IActionResult> DeleteGlobalNotice(Guid noticeId, CancellationToken ct)
    {
        await superAdminService.DeleteGlobalNoticeAsync(noticeId, ct);
        return NoContent();
    }

    [HttpGet("audit-logs")]
    public async Task<ActionResult<PaginatedResponse<PlatformAuditLogDto>>> ListAuditLogs(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 15,
        [FromQuery] string? search = null,
        CancellationToken ct = default)
        => Ok(await superAdminService.ListAuditLogsAsync(page, pageSize, search, ct));

    [HttpGet("settings")]
    public async Task<ActionResult<PlatformSettingsDto>> GetPlatformSettings(CancellationToken ct)
        => Ok(await superAdminService.GetPlatformSettingsAsync(ct));

    [HttpPut("settings")]
    public async Task<ActionResult<PlatformSettingsDto>> UpdatePlatformSettings(
        [FromBody] PlatformSettingsDto request,
        CancellationToken ct)
        => Ok(await superAdminService.UpdatePlatformSettingsAsync(request, currentUser, ct));
}
