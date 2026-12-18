using Microsoft.EntityFrameworkCore;
using SchoolManagement.Application.Common;
using SchoolManagement.Application.DTOs;
using SchoolManagement.Application.Interfaces;
using SchoolManagement.Domain.Entities;
using SchoolManagement.Domain.Enums;

namespace SchoolManagement.Infrastructure.Services;

public class AuthService(
    IApplicationDbContext db,
    IPasswordHasherService passwordHasher,
    IJwtTokenService jwtService) : IAuthService
{
    public async Task<(AuthResponseDto Response, string RefreshToken, DateTime RefreshExpiresAtUtc)> LoginAsync(
        LoginRequestDto request,
        string? ipAddress,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.Username) || string.IsNullOrWhiteSpace(request.Password))
        {
            throw new UnauthorizedException("Username and password are required.", "INVALID_CREDENTIALS");
        }

        var normalized = request.Username.Trim().ToUpperInvariant();
        var user = await db.AppUsers
            .Include(u => u.School)
            .FirstOrDefaultAsync(u => u.NormalizedUsername == normalized, ct);

        if (user is null || !passwordHasher.VerifyPassword(request.Password, user.PasswordHash))
        {
            throw new UnauthorizedException("Invalid username or password.", "INVALID_CREDENTIALS");
        }

        await EnsureAccountCanSignInAsync(user, ct);

        user.LastLoginAtUtc = DateTime.UtcNow;
        var (rawRefresh, refreshHash, refreshExp) = jwtService.GenerateRefreshToken(request.KeepSignedIn);

        db.RefreshTokens.Add(new RefreshToken
        {
            UserId = user.Id,
            TokenHash = refreshHash,
            ExpiresAtUtc = refreshExp,
            CreatedByIp = ipAddress
        });

        await db.SaveChangesAsync(ct);

        var (accessToken, accessExp) = jwtService.GenerateAccessToken(user, user.School);
        return (new AuthResponseDto(accessToken, accessExp, MapUser(user)), rawRefresh, refreshExp);
    }

    public async Task<(AuthResponseDto Response, string RefreshToken, DateTime RefreshExpiresAtUtc)> RefreshAsync(
        string rawRefreshToken,
        string? ipAddress,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(rawRefreshToken))
        {
            throw new UnauthorizedException("Refresh token is missing.", "REFRESH_MISSING");
        }

        var tokenHash = jwtService.HashToken(rawRefreshToken);
        var existing = await db.RefreshTokens
            .Include(t => t.User)
            .ThenInclude(u => u.School)
            .FirstOrDefaultAsync(t => t.TokenHash == tokenHash, ct);

        if (existing is null || !existing.IsActive)
        {
            throw new UnauthorizedException("Session expired. Please sign in again.", "REFRESH_INVALID");
        }

        await EnsureAccountCanSignInAsync(existing.User, ct);

        var keepSignedIn = (existing.ExpiresAtUtc - existing.CreatedAtUtc).TotalDays > 14;
        var (newRaw, newHash, newExp) = jwtService.GenerateRefreshToken(keepSignedIn);

        existing.RevokedAtUtc = DateTime.UtcNow;
        existing.ReplacedByTokenHash = newHash;

        db.RefreshTokens.Add(new RefreshToken
        {
            UserId = existing.UserId,
            TokenHash = newHash,
            ExpiresAtUtc = newExp,
            CreatedByIp = ipAddress
        });

        await db.SaveChangesAsync(ct);

        var (accessToken, accessExp) = jwtService.GenerateAccessToken(existing.User, existing.User.School);
        return (new AuthResponseDto(accessToken, accessExp, MapUser(existing.User)), newRaw, newExp);
    }

    public async Task LogoutAsync(string? rawRefreshToken, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(rawRefreshToken)) return;

        var hash = jwtService.HashToken(rawRefreshToken);
        var token = await db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash, ct);
        if (token is not null && token.RevokedAtUtc is null)
        {
            token.RevokedAtUtc = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);
        }
    }

    public async Task<UserProfileDto> GetMeAsync(Guid userId, CancellationToken ct)
    {
        var user = await db.AppUsers
            .AsNoTracking()
            .Include(u => u.School)
            .FirstOrDefaultAsync(u => u.Id == userId, ct)
            ?? throw new NotFoundException("User account not found.");

        return MapUser(user);
    }

    public async Task ChangePasswordAsync(Guid userId, ChangePasswordRequestDto request, CancellationToken ct)
    {
        var user = await db.AppUsers.FirstOrDefaultAsync(u => u.Id == userId, ct)
            ?? throw new NotFoundException("User account not found.");

        if (!passwordHasher.VerifyPassword(request.CurrentPassword, user.PasswordHash))
        {
            throw new AppException("Current password is incorrect.", 400, "INVALID_CURRENT_PASSWORD");
        }

        if (string.IsNullOrWhiteSpace(request.NewPassword) || request.NewPassword.Length < 8)
        {
            throw new AppException("New password must be at least 8 characters.", 400, "WEAK_PASSWORD");
        }

        user.PasswordHash = passwordHasher.HashPassword(request.NewPassword);
        user.MustChangePassword = false;
        user.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
    }

    private async Task EnsureAccountCanSignInAsync(AppUser user, CancellationToken ct)
    {
        if (!user.IsActive)
        {
            throw new ForbiddenException("This user account has been suspended.", "ACCOUNT_SUSPENDED");
        }

        if (user.Role != RoleCode.SuperAdmin)
        {
            var setting = await db.PlatformSettings.AsNoTracking().FirstOrDefaultAsync(ct);
            if (setting?.MaintenanceMode == true)
            {
                throw new ForbiddenException("Platform is currently in maintenance mode.", "MAINTENANCE_MODE");
            }

            if (user.School is null || user.School.Status == SchoolStatus.Suspended)
            {
                throw new ForbiddenException(
                    "Your school's subscription is suspended. Please contact the Super Admin.",
                    "SCHOOL_SUSPENDED");
            }
        }
    }

    internal static UserProfileDto MapUser(AppUser user) => new(
        user.Id.ToString(),
        user.SchoolId?.ToString(),
        user.School?.SchoolCode,
        user.School?.SchoolName,
        user.Username,
        user.Email,
        user.FullName,
        user.Phone,
        user.Role.ToRoleKey(),
        RolePermissionCatalog.GetPermissions(user.Role),
        null,
        user.IsActive,
        user.MustChangePassword,
        user.LastLoginAtUtc);
}
