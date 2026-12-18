using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using SchoolManagement.Application.Interfaces;
using SchoolManagement.Domain.Entities;

namespace SchoolManagement.Infrastructure.Persistence;

public class AppDbContext(DbContextOptions<AppDbContext> options)
    : DbContext(options), IApplicationDbContext
{
    public DbSet<SchoolTenant> SchoolTenants => Set<SchoolTenant>();
    public DbSet<AppUser> AppUsers => Set<AppUser>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<SubscriptionPlan> SubscriptionPlans => Set<SubscriptionPlan>();
    public DbSet<PlatformAuditLog> PlatformAuditLogs => Set<PlatformAuditLog>();
    public DbSet<PlatformSetting> PlatformSettings => Set<PlatformSetting>();
    public DbSet<AcademicSession> AcademicSessions => Set<AcademicSession>();
    public DbSet<ClassRoom> ClassRooms => Set<ClassRoom>();
    public DbSet<Section> Sections => Set<Section>();
    public DbSet<Subject> Subjects => Set<Subject>();
    public DbSet<Department> Departments => Set<Department>();
    public DbSet<Employee> Employees => Set<Employee>();
    public DbSet<Student> Students => Set<Student>();
    public DbSet<ParentGuardian> Parents => Set<ParentGuardian>();
    public DbSet<StudentParent> StudentParents => Set<StudentParent>();
    public DbSet<AttendanceRecord> AttendanceRecords => Set<AttendanceRecord>();
    public DbSet<TimetableSlot> TimetableSlots => Set<TimetableSlot>();
    public DbSet<Homework> Homeworks => Set<Homework>();
    public DbSet<Examination> Examinations => Set<Examination>();
    public DbSet<ExamSubject> ExamSubjects => Set<ExamSubject>();
    public DbSet<ExamMark> ExamMarks => Set<ExamMark>();
    public DbSet<FeeStructure> FeeStructures => Set<FeeStructure>();
    public DbSet<StudentFeeInvoice> StudentFeeInvoices => Set<StudentFeeInvoice>();
    public DbSet<PaymentRecord> PaymentRecords => Set<PaymentRecord>();
    public DbSet<ExpenseRecord> ExpenseRecords => Set<ExpenseRecord>();
    public DbSet<LeaveRequest> LeaveRequests => Set<LeaveRequest>();
    public DbSet<Notice> Notices => Set<Notice>();

    public Task<IDbContextTransaction> BeginTransactionAsync(CancellationToken cancellationToken = default)
        => Database.BeginTransactionAsync(cancellationToken);

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<SchoolTenant>(e =>
        {
            e.ToTable("school_tenants");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.SchoolCode).IsUnique();
            e.Property(x => x.SchoolCode).HasMaxLength(40).IsRequired();
            e.Property(x => x.SchoolName).HasMaxLength(200).IsRequired();
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(24);
        });

        modelBuilder.Entity<AppUser>(e =>
        {
            e.ToTable("app_users");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.NormalizedUsername).IsUnique();
            e.HasIndex(x => new { x.SchoolId, x.Role });
            e.Property(x => x.Username).HasMaxLength(80).IsRequired();
            e.Property(x => x.NormalizedUsername).HasMaxLength(80).IsRequired();
            e.Property(x => x.Email).HasMaxLength(160).IsRequired();
            e.Property(x => x.Role).HasConversion<string>().HasMaxLength(24);
            e.HasOne(x => x.School)
                .WithMany(s => s.Users)
                .HasForeignKey(x => x.SchoolId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<RefreshToken>(e =>
        {
            e.ToTable("refresh_tokens");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.HasOne(x => x.User)
                .WithMany(u => u.RefreshTokens)
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<SubscriptionPlan>(e =>
        {
            e.ToTable("subscription_plans");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.Code).IsUnique();
            e.Property(x => x.MonthlyPrice).HasPrecision(12, 2);
        });

        modelBuilder.Entity<PlatformAuditLog>(e =>
        {
            e.ToTable("platform_audit_logs");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.CreatedAtUtc);
            e.HasIndex(x => x.SchoolId);
        });

        modelBuilder.Entity<PlatformSetting>(e =>
        {
            e.ToTable("platform_settings");
            e.HasKey(x => x.Id);
        });

        modelBuilder.Entity<AcademicSession>(e =>
        {
            e.ToTable("academic_sessions");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.SchoolId, x.Name }).IsUnique();
        });

        modelBuilder.Entity<ClassRoom>(e =>
        {
            e.ToTable("class_rooms");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.SchoolId, x.Name }).IsUnique();
        });

        modelBuilder.Entity<Section>(e =>
        {
            e.ToTable("sections");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.ClassRoomId, x.Name }).IsUnique();
            e.HasOne(x => x.ClassRoom)
                .WithMany(c => c.Sections)
                .HasForeignKey(x => x.ClassRoomId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.ClassTeacher)
                .WithMany()
                .HasForeignKey(x => x.ClassTeacherEmployeeId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<Subject>(e =>
        {
            e.ToTable("subjects");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.SchoolId, x.Code }).IsUnique();
        });

        modelBuilder.Entity<Department>(e =>
        {
            e.ToTable("departments");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.SchoolId, x.Name }).IsUnique();
        });

        modelBuilder.Entity<Employee>(e =>
        {
            e.ToTable("employees");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.SchoolId, x.EmployeeCode }).IsUnique();
            e.Property(x => x.EmploymentType).HasConversion<string>().HasMaxLength(24);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(24);
            e.HasOne(x => x.User)
                .WithOne(u => u.EmployeeProfile)
                .HasForeignKey<Employee>(x => x.UserId)
                .OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.Department)
                .WithMany(d => d.Employees)
                .HasForeignKey(x => x.DepartmentId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Student>(e =>
        {
            e.ToTable("students");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.SchoolId, x.AdmissionNo }).IsUnique();
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(24);
            e.HasOne(x => x.User)
                .WithOne(u => u.StudentProfile)
                .HasForeignKey<Student>(x => x.UserId)
                .OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.ClassRoom)
                .WithMany(c => c.Students)
                .HasForeignKey(x => x.ClassRoomId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Section)
                .WithMany()
                .HasForeignKey(x => x.SectionId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<ParentGuardian>(e =>
        {
            e.ToTable("parents");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.SchoolId, x.Phone });
            e.HasOne(x => x.User)
                .WithOne(u => u.ParentProfile)
                .HasForeignKey<ParentGuardian>(x => x.UserId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<StudentParent>(e =>
        {
            e.ToTable("student_parents");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.StudentId, x.ParentId }).IsUnique();
            e.HasOne(x => x.Student)
                .WithMany(s => s.StudentParents)
                .HasForeignKey(x => x.StudentId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Parent)
                .WithMany(p => p.StudentParents)
                .HasForeignKey(x => x.ParentId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<AttendanceRecord>(e =>
        {
            e.ToTable("attendance_records");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.StudentId, x.AttendanceDate }).IsUnique();
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(24);
            e.HasOne(x => x.Student)
                .WithMany(s => s.AttendanceRecords)
                .HasForeignKey(x => x.StudentId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<TimetableSlot>(e =>
        {
            e.ToTable("timetable_slots");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.SchoolId, x.ClassRoomId, x.SectionId, x.DayOfWeek });
        });

        modelBuilder.Entity<Homework>(e =>
        {
            e.ToTable("homeworks");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.SchoolId, x.ClassRoomId, x.SectionId });
        });

        modelBuilder.Entity<Examination>(e =>
        {
            e.ToTable("examinations");
            e.HasKey(x => x.Id);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(24);
        });

        modelBuilder.Entity<ExamSubject>(e =>
        {
            e.ToTable("exam_subjects");
            e.HasKey(x => x.Id);
            e.Property(x => x.MaxMarks).HasPrecision(8, 2);
            e.Property(x => x.PassMarks).HasPrecision(8, 2);
        });

        modelBuilder.Entity<ExamMark>(e =>
        {
            e.ToTable("exam_marks");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.ExamSubjectId, x.StudentId }).IsUnique();
            e.Property(x => x.MarksObtained).HasPrecision(8, 2);
        });

        modelBuilder.Entity<FeeStructure>(e =>
        {
            e.ToTable("fee_structures");
            e.HasKey(x => x.Id);
            e.Property(x => x.Amount).HasPrecision(12, 2);
            e.Property(x => x.Frequency).HasConversion<string>().HasMaxLength(24);
        });

        modelBuilder.Entity<StudentFeeInvoice>(e =>
        {
            e.ToTable("student_fee_invoices");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.SchoolId, x.InvoiceNo }).IsUnique();
            e.Property(x => x.GrossAmount).HasPrecision(12, 2);
            e.Property(x => x.DiscountAmount).HasPrecision(12, 2);
            e.Property(x => x.NetAmount).HasPrecision(12, 2);
            e.Property(x => x.PaidAmount).HasPrecision(12, 2);
            e.Property(x => x.BalanceAmount).HasPrecision(12, 2);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(24);
            e.HasOne(x => x.Student)
                .WithMany(s => s.FeeInvoices)
                .HasForeignKey(x => x.StudentId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<PaymentRecord>(e =>
        {
            e.ToTable("payment_records");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.SchoolId, x.ReceiptNo }).IsUnique();
            e.Property(x => x.Amount).HasPrecision(12, 2);
            e.HasOne(x => x.Invoice)
                .WithMany(i => i.Payments)
                .HasForeignKey(x => x.InvoiceId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<ExpenseRecord>(e =>
        {
            e.ToTable("expense_records");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.SchoolId, x.ExpenseNo }).IsUnique();
            e.Property(x => x.Amount).HasPrecision(12, 2);
        });

        modelBuilder.Entity<LeaveRequest>(e =>
        {
            e.ToTable("leave_requests");
            e.HasKey(x => x.Id);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(24);
        });

        modelBuilder.Entity<Notice>(e =>
        {
            e.ToTable("notices");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.SchoolId, x.PublishedAtUtc });
        });
    }
}
