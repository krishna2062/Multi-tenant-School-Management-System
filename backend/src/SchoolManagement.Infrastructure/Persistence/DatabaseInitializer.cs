using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using SchoolManagement.Application.Interfaces;
using SchoolManagement.Domain.Entities;
using SchoolManagement.Domain.Enums;

namespace SchoolManagement.Infrastructure.Persistence;

public class DatabaseInitializer(
    AppDbContext db,
    IPasswordHasherService passwordHasher,
    IConfiguration configuration,
    ILogger<DatabaseInitializer> logger)
{
    public async Task InitializeAsync(CancellationToken ct = default)
    {
        await db.Database.MigrateAsync(ct);

        if (!await db.PlatformSettings.AnyAsync(ct))
        {
            db.PlatformSettings.Add(new PlatformSetting
            {
                PlatformName = "Digital Administration Desk",
                SupportEmail = configuration["SeedSuperAdmin:Email"] ?? "support@schoolplatform.local",
                DefaultPortalTitle = "Digital Administration Desk",
                MinPasswordLength = 8,
                RequirePasswordChangeOnFirstLogin = true,
                MaintenanceMode = false
            });
        }

        if (!await db.SubscriptionPlans.AnyAsync(ct))
        {
            db.SubscriptionPlans.AddRange(
                new SubscriptionPlan
                {
                    Code = "BASIC",
                    Name = "Basic",
                    MonthlyPrice = 2500m,
                    CurrencyCode = "NPR",
                    MaxStudents = 500,
                    MaxStaff = 50,
                    IsActive = true
                },
                new SubscriptionPlan
                {
                    Code = "STANDARD",
                    Name = "Standard",
                    MonthlyPrice = 5500m,
                    CurrencyCode = "NPR",
                    MaxStudents = 1500,
                    MaxStaff = 150,
                    IsActive = true
                },
                new SubscriptionPlan
                {
                    Code = "ENTERPRISE",
                    Name = "Enterprise",
                    MonthlyPrice = 12000m,
                    CurrencyCode = "NPR",
                    MaxStudents = 10000,
                    MaxStaff = 1000,
                    IsActive = true
                });
        }

        var hasSuperAdmin = await db.AppUsers.AnyAsync(u => u.Role == RoleCode.SuperAdmin, ct);
        if (!hasSuperAdmin)
        {
            var username = configuration["SeedSuperAdmin:Username"];
            var password = configuration["SeedSuperAdmin:Password"];
            var email = configuration["SeedSuperAdmin:Email"];
            var fullName = configuration["SeedSuperAdmin:FullName"] ?? "Platform Super Admin";

            if (!string.IsNullOrWhiteSpace(username) &&
                !string.IsNullOrWhiteSpace(password) &&
                !string.IsNullOrWhiteSpace(email))
            {
                db.AppUsers.Add(new AppUser
                {
                    SchoolId = null,
                    Username = username.Trim(),
                    NormalizedUsername = username.Trim().ToUpperInvariant(),
                    Email = email.Trim(),
                    FullName = fullName.Trim(),
                    PasswordHash = passwordHasher.HashPassword(password),
                    Role = RoleCode.SuperAdmin,
                    IsActive = true,
                    MustChangePassword = false
                });
                logger.LogInformation("Bootstrapped initial Super Admin account '{Username}' from environment configuration.", username);
            }
            else
            {
                logger.LogWarning(
                    "No Super Admin user exists yet. Set SeedSuperAdmin__Username, SeedSuperAdmin__Password, and SeedSuperAdmin__Email environment variables on startup to create the initial Super Admin.");
            }
        }

        await db.SaveChangesAsync(ct);
    }
}
