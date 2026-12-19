-- Supabase PostgreSQL Initial Schema Script (Matches EF Core InitialCreate)
-- Safe to run directly in Supabase SQL Editor OR applied automatically by ASP.NET Core 8 MigrateAsync()

CREATE TABLE IF NOT EXISTS school_tenants (
    "Id" uuid PRIMARY KEY,
    "SchoolCode" varchar(40) NOT NULL UNIQUE,
    "SchoolName" varchar(200) NOT NULL,
    "PortalTitle" text NOT NULL,
    "Tagline" text NOT NULL,
    "Address" text NOT NULL,
    "Phone" text NOT NULL,
    "Email" text NOT NULL,
    "CurrencyCode" text NOT NULL,
    "DateCalendarMode" text NOT NULL,
    "ActiveSessionName" text NOT NULL,
    "SubscriptionPlan" text NOT NULL,
    "MaxStudents" integer NOT NULL,
    "Status" varchar(24) NOT NULL,
    "LogoUrl" text NULL,
    "PanNo" text NULL,
    "BillPrefix" text NOT NULL DEFAULT 'BILL',
    "BillFormat" text NOT NULL DEFAULT 'standard',
    "ResultFormat" text NOT NULL DEFAULT 'standard',
    "ResultHeaderNote" text NULL,
    "PrincipalName" text NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL
);

CREATE TABLE IF NOT EXISTS app_users (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NULL REFERENCES school_tenants("Id") ON DELETE RESTRICT,
    "Username" varchar(80) NOT NULL,
    "NormalizedUsername" varchar(80) NOT NULL UNIQUE,
    "Email" varchar(160) NOT NULL,
    "FullName" text NOT NULL,
    "Phone" text NULL,
    "PhotoUrl" text NULL,
    "PasswordHash" text NOT NULL,
    "Role" varchar(24) NOT NULL,
    "IsActive" boolean NOT NULL,
    "MustChangePassword" boolean NOT NULL,
    "LastLoginAtUtc" timestamptz NULL,
    "CreatedByUserId" uuid NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL
);
CREATE INDEX IF NOT EXISTS "IX_app_users_SchoolId_Role" ON app_users("SchoolId", "Role");

CREATE TABLE IF NOT EXISTS refresh_tokens (
    "Id" uuid PRIMARY KEY,
    "UserId" uuid NOT NULL REFERENCES app_users("Id") ON DELETE CASCADE,
    "TokenHash" text NOT NULL UNIQUE,
    "ExpiresAtUtc" timestamptz NOT NULL,
    "RevokedAtUtc" timestamptz NULL,
    "ReplacedByTokenHash" text NULL,
    "CreatedByIp" text NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL
);
CREATE INDEX IF NOT EXISTS "IX_refresh_tokens_UserId" ON refresh_tokens("UserId");

CREATE TABLE IF NOT EXISTS subscription_plans (
    "Id" uuid PRIMARY KEY,
    "Code" text NOT NULL UNIQUE,
    "Name" text NOT NULL,
    "MonthlyPrice" numeric(12,2) NOT NULL,
    "CurrencyCode" text NOT NULL,
    "MaxStudents" integer NOT NULL,
    "MaxStaff" integer NOT NULL,
    "IsActive" boolean NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL
);

CREATE TABLE IF NOT EXISTS platform_audit_logs (
    "Id" uuid PRIMARY KEY,
    "ActorUserId" uuid NULL,
    "ActorUsername" text NOT NULL,
    "ActorRole" text NOT NULL,
    "Action" text NOT NULL,
    "TargetType" text NOT NULL,
    "TargetLabel" text NOT NULL,
    "SchoolId" uuid NULL,
    "SchoolName" text NULL,
    "IpAddress" text NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL
);

CREATE TABLE IF NOT EXISTS platform_settings (
    "Id" uuid PRIMARY KEY,
    "PlatformName" text NOT NULL,
    "SupportEmail" text NOT NULL,
    "DefaultPortalTitle" text NOT NULL,
    "MinPasswordLength" integer NOT NULL,
    "RequirePasswordChangeOnFirstLogin" boolean NOT NULL,
    "MaintenanceMode" boolean NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL
);

CREATE TABLE IF NOT EXISTS academic_sessions (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL,
    "Name" text NOT NULL,
    "StartDate" date NOT NULL,
    "EndDate" date NOT NULL,
    "IsCurrent" boolean NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL,
    UNIQUE("SchoolId", "Name")
);

CREATE TABLE IF NOT EXISTS class_rooms (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL REFERENCES school_tenants("Id") ON DELETE CASCADE,
    "Name" text NOT NULL,
    "NumericGrade" integer NOT NULL,
    "ClassTeacherEmployeeId" uuid NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL,
    UNIQUE("SchoolId", "Name")
);

CREATE TABLE IF NOT EXISTS departments (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL,
    "Name" text NOT NULL,
    "Description" text NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL,
    UNIQUE("SchoolId", "Name")
);

CREATE TABLE IF NOT EXISTS subjects (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL,
    "Code" text NOT NULL,
    "Name" text NOT NULL,
    "Type" text NOT NULL,
    "FullMarks" numeric(6,2) NOT NULL DEFAULT 100,
    "PassMarks" numeric(6,2) NOT NULL DEFAULT 40,
    "IsActive" boolean NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL,
    UNIQUE("SchoolId", "Code")
);

CREATE TABLE IF NOT EXISTS class_subjects (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL REFERENCES school_tenants("Id") ON DELETE CASCADE,
    "ClassRoomId" uuid NOT NULL REFERENCES class_rooms("Id") ON DELETE CASCADE,
    "SubjectId" uuid NOT NULL REFERENCES subjects("Id") ON DELETE CASCADE,
    "FullMarks" numeric(6,2) NOT NULL DEFAULT 100,
    "PassMarks" numeric(6,2) NOT NULL DEFAULT 40,
    "CreatedAtUtc" timestamptz NOT NULL DEFAULT now(),
    "UpdatedAtUtc" timestamptz NULL,
    UNIQUE("ClassRoomId", "SubjectId")
);
CREATE INDEX IF NOT EXISTS "IX_class_subjects_SchoolId_ClassRoomId" ON class_subjects("SchoolId", "ClassRoomId");

CREATE TABLE IF NOT EXISTS employees (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL REFERENCES school_tenants("Id") ON DELETE CASCADE,
    "UserId" uuid NULL UNIQUE REFERENCES app_users("Id") ON DELETE SET NULL,
    "DepartmentId" uuid NOT NULL REFERENCES departments("Id") ON DELETE RESTRICT,
    "EmployeeCode" text NOT NULL,
    "FullName" text NOT NULL,
    "Designation" text NOT NULL,
    "Phone" text NOT NULL,
    "Email" text NOT NULL,
    "PhotoUrl" text NULL,
    "JoiningDate" date NOT NULL,
    "EmploymentType" varchar(24) NOT NULL,
    "Status" varchar(24) NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL,
    UNIQUE("SchoolId", "EmployeeCode")
);

CREATE TABLE IF NOT EXISTS sections (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL,
    "ClassRoomId" uuid NOT NULL REFERENCES class_rooms("Id") ON DELETE CASCADE,
    "Name" text NOT NULL,
    "Capacity" integer NOT NULL,
    "ClassTeacherEmployeeId" uuid NULL REFERENCES employees("Id") ON DELETE SET NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL,
    UNIQUE("ClassRoomId", "Name")
);

CREATE TABLE IF NOT EXISTS parents (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL,
    "UserId" uuid NULL UNIQUE REFERENCES app_users("Id") ON DELETE SET NULL,
    "FullName" text NOT NULL,
    "Phone" text NOT NULL,
    "Email" text NOT NULL,
    "PhotoUrl" text NULL,
    "Occupation" text NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL
);
CREATE INDEX IF NOT EXISTS "IX_parents_SchoolId_Phone" ON parents("SchoolId", "Phone");

CREATE TABLE IF NOT EXISTS students (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL REFERENCES school_tenants("Id") ON DELETE CASCADE,
    "UserId" uuid NULL UNIQUE REFERENCES app_users("Id") ON DELETE SET NULL,
    "ClassRoomId" uuid NOT NULL REFERENCES class_rooms("Id") ON DELETE RESTRICT,
    "SectionId" uuid NOT NULL REFERENCES sections("Id") ON DELETE RESTRICT,
    "AdmissionNo" text NOT NULL,
    "FirstName" text NOT NULL,
    "LastName" text NOT NULL,
    "Gender" text NOT NULL,
    "DateOfBirth" date NOT NULL,
    "RollNo" text NOT NULL,
    "GuardianName" text NOT NULL,
    "GuardianPhone" text NOT NULL,
    "PhotoUrl" text NULL,
    "Status" varchar(24) NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL,
    UNIQUE("SchoolId", "AdmissionNo")
);

CREATE TABLE IF NOT EXISTS student_parents (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL,
    "StudentId" uuid NOT NULL REFERENCES students("Id") ON DELETE CASCADE,
    "ParentId" uuid NOT NULL REFERENCES parents("Id") ON DELETE CASCADE,
    "Relationship" text NOT NULL,
    "IsPrimary" boolean NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL,
    UNIQUE("StudentId", "ParentId")
);

CREATE TABLE IF NOT EXISTS attendance_records (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL,
    "StudentId" uuid NOT NULL REFERENCES students("Id") ON DELETE CASCADE,
    "ClassRoomId" uuid NOT NULL,
    "SectionId" uuid NOT NULL,
    "AttendanceDate" date NOT NULL,
    "Status" varchar(24) NOT NULL,
    "Remarks" text NULL,
    "MarkedByUserId" uuid NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL,
    UNIQUE("StudentId", "AttendanceDate")
);

CREATE TABLE IF NOT EXISTS timetable_slots (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL,
    "DayOfWeek" integer NOT NULL,
    "StartTime" text NOT NULL,
    "EndTime" text NOT NULL,
    "ClassRoomId" uuid NOT NULL REFERENCES class_rooms("Id") ON DELETE CASCADE,
    "SectionId" uuid NOT NULL REFERENCES sections("Id") ON DELETE CASCADE,
    "SubjectId" uuid NOT NULL REFERENCES subjects("Id") ON DELETE RESTRICT,
    "TeacherEmployeeId" uuid NOT NULL REFERENCES employees("Id") ON DELETE RESTRICT,
    "RoomNo" text NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL
);

CREATE TABLE IF NOT EXISTS homeworks (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL,
    "ClassRoomId" uuid NOT NULL REFERENCES class_rooms("Id") ON DELETE CASCADE,
    "SectionId" uuid NOT NULL REFERENCES sections("Id") ON DELETE CASCADE,
    "SubjectId" uuid NOT NULL REFERENCES subjects("Id") ON DELETE RESTRICT,
    "TeacherEmployeeId" uuid NULL REFERENCES employees("Id") ON DELETE SET NULL,
    "Title" text NOT NULL,
    "Instructions" text NOT NULL,
    "AssignedDate" date NOT NULL,
    "DueDate" date NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL
);

CREATE TABLE IF NOT EXISTS examinations (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL,
    "AcademicSessionId" uuid NULL REFERENCES academic_sessions("Id") ON DELETE SET NULL,
    "Name" text NOT NULL,
    "ExamType" text NOT NULL,
    "StartDate" date NOT NULL,
    "EndDate" date NOT NULL,
    "Status" varchar(24) NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL
);

CREATE TABLE IF NOT EXISTS exam_subjects (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL,
    "ExaminationId" uuid NOT NULL REFERENCES examinations("Id") ON DELETE CASCADE,
    "ClassRoomId" uuid NOT NULL REFERENCES class_rooms("Id") ON DELETE CASCADE,
    "SubjectId" uuid NOT NULL REFERENCES subjects("Id") ON DELETE RESTRICT,
    "MaxMarks" numeric(8,2) NOT NULL,
    "PassMarks" numeric(8,2) NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL
);

CREATE TABLE IF NOT EXISTS exam_marks (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL,
    "ExamSubjectId" uuid NOT NULL REFERENCES exam_subjects("Id") ON DELETE CASCADE,
    "StudentId" uuid NOT NULL REFERENCES students("Id") ON DELETE CASCADE,
    "MarksObtained" numeric(8,2) NOT NULL,
    "IsAbsent" boolean NOT NULL,
    "IsPublished" boolean NOT NULL DEFAULT false,
    "Remarks" text NULL,
    "EnteredByUserId" uuid NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL,
    UNIQUE("ExamSubjectId", "StudentId")
);

CREATE TABLE IF NOT EXISTS fee_structures (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL,
    "ClassName" text NOT NULL,
    "FeeName" text NOT NULL,
    "Category" text NOT NULL,
    "Amount" numeric(12,2) NOT NULL,
    "Frequency" varchar(24) NOT NULL,
    "IsActive" boolean NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL
);

CREATE TABLE IF NOT EXISTS student_fee_invoices (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL,
    "InvoiceNo" text NOT NULL,
    "StudentId" uuid NOT NULL REFERENCES students("Id") ON DELETE RESTRICT,
    "Title" text NOT NULL,
    "DueDate" date NOT NULL,
    "GrossAmount" numeric(12,2) NOT NULL,
    "DiscountAmount" numeric(12,2) NOT NULL,
    "NetAmount" numeric(12,2) NOT NULL,
    "PaidAmount" numeric(12,2) NOT NULL,
    "BalanceAmount" numeric(12,2) NOT NULL,
    "Status" varchar(24) NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL,
    UNIQUE("SchoolId", "InvoiceNo")
);

CREATE TABLE IF NOT EXISTS payment_records (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL,
    "ReceiptNo" text NOT NULL,
    "InvoiceId" uuid NOT NULL REFERENCES student_fee_invoices("Id") ON DELETE RESTRICT,
    "StudentId" uuid NOT NULL,
    "Amount" numeric(12,2) NOT NULL,
    "PaymentMethod" text NOT NULL,
    "ReferenceNo" text NULL,
    "PaidAtUtc" timestamptz NOT NULL,
    "CollectedByUserId" uuid NOT NULL,
    "CollectedByName" text NOT NULL,
    "IsReversed" boolean NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL,
    UNIQUE("SchoolId", "ReceiptNo")
);

CREATE TABLE IF NOT EXISTS expense_records (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL,
    "ExpenseNo" text NOT NULL,
    "Category" text NOT NULL,
    "Title" text NOT NULL,
    "Amount" numeric(12,2) NOT NULL,
    "ExpenseDate" date NOT NULL,
    "VendorName" text NOT NULL,
    "PaymentMethod" text NOT NULL,
    "RecordedByUserId" uuid NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL,
    UNIQUE("SchoolId", "ExpenseNo")
);

CREATE TABLE IF NOT EXISTS leave_requests (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL,
    "RequesterUserId" uuid NOT NULL,
    "RequesterName" text NOT NULL,
    "Scope" text NOT NULL,
    "StudentId" uuid NULL,
    "LeaveType" text NOT NULL,
    "FromDate" date NOT NULL,
    "ToDate" date NOT NULL,
    "Reason" text NOT NULL,
    "Status" varchar(24) NOT NULL,
    "ReviewedByUserId" uuid NULL,
    "ReviewRemarks" text NULL,
    "ReviewedAtUtc" timestamptz NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL
);

CREATE TABLE IF NOT EXISTS notices (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NULL,
    "Title" text NOT NULL,
    "Body" text NOT NULL,
    "AudienceRole" text NOT NULL,
    "PublishedAtUtc" timestamptz NOT NULL,
    "PublishedByUserId" uuid NOT NULL,
    "PublishedByName" text NOT NULL,
    "CreatedAtUtc" timestamptz NOT NULL,
    "UpdatedAtUtc" timestamptz NULL
);

ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "ReviewStatus" varchar(24) NOT NULL DEFAULT 'Draft';
ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "SubmittedByUserId" uuid NULL;
ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "SubmittedAtUtc" timestamptz NULL;
ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "ReviewedByUserId" uuid NULL;
ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "ReviewedAtUtc" timestamptz NULL;
ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "ReviewRemarks" text NULL;
ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "PublishedByUserId" uuid NULL;
ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "PublishedAtUtc" timestamptz NULL;

CREATE TABLE IF NOT EXISTS exam_routines (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL REFERENCES school_tenants("Id") ON DELETE CASCADE,
    "ExaminationId" uuid NOT NULL REFERENCES examinations("Id") ON DELETE CASCADE,
    "ClassRoomId" uuid NOT NULL REFERENCES class_rooms("Id") ON DELETE CASCADE,
    "SubjectId" uuid NOT NULL REFERENCES subjects("Id") ON DELETE CASCADE,
    "ExamDate" date NOT NULL,
    "StartTime" text NOT NULL,
    "EndTime" text NOT NULL,
    "RoomNo" text NOT NULL DEFAULT 'TBD',
    "FullMarks" numeric(6,2) NOT NULL DEFAULT 100,
    "PassMarks" numeric(6,2) NOT NULL DEFAULT 40,
    "Instructions" text NULL,
    "CreatedByUserId" uuid NULL,
    "CreatedAtUtc" timestamptz NOT NULL DEFAULT now(),
    "UpdatedAtUtc" timestamptz NULL
);
CREATE INDEX IF NOT EXISTS "IX_exam_routines_SchoolId_Exam_Class" ON exam_routines("SchoolId", "ExaminationId", "ClassRoomId");

ALTER TABLE employees ADD COLUMN IF NOT EXISTS "BaseSalary" numeric(12,2) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS employee_attendance (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL REFERENCES school_tenants("Id") ON DELETE CASCADE,
    "EmployeeId" uuid NOT NULL REFERENCES employees("Id") ON DELETE CASCADE,
    "AttendanceDate" date NOT NULL,
    "Status" varchar(24) NOT NULL,
    "CheckInTime" text NULL,
    "CheckOutTime" text NULL,
    "Remarks" text NULL,
    "MarkedByUserId" uuid NULL,
    "CreatedAtUtc" timestamptz NOT NULL DEFAULT now(),
    "UpdatedAtUtc" timestamptz NULL,
    UNIQUE("EmployeeId", "AttendanceDate")
);

CREATE TABLE IF NOT EXISTS employee_documents (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL REFERENCES school_tenants("Id") ON DELETE CASCADE,
    "EmployeeId" uuid NOT NULL REFERENCES employees("Id") ON DELETE CASCADE,
    "Title" text NOT NULL,
    "DocumentType" varchar(48) NOT NULL,
    "FileName" text NOT NULL,
    "MimeType" text NOT NULL,
    "FileSizeBytes" integer NOT NULL DEFAULT 0,
    "FileDataUrl" text NOT NULL,
    "UploadedByUserId" uuid NULL,
    "UploadedAtUtc" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payroll_records (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL REFERENCES school_tenants("Id") ON DELETE CASCADE,
    "EmployeeId" uuid NOT NULL REFERENCES employees("Id") ON DELETE CASCADE,
    "PayrollMonth" varchar(7) NOT NULL,
    "WorkingDays" integer NOT NULL DEFAULT 26,
    "PresentDays" integer NOT NULL DEFAULT 0,
    "AbsentDays" integer NOT NULL DEFAULT 0,
    "LeaveDays" integer NOT NULL DEFAULT 0,
    "BaseSalary" numeric(12,2) NOT NULL DEFAULT 0,
    "AllowanceAmount" numeric(12,2) NOT NULL DEFAULT 0,
    "DeductionAmount" numeric(12,2) NOT NULL DEFAULT 0,
    "NetSalary" numeric(12,2) NOT NULL DEFAULT 0,
    "Status" varchar(24) NOT NULL DEFAULT 'Draft',
    "Remarks" text NULL,
    "PreparedByUserId" uuid NULL,
    "PaidAtUtc" timestamptz NULL,
    "CreatedAtUtc" timestamptz NOT NULL DEFAULT now(),
    "UpdatedAtUtc" timestamptz NULL,
    UNIQUE("EmployeeId", "PayrollMonth")
);

CREATE INDEX IF NOT EXISTS "IX_employee_attendance_SchoolId_Date" ON employee_attendance("SchoolId", "AttendanceDate");
CREATE INDEX IF NOT EXISTS "IX_employee_documents_SchoolId_EmployeeId" ON employee_documents("SchoolId", "EmployeeId");
CREATE INDEX IF NOT EXISTS "IX_payroll_records_SchoolId_Month" ON payroll_records("SchoolId", "PayrollMonth");


CREATE INDEX IF NOT EXISTS "IX_notices_SchoolId_PublishedAtUtc" ON notices("SchoolId", "PublishedAtUtc");

-- Feature batch migrations: notice read tracking, discount rules, payment reversal trail, payroll->expense sync
ALTER TABLE payment_records ADD COLUMN IF NOT EXISTS "ReversalReason" text NULL;
ALTER TABLE payment_records ADD COLUMN IF NOT EXISTS "ReversedAtUtc" timestamptz NULL;
ALTER TABLE payment_records ADD COLUMN IF NOT EXISTS "ReversedByUserId" uuid NULL;
ALTER TABLE payroll_records ADD COLUMN IF NOT EXISTS "ExpenseRecordId" uuid NULL;

CREATE TABLE IF NOT EXISTS notice_reads (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NULL,
    "NoticeId" uuid NOT NULL REFERENCES notices("Id") ON DELETE CASCADE,
    "UserId" uuid NOT NULL REFERENCES app_users("Id") ON DELETE CASCADE,
    "ReadAtUtc" timestamptz NOT NULL DEFAULT now(),
    UNIQUE("NoticeId", "UserId")
);

CREATE TABLE IF NOT EXISTS discount_rules (
    "Id" uuid PRIMARY KEY,
    "SchoolId" uuid NOT NULL REFERENCES school_tenants("Id") ON DELETE CASCADE,
    "Name" text NOT NULL,
    "Category" varchar(48) NOT NULL DEFAULT 'Scholarship',
    "DiscountType" varchar(16) NOT NULL DEFAULT 'Percentage',
    "Value" numeric(12,2) NOT NULL DEFAULT 0,
    "Description" text NULL,
    "IsActive" boolean NOT NULL DEFAULT true,
    "CreatedAtUtc" timestamptz NOT NULL DEFAULT now(),
    "UpdatedAtUtc" timestamptz NULL
);

CREATE INDEX IF NOT EXISTS "IX_notice_reads_UserId_NoticeId" ON notice_reads("UserId", "NoticeId");
CREATE INDEX IF NOT EXISTS "IX_discount_rules_SchoolId" ON discount_rules("SchoolId");
