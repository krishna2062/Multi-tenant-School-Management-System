using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using SchoolManagement.Domain.Entities;

namespace SchoolManagement.Application.Interfaces;

public interface IApplicationDbContext
{
    DbSet<SchoolTenant> SchoolTenants { get; }
    DbSet<AppUser> AppUsers { get; }
    DbSet<RefreshToken> RefreshTokens { get; }
    DbSet<SubscriptionPlan> SubscriptionPlans { get; }
    DbSet<PlatformAuditLog> PlatformAuditLogs { get; }
    DbSet<PlatformSetting> PlatformSettings { get; }
    DbSet<AcademicSession> AcademicSessions { get; }
    DbSet<ClassRoom> ClassRooms { get; }
    DbSet<Section> Sections { get; }
    DbSet<Subject> Subjects { get; }
    DbSet<Department> Departments { get; }
    DbSet<Employee> Employees { get; }
    DbSet<Student> Students { get; }
    DbSet<ParentGuardian> Parents { get; }
    DbSet<StudentParent> StudentParents { get; }
    DbSet<AttendanceRecord> AttendanceRecords { get; }
    DbSet<TimetableSlot> TimetableSlots { get; }
    DbSet<Homework> Homeworks { get; }
    DbSet<Examination> Examinations { get; }
    DbSet<ExamSubject> ExamSubjects { get; }
    DbSet<ExamMark> ExamMarks { get; }
    DbSet<FeeStructure> FeeStructures { get; }
    DbSet<StudentFeeInvoice> StudentFeeInvoices { get; }
    DbSet<PaymentRecord> PaymentRecords { get; }
    DbSet<ExpenseRecord> ExpenseRecords { get; }
    DbSet<LeaveRequest> LeaveRequests { get; }
    DbSet<Notice> Notices { get; }

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
    Task<IDbContextTransaction> BeginTransactionAsync(CancellationToken cancellationToken = default);
}
