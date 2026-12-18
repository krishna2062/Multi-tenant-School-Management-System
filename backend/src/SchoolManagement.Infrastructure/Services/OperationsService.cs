using Microsoft.EntityFrameworkCore;
using SchoolManagement.Application.Common;
using SchoolManagement.Application.DTOs;
using SchoolManagement.Application.Interfaces;
using SchoolManagement.Domain.Entities;
using SchoolManagement.Domain.Enums;

namespace SchoolManagement.Infrastructure.Services;

public class OperationsService(
    IApplicationDbContext db,
    IPasswordHasherService passwordHasher) : IOperationsService
{
    public async Task<IReadOnlyList<AcademicSessionDto>> ListSessionsAsync(Guid schoolId, CancellationToken ct)
        => await db.AcademicSessions.AsNoTracking()
            .Where(s => s.SchoolId == schoolId)
            .OrderByDescending(s => s.StartDate)
            .Select(s => new AcademicSessionDto(
                s.Id.ToString(), s.Name, s.StartDate.ToString("yyyy-MM-dd"),
                s.EndDate.ToString("yyyy-MM-dd"), s.IsCurrent))
            .ToListAsync(ct);

    public async Task<AcademicSessionDto> CreateSessionAsync(Guid schoolId, CreateAcademicSessionDto dto, CancellationToken ct)
    {
        var session = new AcademicSession
        {
            SchoolId = schoolId,
            Name = dto.Name.Trim(),
            StartDate = DateOnly.Parse(dto.StartDate),
            EndDate = DateOnly.Parse(dto.EndDate),
            IsCurrent = dto.IsCurrent
        };
        if (dto.IsCurrent)
        {
            var others = await db.AcademicSessions.Where(s => s.SchoolId == schoolId && s.IsCurrent).ToListAsync(ct);
            foreach (var item in others) item.IsCurrent = false;
        }
        db.AcademicSessions.Add(session);
        await db.SaveChangesAsync(ct);
        return new AcademicSessionDto(
            session.Id.ToString(), session.Name, session.StartDate.ToString("yyyy-MM-dd"),
            session.EndDate.ToString("yyyy-MM-dd"), session.IsCurrent);
    }

    public async Task<AcademicSessionDto> UpdateSessionAsync(Guid schoolId, Guid sessionId, CreateAcademicSessionDto dto, CancellationToken ct)
    {
        var session = await db.AcademicSessions.FirstOrDefaultAsync(s => s.Id == sessionId && s.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Academic session not found.");

        if (dto.IsCurrent)
        {
            var others = await db.AcademicSessions.Where(s => s.SchoolId == schoolId && s.Id != sessionId && s.IsCurrent).ToListAsync(ct);
            foreach (var item in others) item.IsCurrent = false;
        }

        session.Name = dto.Name.Trim();
        session.StartDate = DateOnly.Parse(dto.StartDate);
        session.EndDate = DateOnly.Parse(dto.EndDate);
        session.IsCurrent = dto.IsCurrent;
        session.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        return new AcademicSessionDto(
            session.Id.ToString(), session.Name, session.StartDate.ToString("yyyy-MM-dd"),
            session.EndDate.ToString("yyyy-MM-dd"), session.IsCurrent);
    }

    public async Task DeleteSessionAsync(Guid schoolId, Guid sessionId, CancellationToken ct)
    {
        var session = await db.AcademicSessions.FirstOrDefaultAsync(s => s.Id == sessionId && s.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Academic session not found.");
        db.AcademicSessions.Remove(session);
        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<ClassRoomDto>> ListClassesAsync(Guid schoolId, CancellationToken ct)
        => await db.ClassRooms.AsNoTracking()
            .Where(c => c.SchoolId == schoolId)
            .OrderBy(c => c.NumericGrade)
            .Select(c => new ClassRoomDto(
                c.Id.ToString(),
                c.Name,
                c.NumericGrade,
                c.Sections.Count,
                c.Students.Count(st => st.Status == StudentStatus.Active)))
            .ToListAsync(ct);

    public async Task<ClassRoomDto> CreateClassAsync(Guid schoolId, CreateClassRoomDto dto, CancellationToken ct)
    {
        var cls = new ClassRoom
        {
            SchoolId = schoolId,
            Name = dto.Name.Trim(),
            NumericGrade = dto.NumericGrade
        };
        db.ClassRooms.Add(cls);
        db.Sections.Add(new Section
        {
            SchoolId = schoolId,
            ClassRoomId = cls.Id,
            Name = "A",
            Capacity = 40
        });
        await db.SaveChangesAsync(ct);
        return new ClassRoomDto(cls.Id.ToString(), cls.Name, cls.NumericGrade, 1, 0);
    }

    public async Task<ClassRoomDto> UpdateClassAsync(Guid schoolId, Guid classId, CreateClassRoomDto dto, CancellationToken ct)
    {
        var cls = await db.ClassRooms
            .Include(c => c.Sections)
            .Include(c => c.Students)
            .FirstOrDefaultAsync(c => c.Id == classId && c.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Class not found.");

        cls.Name = dto.Name.Trim();
        cls.NumericGrade = dto.NumericGrade;
        cls.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        return new ClassRoomDto(
            cls.Id.ToString(), cls.Name, cls.NumericGrade, cls.Sections.Count,
            cls.Students.Count(st => st.Status == StudentStatus.Active));
    }

    public async Task DeleteClassAsync(Guid schoolId, Guid classId, CancellationToken ct)
    {
        var cls = await db.ClassRooms.FirstOrDefaultAsync(c => c.Id == classId && c.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Class not found.");

        if (await db.Students.AnyAsync(s => s.ClassRoomId == classId && s.SchoolId == schoolId, ct))
        {
            throw new ConflictException("Cannot delete class while students are enrolled. Reassign or remove students first.");
        }

        await db.TimetableSlots.Where(t => t.ClassRoomId == classId && t.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.Homeworks.Where(h => h.ClassRoomId == classId && h.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        db.ClassRooms.Remove(cls);
        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<SectionDto>> ListSectionsAsync(Guid schoolId, Guid? classId, CancellationToken ct)
    {
        var query = db.Sections.AsNoTracking().Include(s => s.ClassRoom).Where(s => s.SchoolId == schoolId);
        if (classId.HasValue) query = query.Where(s => s.ClassRoomId == classId.Value);
        return await query
            .OrderBy(s => s.ClassRoom.NumericGrade).ThenBy(s => s.Name)
            .Select(s => new SectionDto(s.Id.ToString(), s.ClassRoomId.ToString(), s.ClassRoom.Name, s.Name, s.Capacity))
            .ToListAsync(ct);
    }

    public async Task<IReadOnlyList<SubjectDto>> ListSubjectsAsync(Guid schoolId, CancellationToken ct)
        => await db.Subjects.AsNoTracking()
            .Where(s => s.SchoolId == schoolId)
            .OrderBy(s => s.Code)
            .Select(s => new SubjectDto(s.Id.ToString(), s.Code, s.Name, s.Type, s.IsActive))
            .ToListAsync(ct);

    public async Task<SubjectDto> CreateSubjectAsync(Guid schoolId, CreateSubjectDto dto, CancellationToken ct)
    {
        var subject = new Subject
        {
            SchoolId = schoolId,
            Code = dto.Code.Trim().ToUpperInvariant(),
            Name = dto.Name.Trim(),
            Type = dto.Type.Trim(),
            IsActive = true
        };
        db.Subjects.Add(subject);
        await db.SaveChangesAsync(ct);
        return new SubjectDto(subject.Id.ToString(), subject.Code, subject.Name, subject.Type, subject.IsActive);
    }

    public async Task<SubjectDto> UpdateSubjectAsync(Guid schoolId, Guid subjectId, CreateSubjectDto dto, CancellationToken ct)
    {
        var subject = await db.Subjects.FirstOrDefaultAsync(s => s.Id == subjectId && s.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Subject not found.");

        var code = dto.Code.Trim().ToUpperInvariant();
        if (await db.Subjects.AnyAsync(s => s.SchoolId == schoolId && s.Id != subjectId && s.Code == code, ct))
        {
            throw new ConflictException($"Subject code '{code}' already exists.");
        }

        subject.Code = code;
        subject.Name = dto.Name.Trim();
        subject.Type = dto.Type.Trim();
        subject.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        return new SubjectDto(subject.Id.ToString(), subject.Code, subject.Name, subject.Type, subject.IsActive);
    }

    public async Task DeleteSubjectAsync(Guid schoolId, Guid subjectId, CancellationToken ct)
    {
        var subject = await db.Subjects.FirstOrDefaultAsync(s => s.Id == subjectId && s.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Subject not found.");
        await db.TimetableSlots.Where(t => t.SubjectId == subjectId && t.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.Homeworks.Where(h => h.SubjectId == subjectId && h.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        db.Subjects.Remove(subject);
        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<TimetableSlotDto>> ListTimetableAsync(
        Guid schoolId, Guid? classId, Guid? sectionId, Guid? studentId, CancellationToken ct)
    {
        var query = db.TimetableSlots.AsNoTracking()
            .Include(t => t.ClassRoom)
            .Include(t => t.Section)
            .Include(t => t.Subject)
            .Include(t => t.Teacher)
            .Where(t => t.SchoolId == schoolId);

        if (studentId.HasValue)
        {
            var student = await db.Students.AsNoTracking().FirstOrDefaultAsync(s => s.Id == studentId.Value && s.SchoolId == schoolId, ct);
            if (student is not null)
            {
                query = query.Where(t => t.ClassRoomId == student.ClassRoomId && t.SectionId == student.SectionId);
            }
        }
        else
        {
            if (classId.HasValue) query = query.Where(t => t.ClassRoomId == classId.Value);
            if (sectionId.HasValue) query = query.Where(t => t.SectionId == sectionId.Value);
        }

        var slots = await query.OrderBy(t => t.DayOfWeek).ThenBy(t => t.StartTime).ToListAsync(ct);
        return slots.Select(t => new TimetableSlotDto(
            t.Id.ToString(),
            t.DayOfWeek,
            GetDayLabel(t.DayOfWeek),
            t.StartTime,
            t.EndTime,
            t.ClassRoom.Name,
            t.Section.Name,
            t.Subject.Name,
            t.Teacher.FullName,
            t.RoomNo)).ToList();
    }

    public async Task<TimetableSlotDto> CreateTimetableSlotAsync(Guid schoolId, CreateTimetableSlotDto dto, CancellationToken ct)
    {
        var slot = new TimetableSlot
        {
            SchoolId = schoolId,
            DayOfWeek = dto.DayOfWeek,
            StartTime = dto.StartTime.Trim(),
            EndTime = dto.EndTime.Trim(),
            ClassRoomId = Guid.Parse(dto.ClassId),
            SectionId = Guid.Parse(dto.SectionId),
            SubjectId = Guid.Parse(dto.SubjectId),
            TeacherEmployeeId = Guid.Parse(dto.TeacherEmployeeId),
            RoomNo = dto.RoomNo.Trim()
        };
        db.TimetableSlots.Add(slot);
        await db.SaveChangesAsync(ct);

        var loaded = await db.TimetableSlots.AsNoTracking()
            .Include(t => t.ClassRoom).Include(t => t.Section).Include(t => t.Subject).Include(t => t.Teacher)
            .FirstAsync(t => t.Id == slot.Id, ct);

        return new TimetableSlotDto(
            loaded.Id.ToString(), loaded.DayOfWeek, GetDayLabel(loaded.DayOfWeek),
            loaded.StartTime, loaded.EndTime, loaded.ClassRoom.Name, loaded.Section.Name,
            loaded.Subject.Name, loaded.Teacher.FullName, loaded.RoomNo);
    }

    public async Task<TimetableSlotDto> UpdateTimetableSlotAsync(Guid schoolId, Guid slotId, CreateTimetableSlotDto dto, CancellationToken ct)
    {
        var slot = await db.TimetableSlots.FirstOrDefaultAsync(t => t.Id == slotId && t.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Timetable slot not found.");

        slot.DayOfWeek = dto.DayOfWeek;
        slot.StartTime = dto.StartTime.Trim();
        slot.EndTime = dto.EndTime.Trim();
        slot.ClassRoomId = Guid.Parse(dto.ClassId);
        slot.SectionId = Guid.Parse(dto.SectionId);
        slot.SubjectId = Guid.Parse(dto.SubjectId);
        slot.TeacherEmployeeId = Guid.Parse(dto.TeacherEmployeeId);
        slot.RoomNo = dto.RoomNo.Trim();
        slot.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);

        var loaded = await db.TimetableSlots.AsNoTracking()
            .Include(t => t.ClassRoom).Include(t => t.Section).Include(t => t.Subject).Include(t => t.Teacher)
            .FirstAsync(t => t.Id == slot.Id, ct);

        return new TimetableSlotDto(
            loaded.Id.ToString(), loaded.DayOfWeek, GetDayLabel(loaded.DayOfWeek),
            loaded.StartTime, loaded.EndTime, loaded.ClassRoom.Name, loaded.Section.Name,
            loaded.Subject.Name, loaded.Teacher.FullName, loaded.RoomNo);
    }

    public async Task DeleteTimetableSlotAsync(Guid schoolId, Guid slotId, CancellationToken ct)
    {
        var slot = await db.TimetableSlots.FirstOrDefaultAsync(t => t.Id == slotId && t.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Timetable slot not found.");
        db.TimetableSlots.Remove(slot);
        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<HomeworkDto>> ListHomeworkAsync(Guid schoolId, Guid? classId, Guid? studentId, CancellationToken ct)
    {
        var query = db.Homeworks.AsNoTracking()
            .Include(h => h.ClassRoom)
            .Include(h => h.Section)
            .Include(h => h.Subject)
            .Include(h => h.Teacher)
            .Where(h => h.SchoolId == schoolId);

        if (studentId.HasValue)
        {
            var student = await db.Students.AsNoTracking().FirstOrDefaultAsync(s => s.Id == studentId.Value && s.SchoolId == schoolId, ct);
            if (student is not null)
            {
                query = query.Where(h => h.ClassRoomId == student.ClassRoomId && h.SectionId == student.SectionId);
            }
        }
        else if (classId.HasValue)
        {
            query = query.Where(h => h.ClassRoomId == classId.Value);
        }

        return await query.OrderByDescending(h => h.DueDate)
            .Select(h => new HomeworkDto(
                h.Id.ToString(),
                h.Title,
                h.ClassRoom.Name,
                h.Section.Name,
                h.Subject.Name,
                h.Teacher != null ? h.Teacher.FullName : "Faculty",
                h.AssignedDate.ToString("yyyy-MM-dd"),
                h.DueDate.ToString("yyyy-MM-dd"),
                h.Instructions))
            .ToListAsync(ct);
    }

    public async Task<HomeworkDto> CreateHomeworkAsync(Guid schoolId, Guid actorUserId, CreateHomeworkDto dto, CancellationToken ct)
    {
        var teacher = await db.Employees.FirstOrDefaultAsync(e => e.UserId == actorUserId && e.SchoolId == schoolId, ct);
        var hw = new Homework
        {
            SchoolId = schoolId,
            ClassRoomId = Guid.Parse(dto.ClassId),
            SectionId = Guid.Parse(dto.SectionId),
            SubjectId = Guid.Parse(dto.SubjectId),
            TeacherEmployeeId = teacher?.Id,
            Title = dto.Title.Trim(),
            Instructions = dto.Instructions.Trim(),
            AssignedDate = DateOnly.FromDateTime(DateTime.UtcNow),
            DueDate = DateOnly.Parse(dto.DueDate)
        };
        db.Homeworks.Add(hw);
        await db.SaveChangesAsync(ct);

        var loaded = await db.Homeworks.AsNoTracking()
            .Include(h => h.ClassRoom).Include(h => h.Section).Include(h => h.Subject).Include(h => h.Teacher)
            .FirstAsync(h => h.Id == hw.Id, ct);

        return new HomeworkDto(
            loaded.Id.ToString(), loaded.Title, loaded.ClassRoom.Name, loaded.Section.Name,
            loaded.Subject.Name, loaded.Teacher?.FullName ?? "Faculty",
            loaded.AssignedDate.ToString("yyyy-MM-dd"), loaded.DueDate.ToString("yyyy-MM-dd"), loaded.Instructions);
    }

    public async Task<HomeworkDto> UpdateHomeworkAsync(Guid schoolId, Guid homeworkId, CreateHomeworkDto dto, CancellationToken ct)
    {
        var hw = await db.Homeworks.FirstOrDefaultAsync(h => h.Id == homeworkId && h.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Homework assignment not found.");

        hw.ClassRoomId = Guid.Parse(dto.ClassId);
        hw.SectionId = Guid.Parse(dto.SectionId);
        hw.SubjectId = Guid.Parse(dto.SubjectId);
        hw.Title = dto.Title.Trim();
        hw.Instructions = dto.Instructions.Trim();
        hw.DueDate = DateOnly.Parse(dto.DueDate);
        hw.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);

        var loaded = await db.Homeworks.AsNoTracking()
            .Include(h => h.ClassRoom).Include(h => h.Section).Include(h => h.Subject).Include(h => h.Teacher)
            .FirstAsync(h => h.Id == hw.Id, ct);

        return new HomeworkDto(
            loaded.Id.ToString(), loaded.Title, loaded.ClassRoom.Name, loaded.Section.Name,
            loaded.Subject.Name, loaded.Teacher?.FullName ?? "Faculty",
            loaded.AssignedDate.ToString("yyyy-MM-dd"), loaded.DueDate.ToString("yyyy-MM-dd"), loaded.Instructions);
    }

    public async Task DeleteHomeworkAsync(Guid schoolId, Guid homeworkId, CancellationToken ct)
    {
        var hw = await db.Homeworks.FirstOrDefaultAsync(h => h.Id == homeworkId && h.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Homework assignment not found.");
        db.Homeworks.Remove(hw);
        await db.SaveChangesAsync(ct);
    }

    public async Task<PaginatedResponse<StudentDto>> ListStudentsAsync(
        Guid schoolId, int page, int pageSize, string? search, string? className, string? status, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = db.Students.AsNoTracking()
            .Include(s => s.ClassRoom)
            .Include(s => s.Section)
            .Where(s => s.SchoolId == schoolId);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(s =>
                s.AdmissionNo.ToLower().Contains(term) ||
                s.FirstName.ToLower().Contains(term) ||
                s.LastName.ToLower().Contains(term));
        }

        if (!string.IsNullOrWhiteSpace(className))
        {
            query = query.Where(s => s.ClassRoom.Name == className);
        }

        if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<StudentStatus>(status, true, out var st))
        {
            query = query.Where(s => s.Status == st);
        }

        var totalCount = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(s => s.CreatedAtUtc)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(s => new StudentDto(
                s.Id.ToString(),
                s.AdmissionNo,
                s.FirstName,
                s.LastName,
                s.Gender,
                s.DateOfBirth.ToString("yyyy-MM-dd"),
                s.ClassRoom.Name,
                s.Section.Name,
                s.RollNo,
                s.GuardianName,
                s.GuardianPhone,
                s.Status.ToString()))
            .ToListAsync(ct);

        var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)pageSize));
        return new PaginatedResponse<StudentDto>(items, totalCount, page, pageSize, totalPages);
    }

    public async Task<StudentDto> CreateStudentAsync(
        Guid schoolId, CreateStudentDto dto, ICurrentUserContext actor, CancellationToken ct)
    {
        var admissionNo = dto.AdmissionNo.Trim();
        if (await db.Students.AnyAsync(s => s.SchoolId == schoolId && s.AdmissionNo == admissionNo, ct))
        {
            throw new ConflictException($"Admission number '{admissionNo}' already exists in this school.");
        }

        await using var tx = await db.BeginTransactionAsync(ct);

        var classRoom = await db.ClassRooms.FirstOrDefaultAsync(
            c => c.SchoolId == schoolId && c.Name.ToLower() == dto.ClassName.Trim().ToLower(), ct);
        if (classRoom is null)
        {
            classRoom = new ClassRoom
            {
                SchoolId = schoolId,
                Name = dto.ClassName.Trim(),
                NumericGrade = 1
            };
            db.ClassRooms.Add(classRoom);
        }

        var section = await db.Sections.FirstOrDefaultAsync(
            sec => sec.ClassRoomId == classRoom.Id && sec.Name.ToLower() == dto.SectionName.Trim().ToLower(), ct);
        if (section is null)
        {
            section = new Section
            {
                SchoolId = schoolId,
                ClassRoomId = classRoom.Id,
                Name = dto.SectionName.Trim(),
                Capacity = 40
            };
            db.Sections.Add(section);
        }

        Guid? studentUserId = null;
        if (dto.StudentPortalLogin is not null && !string.IsNullOrWhiteSpace(dto.StudentPortalLogin.Username))
        {
            var norm = dto.StudentPortalLogin.Username.Trim().ToUpperInvariant();
            if (await db.AppUsers.AnyAsync(u => u.NormalizedUsername == norm, ct))
            {
                throw new ConflictException($"Student username '{dto.StudentPortalLogin.Username}' is already taken.");
            }
            var stUser = new AppUser
            {
                SchoolId = schoolId,
                Username = dto.StudentPortalLogin.Username.Trim(),
                NormalizedUsername = norm,
                Email = dto.StudentPortalLogin.Email?.Trim() ?? $"{dto.StudentPortalLogin.Username.Trim()}@student.local",
                FullName = $"{dto.FirstName.Trim()} {dto.LastName.Trim()}",
                PasswordHash = passwordHasher.HashPassword(dto.StudentPortalLogin.Password),
                Role = RoleCode.Student,
                IsActive = true,
                MustChangePassword = true,
                CreatedByUserId = actor.UserId
            };
            db.AppUsers.Add(stUser);
            studentUserId = stUser.Id;
        }

        var student = new Student
        {
            SchoolId = schoolId,
            UserId = studentUserId,
            ClassRoomId = classRoom.Id,
            SectionId = section.Id,
            AdmissionNo = admissionNo,
            FirstName = dto.FirstName.Trim(),
            LastName = dto.LastName.Trim(),
            Gender = dto.Gender,
            DateOfBirth = DateOnly.Parse(dto.DateOfBirth),
            RollNo = dto.RollNo.Trim(),
            GuardianName = dto.GuardianName.Trim(),
            GuardianPhone = dto.GuardianPhone.Trim(),
            Status = StudentStatus.Active
        };
        db.Students.Add(student);

        if (dto.ParentPortalLogin is not null && !string.IsNullOrWhiteSpace(dto.ParentPortalLogin.Username))
        {
            var normP = dto.ParentPortalLogin.Username.Trim().ToUpperInvariant();
            if (await db.AppUsers.AnyAsync(u => u.NormalizedUsername == normP, ct))
            {
                throw new ConflictException($"Parent username '{dto.ParentPortalLogin.Username}' is already taken.");
            }
            var pUser = new AppUser
            {
                SchoolId = schoolId,
                Username = dto.ParentPortalLogin.Username.Trim(),
                NormalizedUsername = normP,
                Email = dto.ParentPortalLogin.Email?.Trim() ?? dto.GuardianEmail ?? $"{dto.ParentPortalLogin.Username.Trim()}@parent.local",
                FullName = dto.GuardianName.Trim(),
                Phone = dto.GuardianPhone.Trim(),
                PasswordHash = passwordHasher.HashPassword(dto.ParentPortalLogin.Password),
                Role = RoleCode.Parent,
                IsActive = true,
                MustChangePassword = true,
                CreatedByUserId = actor.UserId
            };
            db.AppUsers.Add(pUser);

            var parent = new ParentGuardian
            {
                SchoolId = schoolId,
                UserId = pUser.Id,
                FullName = dto.GuardianName.Trim(),
                Phone = dto.GuardianPhone.Trim(),
                Email = pUser.Email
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

        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return new StudentDto(
            student.Id.ToString(), student.AdmissionNo, student.FirstName, student.LastName,
            student.Gender, student.DateOfBirth.ToString("yyyy-MM-dd"),
            classRoom.Name, section.Name, student.RollNo,
            student.GuardianName, student.GuardianPhone, student.Status.ToString());
    }

    public async Task<StudentDto> UpdateStudentAsync(Guid schoolId, Guid studentId, UpdateStudentDto dto, CancellationToken ct)
    {
        var student = await db.Students
            .FirstOrDefaultAsync(s => s.Id == studentId && s.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Student record not found.");

        var admissionNo = dto.AdmissionNo.Trim();
        if (await db.Students.AnyAsync(s => s.SchoolId == schoolId && s.Id != studentId && s.AdmissionNo == admissionNo, ct))
        {
            throw new ConflictException($"Admission number '{admissionNo}' already exists in this school.");
        }

        var classRoom = await db.ClassRooms.FirstOrDefaultAsync(
            c => c.SchoolId == schoolId && c.Name.ToLower() == dto.ClassName.Trim().ToLower(), ct);
        if (classRoom is null)
        {
            classRoom = new ClassRoom { SchoolId = schoolId, Name = dto.ClassName.Trim(), NumericGrade = 1 };
            db.ClassRooms.Add(classRoom);
        }

        var section = await db.Sections.FirstOrDefaultAsync(
            sec => sec.ClassRoomId == classRoom.Id && sec.Name.ToLower() == dto.SectionName.Trim().ToLower(), ct);
        if (section is null)
        {
            section = new Section { SchoolId = schoolId, ClassRoomId = classRoom.Id, Name = dto.SectionName.Trim(), Capacity = 40 };
            db.Sections.Add(section);
        }

        student.AdmissionNo = admissionNo;
        student.FirstName = dto.FirstName.Trim();
        student.LastName = dto.LastName.Trim();
        student.Gender = dto.Gender;
        student.DateOfBirth = DateOnly.Parse(dto.DateOfBirth);
        student.ClassRoomId = classRoom.Id;
        student.SectionId = section.Id;
        student.RollNo = dto.RollNo.Trim();
        student.GuardianName = dto.GuardianName.Trim();
        student.GuardianPhone = dto.GuardianPhone.Trim();
        if (Enum.TryParse<StudentStatus>(dto.Status, true, out var st))
        {
            student.Status = st;
        }
        student.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);

        return new StudentDto(
            student.Id.ToString(), student.AdmissionNo, student.FirstName, student.LastName,
            student.Gender, student.DateOfBirth.ToString("yyyy-MM-dd"),
            classRoom.Name, section.Name, student.RollNo,
            student.GuardianName, student.GuardianPhone, student.Status.ToString());
    }

    public async Task DeleteStudentAsync(Guid schoolId, Guid studentId, CancellationToken ct)
    {
        var student = await db.Students.FirstOrDefaultAsync(s => s.Id == studentId && s.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Student record not found.");

        await using var tx = await db.BeginTransactionAsync(ct);
        await db.PaymentRecords.Where(p => p.StudentId == studentId && p.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.StudentFeeInvoices.Where(i => i.StudentId == studentId && i.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.ExamMarks.Where(m => m.StudentId == studentId && m.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.AttendanceRecords.Where(a => a.StudentId == studentId && a.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        await db.StudentParents.Where(sp => sp.StudentId == studentId && sp.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        db.Students.Remove(student);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task<PaginatedResponse<ParentDto>> ListParentsAsync(
        Guid schoolId, int page, int pageSize, string? search, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = db.Parents.AsNoTracking().Where(p => p.SchoolId == schoolId);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(p => p.FullName.ToLower().Contains(term) || p.Phone.Contains(term));
        }

        var totalCount = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(p => p.CreatedAtUtc)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(p => new ParentDto(
                p.Id.ToString(), p.FullName, p.Phone, p.Email, p.Occupation, p.StudentParents.Count))
            .ToListAsync(ct);

        var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)pageSize));
        return new PaginatedResponse<ParentDto>(items, totalCount, page, pageSize, totalPages);
    }

    public async Task<ParentDto> CreateParentAsync(
        Guid schoolId, CreateParentDto dto, ICurrentUserContext actor, CancellationToken ct)
    {
        await using var tx = await db.BeginTransactionAsync(ct);
        Guid? userId = null;

        if (dto.PortalLogin is not null && !string.IsNullOrWhiteSpace(dto.PortalLogin.Username))
        {
            var norm = dto.PortalLogin.Username.Trim().ToUpperInvariant();
            if (await db.AppUsers.AnyAsync(u => u.NormalizedUsername == norm, ct))
            {
                throw new ConflictException($"Username '{dto.PortalLogin.Username}' already exists.");
            }
            var pUser = new AppUser
            {
                SchoolId = schoolId,
                Username = dto.PortalLogin.Username.Trim(),
                NormalizedUsername = norm,
                Email = dto.Email.Trim(),
                FullName = dto.FullName.Trim(),
                Phone = dto.Phone.Trim(),
                PasswordHash = passwordHasher.HashPassword(dto.PortalLogin.Password),
                Role = RoleCode.Parent,
                IsActive = true,
                MustChangePassword = true,
                CreatedByUserId = actor.UserId
            };
            db.AppUsers.Add(pUser);
            userId = pUser.Id;
        }

        var parent = new ParentGuardian
        {
            SchoolId = schoolId,
            UserId = userId,
            FullName = dto.FullName.Trim(),
            Phone = dto.Phone.Trim(),
            Email = dto.Email.Trim(),
            Occupation = dto.Occupation?.Trim()
        };
        db.Parents.Add(parent);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return new ParentDto(parent.Id.ToString(), parent.FullName, parent.Phone, parent.Email, parent.Occupation, 0);
    }

    public async Task<ParentDto> UpdateParentAsync(Guid schoolId, Guid parentId, CreateParentDto dto, CancellationToken ct)
    {
        var parent = await db.Parents
            .Include(p => p.StudentParents)
            .FirstOrDefaultAsync(p => p.Id == parentId && p.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Parent record not found.");

        parent.FullName = dto.FullName.Trim();
        parent.Phone = dto.Phone.Trim();
        parent.Email = dto.Email.Trim();
        parent.Occupation = dto.Occupation?.Trim();
        parent.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        return new ParentDto(
            parent.Id.ToString(), parent.FullName, parent.Phone, parent.Email,
            parent.Occupation, parent.StudentParents.Count);
    }

    public async Task DeleteParentAsync(Guid schoolId, Guid parentId, CancellationToken ct)
    {
        var parent = await db.Parents.FirstOrDefaultAsync(p => p.Id == parentId && p.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Parent record not found.");
        await db.StudentParents.Where(sp => sp.ParentId == parentId && sp.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        db.Parents.Remove(parent);
        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<LinkedChildSummaryDto>> ListLinkedChildrenAsync(
        Guid schoolId, Guid parentUserId, CancellationToken ct)
    {
        var parent = await db.Parents.AsNoTracking()
            .FirstOrDefaultAsync(p => p.SchoolId == schoolId && p.UserId == parentUserId, ct);
        if (parent is null) return [];

        var children = await db.StudentParents.AsNoTracking()
            .Include(sp => sp.Student).ThenInclude(s => s.ClassRoom)
            .Include(sp => sp.Student).ThenInclude(s => s.Section)
            .Where(sp => sp.ParentId == parent.Id)
            .Select(sp => sp.Student)
            .ToListAsync(ct);

        var result = new List<LinkedChildSummaryDto>();
        foreach (var st in children)
        {
            var att = await db.AttendanceRecords.AsNoTracking().Where(a => a.StudentId == st.Id).ToListAsync(ct);
            decimal? rate = att.Count > 0
                ? Math.Round(att.Count(a => a.Status is AttendanceStatus.Present or AttendanceStatus.Late) * 100m / att.Count, 1)
                : null;
            var pendingFee = await db.StudentFeeInvoices.AsNoTracking()
                .Where(i => i.StudentId == st.Id && i.Status != InvoiceStatus.Void)
                .SumAsync(i => (decimal?)i.BalanceAmount, ct) ?? 0m;

            result.Add(new LinkedChildSummaryDto(
                st.Id.ToString(), st.AdmissionNo, $"{st.FirstName} {st.LastName}",
                st.ClassRoom.Name, st.Section.Name, st.RollNo, rate, pendingFee));
        }

        return result;
    }

    public async Task<IReadOnlyList<AttendanceRecordDto>> ListStudentAttendanceAsync(
        Guid schoolId, string? date, Guid? classId, Guid? sectionId, Guid? studentId, CancellationToken ct)
    {
        var query = db.AttendanceRecords.AsNoTracking()
            .Include(a => a.Student).ThenInclude(s => s.ClassRoom)
            .Include(a => a.Student).ThenInclude(s => s.Section)
            .Where(a => a.SchoolId == schoolId);

        if (!string.IsNullOrWhiteSpace(date) && DateOnly.TryParse(date, out var parsedDate))
            query = query.Where(a => a.AttendanceDate == parsedDate);
        if (classId.HasValue) query = query.Where(a => a.ClassRoomId == classId.Value);
        if (sectionId.HasValue) query = query.Where(a => a.SectionId == sectionId.Value);
        if (studentId.HasValue) query = query.Where(a => a.StudentId == studentId.Value);

        return await query.OrderByDescending(a => a.AttendanceDate)
            .Select(a => new AttendanceRecordDto(
                a.Id.ToString(),
                a.StudentId.ToString(),
                a.Student.AdmissionNo,
                $"{a.Student.FirstName} {a.Student.LastName}",
                a.Student.ClassRoom.Name,
                a.Student.Section.Name,
                a.AttendanceDate.ToString("yyyy-MM-dd"),
                a.Status.ToString(),
                a.Remarks))
            .ToListAsync(ct);
    }

    public async Task SaveBatchAttendanceAsync(
        Guid schoolId, Guid actorUserId, SaveBatchAttendanceDto dto, CancellationToken ct)
    {
        var date = DateOnly.Parse(dto.AttendanceDate);
        var classId = Guid.Parse(dto.ClassId);
        var sectionId = Guid.Parse(dto.SectionId);

        await using var tx = await db.BeginTransactionAsync(ct);
        foreach (var entry in dto.Entries)
        {
            var studentId = Guid.Parse(entry.StudentId);
            var status = Enum.Parse<AttendanceStatus>(entry.Status, true);

            var existing = await db.AttendanceRecords.FirstOrDefaultAsync(
                a => a.SchoolId == schoolId && a.StudentId == studentId && a.AttendanceDate == date, ct);
            if (existing is null)
            {
                db.AttendanceRecords.Add(new AttendanceRecord
                {
                    SchoolId = schoolId,
                    StudentId = studentId,
                    ClassRoomId = classId,
                    SectionId = sectionId,
                    AttendanceDate = date,
                    Status = status,
                    Remarks = entry.Remarks,
                    MarkedByUserId = actorUserId
                });
            }
            else
            {
                existing.Status = status;
                existing.Remarks = entry.Remarks;
                existing.MarkedByUserId = actorUserId;
                existing.UpdatedAtUtc = DateTime.UtcNow;
            }
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task<IReadOnlyList<ExaminationDto>> ListExaminationsAsync(Guid schoolId, CancellationToken ct)
        => await db.Examinations.AsNoTracking()
            .Include(e => e.AcademicSession)
            .Where(e => e.SchoolId == schoolId)
            .OrderByDescending(e => e.StartDate)
            .Select(e => new ExaminationDto(
                e.Id.ToString(), e.Name, e.ExamType,
                e.AcademicSession != null ? e.AcademicSession.Name : "Active Session",
                e.StartDate.ToString("yyyy-MM-dd"), e.EndDate.ToString("yyyy-MM-dd"), e.Status.ToString()))
            .ToListAsync(ct);

    public async Task<ExaminationDto> CreateExaminationAsync(Guid schoolId, CreateExaminationDto dto, CancellationToken ct)
    {
        var currentSession = await db.AcademicSessions.FirstOrDefaultAsync(s => s.SchoolId == schoolId && s.IsCurrent, ct);
        var exam = new Examination
        {
            SchoolId = schoolId,
            AcademicSessionId = currentSession?.Id,
            Name = dto.Name.Trim(),
            ExamType = dto.ExamType.Trim(),
            StartDate = DateOnly.Parse(dto.StartDate),
            EndDate = DateOnly.Parse(dto.EndDate),
            Status = ExamStatus.Scheduled
        };
        db.Examinations.Add(exam);
        await db.SaveChangesAsync(ct);
        return new ExaminationDto(
            exam.Id.ToString(), exam.Name, exam.ExamType, currentSession?.Name ?? "Active Session",
            exam.StartDate.ToString("yyyy-MM-dd"), exam.EndDate.ToString("yyyy-MM-dd"), exam.Status.ToString());
    }

    public async Task<ExaminationDto> UpdateExaminationAsync(Guid schoolId, Guid examinationId, CreateExaminationDto dto, CancellationToken ct)
    {
        var exam = await db.Examinations
            .Include(e => e.AcademicSession)
            .FirstOrDefaultAsync(e => e.Id == examinationId && e.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Examination not found.");

        exam.Name = dto.Name.Trim();
        exam.ExamType = dto.ExamType.Trim();
        exam.StartDate = DateOnly.Parse(dto.StartDate);
        exam.EndDate = DateOnly.Parse(dto.EndDate);
        exam.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        return new ExaminationDto(
            exam.Id.ToString(), exam.Name, exam.ExamType,
            exam.AcademicSession?.Name ?? "Active Session",
            exam.StartDate.ToString("yyyy-MM-dd"), exam.EndDate.ToString("yyyy-MM-dd"), exam.Status.ToString());
    }

    public async Task DeleteExaminationAsync(Guid schoolId, Guid examinationId, CancellationToken ct)
    {
        var exam = await db.Examinations.FirstOrDefaultAsync(e => e.Id == examinationId && e.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Examination not found.");

        var subjectIds = await db.ExamSubjects
            .Where(es => es.ExaminationId == examinationId && es.SchoolId == schoolId)
            .Select(es => es.Id)
            .ToListAsync(ct);

        if (subjectIds.Count > 0)
        {
            await db.ExamMarks.Where(m => subjectIds.Contains(m.ExamSubjectId) && m.SchoolId == schoolId).ExecuteDeleteAsync(ct);
            await db.ExamSubjects.Where(es => es.ExaminationId == examinationId && es.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        }

        db.Examinations.Remove(exam);
        await db.SaveChangesAsync(ct);
    }

    public async Task PublishResultsAsync(Guid schoolId, Guid examinationId, CancellationToken ct)
    {
        var exam = await db.Examinations.FirstOrDefaultAsync(e => e.Id == examinationId && e.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Examination not found.");
        exam.Status = ExamStatus.Published;
        exam.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<ExamResultDto>> ListResultsAsync(
        Guid schoolId, Guid? examinationId, Guid? studentId, bool onlyPublished, CancellationToken ct)
    {
        var query = db.ExamMarks.AsNoTracking()
            .Include(m => m.ExamSubject).ThenInclude(es => es.Examination)
            .Include(m => m.Student).ThenInclude(s => s.ClassRoom)
            .Where(m => m.SchoolId == schoolId);

        if (examinationId.HasValue) query = query.Where(m => m.ExamSubject.ExaminationId == examinationId.Value);
        if (studentId.HasValue) query = query.Where(m => m.StudentId == studentId.Value);
        if (onlyPublished) query = query.Where(m => m.ExamSubject.Examination.Status == ExamStatus.Published);

        var grouped = (await query.ToListAsync(ct))
            .GroupBy(m => new { m.ExamSubject.ExaminationId, m.StudentId });

        return grouped.Select(g =>
        {
            var first = g.First();
            var total = g.Sum(x => x.MarksObtained);
            var maxTotal = g.Sum(x => x.ExamSubject.MaxMarks);
            var pct = maxTotal > 0 ? Math.Round(total * 100m / maxTotal, 2) : 0m;
            var passed = g.All(x => !x.IsAbsent && x.MarksObtained >= x.ExamSubject.PassMarks);
            var grade = pct switch { >= 90 => "A+", >= 80 => "A", >= 70 => "B+", >= 60 => "B", >= 50 => "C+", >= 40 => "C", _ => "F" };

            return new ExamResultDto(
                $"{first.ExamSubject.ExaminationId}:{first.StudentId}",
                first.ExamSubject.Examination.Name,
                $"{first.Student.FirstName} {first.Student.LastName}",
                first.Student.AdmissionNo,
                first.Student.ClassRoom.Name,
                total,
                maxTotal,
                pct,
                grade,
                passed ? "Pass" : "Fail",
                first.ExamSubject.Examination.Status == ExamStatus.Published);
        }).ToList();
    }

    public async Task SubmitMarksBatchAsync(
        Guid schoolId, Guid actorUserId, SubmitMarksBatchDto dto, CancellationToken ct)
    {
        var examSubjectId = Guid.Parse(dto.ExamSubjectId);
        foreach (var entry in dto.Entries)
        {
            var studentId = Guid.Parse(entry.StudentId);
            var existing = await db.ExamMarks.FirstOrDefaultAsync(
                m => m.SchoolId == schoolId && m.ExamSubjectId == examSubjectId && m.StudentId == studentId, ct);

            if (existing is null)
            {
                db.ExamMarks.Add(new ExamMark
                {
                    SchoolId = schoolId,
                    ExamSubjectId = examSubjectId,
                    StudentId = studentId,
                    MarksObtained = entry.MarksObtained,
                    IsAbsent = entry.IsAbsent,
                    Remarks = entry.Remarks,
                    EnteredByUserId = actorUserId
                });
            }
            else
            {
                existing.MarksObtained = entry.MarksObtained;
                existing.IsAbsent = entry.IsAbsent;
                existing.Remarks = entry.Remarks;
                existing.EnteredByUserId = actorUserId;
                existing.UpdatedAtUtc = DateTime.UtcNow;
            }
        }
        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<FeeStructureDto>> ListFeeStructuresAsync(Guid schoolId, CancellationToken ct)
        => await db.FeeStructures.AsNoTracking()
            .Where(f => f.SchoolId == schoolId)
            .OrderBy(f => f.ClassName).ThenBy(f => f.FeeName)
            .Select(f => new FeeStructureDto(
                f.Id.ToString(), f.ClassName, f.FeeName, f.Category, f.Amount, f.Frequency.ToString(), f.IsActive))
            .ToListAsync(ct);

    public async Task<FeeStructureDto> CreateFeeStructureAsync(Guid schoolId, CreateFeeStructureDto dto, CancellationToken ct)
    {
        var fee = new FeeStructure
        {
            SchoolId = schoolId,
            ClassName = dto.ClassName.Trim(),
            FeeName = dto.FeeName.Trim(),
            Category = dto.Category.Trim(),
            Amount = dto.Amount,
            Frequency = Enum.Parse<FeeFrequency>(dto.Frequency, true),
            IsActive = true
        };
        db.FeeStructures.Add(fee);
        await db.SaveChangesAsync(ct);
        return new FeeStructureDto(
            fee.Id.ToString(), fee.ClassName, fee.FeeName, fee.Category, fee.Amount, fee.Frequency.ToString(), fee.IsActive);
    }

    public async Task<FeeStructureDto> UpdateFeeStructureAsync(Guid schoolId, Guid feeStructureId, CreateFeeStructureDto dto, CancellationToken ct)
    {
        var fee = await db.FeeStructures.FirstOrDefaultAsync(f => f.Id == feeStructureId && f.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Fee structure not found.");

        fee.ClassName = dto.ClassName.Trim();
        fee.FeeName = dto.FeeName.Trim();
        fee.Category = dto.Category.Trim();
        fee.Amount = dto.Amount;
        fee.Frequency = Enum.Parse<FeeFrequency>(dto.Frequency, true);
        fee.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        return new FeeStructureDto(
            fee.Id.ToString(), fee.ClassName, fee.FeeName, fee.Category, fee.Amount, fee.Frequency.ToString(), fee.IsActive);
    }

    public async Task DeleteFeeStructureAsync(Guid schoolId, Guid feeStructureId, CancellationToken ct)
    {
        var fee = await db.FeeStructures.FirstOrDefaultAsync(f => f.Id == feeStructureId && f.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Fee structure not found.");
        db.FeeStructures.Remove(fee);
        await db.SaveChangesAsync(ct);
    }

    public async Task<PaginatedResponse<StudentFeeInvoiceDto>> ListInvoicesAsync(
        Guid schoolId, int page, int pageSize, string? status, Guid? studentId, string? search, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = db.StudentFeeInvoices.AsNoTracking()
            .Include(i => i.Student).ThenInclude(s => s.ClassRoom)
            .Where(i => i.SchoolId == schoolId);

        if (studentId.HasValue) query = query.Where(i => i.StudentId == studentId.Value);
        if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<InvoiceStatus>(status, true, out var st))
            query = query.Where(i => i.Status == st);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(i =>
                i.InvoiceNo.ToLower().Contains(term) ||
                i.Student.FirstName.ToLower().Contains(term) ||
                i.Student.LastName.ToLower().Contains(term));
        }

        var totalCount = await query.CountAsync(ct);
        var items = await query.OrderByDescending(i => i.CreatedAtUtc)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(i => new StudentFeeInvoiceDto(
                i.Id.ToString(), i.InvoiceNo, i.StudentId.ToString(),
                $"{i.Student.FirstName} {i.Student.LastName}", i.Student.AdmissionNo,
                i.Student.ClassRoom.Name, i.Title, i.DueDate.ToString("yyyy-MM-dd"),
                i.GrossAmount, i.DiscountAmount, i.NetAmount, i.PaidAmount, i.BalanceAmount, i.Status.ToString()))
            .ToListAsync(ct);

        var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)pageSize));
        return new PaginatedResponse<StudentFeeInvoiceDto>(items, totalCount, page, pageSize, totalPages);
    }

    public async Task<StudentFeeInvoiceDto> CreateInvoiceAsync(Guid schoolId, CreateInvoiceDto dto, CancellationToken ct)
    {
        var studentId = Guid.Parse(dto.StudentId);
        var student = await db.Students.Include(s => s.ClassRoom)
            .FirstOrDefaultAsync(s => s.Id == studentId && s.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Student not found.");

        var net = Math.Max(0m, dto.GrossAmount - dto.DiscountAmount);
        var invoice = new StudentFeeInvoice
        {
            SchoolId = schoolId,
            InvoiceNo = $"INV-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(1000, 9999)}",
            StudentId = student.Id,
            Title = dto.Title.Trim(),
            DueDate = DateOnly.Parse(dto.DueDate),
            GrossAmount = dto.GrossAmount,
            DiscountAmount = dto.DiscountAmount,
            NetAmount = net,
            PaidAmount = 0m,
            BalanceAmount = net,
            Status = net == 0m ? InvoiceStatus.Paid : InvoiceStatus.Unpaid
        };
        db.StudentFeeInvoices.Add(invoice);
        await db.SaveChangesAsync(ct);

        return new StudentFeeInvoiceDto(
            invoice.Id.ToString(), invoice.InvoiceNo, student.Id.ToString(),
            $"{student.FirstName} {student.LastName}", student.AdmissionNo,
            student.ClassRoom.Name, invoice.Title, invoice.DueDate.ToString("yyyy-MM-dd"),
            invoice.GrossAmount, invoice.DiscountAmount, invoice.NetAmount,
            invoice.PaidAmount, invoice.BalanceAmount, invoice.Status.ToString());
    }

    public async Task<StudentFeeInvoiceDto> UpdateInvoiceAsync(Guid schoolId, Guid invoiceId, UpdateInvoiceDto dto, CancellationToken ct)
    {
        var invoice = await db.StudentFeeInvoices
            .Include(i => i.Student).ThenInclude(s => s.ClassRoom)
            .FirstOrDefaultAsync(i => i.Id == invoiceId && i.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Invoice not found.");

        var net = Math.Max(0m, dto.GrossAmount - dto.DiscountAmount);
        invoice.Title = dto.Title.Trim();
        invoice.DueDate = DateOnly.Parse(dto.DueDate);
        invoice.GrossAmount = dto.GrossAmount;
        invoice.DiscountAmount = dto.DiscountAmount;
        invoice.NetAmount = net;
        invoice.BalanceAmount = Math.Max(0m, net - invoice.PaidAmount);

        if (Enum.TryParse<InvoiceStatus>(dto.Status, true, out var parsedStatus))
        {
            invoice.Status = parsedStatus;
        }
        else
        {
            invoice.Status = invoice.BalanceAmount <= 0
                ? InvoiceStatus.Paid
                : invoice.PaidAmount > 0 ? InvoiceStatus.Partial : InvoiceStatus.Unpaid;
        }
        invoice.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);

        return new StudentFeeInvoiceDto(
            invoice.Id.ToString(), invoice.InvoiceNo, invoice.StudentId.ToString(),
            $"{invoice.Student.FirstName} {invoice.Student.LastName}", invoice.Student.AdmissionNo,
            invoice.Student.ClassRoom.Name, invoice.Title, invoice.DueDate.ToString("yyyy-MM-dd"),
            invoice.GrossAmount, invoice.DiscountAmount, invoice.NetAmount,
            invoice.PaidAmount, invoice.BalanceAmount, invoice.Status.ToString());
    }

    public async Task DeleteInvoiceAsync(Guid schoolId, Guid invoiceId, CancellationToken ct)
    {
        var invoice = await db.StudentFeeInvoices.FirstOrDefaultAsync(i => i.Id == invoiceId && i.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Invoice not found.");
        await db.PaymentRecords.Where(p => p.InvoiceId == invoiceId && p.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        db.StudentFeeInvoices.Remove(invoice);
        await db.SaveChangesAsync(ct);
    }

    public async Task<PaymentRecordDto> CollectPaymentAsync(
        Guid schoolId, ICurrentUserContext actor, CollectPaymentDto dto, CancellationToken ct)
    {
        var invoiceId = Guid.Parse(dto.InvoiceId);
        await using var tx = await db.BeginTransactionAsync(ct);

        var invoice = await db.StudentFeeInvoices
            .Include(i => i.Student)
            .FirstOrDefaultAsync(i => i.Id == invoiceId && i.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Invoice not found.");

        if (dto.Amount <= 0 || dto.Amount > invoice.BalanceAmount)
        {
            throw new AppException("Payment amount must be positive and cannot exceed remaining balance.");
        }

        var receiptNo = $"RCP-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(1000, 9999)}";
        var payment = new PaymentRecord
        {
            SchoolId = schoolId,
            ReceiptNo = receiptNo,
            InvoiceId = invoice.Id,
            StudentId = invoice.StudentId,
            Amount = dto.Amount,
            PaymentMethod = dto.PaymentMethod.Trim(),
            ReferenceNo = dto.ReferenceNo?.Trim(),
            PaidAtUtc = DateTime.UtcNow,
            CollectedByUserId = actor.UserId,
            CollectedByName = actor.Username
        };
        db.PaymentRecords.Add(payment);

        invoice.PaidAmount += dto.Amount;
        invoice.BalanceAmount = invoice.NetAmount - invoice.PaidAmount;
        invoice.Status = invoice.BalanceAmount <= 0 ? InvoiceStatus.Paid : InvoiceStatus.Partial;
        invoice.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return new PaymentRecordDto(
            payment.Id.ToString(), payment.ReceiptNo, invoice.InvoiceNo,
            $"{invoice.Student.FirstName} {invoice.Student.LastName}",
            payment.Amount, payment.PaymentMethod, payment.PaidAtUtc, payment.CollectedByName, payment.IsReversed);
    }

    public async Task<IReadOnlyList<PaymentRecordDto>> ListPaymentsAsync(Guid schoolId, Guid? studentId, CancellationToken ct)
    {
        var query = db.PaymentRecords.AsNoTracking()
            .Include(p => p.Invoice).ThenInclude(i => i.Student)
            .Where(p => p.SchoolId == schoolId);
        if (studentId.HasValue) query = query.Where(p => p.StudentId == studentId.Value);

        return await query.OrderByDescending(p => p.PaidAtUtc)
            .Select(p => new PaymentRecordDto(
                p.Id.ToString(), p.ReceiptNo, p.Invoice.InvoiceNo,
                $"{p.Invoice.Student.FirstName} {p.Invoice.Student.LastName}",
                p.Amount, p.PaymentMethod, p.PaidAtUtc, p.CollectedByName, p.IsReversed))
            .ToListAsync(ct);
    }

    public async Task<IReadOnlyList<ExpenseRecordDto>> ListExpensesAsync(Guid schoolId, CancellationToken ct)
        => await db.ExpenseRecords.AsNoTracking()
            .Where(e => e.SchoolId == schoolId)
            .OrderByDescending(e => e.ExpenseDate)
            .Select(e => new ExpenseRecordDto(
                e.Id.ToString(), e.ExpenseNo, e.Category, e.Title, e.Amount,
                e.ExpenseDate.ToString("yyyy-MM-dd"), e.VendorName, e.PaymentMethod))
            .ToListAsync(ct);

    public async Task<ExpenseRecordDto> CreateExpenseAsync(Guid schoolId, Guid actorUserId, CreateExpenseDto dto, CancellationToken ct)
    {
        var expense = new ExpenseRecord
        {
            SchoolId = schoolId,
            ExpenseNo = $"EXP-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(1000, 9999)}",
            Category = dto.Category.Trim(),
            Title = dto.Title.Trim(),
            Amount = dto.Amount,
            ExpenseDate = DateOnly.Parse(dto.ExpenseDate),
            VendorName = dto.VendorName.Trim(),
            PaymentMethod = dto.PaymentMethod.Trim(),
            RecordedByUserId = actorUserId
        };
        db.ExpenseRecords.Add(expense);
        await db.SaveChangesAsync(ct);

        return new ExpenseRecordDto(
            expense.Id.ToString(), expense.ExpenseNo, expense.Category, expense.Title,
            expense.Amount, expense.ExpenseDate.ToString("yyyy-MM-dd"), expense.VendorName, expense.PaymentMethod);
    }

    public async Task<ExpenseRecordDto> UpdateExpenseAsync(Guid schoolId, Guid expenseId, CreateExpenseDto dto, CancellationToken ct)
    {
        var expense = await db.ExpenseRecords.FirstOrDefaultAsync(e => e.Id == expenseId && e.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Expense record not found.");

        expense.Category = dto.Category.Trim();
        expense.Title = dto.Title.Trim();
        expense.Amount = dto.Amount;
        expense.ExpenseDate = DateOnly.Parse(dto.ExpenseDate);
        expense.VendorName = dto.VendorName.Trim();
        expense.PaymentMethod = dto.PaymentMethod.Trim();
        expense.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        return new ExpenseRecordDto(
            expense.Id.ToString(), expense.ExpenseNo, expense.Category, expense.Title,
            expense.Amount, expense.ExpenseDate.ToString("yyyy-MM-dd"), expense.VendorName, expense.PaymentMethod);
    }

    public async Task DeleteExpenseAsync(Guid schoolId, Guid expenseId, CancellationToken ct)
    {
        var expense = await db.ExpenseRecords.FirstOrDefaultAsync(e => e.Id == expenseId && e.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Expense record not found.");
        db.ExpenseRecords.Remove(expense);
        await db.SaveChangesAsync(ct);
    }

    public async Task<PaginatedResponse<EmployeeDto>> ListEmployeesAsync(
        Guid schoolId, int page, int pageSize, string? search, string? department, string? status, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = db.Employees.AsNoTracking()
            .Include(e => e.Department)
            .Where(e => e.SchoolId == schoolId);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(e => e.FullName.ToLower().Contains(term) || e.EmployeeCode.ToLower().Contains(term));
        }
        if (!string.IsNullOrWhiteSpace(department))
        {
            query = query.Where(e => e.Department.Name == department);
        }
        if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<EmployeeStatus>(status, true, out var st))
        {
            query = query.Where(e => e.Status == st);
        }

        var totalCount = await query.CountAsync(ct);
        var items = await query.OrderByDescending(e => e.CreatedAtUtc)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(e => new EmployeeDto(
                e.Id.ToString(), e.EmployeeCode, e.FullName, e.Department.Name, e.Designation,
                e.Phone, e.Email, e.JoiningDate.ToString("yyyy-MM-dd"), e.EmploymentType.ToString(), e.Status.ToString()))
            .ToListAsync(ct);

        var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)pageSize));
        return new PaginatedResponse<EmployeeDto>(items, totalCount, page, pageSize, totalPages);
    }

    public async Task<EmployeeDto> CreateEmployeeAsync(
        Guid schoolId, CreateEmployeeDto dto, ICurrentUserContext actor, CancellationToken ct)
    {
        var empCode = dto.EmployeeCode.Trim();
        if (await db.Employees.AnyAsync(e => e.SchoolId == schoolId && e.EmployeeCode == empCode, ct))
        {
            throw new ConflictException($"Employee code '{empCode}' already exists in this school.");
        }

        await using var tx = await db.BeginTransactionAsync(ct);

        var dept = await db.Departments.FirstOrDefaultAsync(
            d => d.SchoolId == schoolId && d.Name.ToLower() == dto.DepartmentName.Trim().ToLower(), ct);
        if (dept is null)
        {
            dept = new Department
            {
                SchoolId = schoolId,
                Name = dto.DepartmentName.Trim(),
                Description = $"{dto.DepartmentName.Trim()} Department"
            };
            db.Departments.Add(dept);
        }

        Guid? userId = null;
        if (dto.PortalLogin is not null && !string.IsNullOrWhiteSpace(dto.PortalLogin.Username))
        {
            var norm = dto.PortalLogin.Username.Trim().ToUpperInvariant();
            if (await db.AppUsers.AnyAsync(u => u.NormalizedUsername == norm, ct))
            {
                throw new ConflictException($"Username '{dto.PortalLogin.Username}' already exists.");
            }
            var parsedRole = RolePermissionCatalog.ParseRoleKey(dto.PortalLogin.Role);
            if (parsedRole is not (RoleCode.Teacher or RoleCode.Hr or RoleCode.Accountant))
            {
                throw new ForbiddenException("Employee login role must be teacher, hr, or accountant.");
            }

            var user = new AppUser
            {
                SchoolId = schoolId,
                Username = dto.PortalLogin.Username.Trim(),
                NormalizedUsername = norm,
                Email = dto.Email.Trim(),
                FullName = dto.FullName.Trim(),
                Phone = dto.Phone.Trim(),
                PasswordHash = passwordHasher.HashPassword(dto.PortalLogin.Password),
                Role = parsedRole,
                IsActive = true,
                MustChangePassword = true,
                CreatedByUserId = actor.UserId
            };
            db.AppUsers.Add(user);
            userId = user.Id;
        }

        var empType = dto.EmploymentType switch
        {
            "Part-Time" => EmploymentType.PartTime,
            "Contract" => EmploymentType.Contract,
            _ => EmploymentType.FullTime
        };

        var employee = new Employee
        {
            SchoolId = schoolId,
            UserId = userId,
            DepartmentId = dept.Id,
            EmployeeCode = empCode,
            FullName = dto.FullName.Trim(),
            Designation = dto.Designation.Trim(),
            Phone = dto.Phone.Trim(),
            Email = dto.Email.Trim(),
            JoiningDate = DateOnly.Parse(dto.JoiningDate),
            EmploymentType = empType,
            Status = EmployeeStatus.Active
        };
        db.Employees.Add(employee);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return new EmployeeDto(
            employee.Id.ToString(), employee.EmployeeCode, employee.FullName, dept.Name,
            employee.Designation, employee.Phone, employee.Email,
            employee.JoiningDate.ToString("yyyy-MM-dd"), employee.EmploymentType.ToString(), employee.Status.ToString());
    }

    public async Task<EmployeeDto> UpdateEmployeeAsync(Guid schoolId, Guid employeeId, UpdateEmployeeDto dto, CancellationToken ct)
    {
        var employee = await db.Employees.FirstOrDefaultAsync(e => e.Id == employeeId && e.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Employee record not found.");

        var empCode = dto.EmployeeCode.Trim();
        if (await db.Employees.AnyAsync(e => e.SchoolId == schoolId && e.Id != employeeId && e.EmployeeCode == empCode, ct))
        {
            throw new ConflictException($"Employee code '{empCode}' already exists in this school.");
        }

        var dept = await db.Departments.FirstOrDefaultAsync(
            d => d.SchoolId == schoolId && d.Name.ToLower() == dto.DepartmentName.Trim().ToLower(), ct);
        if (dept is null)
        {
            dept = new Department { SchoolId = schoolId, Name = dto.DepartmentName.Trim(), Description = $"{dto.DepartmentName.Trim()} Department" };
            db.Departments.Add(dept);
        }

        employee.EmployeeCode = empCode;
        employee.FullName = dto.FullName.Trim();
        employee.DepartmentId = dept.Id;
        employee.Designation = dto.Designation.Trim();
        employee.Phone = dto.Phone.Trim();
        employee.Email = dto.Email.Trim();
        employee.JoiningDate = DateOnly.Parse(dto.JoiningDate);
        employee.EmploymentType = dto.EmploymentType switch
        {
            "Part-Time" or "PartTime" => EmploymentType.PartTime,
            "Contract" => EmploymentType.Contract,
            _ => EmploymentType.FullTime
        };
        if (Enum.TryParse<EmployeeStatus>(dto.Status, true, out var st))
        {
            employee.Status = st;
        }
        employee.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);

        return new EmployeeDto(
            employee.Id.ToString(), employee.EmployeeCode, employee.FullName, dept.Name,
            employee.Designation, employee.Phone, employee.Email,
            employee.JoiningDate.ToString("yyyy-MM-dd"), employee.EmploymentType.ToString(), employee.Status.ToString());
    }

    public async Task DeleteEmployeeAsync(Guid schoolId, Guid employeeId, CancellationToken ct)
    {
        var employee = await db.Employees.FirstOrDefaultAsync(e => e.Id == employeeId && e.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Employee record not found.");

        await db.TimetableSlots.Where(t => t.TeacherEmployeeId == employeeId && t.SchoolId == schoolId).ExecuteDeleteAsync(ct);
        var homeworks = await db.Homeworks.Where(h => h.TeacherEmployeeId == employeeId && h.SchoolId == schoolId).ToListAsync(ct);
        foreach (var h in homeworks) h.TeacherEmployeeId = null;

        db.Employees.Remove(employee);
        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<DepartmentDto>> ListDepartmentsAsync(Guid schoolId, CancellationToken ct)
        => await db.Departments.AsNoTracking()
            .Where(d => d.SchoolId == schoolId)
            .OrderBy(d => d.Name)
            .Select(d => new DepartmentDto(d.Id.ToString(), d.Name, d.Description, d.Employees.Count))
            .ToListAsync(ct);

    public async Task<IReadOnlyList<LeaveRequestDto>> ListLeaveRequestsAsync(
        Guid schoolId, string? scope, string? status, CancellationToken ct)
    {
        var query = db.LeaveRequests.AsNoTracking().Where(l => l.SchoolId == schoolId);
        if (!string.IsNullOrWhiteSpace(scope)) query = query.Where(l => l.Scope == scope);
        if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<LeaveStatus>(status, true, out var st))
            query = query.Where(l => l.Status == st);

        return await query.OrderByDescending(l => l.CreatedAtUtc)
            .Select(l => new LeaveRequestDto(
                l.Id.ToString(), l.RequesterName, l.Scope, l.LeaveType,
                l.FromDate.ToString("yyyy-MM-dd"), l.ToDate.ToString("yyyy-MM-dd"),
                l.Reason, l.Status.ToString()))
            .ToListAsync(ct);
    }

    public async Task<LeaveRequestDto> SubmitLeaveRequestAsync(
        Guid schoolId, ICurrentUserContext actor, SubmitLeaveRequestDto dto, CancellationToken ct)
    {
        var scope = actor.Role is "student" or "parent" ? "Student" : "Staff";
        var leave = new LeaveRequest
        {
            SchoolId = schoolId,
            RequesterUserId = actor.UserId,
            RequesterName = actor.Username,
            Scope = scope,
            StudentId = Guid.TryParse(dto.StudentId, out var sid) ? sid : null,
            LeaveType = dto.LeaveType.Trim(),
            FromDate = DateOnly.Parse(dto.FromDate),
            ToDate = DateOnly.Parse(dto.ToDate),
            Reason = dto.Reason.Trim(),
            Status = LeaveStatus.Pending
        };
        db.LeaveRequests.Add(leave);
        await db.SaveChangesAsync(ct);

        return new LeaveRequestDto(
            leave.Id.ToString(), leave.RequesterName, leave.Scope, leave.LeaveType,
            leave.FromDate.ToString("yyyy-MM-dd"), leave.ToDate.ToString("yyyy-MM-dd"),
            leave.Reason, leave.Status.ToString());
    }

    public async Task ReviewLeaveRequestAsync(
        Guid schoolId, Guid leaveId, Guid reviewerUserId, ReviewLeaveRequestDto dto, CancellationToken ct)
    {
        var leave = await db.LeaveRequests.FirstOrDefaultAsync(l => l.Id == leaveId && l.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Leave request not found.");

        leave.Status = Enum.Parse<LeaveStatus>(dto.Decision, true);
        leave.ReviewedByUserId = reviewerUserId;
        leave.ReviewRemarks = dto.Remarks?.Trim();
        leave.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<NoticeDto>> ListNoticesAsync(Guid? schoolId, string role, CancellationToken ct)
    {
        return await db.Notices.AsNoTracking()
            .Where(n => (n.SchoolId == null || n.SchoolId == schoolId) &&
                        (n.AudienceRole == "all" || n.AudienceRole == role || role == "admin"))
            .OrderByDescending(n => n.PublishedAtUtc)
            .Select(n => new NoticeDto(
                n.Id.ToString(), n.Title, n.Body, n.AudienceRole, n.PublishedAtUtc, n.PublishedByName, false))
            .ToListAsync(ct);
    }

    public async Task<NoticeDto> CreateNoticeAsync(
        Guid schoolId, ICurrentUserContext actor, CreateNoticeDto dto, CancellationToken ct)
    {
        var notice = new Notice
        {
            SchoolId = schoolId,
            Title = dto.Title.Trim(),
            Body = dto.Body.Trim(),
            AudienceRole = dto.AudienceRole.Trim().ToLowerInvariant(),
            PublishedByUserId = actor.UserId,
            PublishedByName = actor.Username
        };
        db.Notices.Add(notice);
        await db.SaveChangesAsync(ct);

        return new NoticeDto(
            notice.Id.ToString(), notice.Title, notice.Body, notice.AudienceRole,
            notice.PublishedAtUtc, notice.PublishedByName, false);
    }

    public async Task<NoticeDto> UpdateNoticeAsync(Guid schoolId, Guid noticeId, CreateNoticeDto dto, CancellationToken ct)
    {
        var notice = await db.Notices.FirstOrDefaultAsync(n => n.Id == noticeId && n.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Notice not found.");

        notice.Title = dto.Title.Trim();
        notice.Body = dto.Body.Trim();
        notice.AudienceRole = dto.AudienceRole.Trim().ToLowerInvariant();
        notice.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        return new NoticeDto(
            notice.Id.ToString(), notice.Title, notice.Body, notice.AudienceRole,
            notice.PublishedAtUtc, notice.PublishedByName, false);
    }

    public async Task DeleteNoticeAsync(Guid schoolId, Guid noticeId, CancellationToken ct)
    {
        var notice = await db.Notices.FirstOrDefaultAsync(n => n.Id == noticeId && n.SchoolId == schoolId, ct)
            ?? throw new NotFoundException("Notice not found.");
        db.Notices.Remove(notice);
        await db.SaveChangesAsync(ct);
    }

    private static string GetDayLabel(int day) => day switch
    {
        0 => "Sunday",
        1 => "Monday",
        2 => "Tuesday",
        3 => "Wednesday",
        4 => "Thursday",
        5 => "Friday",
        6 => "Saturday",
        _ => "Day"
    };
}
