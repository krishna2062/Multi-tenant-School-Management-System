using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SchoolManagement.Application.DTOs;
using SchoolManagement.Application.Interfaces;

namespace SchoolManagement.API.Controllers;

[ApiController]
[Route("api/v1/auth")]
public class AuthController(IAuthService authService, ICurrentUserContext currentUser) : ControllerBase
{
    private const string RefreshCookieName = "dad_refresh_token";

    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<ActionResult<AuthResponseDto>> Login(
        [FromBody] LoginRequestDto request,
        CancellationToken ct)
    {
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString();
        var (response, refreshToken, refreshExp) = await authService.LoginAsync(request, ip, ct);
        SetRefreshCookie(refreshToken, refreshExp);
        return Ok(response);
    }

    [HttpPost("refresh")]
    [AllowAnonymous]
    public async Task<ActionResult<AuthResponseDto>> Refresh(CancellationToken ct)
    {
        var rawToken = Request.Cookies[RefreshCookieName] ?? string.Empty;
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString();
        var (response, refreshToken, refreshExp) = await authService.RefreshAsync(rawToken, ip, ct);
        SetRefreshCookie(refreshToken, refreshExp);
        return Ok(response);
    }

    [HttpPost("logout")]
    [AllowAnonymous]
    public async Task<IActionResult> Logout(CancellationToken ct)
    {
        var rawToken = Request.Cookies[RefreshCookieName];
        await authService.LogoutAsync(rawToken, ct);
        Response.Cookies.Delete(RefreshCookieName, BuildCookieOptions(DateTime.UtcNow.AddDays(-1)));
        return NoContent();
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<ActionResult<UserProfileDto>> Me(CancellationToken ct)
    {
        var profile = await authService.GetMeAsync(currentUser.UserId, ct);
        return Ok(profile);
    }

    [HttpPost("change-password")]
    [Authorize]
    public async Task<IActionResult> ChangePassword(
        [FromBody] ChangePasswordRequestDto request,
        CancellationToken ct)
    {
        await authService.ChangePasswordAsync(currentUser.UserId, request, ct);
        return NoContent();
    }

    private void SetRefreshCookie(string token, DateTime expiresAtUtc)
    {
        Response.Cookies.Append(RefreshCookieName, token, BuildCookieOptions(expiresAtUtc));
    }

    private CookieOptions BuildCookieOptions(DateTime expiresAtUtc)
    {
        var isHttps = Request.IsHttps;
        return new CookieOptions
        {
            HttpOnly = true,
            Secure = isHttps,
            SameSite = isHttps ? SameSiteMode.None : SameSiteMode.Lax,
            Expires = expiresAtUtc,
            Path = "/api/v1/auth"
        };
    }
}
