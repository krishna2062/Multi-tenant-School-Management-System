using Microsoft.EntityFrameworkCore;
using SchoolManagement.Application.Common;
using SchoolManagement.Application.DTOs;
using SchoolManagement.Application.Interfaces;
using SchoolManagement.Domain.Entities;
using SchoolManagement.Domain.Enums;

namespace SchoolManagement.Infrastructure.Services;

public class SchoolAdminService(
    IApplicationDbContext db,
    IPasswordHasherService passwordHasher) : ISchoolAdminService
{
    private static readonly HashSet<RoleCode> SchoolCreatableRoles =
    [
        RoleCode.Teacher,
        RoleCode.Student,
        RoleCode.Parent,
        RoleCode.Hr,
        RoleCode.Accountant
    ];

    public async Task<SchoolSettingsDto> GetSchoolSettingsAsync(Guid schoolId, CancellationToken ct)
    {
        var school = await db.SchoolTenants.AsNoTracking().FirstOrDefaultAsync(s => s.Id == schoolId, ct)
            ?? throw new NotFoundException("School settings not found.");

        return MapSettings(school);
    }

    public async Task<SchoolSettingsDto> UpdateSchoolSettingsAsync(
        Guid schoolId, SchoolSettingsDto request, CancellationToken ct)
    {
        var school = await db.SchoolTenants.FirstOrDefaultAsync(s => s.Id == schoolId, ct)
            ?? throw new NotFoundException("School settings not found.");

        school.SchoolName = request.SchoolName.Trim();
        school.PortalTitle = request.PortalTitle.Trim();
        school.Tagline = request.Tagline.Trim();
        school.Address = request.Address.Trim();
        school.Phone = request.Phone.Trim();
        school.Email = request.Email.Trim();
        school.CurrencyCode = request.CurrencyCode.Trim().ToUpperInvariant();
        school.DateCalendarMode = request.DateCalendarMode == "AD" ? "AD" : "BS";
        school.ActiveSessionName = request.ActiveSessionName.Trim();
        school.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        return MapSettings(school);
    }

    public async Task<DashboardMetricsDto> GetDashboardMetricsAsync(
        ICurrentUserContext user, string role, CancellationToken ct)
    {
        if (!user.SchoolId.HasValue)
        {
            throw new ForbiddenException("School scope is required for this dashboard.");
        }

        var schoolId = user.SchoolId.Value;
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var monthStart = new DateOnly(today.Year, today.Month, 1);

        var totalStudents = await db.Students.CountAsync(s => s.SchoolId == schoolId && s.Status == StudentStatus.Active, ct);
        var totalTeachers = await db.AppUsers.CountAsync(u => u.SchoolId == schoolId && u.Role == RoleCode.Teacher && u.IsActive, ct);
        var totalEmployees = await db.Employees.CountAsync(e => e.SchoolId == schoolId && e.Status == EmployeeStatus.Active, ct);
        var totalClasses = await db.ClassRooms.CountAsync(c => c.SchoolId == schoolId, ct);
        var pendingLeaves = await db.LeaveRequests.CountAsync(l => l.SchoolId == schoolId && l.Status == LeaveStatus.Pending, ct);

        var todayAtt = await db.AttendanceRecords
            .Where(a => a.SchoolId == schoolId && a.AttendanceDate == today)
            .ToListAsync(ct);
        decimal? todayAttPercent = todayAtt.Count > 0
            ? Math.Round(todayAtt.Count(a => a.Status is AttendanceStatus.Present or AttendanceStatus.Late) * 100m / todayAtt.Count, 1)
            : null;

        var monthStartUtc = monthStart.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var monthlyFeeCollection = await db.PaymentRecords
            .Where(p => p.SchoolId == schoolId && !p.IsReversed && p.PaidAtUtc >= monthStartUtc)
            .SumAsync(p => (decimal?)p.Amount, ct) ?? 0m;

        var outstandingFees = await db.StudentFeeInvoices
            .Where(i => i.SchoolId == schoolId && i.Status != InvoiceStatus.Void)
            .SumAsync(i => (decimal?)i.BalanceAmount, ct) ?? 0m;

        var monthlyExpenses = await db.ExpenseRecords
            .Where(e => e.SchoolId == schoolId && e.ExpenseDate >= monthStart)
            .SumAsync(e => (decimal?)e.Amount, ct) ?? 0m;

        int? linkedChildren = null;
        if (role.Equals("parent", StringComparison.OrdinalIgnoreCase))
        {
            var parent = await db.Parents.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == user.UserId, ct);
            linkedChildren = parent is null
                ? 0
                : await db.StudentParents.CountAsync(sp => sp.ParentId == parent.Id, ct);
        }

        return new DashboardMetricsDto(
            totalStudents,
            totalTeachers,
            totalEmployees,
            totalClasses,
            todayAttPercent,
            pendingLeaves,
            monthlyFeeCollection,
            outstandingFees,
            monthlyExpenses,
            totalClasses,
            null,
            linkedChildren);
    }

    public async Task<PaginatedResponse<UserProfileDto>> ListSchoolUsersAsync(
        Guid schoolId, int page, int pageSize, string? search, string? role, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = db.AppUsers.AsNoTracking()
            .Include(u => u.School)
            .Where(u => u.SchoolId == schoolId && u.Role != RoleCode.SuperAdmin);

        if (!string.IsNullOrWhiteSpace(role))
        {
            var parsedRole = RolePermissionCatalog.ParseRoleKey(role);
            query = query.Where(u => u.Role == parsedRole);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(u =>
                u.Username.ToLower().Contains(term) ||
                u.FullName.ToLower().Contains(term) ||
                u.Email.ToLower().Contains(term));
        }

        var totalCount = await query.CountAsync(ct);
        var users = await query
            .OrderByDescending(u => u.CreatedAtUtc)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);

        var items = users.Select(AuthService.MapUser).ToList();
        var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)pageSize));
        return new PaginatedResponse<UserProfileDto>(items, totalCount, page, pageSize, totalPages);
    }

    public async Task<UserProfileDto> CreateSchoolUserAsync(
        Guid schoolId, CreateSchoolUserRequestDto request, ICurrentUserContext actor, CancellationToken ct)
    {
        var roleCode = RolePermissionCatalog.ParseRoleKey(request.Role);
        if (!SchoolCreatableRoles.Contains(roleCode))
        {
            throw new ForbiddenException(
                "School Admin can only issue credentials for Teacher, Student, Parent, HR, or Accountant accounts. School Admin logins are issued by Super Admin.",
                "ROLE_PROVISION_FORBIDDEN");
        }

        var school = await db.SchoolTenants.FirstOrDefaultAsync(s => s.Id == schoolId, ct)
            ?? throw new NotFoundException("School tenant not found.");

        var normalized = request.Username.Trim().ToUpperInvariant();
        if (await db.AppUsers.AnyAsync(u => u.NormalizedUsername == normalized, ct))
        {
            throw new ConflictException($"Username '{request.Username}' already exists.", "DUPLICATE_USERNAME");
        }

        await using var tx = await db.BeginTransactionAsync(ct);

        var user = new AppUser
        {
            SchoolId = schoolId,
            School = school,
            Username = request.Username.Trim(),
            NormalizedUsername = normalized,
            Email = request.Email.Trim(),
            FullName = request.FullName.Trim(),
            Phone = request.Phone?.Trim(),
            PasswordHash = passwordHasher.HashPassword(request.Password),
            Role = roleCode,
            IsActive = true,
            MustChangePassword = request.MustChangePassword,
            CreatedByUserId = actor.UserId
        };
        db.AppUsers.Add(user);

        if (Guid.TryParse(request.LinkedEntityId, out var entityId))
        {
            if (roleCode == RoleCode.Student)
            {
                var student = await db.Students.FirstOrDefaultAsync(s => s.Id == entityId && s.SchoolId == schoolId, ct);
                if (student is not null) student.UserId = user.Id;
            }
            else if (roleCode == RoleCode.Parent)
            {
                var student = await db.Students.FirstOrDefaultAsync(s => s.Id == entityId && s.SchoolId == schoolId, ct);
                if (student is not null)
                {
                    var parent = new ParentGuardian
                    {
                        SchoolId = schoolId,
                        UserId = user.Id,
                        FullName = user.FullName,
                        Phone = user.Phone ?? student.GuardianPhone,
                        Email = user.Email
                    };
                    db.Parents.Add(parent);
                    db.StudentParents.Add(new StudentParent
                    {
                        SchoolId = schoolId,
                        StudentId = student.Id,
                        ParentId = parent.Id,
                        Relationship = "Guardian",
                        IsPrimary = true
                    });
                }
            }
        }

        db.PlatformAuditLogs.Add(new PlatformAuditLog
        {
            ActorUserId = actor.UserId,
            ActorUsername = actor.Username,
            ActorRole = actor.Role,
            Action = $"ISSUE_{roleCode.ToString().ToUpperInvariant()}_CREDENTIALS",
            TargetType = "AppUser",
            TargetLabel = user.Username,
            SchoolId = school.Id,
            SchoolName = school.SchoolName,
            IpAddress = actor.IpAddress
        });

        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return AuthService.MapUser(user);
    }

    public async Task<UserProfileDto> UpdateSchoolUserAsync(
        Guid schoolId, Guid userId, UpdateSchoolUserRequestDto request, ICurrentUserContext actor, CancellationToken ct)
    {
        var user = await db.AppUsers
            .Include(u => u.School)
            .FirstOrDefaultAsync(u => u.Id == userId && u.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("User account not found in your school.");

        if (user.Role is RoleCode.SuperAdmin or RoleCode.Admin)
        {
            throw new ForbiddenException("School Admin cannot modify Super Admin or School Admin credentials here.");
        }

        var roleCode = RolePermissionCatalog.ParseRoleKey(request.Role);
        if (!SchoolCreatableRoles.Contains(roleCode))
        {
            throw new ForbiddenException("Role must be teacher, student, parent, hr, or accountant.");
        }

        var normalized = request.Username.Trim().ToUpperInvariant();
        if (await db.AppUsers.AnyAsync(u => u.Id != userId && u.NormalizedUsername == normalized, ct))
        {
            throw new ConflictException($"Username '{request.Username}' already exists.", "DUPLICATE_USERNAME");
        }

        user.Username = request.Username.Trim();
        user.NormalizedUsername = normalized;
        user.Email = request.Email.Trim();
        user.FullName = request.FullName.Trim();
        user.Phone = request.Phone?.Trim();
        user.Role = roleCode;
        user.UpdatedAtUtc = DateTime.UtcNow;

        db.PlatformAuditLogs.Add(new PlatformAuditLog
        {
            ActorUserId = actor.UserId,
            ActorUsername = actor.Username,
            ActorRole = actor.Role,
            Action = "UPDATE_SCHOOL_USER",
            TargetType = "AppUser",
            TargetLabel = user.Username,
            SchoolId = schoolId,
            SchoolName = user.School?.SchoolName,
            IpAddress = actor.IpAddress
        });

        await db.SaveChangesAsync(ct);
        return AuthService.MapUser(user);
    }

    public async Task DeleteSchoolUserAsync(
        Guid schoolId, Guid userId, ICurrentUserContext actor, CancellationToken ct)
    {
        var user = await db.AppUsers
            .Include(u => u.School)
            .FirstOrDefaultAsync(u => u.Id == userId && u.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("User account not found in your school.");

        if (user.Role is RoleCode.SuperAdmin or RoleCode.Admin)
        {
            throw new ForbiddenException("Cannot delete Super Admin or School Admin from school portal.");
        }

        db.PlatformAuditLogs.Add(new PlatformAuditLog
        {
            ActorUserId = actor.UserId,
            ActorUsername = actor.Username,
            ActorRole = actor.Role,
            Action = "DELETE_SCHOOL_USER",
            TargetType = "AppUser",
            TargetLabel = user.Username,
            SchoolId = schoolId,
            SchoolName = user.School?.SchoolName,
            IpAddress = actor.IpAddress
        });

        db.AppUsers.Remove(user);
        await db.SaveChangesAsync(ct);
    }

    public async Task ResetSchoolUserPasswordAsync(
        Guid schoolId, Guid userId, ResetPasswordRequestDto request, ICurrentUserContext actor, CancellationToken ct)
    {
        var user = await db.AppUsers
            .Include(u => u.School)
            .FirstOrDefaultAsync(u => u.Id == userId && u.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("User account not found in your school.");

        if (user.Role is RoleCode.SuperAdmin or RoleCode.Admin)
        {
            throw new ForbiddenException("School Admin cannot reset Super Admin or Admin passwords.");
        }

        user.PasswordHash = passwordHasher.HashPassword(request.NewPassword);
        user.MustChangePassword = request.MustChangePassword;
        user.UpdatedAtUtc = DateTime.UtcNow;

        db.PlatformAuditLogs.Add(new PlatformAuditLog
        {
            ActorUserId = actor.UserId,
            ActorUsername = actor.Username,
            ActorRole = actor.Role,
            Action = "RESET_SCHOOL_USER_PASSWORD",
            TargetType = "AppUser",
            TargetLabel = user.Username,
            SchoolId = schoolId,
            SchoolName = user.School?.SchoolName,
            IpAddress = actor.IpAddress
        });

        await db.SaveChangesAsync(ct);
    }

    public async Task ToggleSchoolUserStatusAsync(
        Guid schoolId, Guid userId, bool isActive, ICurrentUserContext actor, CancellationToken ct)
    {
        var user = await db.AppUsers
            .Include(u => u.School)
            .FirstOrDefaultAsync(u => u.Id == userId && u.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("User account not found in your school.");

        if (user.Role is RoleCode.SuperAdmin or RoleCode.Admin)
        {
            throw new ForbiddenException("Cannot suspend Super Admin or School Admin from school portal.");
        }

        user.IsActive = isActive;
        user.UpdatedAtUtc = DateTime.UtcNow;

        db.PlatformAuditLogs.Add(new PlatformAuditLog
        {
            ActorUserId = actor.UserId,
            ActorUsername = actor.Username,
            ActorRole = actor.Role,
            Action = isActive ? "ACTIVATE_SCHOOL_USER" : "SUSPEND_SCHOOL_USER",
            TargetType = "AppUser",
            TargetLabel = user.Username,
            SchoolId = schoolId,
            SchoolName = user.School?.SchoolName,
            IpAddress = actor.IpAddress
        });

        await db.SaveChangesAsync(ct);
    }

    private static SchoolSettingsDto MapSettings(SchoolTenant s) => new(
        s.Id.ToString(),
        s.SchoolCode,
        s.SchoolName,
        s.PortalTitle,
        s.Tagline,
        s.Address,
        s.Phone,
        s.Email,
        s.CurrencyCode,
        s.DateCalendarMode,
        s.ActiveSessionName);
}
