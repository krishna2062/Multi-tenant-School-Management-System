using Microsoft.EntityFrameworkCore;
using SchoolManagement.Application.Common;
using SchoolManagement.Application.DTOs;
using SchoolManagement.Application.Interfaces;
using SchoolManagement.Domain.Entities;
using SchoolManagement.Domain.Enums;

namespace SchoolManagement.Infrastructure.Services;

public class SuperAdminService(
    IApplicationDbContext db,
    IPasswordHasherService passwordHasher) : ISuperAdminService
{
    public async Task<SuperAdminMetricsDto> GetMetricsAsync(CancellationToken ct)
    {
        var totalSchools = await db.SchoolTenants.CountAsync(ct);
        var activeSchools = await db.SchoolTenants.CountAsync(s => s.Status == SchoolStatus.Active, ct);
        var suspendedSchools = await db.SchoolTenants.CountAsync(s => s.Status == SchoolStatus.Suspended, ct);
        var totalSchoolAdmins = await db.AppUsers.CountAsync(u => u.Role == RoleCode.Admin, ct);
        var totalStudents = await db.Students.CountAsync(ct);
        var totalTeachers = await db.AppUsers.CountAsync(u => u.Role == RoleCode.Teacher, ct);
        var totalParents = await db.Parents.CountAsync(ct);
        var activeSubs = await db.SchoolTenants.CountAsync(s => s.Status != SchoolStatus.Suspended, ct);

        return new SuperAdminMetricsDto(
            totalSchools,
            activeSchools,
            suspendedSchools,
            totalSchoolAdmins,
            totalStudents,
            totalTeachers,
            totalParents,
            activeSubs);
    }

    public async Task<PaginatedResponse<SchoolTenantDto>> ListSchoolsAsync(
        int page, int pageSize, string? search, string? status, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = db.SchoolTenants.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(s =>
                s.SchoolCode.ToLower().Contains(term) ||
                s.SchoolName.ToLower().Contains(term) ||
                s.Email.ToLower().Contains(term));
        }

        if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<SchoolStatus>(status, true, out var parsedStatus))
        {
            query = query.Where(s => s.Status == parsedStatus);
        }

        var totalCount = await query.CountAsync(ct);
        var schools = await query
            .OrderByDescending(s => s.CreatedAtUtc)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);

        var schoolIds = schools.Select(s => s.Id).ToList();
        var admins = await db.AppUsers.AsNoTracking()
            .Where(u => u.SchoolId != null && schoolIds.Contains(u.SchoolId.Value) && u.Role == RoleCode.Admin)
            .ToListAsync(ct);

        var studentCounts = await db.Students.AsNoTracking()
            .Where(s => schoolIds.Contains(s.SchoolId))
            .GroupBy(s => s.SchoolId)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);

        var teacherCounts = await db.AppUsers.AsNoTracking()
            .Where(u => u.SchoolId != null && schoolIds.Contains(u.SchoolId.Value) && u.Role == RoleCode.Teacher)
            .GroupBy(u => u.SchoolId!.Value)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);

        var parentCounts = await db.Parents.AsNoTracking()
            .Where(p => schoolIds.Contains(p.SchoolId))
            .GroupBy(p => p.SchoolId)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);

        var items = schools.Select(s =>
        {
            var primaryAdmin = admins.FirstOrDefault(a => a.SchoolId == s.Id);
            return new SchoolTenantDto(
                s.Id.ToString(),
                s.SchoolCode,
                s.SchoolName,
                s.PortalTitle,
                s.Address,
                s.Phone,
                s.Email,
                s.SubscriptionPlan,
                s.MaxStudents,
                s.DateCalendarMode,
                s.ActiveSessionName,
                primaryAdmin?.Username ?? "—",
                primaryAdmin?.FullName ?? "Unassigned",
                primaryAdmin?.Email ?? "—",
                studentCounts.GetValueOrDefault(s.Id),
                teacherCounts.GetValueOrDefault(s.Id),
                parentCounts.GetValueOrDefault(s.Id),
                s.Status.ToString(),
                s.CreatedAtUtc);
        }).ToList();

        var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)pageSize));
        return new PaginatedResponse<SchoolTenantDto>(items, totalCount, page, pageSize, totalPages);
    }

    public async Task<SchoolTenantDto> CreateSchoolWithAdminAsync(
        CreateSchoolWithAdminRequestDto request,
        ICurrentUserContext actor,
        CancellationToken ct)
    {
        var normalizedSchoolCode = request.SchoolCode.Trim().ToUpperInvariant();
        if (await db.SchoolTenants.AnyAsync(s => s.SchoolCode.ToUpper() == normalizedSchoolCode, ct))
        {
            throw new ConflictException($"School code '{request.SchoolCode}' already exists.", "DUPLICATE_SCHOOL_CODE");
        }

        var normalizedAdminUsername = request.AdminUsername.Trim().ToUpperInvariant();
        if (await db.AppUsers.AnyAsync(u => u.NormalizedUsername == normalizedAdminUsername, ct))
        {
            throw new ConflictException($"Username '{request.AdminUsername}' is already taken.", "DUPLICATE_USERNAME");
        }

        await using var tx = await db.BeginTransactionAsync(ct);

        var school = new SchoolTenant
        {
            SchoolCode = request.SchoolCode.Trim().ToUpperInvariant(),
            SchoolName = request.SchoolName.Trim(),
            PortalTitle = request.PortalTitle.Trim(),
            Address = request.Address.Trim(),
            Phone = request.Phone.Trim(),
            Email = request.Email.Trim(),
            SubscriptionPlan = request.SubscriptionPlan.Trim(),
            MaxStudents = request.MaxStudents,
            DateCalendarMode = request.DateCalendarMode,
            ActiveSessionName = request.ActiveSessionName.Trim(),
            Status = SchoolStatus.Active
        };
        db.SchoolTenants.Add(school);

        var adminUser = new AppUser
        {
            SchoolId = school.Id,
            Username = request.AdminUsername.Trim(),
            NormalizedUsername = normalizedAdminUsername,
            Email = request.AdminEmail.Trim(),
            FullName = request.AdminFullName.Trim(),
            Phone = request.AdminPhone?.Trim(),
            PasswordHash = passwordHasher.HashPassword(request.AdminPassword),
            Role = RoleCode.Admin,
            IsActive = true,
            MustChangePassword = request.MustChangePassword,
            CreatedByUserId = actor.UserId
        };
        db.AppUsers.Add(adminUser);

        db.Departments.Add(new Department
        {
            SchoolId = school.Id,
            Name = "Academics",
            Description = "Teaching & Faculty Department"
        });

        db.PlatformAuditLogs.Add(new PlatformAuditLog
        {
            ActorUserId = actor.UserId,
            ActorUsername = actor.Username,
            ActorRole = actor.Role,
            Action = "CREATE_SCHOOL_AND_ADMIN",
            TargetType = "SchoolTenant",
            TargetLabel = $"{school.SchoolCode} ({adminUser.Username})",
            SchoolId = school.Id,
            SchoolName = school.SchoolName,
            IpAddress = actor.IpAddress
        });

        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return new SchoolTenantDto(
            school.Id.ToString(),
            school.SchoolCode,
            school.SchoolName,
            school.PortalTitle,
            school.Address,
            school.Phone,
            school.Email,
            school.SubscriptionPlan,
            school.MaxStudents,
            school.DateCalendarMode,
            school.ActiveSessionName,
            adminUser.Username,
            adminUser.FullName,
            adminUser.Email,
            0, 0, 0,
            school.Status.ToString(),
            school.CreatedAtUtc);
    }

    public async Task UpdateSchoolStatusAsync(Guid schoolId, string status, ICurrentUserContext actor, CancellationToken ct)
    {
        var school = await db.SchoolTenants.FirstOrDefaultAsync(s => s.Id == schoolId, ct)
            ?? throw new NotFoundException("School not found.");

        if (!Enum.TryParse<SchoolStatus>(status, true, out var parsed))
        {
            throw new AppException($"Invalid school status '{status}'.");
        }

        school.Status = parsed;
        school.UpdatedAtUtc = DateTime.UtcNow;

        db.PlatformAuditLogs.Add(new PlatformAuditLog
        {
            ActorUserId = actor.UserId,
            ActorUsername = actor.Username,
            ActorRole = actor.Role,
            Action = $"UPDATE_SCHOOL_STATUS_{parsed.ToString().ToUpperInvariant()}",
            TargetType = "SchoolTenant",
            TargetLabel = school.SchoolCode,
            SchoolId = school.Id,
            SchoolName = school.SchoolName,
            IpAddress = actor.IpAddress
        });

        await db.SaveChangesAsync(ct);
    }

    public async Task<SchoolTenantDto> UpdateSchoolAsync(
        Guid schoolId, UpdateSchoolRequestDto request, ICurrentUserContext actor, CancellationToken ct)
    {
        var school = await db.SchoolTenants.FirstOrDefaultAsync(s => s.Id == schoolId, ct)
            ?? throw new NotFoundException("School not found.");

        school.SchoolName = request.SchoolName.Trim();
        school.PortalTitle = request.PortalTitle.Trim();
        school.Address = request.Address.Trim();
        school.Phone = request.Phone.Trim();
        school.Email = request.Email.Trim();
        school.SubscriptionPlan = request.SubscriptionPlan.Trim();
        school.MaxStudents = request.MaxStudents;
        school.DateCalendarMode = request.DateCalendarMode == "AD" ? "AD" : "BS";
        school.ActiveSessionName = request.ActiveSessionName.Trim();
        school.UpdatedAtUtc = DateTime.UtcNow;

        db.PlatformAuditLogs.Add(new PlatformAuditLog
        {
            ActorUserId = actor.UserId,
            ActorUsername = actor.Username,
            ActorRole = actor.Role,
            Action = "UPDATE_SCHOOL",
            TargetType = "SchoolTenant",
            TargetLabel = school.SchoolCode,
            SchoolId = school.Id,
            SchoolName = school.SchoolName,
            IpAddress = actor.IpAddress
        });

        await db.SaveChangesAsync(ct);

        var primaryAdmin = await db.AppUsers.AsNoTracking()
            .FirstOrDefaultAsync(u => u.SchoolId == schoolId && u.Role == RoleCode.Admin, ct);
        var studentCount = await db.Students.CountAsync(s => s.SchoolId == schoolId, ct);
        var teacherCount = await db.AppUsers.CountAsync(u => u.SchoolId == schoolId && u.Role == RoleCode.Teacher, ct);
        var parentCount = await db.Parents.CountAsync(p => p.SchoolId == schoolId, ct);

        return new SchoolTenantDto(
            school.Id.ToString(),
            school.SchoolCode,
            school.SchoolName,
            school.PortalTitle,
            school.Address,
            school.Phone,
            school.Email,
            school.SubscriptionPlan,
            school.MaxStudents,
            school.DateCalendarMode,
            school.ActiveSessionName,
            primaryAdmin?.Username ?? "—",
            primaryAdmin?.FullName ?? "Unassigned",
            primaryAdmin?.Email ?? "—",
            studentCount,
            teacherCount,
            parentCount,
            school.Status.ToString(),
            school.CreatedAtUtc);
    }

    public async Task DeleteSchoolAsync(Guid schoolId, ICurrentUserContext actor, CancellationToken ct)
    {
        var school = await db.SchoolTenants.FirstOrDefaultAsync(s => s.Id == schoolId, ct)
            ?? throw new NotFoundException("School not found.");

        await using var tx = await db.BeginTransactionAsync(ct);

        await db.PaymentRecords.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.StudentFeeInvoices.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.FeeStructures.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.ExpenseRecords.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.ExamMarks.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.ExamSubjects.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.Examinations.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.AttendanceRecords.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.StudentParents.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.Homeworks.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.TimetableSlots.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.LeaveRequests.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.Notices.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.Students.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.Parents.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.Employees.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.Departments.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.Sections.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.ClassRooms.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.Subjects.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.AcademicSessions.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.AppUsers.Where(x => x.SchoolId == schoolId).ExecuteDeleteAsync(ct);

        db.SchoolTenants.Remove(school);
        db.PlatformAuditLogs.Add(new PlatformAuditLog
        {
            ActorUserId = actor.UserId,
            ActorUsername = actor.Username,
            ActorRole = actor.Role,
            Action = "DELETE_SCHOOL",
            TargetType = "SchoolTenant",
            TargetLabel = school.SchoolCode,
            SchoolId = null,
            SchoolName = school.SchoolName,
            IpAddress = actor.IpAddress
        });

        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task<PaginatedResponse<UserProfileDto>> ListSchoolAdminsAsync(
        int page, int pageSize, string? search, Guid? schoolId, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = db.AppUsers.AsNoTracking()
            .Include(u => u.School)
            .Where(u => u.Role == RoleCode.Admin);

        if (schoolId.HasValue)
        {
            query = query.Where(u => u.SchoolId == schoolId.Value);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(u =>
                u.Username.ToLower().Contains(term) ||
                u.FullName.ToLower().Contains(term) ||
                u.Email.ToLower().Contains(term) ||
                (u.School != null && u.School.SchoolName.ToLower().Contains(term)));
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

    public async Task<UserProfileDto> CreateSchoolAdminAsync(
        CreateSchoolAdminRequestDto request, ICurrentUserContext actor, CancellationToken ct)
    {
        if (!Guid.TryParse(request.SchoolId, out var schoolGuid))
        {
            throw new AppException("Invalid school identifier.");
        }

        var school = await db.SchoolTenants.FirstOrDefaultAsync(s => s.Id == schoolGuid, ct)
            ?? throw new NotFoundException("Target school not found.");

        var normalized = request.Username.Trim().ToUpperInvariant();
        if (await db.AppUsers.AnyAsync(u => u.NormalizedUsername == normalized, ct))
        {
            throw new ConflictException($"Username '{request.Username}' already exists.");
        }

        var admin = new AppUser
        {
            SchoolId = school.Id,
            School = school,
            Username = request.Username.Trim(),
            NormalizedUsername = normalized,
            Email = request.Email.Trim(),
            FullName = request.FullName.Trim(),
            Phone = request.Phone?.Trim(),
            PasswordHash = passwordHasher.HashPassword(request.Password),
            Role = RoleCode.Admin,
            IsActive = true,
            MustChangePassword = request.MustChangePassword,
            CreatedByUserId = actor.UserId
        };
        db.AppUsers.Add(admin);

        db.PlatformAuditLogs.Add(new PlatformAuditLog
        {
            ActorUserId = actor.UserId,
            ActorUsername = actor.Username,
            ActorRole = actor.Role,
            Action = "CREATE_SCHOOL_ADMIN",
            TargetType = "AppUser",
            TargetLabel = admin.Username,
            SchoolId = school.Id,
            SchoolName = school.SchoolName,
            IpAddress = actor.IpAddress
        });

        await db.SaveChangesAsync(ct);
        return AuthService.MapUser(admin);
    }

    public async Task<UserProfileDto> UpdateSchoolAdminAsync(
        Guid userId, UpdateSchoolAdminRequestDto request, ICurrentUserContext actor, CancellationToken ct)
    {
        var user = await db.AppUsers
            .Include(u => u.School)
            .FirstOrDefaultAsync(u => u.Id == userId && u.Role == RoleCode.Admin, ct)
            ?? throw new NotFoundException("School Admin account not found.");

        var normalized = request.Username.Trim().ToUpperInvariant();
        if (await db.AppUsers.AnyAsync(u => u.Id != userId && u.NormalizedUsername == normalized, ct))
        {
            throw new ConflictException($"Username '{request.Username}' already exists.");
        }

        user.FullName = request.FullName.Trim();
        user.Username = request.Username.Trim();
        user.NormalizedUsername = normalized;
        user.Email = request.Email.Trim();
        user.Phone = request.Phone?.Trim();
        user.UpdatedAtUtc = DateTime.UtcNow;

        db.PlatformAuditLogs.Add(new PlatformAuditLog
        {
            ActorUserId = actor.UserId,
            ActorUsername = actor.Username,
            ActorRole = actor.Role,
            Action = "UPDATE_SCHOOL_ADMIN",
            TargetType = "AppUser",
            TargetLabel = user.Username,
            SchoolId = user.SchoolId,
            SchoolName = user.School?.SchoolName,
            IpAddress = actor.IpAddress
        });

        await db.SaveChangesAsync(ct);
        return AuthService.MapUser(user);
    }

    public async Task DeleteSchoolAdminAsync(Guid userId, ICurrentUserContext actor, CancellationToken ct)
    {
        var user = await db.AppUsers
            .Include(u => u.School)
            .FirstOrDefaultAsync(u => u.Id == userId && u.Role == RoleCode.Admin, ct)
            ?? throw new NotFoundException("School Admin account not found.");

        db.PlatformAuditLogs.Add(new PlatformAuditLog
        {
            ActorUserId = actor.UserId,
            ActorUsername = actor.Username,
            ActorRole = actor.Role,
            Action = "DELETE_SCHOOL_ADMIN",
            TargetType = "AppUser",
            TargetLabel = user.Username,
            SchoolId = user.SchoolId,
            SchoolName = user.School?.SchoolName,
            IpAddress = actor.IpAddress
        });

        db.AppUsers.Remove(user);
        await db.SaveChangesAsync(ct);
    }

    public async Task ResetSchoolAdminPasswordAsync(
        Guid userId, ResetPasswordRequestDto request, ICurrentUserContext actor, CancellationToken ct)
    {
        var user = await db.AppUsers
            .Include(u => u.School)
            .FirstOrDefaultAsync(u => u.Id == userId && u.Role == RoleCode.Admin, ct)
            ?? throw new NotFoundException("School Admin account not found.");

        if (string.IsNullOrWhiteSpace(request.NewPassword) || request.NewPassword.Length < 8)
        {
            throw new AppException("Password must be at least 8 characters.");
        }

        user.PasswordHash = passwordHasher.HashPassword(request.NewPassword);
        user.MustChangePassword = request.MustChangePassword;
        user.UpdatedAtUtc = DateTime.UtcNow;

        db.PlatformAuditLogs.Add(new PlatformAuditLog
        {
            ActorUserId = actor.UserId,
            ActorUsername = actor.Username,
            ActorRole = actor.Role,
            Action = "RESET_SCHOOL_ADMIN_PASSWORD",
            TargetType = "AppUser",
            TargetLabel = user.Username,
            SchoolId = user.SchoolId,
            SchoolName = user.School?.SchoolName,
            IpAddress = actor.IpAddress
        });

        await db.SaveChangesAsync(ct);
    }

    public async Task ToggleSchoolAdminStatusAsync(
        Guid userId, bool isActive, ICurrentUserContext actor, CancellationToken ct)
    {
        var user = await db.AppUsers
            .Include(u => u.School)
            .FirstOrDefaultAsync(u => u.Id == userId && u.Role == RoleCode.Admin, ct)
            ?? throw new NotFoundException("School Admin account not found.");

        user.IsActive = isActive;
        user.UpdatedAtUtc = DateTime.UtcNow;

        db.PlatformAuditLogs.Add(new PlatformAuditLog
        {
            ActorUserId = actor.UserId,
            ActorUsername = actor.Username,
            ActorRole = actor.Role,
            Action = isActive ? "ACTIVATE_SCHOOL_ADMIN" : "SUSPEND_SCHOOL_ADMIN",
            TargetType = "AppUser",
            TargetLabel = user.Username,
            SchoolId = user.SchoolId,
            SchoolName = user.School?.SchoolName,
            IpAddress = actor.IpAddress
        });

        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<SubscriptionPlanDto>> ListPlansAsync(CancellationToken ct)
    {
        var plans = await db.SubscriptionPlans.AsNoTracking().OrderBy(p => p.MonthlyPrice).ToListAsync(ct);
        var schoolCounts = await db.SchoolTenants.AsNoTracking()
            .GroupBy(s => s.SubscriptionPlan)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);

        return plans.Select(p => new SubscriptionPlanDto(
            p.Id.ToString(),
            p.Code,
            p.Name,
            p.MonthlyPrice,
            p.CurrencyCode,
            p.MaxStudents,
            p.MaxStaff,
            schoolCounts.GetValueOrDefault(p.Name),
            p.IsActive)).ToList();
    }

    public async Task<SubscriptionPlanDto> CreatePlanAsync(CreatePlanRequestDto request, CancellationToken ct)
    {
        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.SubscriptionPlans.AnyAsync(p => p.Code == code, ct))
        {
            throw new ConflictException($"Plan code '{code}' already exists.");
        }

        var plan = new SubscriptionPlan
        {
            Code = code,
            Name = request.Name.Trim(),
            MonthlyPrice = request.MonthlyPrice,
            CurrencyCode = request.CurrencyCode.Trim().ToUpperInvariant(),
            MaxStudents = request.MaxStudents,
            MaxStaff = request.MaxStaff,
            IsActive = true
        };
        db.SubscriptionPlans.Add(plan);
        await db.SaveChangesAsync(ct);

        return new SubscriptionPlanDto(
            plan.Id.ToString(), plan.Code, plan.Name, plan.MonthlyPrice,
            plan.CurrencyCode, plan.MaxStudents, plan.MaxStaff, 0, plan.IsActive);
    }

    public async Task<SubscriptionPlanDto> UpdatePlanAsync(Guid planId, CreatePlanRequestDto request, CancellationToken ct)
    {
        var plan = await db.SubscriptionPlans.FirstOrDefaultAsync(p => p.Id == planId, ct)
            ?? throw new NotFoundException("Subscription plan not found.");

        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.SubscriptionPlans.AnyAsync(p => p.Id != planId && p.Code == code, ct))
        {
            throw new ConflictException($"Plan code '{code}' already exists.");
        }

        plan.Code = code;
        plan.Name = request.Name.Trim();
        plan.MonthlyPrice = request.MonthlyPrice;
        plan.CurrencyCode = request.CurrencyCode.Trim().ToUpperInvariant();
        plan.MaxStudents = request.MaxStudents;
        plan.MaxStaff = request.MaxStaff;
        plan.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        var activeSchools = await db.SchoolTenants.CountAsync(s => s.SubscriptionPlan == plan.Name, ct);

        return new SubscriptionPlanDto(
            plan.Id.ToString(), plan.Code, plan.Name, plan.MonthlyPrice,
            plan.CurrencyCode, plan.MaxStudents, plan.MaxStaff, activeSchools, plan.IsActive);
    }

    public async Task DeletePlanAsync(Guid planId, CancellationToken ct)
    {
        var plan = await db.SubscriptionPlans.FirstOrDefaultAsync(p => p.Id == planId, ct)
            ?? throw new NotFoundException("Subscription plan not found.");
        db.SubscriptionPlans.Remove(plan);
        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<NoticeDto>> ListGlobalNoticesAsync(CancellationToken ct)
    {
        return await db.Notices.AsNoTracking()
            .Where(n => n.SchoolId == null)
            .OrderByDescending(n => n.PublishedAtUtc)
            .Select(n => new NoticeDto(
                n.Id.ToString(), n.Title, n.Body, n.AudienceRole, n.PublishedAtUtc, n.PublishedByName, false))
            .ToListAsync(ct);
    }

    public async Task<NoticeDto> CreateGlobalNoticeAsync(CreateNoticeDto request, ICurrentUserContext actor, CancellationToken ct)
    {
        var notice = new Notice
        {
            SchoolId = null,
            Title = request.Title.Trim(),
            Body = request.Body.Trim(),
            AudienceRole = request.AudienceRole.Trim(),
            PublishedByUserId = actor.UserId,
            PublishedByName = actor.Username
        };
        db.Notices.Add(notice);
        await db.SaveChangesAsync(ct);

        return new NoticeDto(
            notice.Id.ToString(), notice.Title, notice.Body, notice.AudienceRole,
            notice.PublishedAtUtc, notice.PublishedByName, false);
    }

    public async Task<NoticeDto> UpdateGlobalNoticeAsync(Guid noticeId, CreateNoticeDto request, CancellationToken ct)
    {
        var notice = await db.Notices.FirstOrDefaultAsync(n => n.Id == noticeId && n.SchoolId == null, ct)
            ?? throw new NotFoundException("Global notice not found.");

        notice.Title = request.Title.Trim();
        notice.Body = request.Body.Trim();
        notice.AudienceRole = request.AudienceRole.Trim();
        notice.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        return new NoticeDto(
            notice.Id.ToString(), notice.Title, notice.Body, notice.AudienceRole,
            notice.PublishedAtUtc, notice.PublishedByName, false);
    }

    public async Task DeleteGlobalNoticeAsync(Guid noticeId, CancellationToken ct)
    {
        var notice = await db.Notices.FirstOrDefaultAsync(n => n.Id == noticeId && n.SchoolId == null, ct)
            ?? throw new NotFoundException("Global notice not found.");
        db.Notices.Remove(notice);
        await db.SaveChangesAsync(ct);
    }

    public async Task<PaginatedResponse<PlatformAuditLogDto>> ListAuditLogsAsync(
        int page, int pageSize, string? search, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = db.PlatformAuditLogs.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(l =>
                l.ActorUsername.ToLower().Contains(term) ||
                l.Action.ToLower().Contains(term) ||
                l.TargetLabel.ToLower().Contains(term) ||
                (l.SchoolName != null && l.SchoolName.ToLower().Contains(term)));
        }

        var totalCount = await query.CountAsync(ct);
        var logs = await query
            .OrderByDescending(l => l.CreatedAtUtc)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(l => new PlatformAuditLogDto(
                l.Id.ToString(), l.ActorUsername, l.ActorRole, l.Action,
                l.TargetType, l.TargetLabel, l.SchoolName, l.IpAddress, l.CreatedAtUtc))
            .ToListAsync(ct);

        var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)pageSize));
        return new PaginatedResponse<PlatformAuditLogDto>(logs, totalCount, page, pageSize, totalPages);
    }

    public async Task<PlatformSettingsDto> GetPlatformSettingsAsync(CancellationToken ct)
    {
        var setting = await db.PlatformSettings.AsNoTracking().FirstOrDefaultAsync(ct);
        if (setting is null)
        {
            return new PlatformSettingsDto(
                "Digital Administration Desk", "support@schoolplatform.local",
                "Digital Administration Desk", 8, true, false);
        }

        return new PlatformSettingsDto(
            setting.PlatformName, setting.SupportEmail, setting.DefaultPortalTitle,
            setting.MinPasswordLength, setting.RequirePasswordChangeOnFirstLogin, setting.MaintenanceMode);
    }

    public async Task<PlatformSettingsDto> UpdatePlatformSettingsAsync(
        PlatformSettingsDto request, ICurrentUserContext actor, CancellationToken ct)
    {
        var setting = await db.PlatformSettings.FirstOrDefaultAsync(ct);
        if (setting is null)
        {
            setting = new PlatformSetting();
            db.PlatformSettings.Add(setting);
        }

        setting.PlatformName = request.PlatformName.Trim();
        setting.SupportEmail = request.SupportEmail.Trim();
        setting.DefaultPortalTitle = request.DefaultPortalTitle.Trim();
        setting.MinPasswordLength = Math.Clamp(request.MinPasswordLength, 8, 32);
        setting.RequirePasswordChangeOnFirstLogin = request.RequirePasswordChangeOnFirstLogin;
        setting.MaintenanceMode = request.MaintenanceMode;
        setting.UpdatedAtUtc = DateTime.UtcNow;

        db.PlatformAuditLogs.Add(new PlatformAuditLog
        {
            ActorUserId = actor.UserId,
            ActorUsername = actor.Username,
            ActorRole = actor.Role,
            Action = "UPDATE_PLATFORM_SETTINGS",
            TargetType = "PlatformSetting",
            TargetLabel = setting.PlatformName,
            IpAddress = actor.IpAddress
        });

        await db.SaveChangesAsync(ct);
        return request;
    }
}
