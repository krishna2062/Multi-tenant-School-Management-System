# DATABASE ERD & SCHEMA SPECIFICATION (PostgreSQL / EF Core 8)

**Status:** Stage B Deliverable — **PROPOSED DESIGN ONLY**  
**Database Gate:** No PostgreSQL instance has been provisioned, connected, or migrated. Provisioning and EF Core migrations remain strictly on hold until explicit user approval at Gates 4 & 5.

---

## 1. Global Schema Standards

- **Primary Keys:** `UUID` (`Guid` generated via `gen_random_uuid()` or sequential `BIGINT` identity—using `UUID` for security-sensitive entities and `BIGINT`/`UUID` consistently across EF Core). Let's standardize on `UUID` (`Guid`) for all primary keys so IDs are non-enumerable in REST URLs.
- **Timestamps:** `CreatedAt` (`timestamptz NOT NULL DEFAULT now()`), `UpdatedAt` (`timestamptz NOT NULL DEFAULT now()`).
- **Soft Delete:** `IsDeleted` (`boolean NOT NULL DEFAULT false`), `DeletedAt` (`timestamptz NULL`), `DeletedBy` (`uuid NULL`) enforced via EF Core global query filters on core entities (`Users`, `Students`, `Parents`, `Employees`, `Examinations`, `FeeStructures`, `StudentFees`, `Notices`).
- **Money Precision:** `NUMERIC(12,2)` for all fee, discount, payment, expense, and payroll fields.
- **Concurrency:** `RowVersion` (`xmin` or `bytea` concurrency token) on `StudentFees`, `Payments`, and `Marks`.

---

## 2. Entity-Relationship Diagram (Mermaid)

```mermaid
erDiagram
    Roles ||--o{ RolePermissions : has
    Permissions ||--o{ RolePermissions : granted_to
    Roles ||--o{ Users : assigned
    Users ||--o{ RefreshTokens : owns
    Users ||--o{ UserSessions : tracks
    Users ||--o| Students : profile
    Users ||--o| Parents : profile
    Users ||--o| Employees : profile
    Employees ||--o| Teachers : specialization

    AcademicSessions ||--o{ StudentEnrollments : year
    AcademicSessions ||--o{ ClassSubjects : year
    AcademicSessions ||--o{ Examinations : year
    AcademicSessions ||--o{ FeeStructures : year

    Classes ||--o{ Sections : contains
    Classes ||--o{ ClassSubjects : curriculum
    Subjects ||--o{ ClassSubjects : assigned

    Students ||--o{ StudentEnrollments : enrolled_in
    Classes ||--o{ StudentEnrollments : class
    Sections ||--o{ StudentEnrollments : section
    Students ||--o{ StudentParents : linked
    Parents ||--o{ StudentParents : guardian

    Departments ||--o{ Employees : belongs_to
    Employees ||--o{ EmployeeDocuments : has
    Employees ||--o{ EmployeeAttendance : logs
    Employees ||--o{ PayrollRecords : paid
    LeaveTypes ||--o{ LeaveRequests : typed
    Users ||--o{ LeaveRequests : submits

    Students ||--o{ Attendance : daily_log
    Classes ||--o{ Timetables : schedule
    Sections ||--o{ Timetables : schedule
    Subjects ||--o{ Timetables : subject
    Teachers ||--o{ Timetables : teaches

    Examinations ||--o{ ExamSubjects : schedules
    Classes ||--o{ ExamSubjects : class
    Subjects ||--o{ ExamSubjects : subject
    ExamSubjects ||--o{ Marks : scores
    Students ||--o{ Marks : earns
    Examinations ||--o{ Results : publishes
    Students ||--o{ Results : receives

    Classes ||--o{ Homework : assigned_to
    Subjects ||--o{ Homework : subject
    Teachers ||--o{ Homework : creates
    Classes ||--o{ Assignments : assigned_to
    Students ||--o{ AssignmentSubmissions : submits

    FeeStructures ||--o{ StudentFees : generates
    Students ||--o{ StudentFees : billed
    Discounts ||--o{ StudentFees : adjusts
    StudentFees ||--o{ Payments : settles
    PaymentMethods ||--o{ Payments : via
    Payments ||--|| Receipts : issues
```

---

## 3. Domain Entity Definitions, Constraints & Indexes

### A. Identity & Security Domain
1. **`Users`**: `Id (PK)`, `Username (UNIQUE, varchar(80))`, `Email (UNIQUE, varchar(160))`, `PasswordHash (text)`, `RoleId (FK -> Roles)`, `FullName`, `Phone`, `AvatarUrl`, `IsActive (bool)`, `LastLoginAt`, `CreatedAt`, `UpdatedAt`, `IsDeleted`.
   - *Indexes:* Unique index on `LOWER(Username)`, `LOWER(Email)`.
2. **`Roles`**: `Id (PK)`, `Code (UNIQUE, varchar(40))`, `Name`, `Description`.
3. **`Permissions`**: `Id (PK)`, `Code (UNIQUE, varchar(80))`, `Module`, `Description`.
4. **`RolePermissions`**: `RoleId (FK)`, `PermissionId (FK)` — Composite PK `(RoleId, PermissionId)`.
5. **`RefreshTokens`**: `Id (PK)`, `UserId (FK)`, `TokenHash (UNIQUE)`, `DeviceInfo`, `KeepSignedIn (bool)`, `ExpiresAt`, `RevokedAt`, `ReplacedByTokenId`, `CreatedAt`.
   - *Index:* `(UserId, ExpiresAt)`.
6. **`UserSessions`**: `Id (PK)`, `UserId (FK)`, `IpAddress`, `UserAgent`, `StartedAt`, `LastSeenAt`, `RevokedAt`.

### B. School Configuration Domain
7. **`SchoolSettings`**: `Id (PK)`, `SchoolName`, `PortalTitle` (`Digital Administration Desk`), `Tagline`, `Address`, `Phone`, `Email`, `LogoUrl`, `CurrencyCode` (`NPR`), `DateCalendarMode` (`AD` / `BS`), `UpdatedAt`.
8. **`AcademicSessions`**: `Id (PK)`, `Name (UNIQUE, e.g. 2082-83 / 2025-26)`, `StartDate`, `EndDate`, `IsCurrent (bool)`.
   - *Constraint:* Partial unique index ensuring at most one `IsCurrent = true`.
9. **`Classes`**: `Id (PK)`, `Name (UNIQUE)`, `NumericGrade (int)`, `SortOrder (int)`.
10. **`Sections`**: `Id (PK)`, `ClassId (FK -> Classes)`, `Name`, `Capacity (int)`.
    - *Unique:* `(ClassId, Name)`.
11. **`Subjects`**: `Id (PK)`, `Code (UNIQUE)`, `Name`, `Type` (`Core`, `Elective`, `Lab`), `IsActive`.
12. **`ClassSubjects`**: `Id (PK)`, `AcademicSessionId (FK)`, `ClassId (FK)`, `SubjectId (FK)`, `TeacherId (FK nullable -> Teachers)`.
    - *Unique:* `(AcademicSessionId, ClassId, SubjectId)`.

### C. Students & Parents Domain
13. **`Students`**: `Id (PK)`, `UserId (FK nullable UNIQUE -> Users)`, `AdmissionNo (UNIQUE)`, `FirstName`, `LastName`, `Gender`, `DateOfBirth`, `BloodGroup`, `Phone`, `Email`, `Address`, `AdmissionDate`, `PhotoUrl`, `Status` (`Active`, `Transferred`, `Graduated`, `Archived`).
    - *Indexes:* `AdmissionNo`, `(LastName, FirstName)`.
14. **`Parents`**: `Id (PK)`, `UserId (FK nullable UNIQUE -> Users)`, `FullName`, `Phone`, `Email`, `Occupation`, `Address`.
15. **`StudentParents`**: `Id (PK)`, `StudentId (FK)`, `ParentId (FK)`, `Relationship` (`Father`, `Mother`, `Guardian`), `IsPrimaryContact (bool)`.
    - *Unique:* `(StudentId, ParentId)`.
16. **`StudentEnrollments`**: `Id (PK)`, `StudentId (FK)`, `AcademicSessionId (FK)`, `ClassId (FK)`, `SectionId (FK)`, `RollNo`, `IsActive`.
    - *Unique:* `(StudentId, AcademicSessionId)`; *Index:* `(AcademicSessionId, ClassId, SectionId, RollNo)`.

### D. Staff, Teachers & HR Domain
17. **`Departments`**: `Id (PK)`, `Name (UNIQUE)`, `Description`.
18. **`Employees`**: `Id (PK)`, `UserId (FK nullable UNIQUE -> Users)`, `EmployeeCode (UNIQUE)`, `DepartmentId (FK)`, `Designation`, `FirstName`, `LastName`, `Gender`, `DateOfBirth`, `Phone`, `Email`, `Address`, `JoiningDate`, `EmploymentType`, `BaseSalary (NUMERIC(12,2))`, `Status` (`Active`, `OnLeave`, `Resigned`, `Terminated`).
19. **`Teachers`**: `Id (PK)`, `EmployeeId (FK UNIQUE -> Employees)`, `Qualification`, `Specialization`, `IsClassTeacher (bool)`.
20. **`EmployeeDocuments`**: `Id (PK)`, `EmployeeId (FK)`, `DocumentType`, `FileAttachmentId (FK -> FileAttachments)`, `UploadedAt`.
21. **`EmployeeAttendance`**: `Id (PK)`, `EmployeeId (FK)`, `AttendanceDate (date)`, `Status` (`Present`, `Absent`, `Late`, `HalfDay`, `OnLeave`), `CheckInTime`, `CheckOutTime`, `Remarks`, `RecordedByUserId (FK)`.
    - *Unique:* `(EmployeeId, AttendanceDate)`.
22. **`LeaveTypes`**: `Id (PK)`, `Name (UNIQUE)`, `MaxDaysPerYear (int)`, `AppliesTo` (`Staff`, `Student`, `Both`).
23. **`LeaveRequests`**: `Id (PK)`, `RequesterUserId (FK)`, `LeaveTypeId (FK)`, `Scope` (`Staff`, `Student`), `EmployeeId (FK nullable)`, `StudentId (FK nullable)`, `FromDate`, `ToDate`, `Reason`, `Status` (`Pending`, `Approved`, `Rejected`, `Cancelled`), `ReviewedByUserId (FK nullable)`, `ReviewRemarks`, `ReviewedAt`.
24. **`PayrollRecords`**: `Id (PK)`, `EmployeeId (FK)`, `PayPeriodYear (int)`, `PayPeriodMonth (int)`, `BaseSalary (NUMERIC(12,2))`, `Allowances (NUMERIC(12,2))`, `Deductions (NUMERIC(12,2))`, `NetPay (NUMERIC(12,2))`, `Status` (`Draft`, `Approved`, `Paid`), `PaidAt`, `PreparedByUserId (FK)`, `ApprovedByUserId (FK nullable)`.
    - *Unique:* `(EmployeeId, PayPeriodYear, PayPeriodMonth)`.

### E. Academic Operations Domain
25. **`Attendance`**: `Id (PK)`, `StudentId (FK)`, `AcademicSessionId (FK)`, `ClassId (FK)`, `SectionId (FK)`, `SubjectId (FK nullable)`, `AttendanceDate (date)`, `Status` (`Present`, `Absent`, `Late`, `Excused`), `Remarks`, `MarkedByUserId (FK)`.
    - *Constraint:* Unique index on `(StudentId, AcademicSessionId, AttendanceDate, COALESCE(SubjectId, '00000000-0000-0000-0000-000000000000'))` preventing duplicate records per session.
26. **`Timetables`**: `Id (PK)`, `AcademicSessionId (FK)`, `ClassId (FK)`, `SectionId (FK)`, `SubjectId (FK)`, `TeacherId (FK)`, `DayOfWeek (smallint 0-6)`, `StartTime (time)`, `EndTime (time)`, `RoomNo`.
27. **`Examinations`**: `Id (PK)`, `AcademicSessionId (FK)`, `Name`, `ExamType`, `StartDate`, `EndDate`, `Status` (`Draft`, `Scheduled`, `MarksEntry`, `Published`), `PublishedAt`.
28. **`ExamSubjects`**: `Id (PK)`, `ExaminationId (FK)`, `ClassId (FK)`, `SubjectId (FK)`, `ExamDate`, `StartTime`, `EndTime`, `MaxMarks (NUMERIC(6,2))`, `PassMarks (NUMERIC(6,2))`.
    - *Unique:* `(ExaminationId, ClassId, SubjectId)`.
29. **`Marks`**: `Id (PK)`, `ExamSubjectId (FK)`, `StudentId (FK)`, `MarksObtained (NUMERIC(6,2))`, `IsAbsent (bool)`, `Remarks`, `EnteredByUserId (FK)`, `UpdatedAt`.
    - *Unique:* `(ExamSubjectId, StudentId)`.
30. **`Results`**: `Id (PK)`, `ExaminationId (FK)`, `StudentId (FK)`, `ClassId (FK)`, `SectionId (FK)`, `TotalMarks (NUMERIC(8,2))`, `MaxTotalMarks (NUMERIC(8,2))`, `Percentage (NUMERIC(5,2))`, `Grade`, `Gpa (NUMERIC(4,2))`, `Rank (int nullable)`, `PassStatus` (`Pass`, `Fail`), `IsPublished (bool)`.
    - *Unique:* `(ExaminationId, StudentId)`.
31. **`Homework`**: `Id (PK)`, `AcademicSessionId (FK)`, `ClassId (FK)`, `SectionId (FK)`, `SubjectId (FK)`, `TeacherId (FK)`, `Title`, `Instructions`, `AssignedDate`, `DueDate`, `AttachmentId (FK nullable)`.
32. **`Assignments`**: `Id (PK)`, `AcademicSessionId (FK)`, `ClassId (FK)`, `SectionId (FK)`, `SubjectId (FK)`, `TeacherId (FK)`, `Title`, `Description`, `DueDate`, `MaxScore (NUMERIC(6,2))`, `AttachmentId (FK nullable)`.
    *(Plus `AssignmentSubmissions` for student submission tracking: `Id`, `AssignmentId`, `StudentId`, `SubmissionText`, `AttachmentId`, `SubmittedAt`, `Score`, `Feedback`.)*

### F. Finance Domain
33. **`FeeStructures`**: `Id (PK)`, `AcademicSessionId (FK)`, `ClassId (FK)`, `FeeName`, `Category`, `Amount (NUMERIC(12,2))`, `Frequency` (`OneTime`, `Monthly`, `Quarterly`, `Annual`), `IsActive`.
34. **`Discounts`**: `Id (PK)`, `Name (UNIQUE)`, `DiscountType` (`Percentage`, `Fixed`), `Value (NUMERIC(12,2))`, `IsActive`.
35. **`StudentFees`**: `Id (PK)`, `InvoiceNo (UNIQUE)`, `StudentId (FK)`, `AcademicSessionId (FK)`, `FeeStructureId (FK nullable)`, `DiscountId (FK nullable)`, `Title`, `DueDate`, `GrossAmount (NUMERIC(12,2))`, `DiscountAmount (NUMERIC(12,2))`, `NetAmount (NUMERIC(12,2))`, `PaidAmount (NUMERIC(12,2))`, `Status` (`Unpaid`, `Partial`, `Paid`, `Void`), `CreatedByUserId (FK)`.
36. **`PaymentMethods`**: `Id (PK)`, `Code (UNIQUE)`, `Name` (`Cash`, `Bank Transfer`, `Cheque`, `Online`), `IsActive`.
37. **`Payments`**: `Id (PK)`, `StudentFeeId (FK -> StudentFees)`, `StudentId (FK)`, `PaymentMethodId (FK)`, `Amount (NUMERIC(12,2))`, `IdempotencyKey (UNIQUE)`, `ReferenceNo`, `PaidAt`, `CollectedByUserId (FK)`, `IsReversed (bool)`, `ReversalReason`.
38. **`Receipts`**: `Id (PK)`, `ReceiptNo (UNIQUE)`, `PaymentId (FK UNIQUE -> Payments)`, `IssuedAt`, `IssuedByUserId (FK)`.
39. **`Expenses`**: `Id (PK)`, `ExpenseNo (UNIQUE)`, `Category`, `Title`, `Amount (NUMERIC(12,2))`, `ExpenseDate`, `VendorName`, `PaymentMethodId (FK)`, `Notes`, `RecordedByUserId (FK)`.

### G. Communication & System Domain
40. **`Notices`**: `Id (PK)`, `Title`, `Body`, `AudienceRole` (`All`, `Admin`, `Teacher`, `Student`, `Parent`, `HR`, `Accountant`), `TargetClassId (FK nullable)`, `PublishedByUserId (FK)`, `PublishedAt`, `ExpiresAt`, `IsPublished`.
41. **`Notifications`**: `Id (PK)`, `RecipientUserId (FK)`, `Title`, `Message`, `LinkUrl`, `IsRead (bool)`, `ReadAt`, `CreatedAt`.
    - *Index:* `(RecipientUserId, IsRead, CreatedAt DESC)`.
42. **`Events`**: `Id (PK)`, `AcademicSessionId (FK)`, `Title`, `Description`, `EventType`, `StartDate`, `EndDate`, `IsHoliday (bool)`.
43. **`FileAttachments`**: `Id (PK)`, `OriginalFileName`, `StoredPath`, `ContentType`, `SizeBytes (bigint)`, `ChecksumSha256`, `UploadedByUserId (FK)`, `CreatedAt`.
44. **`AuditLogs`**: `Id (PK)`, `ActorUserId (FK nullable)`, `Action`, `EntityName`, `EntityId`, `BeforeJson (jsonb)`, `AfterJson (jsonb)`, `IpAddress`, `CreatedAt`.
    - *Index:* `(EntityName, EntityId, CreatedAt DESC)`, `(ActorUserId, CreatedAt DESC)`.
45. **`SystemSettings`**: `Id (PK)`, `SettingKey (UNIQUE)`, `SettingValue`, `Description`, `UpdatedAt`.

---

## 4. EF Core Migration Plan (Deferred Until Gate 5 Approval)
1. `001_InitialIdentityAndSchool`: Roles, Permissions, RolePermissions, Users, RefreshTokens, UserSessions, SchoolSettings, SystemSettings, AuditLogs, FileAttachments.
2. `002_AcademicsAndPeople`: AcademicSessions, Classes, Sections, Subjects, ClassSubjects, Departments, Employees, Teachers, Parents, Students, StudentParents, StudentEnrollments.
3. `003_OperationsAndLearning`: Attendance, Timetables, Examinations, ExamSubjects, Marks, Results, Homework, Assignments, AssignmentSubmissions, EmployeeAttendance, LeaveTypes, LeaveRequests, PayrollRecords.
4. `004_FinanceAndCommunication`: FeeStructures, Discounts, StudentFees, PaymentMethods, Payments, Receipts, Expenses, Notices, Notifications, Events.
5. `005_SeedSystemBaseline`: Essential roles, permission catalog, default payment methods, and empty `SchoolSettings` shell (zero fabricated student/teacher/payment records).
