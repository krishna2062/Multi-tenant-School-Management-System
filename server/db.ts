import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { PG_CONFIG, SEED_SUPERADMIN } from './config.ts';

const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

let poolInstance: Pool | null = null;

export class DbConfigError extends Error {
  status = 503;
  code = 'DB_NOT_CONFIGURED';

  constructor(message: string) {
    super(message);
    this.name = 'DbConfigError';
  }
}

export function getPool(): Pool {
  if (poolInstance) return poolInstance;

  if (!PG_CONFIG) {
    throw new DbConfigError(
      'Database connection is not configured. Set DATABASE_URL (Supabase PostgreSQL Pooler URI) in your deployment environment variables.',
    );
  }

  // Pass discrete connection fields directly so pg never runs `new URL(connectionString)`
  // and handles unencoded special characters (e.g. '#', '@', '?') in Supabase passwords cleanly.
  const createdPool = new Pool({
    host: PG_CONFIG.host,
    port: PG_CONFIG.port,
    database: PG_CONFIG.database,
    user: PG_CONFIG.user,
    password: PG_CONFIG.password,
    ssl: PG_CONFIG.ssl,
    max: isServerless ? 3 : 10,
    idleTimeoutMillis: isServerless ? 10000 : 20000,
    connectionTimeoutMillis: 25000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
  });

  createdPool.on('error', (err) => {
    console.error('[PG Pool Error]', err instanceof Error ? err.message : err);
  });

  poolInstance = createdPool;
  return poolInstance;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = [],
  client?: PoolClient,
): Promise<T[]> {
  const executor = client ?? getPool();
  const result = await executor.query<T>(sql, params);
  return result.rows;
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = [],
  client?: PoolClient,
): Promise<T | null> {
  const rows = await query<T>(sql, params, client);
  return rows[0] ?? null;
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const res = await fn(client);
    await client.query('COMMIT');
    return res;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

let bootstrapDone = false;
let bootstrapInFlight: Promise<void> | null = null;

export async function ensureBootstrapped(): Promise<void> {
  if (bootstrapDone) return;
  if (!bootstrapInFlight) {
    bootstrapInFlight = bootstrapDatabase()
      .then(() => {
        bootstrapDone = true;
      })
      .finally(() => {
        bootstrapInFlight = null;
      });
  }
  return bootstrapInFlight;
}

export async function bootstrapDatabase(): Promise<void> {
  // Verify connection & apply idempotent schema extensions for branding, photos, class-subjects, and marks publishing.
  const schemaStatements = [
    `ALTER TABLE school_tenants ADD COLUMN IF NOT EXISTS "LogoUrl" text NULL`,
    `ALTER TABLE school_tenants ADD COLUMN IF NOT EXISTS "PanNo" text NULL`,
    `ALTER TABLE school_tenants ADD COLUMN IF NOT EXISTS "BillPrefix" text NOT NULL DEFAULT 'BILL'`,
    `ALTER TABLE school_tenants ADD COLUMN IF NOT EXISTS "BillFormat" text NOT NULL DEFAULT 'standard'`,
    `ALTER TABLE school_tenants ADD COLUMN IF NOT EXISTS "ResultFormat" text NOT NULL DEFAULT 'standard'`,
    `ALTER TABLE school_tenants ADD COLUMN IF NOT EXISTS "ResultHeaderNote" text NULL`,
    `ALTER TABLE school_tenants ADD COLUMN IF NOT EXISTS "PrincipalName" text NULL`,
    `ALTER TABLE school_tenants ADD COLUMN IF NOT EXISTS "FinalGrade" integer NULL`,
    `ALTER TABLE app_users ADD COLUMN IF NOT EXISTS "PhotoUrl" text NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "PhotoUrl" text NULL`,
    `ALTER TABLE parents ADD COLUMN IF NOT EXISTS "PhotoUrl" text NULL`,
    `ALTER TABLE employees ADD COLUMN IF NOT EXISTS "PhotoUrl" text NULL`,
    `ALTER TABLE employees ADD COLUMN IF NOT EXISTS "BaseSalary" numeric(12,2) NOT NULL DEFAULT 0`,
    `ALTER TABLE class_rooms ADD COLUMN IF NOT EXISTS "ClassTeacherEmployeeId" uuid NULL REFERENCES employees("Id") ON DELETE SET NULL`,
    `ALTER TABLE subjects ADD COLUMN IF NOT EXISTS "FullMarks" numeric(6,2) NOT NULL DEFAULT 100`,
    `ALTER TABLE subjects ADD COLUMN IF NOT EXISTS "PassMarks" numeric(6,2) NOT NULL DEFAULT 40`,
    `ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "IsPublished" boolean NOT NULL DEFAULT false`,
    `ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "ReviewStatus" varchar(24) NOT NULL DEFAULT 'Draft'`,
    `ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "SubmittedByUserId" uuid NULL`,
    `ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "SubmittedAtUtc" timestamptz NULL`,
    `ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "ReviewedByUserId" uuid NULL`,
    `ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "ReviewedAtUtc" timestamptz NULL`,
    `ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "ReviewRemarks" text NULL`,
    `ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "PublishedByUserId" uuid NULL`,
    `ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "PublishedAtUtc" timestamptz NULL`,
    `UPDATE exam_marks SET "ReviewStatus" = 'Published' WHERE "IsPublished" = true AND "ReviewStatus" = 'Draft'`,
    `ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS "ReviewedAtUtc" timestamptz NULL`,
    `CREATE TABLE IF NOT EXISTS class_subjects (
      "Id" uuid PRIMARY KEY,
      "SchoolId" uuid NOT NULL REFERENCES school_tenants("Id") ON DELETE CASCADE,
      "ClassRoomId" uuid NOT NULL REFERENCES class_rooms("Id") ON DELETE CASCADE,
      "SubjectId" uuid NOT NULL REFERENCES subjects("Id") ON DELETE CASCADE,
      "FullMarks" numeric(6,2) NOT NULL DEFAULT 100,
      "PassMarks" numeric(6,2) NOT NULL DEFAULT 40,
      "CreatedAtUtc" timestamptz NOT NULL DEFAULT now(),
      "UpdatedAtUtc" timestamptz NULL,
      UNIQUE("ClassRoomId", "SubjectId")
    )`,
    `CREATE TABLE IF NOT EXISTS exam_routines (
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
    )`,
    `CREATE TABLE IF NOT EXISTS employee_attendance (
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
    )`,
    `CREATE TABLE IF NOT EXISTS employee_documents (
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
    )`,
    `CREATE TABLE IF NOT EXISTS payroll_records (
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
    )`,
    `ALTER TABLE payment_records ADD COLUMN IF NOT EXISTS "ReversalReason" text NULL`,
    `ALTER TABLE payment_records ADD COLUMN IF NOT EXISTS "ReversedAtUtc" timestamptz NULL`,
    `ALTER TABLE payment_records ADD COLUMN IF NOT EXISTS "ReversedByUserId" uuid NULL`,
    `ALTER TABLE payroll_records ADD COLUMN IF NOT EXISTS "ExpenseRecordId" uuid NULL`,
    `CREATE TABLE IF NOT EXISTS notice_reads (
      "Id" uuid PRIMARY KEY,
      "SchoolId" uuid NULL,
      "NoticeId" uuid NOT NULL REFERENCES notices("Id") ON DELETE CASCADE,
      "UserId" uuid NOT NULL REFERENCES app_users("Id") ON DELETE CASCADE,
      "ReadAtUtc" timestamptz NOT NULL DEFAULT now(),
      UNIQUE("NoticeId", "UserId")
    )`,
    `CREATE TABLE IF NOT EXISTS discount_rules (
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
    )`,
    `CREATE INDEX IF NOT EXISTS "IX_class_subjects_SchoolId_ClassRoomId" ON class_subjects("SchoolId", "ClassRoomId")`,
    `CREATE INDEX IF NOT EXISTS "IX_exam_subjects_Exam_Class_Subject" ON exam_subjects("ExaminationId", "ClassRoomId", "SubjectId")`,
    `CREATE INDEX IF NOT EXISTS "IX_exam_routines_SchoolId_Exam_Class" ON exam_routines("SchoolId", "ExaminationId", "ClassRoomId")`,
    `CREATE INDEX IF NOT EXISTS "IX_leave_requests_SchoolId_StudentId" ON leave_requests("SchoolId", "StudentId")`,
    `CREATE INDEX IF NOT EXISTS "IX_employee_attendance_SchoolId_Date" ON employee_attendance("SchoolId", "AttendanceDate")`,
    `CREATE INDEX IF NOT EXISTS "IX_employee_documents_SchoolId_EmployeeId" ON employee_documents("SchoolId", "EmployeeId")`,
    `CREATE INDEX IF NOT EXISTS "IX_payroll_records_SchoolId_Month" ON payroll_records("SchoolId", "PayrollMonth")`,
    `CREATE INDEX IF NOT EXISTS "IX_notice_reads_UserId_NoticeId" ON notice_reads("UserId", "NoticeId")`,
    `CREATE INDEX IF NOT EXISTS "IX_discount_rules_SchoolId" ON discount_rules("SchoolId")`,
    `CREATE INDEX IF NOT EXISTS "IX_students_SchoolId_Status" ON students("SchoolId", "Status")`,
    `CREATE INDEX IF NOT EXISTS "IX_students_SchoolId_Class_Section" ON students("SchoolId", "ClassRoomId", "SectionId")`,
    `CREATE INDEX IF NOT EXISTS "IX_attendance_records_SchoolId_Date" ON attendance_records("SchoolId", "AttendanceDate")`,
    `CREATE INDEX IF NOT EXISTS "IX_attendance_records_SchoolId_Class_Date" ON attendance_records("SchoolId", "ClassRoomId", "AttendanceDate")`,
    `CREATE INDEX IF NOT EXISTS "IX_timetable_slots_SchoolId_Teacher" ON timetable_slots("SchoolId", "TeacherEmployeeId")`,
    `CREATE INDEX IF NOT EXISTS "IX_timetable_slots_SchoolId_Class_Section" ON timetable_slots("SchoolId", "ClassRoomId", "SectionId")`,
    `CREATE INDEX IF NOT EXISTS "IX_homeworks_SchoolId_Class_Section_Due" ON homeworks("SchoolId", "ClassRoomId", "SectionId", "DueDate")`,
    `CREATE INDEX IF NOT EXISTS "IX_examinations_SchoolId_Status" ON examinations("SchoolId", "Status")`,
    `CREATE INDEX IF NOT EXISTS "IX_exam_marks_SchoolId_StudentId" ON exam_marks("SchoolId", "StudentId")`,
    `CREATE INDEX IF NOT EXISTS "IX_exam_marks_SchoolId_ReviewStatus" ON exam_marks("SchoolId", "ReviewStatus")`,
    `CREATE INDEX IF NOT EXISTS "IX_student_fee_invoices_SchoolId_StudentId" ON student_fee_invoices("SchoolId", "StudentId")`,
    `CREATE INDEX IF NOT EXISTS "IX_student_fee_invoices_SchoolId_Status_Due" ON student_fee_invoices("SchoolId", "Status", "DueDate")`,
    `CREATE INDEX IF NOT EXISTS "IX_payment_records_SchoolId_PaidAtUtc" ON payment_records("SchoolId", "PaidAtUtc")`,
    `CREATE INDEX IF NOT EXISTS "IX_payment_records_SchoolId_InvoiceId" ON payment_records("SchoolId", "InvoiceId")`,
    `CREATE INDEX IF NOT EXISTS "IX_expense_records_SchoolId_ExpenseDate" ON expense_records("SchoolId", "ExpenseDate")`,
    `CREATE INDEX IF NOT EXISTS "IX_leave_requests_SchoolId_Status_Created" ON leave_requests("SchoolId", "Status", "CreatedAtUtc")`,
    `CREATE INDEX IF NOT EXISTS "IX_leave_requests_SchoolId_Requester" ON leave_requests("SchoolId", "RequesterUserId")`,
    `CREATE INDEX IF NOT EXISTS "IX_platform_audit_logs_SchoolId_Created" ON platform_audit_logs("SchoolId", "CreatedAtUtc")`,
    `CREATE INDEX IF NOT EXISTS "IX_student_parents_ParentId_StudentId" ON student_parents("ParentId", "StudentId")`,
    `CREATE INDEX IF NOT EXISTS "IX_employees_SchoolId_Status" ON employees("SchoolId", "Status")`,
    `CREATE INDEX IF NOT EXISTS "IX_refresh_tokens_ExpiresAtUtc" ON refresh_tokens("ExpiresAtUtc")`,
    `CREATE INDEX IF NOT EXISTS "IX_notices_SchoolId_PublishedAtUtc" ON notices("SchoolId", "PublishedAtUtc")`,
    // --- Student Alumni, Lifecycle, Batches, Academic History & Certificates (non-destructive) ---
    `CREATE TABLE IF NOT EXISTS student_batches (
      "Id" uuid PRIMARY KEY,
      "SchoolId" uuid NOT NULL REFERENCES school_tenants("Id") ON DELETE CASCADE,
      "BatchCode" varchar(32) NOT NULL,
      "Name" text NOT NULL,
      "AdmissionYear" integer NOT NULL,
      "ExpectedGraduationYear" integer NULL,
      "Description" text NULL,
      "Status" varchar(24) NOT NULL DEFAULT 'Active',
      "CreatedByUserId" uuid NULL,
      "CreatedAtUtc" timestamptz NOT NULL DEFAULT now(),
      "UpdatedAtUtc" timestamptz NULL,
      UNIQUE("SchoolId", "BatchCode")
    )`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "RegistrationNo" text NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "AdmissionDate" date NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "AdmissionAcademicSessionId" uuid NULL REFERENCES academic_sessions("Id") ON DELETE SET NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "AdmissionClassName" text NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "BatchId" uuid NULL REFERENCES student_batches("Id") ON DELETE SET NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "AdmissionBatchYear" integer NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "LastClassName" text NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "LastSectionName" text NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "LastAcademicSessionId" uuid NULL REFERENCES academic_sessions("Id") ON DELETE SET NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "LastAcademicYear" text NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "PassedOutYear" integer NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "GraduationYear" integer NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "LeavingDate" date NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "LeavingReason" text NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "TransferToSchool" text NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "TransferCertificateNo" text NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "PreviousSchoolName" text NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "PreviousSchoolAddress" text NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "FinalResultSummary" text NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "CompletionRemarks" text NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "LifecycleUpdatedAtUtc" timestamptz NULL`,
    `ALTER TABLE students ADD COLUMN IF NOT EXISTS "LifecycleUpdatedByUserId" uuid NULL`,
    `CREATE TABLE IF NOT EXISTS student_academic_history (
      "Id" uuid PRIMARY KEY,
      "SchoolId" uuid NOT NULL REFERENCES school_tenants("Id") ON DELETE CASCADE,
      "StudentId" uuid NOT NULL REFERENCES students("Id") ON DELETE CASCADE,
      "AcademicSessionId" uuid NULL REFERENCES academic_sessions("Id") ON DELETE SET NULL,
      "AcademicYear" text NOT NULL,
      "ClassRoomId" uuid NULL REFERENCES class_rooms("Id") ON DELETE SET NULL,
      "ClassName" text NOT NULL,
      "SectionId" uuid NULL REFERENCES sections("Id") ON DELETE SET NULL,
      "SectionName" text NULL,
      "RollNo" text NULL,
      "EnrollmentType" varchar(32) NOT NULL DEFAULT 'Enrolled',
      "TotalMarksObtained" numeric(10,2) NULL,
      "TotalMaxMarks" numeric(10,2) NULL,
      "Percentage" numeric(5,2) NULL,
      "Gpa" numeric(4,2) NULL,
      "Grade" varchar(8) NULL,
      "ResultStatus" varchar(24) NULL,
      "AttendanceRate" numeric(5,2) NULL,
      "TotalAttendanceDays" integer NULL,
      "PresentDays" integer NULL,
      "SubjectsSnapshot" jsonb NULL,
      "PromotionDate" date NULL,
      "PromotedToClass" text NULL,
      "PreviousSchoolName" text NULL,
      "Remarks" text NULL,
      "RecordedByUserId" uuid NULL,
      "IsLocked" boolean NOT NULL DEFAULT false,
      "CreatedAtUtc" timestamptz NOT NULL DEFAULT now(),
      "UpdatedAtUtc" timestamptz NULL
    )`,
    `CREATE TABLE IF NOT EXISTS student_lifecycle_events (
      "Id" uuid PRIMARY KEY,
      "SchoolId" uuid NOT NULL REFERENCES school_tenants("Id") ON DELETE CASCADE,
      "StudentId" uuid NOT NULL REFERENCES students("Id") ON DELETE CASCADE,
      "FromStatus" varchar(40) NOT NULL,
      "ToStatus" varchar(40) NOT NULL,
      "EffectiveDate" date NOT NULL,
      "Reason" text NULL,
      "LastClassName" text NULL,
      "LastSectionName" text NULL,
      "LastAcademicYear" text NULL,
      "PassedOutYear" integer NULL,
      "GraduationYear" integer NULL,
      "FinalResultSummary" text NULL,
      "TransferToSchool" text NULL,
      "TransferAddress" text NULL,
      "TransferCertificateNo" text NULL,
      "PortalAccessDisabled" boolean NOT NULL DEFAULT false,
      "Remarks" text NULL,
      "ChangedByUserId" uuid NULL,
      "ChangedByName" text NULL,
      "CreatedAtUtc" timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS student_certificates (
      "Id" uuid PRIMARY KEY,
      "SchoolId" uuid NOT NULL REFERENCES school_tenants("Id") ON DELETE CASCADE,
      "StudentId" uuid NOT NULL REFERENCES students("Id") ON DELETE CASCADE,
      "DocumentType" varchar(48) NOT NULL,
      "CertificateNo" varchar(64) NOT NULL,
      "AcademicSessionId" uuid NULL REFERENCES academic_sessions("Id") ON DELETE SET NULL,
      "AcademicYear" text NULL,
      "ClassName" text NULL,
      "ExaminationId" uuid NULL REFERENCES examinations("Id") ON DELETE SET NULL,
      "IssueDate" date NOT NULL,
      "IssuedByUserId" uuid NULL,
      "IssuedByName" text NOT NULL,
      "VerificationStatus" varchar(24) NOT NULL DEFAULT 'Valid',
      "ReissuedFromId" uuid NULL REFERENCES student_certificates("Id") ON DELETE SET NULL,
      "ReissueReason" text NULL,
      "Remarks" text NULL,
      "PayloadSnapshot" jsonb NOT NULL,
      "CreatedAtUtc" timestamptz NOT NULL DEFAULT now(),
      "UpdatedAtUtc" timestamptz NULL,
      UNIQUE("SchoolId", "CertificateNo")
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "UX_students_SchoolId_RegistrationNo" ON students("SchoolId", "RegistrationNo") WHERE "RegistrationNo" IS NOT NULL AND "RegistrationNo" <> ''`,
    `CREATE INDEX IF NOT EXISTS "IX_student_batches_SchoolId_AdmissionYear" ON student_batches("SchoolId", "AdmissionYear")`,
    `CREATE INDEX IF NOT EXISTS "IX_students_SchoolId_BatchId" ON students("SchoolId", "BatchId")`,
    `CREATE INDEX IF NOT EXISTS "IX_students_SchoolId_AdmissionBatchYear" ON students("SchoolId", "AdmissionBatchYear")`,
    `CREATE INDEX IF NOT EXISTS "IX_students_SchoolId_PassedOutYear" ON students("SchoolId", "PassedOutYear")`,
    `CREATE INDEX IF NOT EXISTS "IX_students_SchoolId_GraduationYear" ON students("SchoolId", "GraduationYear")`,
    `CREATE INDEX IF NOT EXISTS "IX_students_SchoolId_LeavingDate" ON students("SchoolId", "LeavingDate")`,
    `CREATE INDEX IF NOT EXISTS "IX_student_academic_history_SchoolId_Student" ON student_academic_history("SchoolId", "StudentId", "AcademicYear")`,
    `CREATE INDEX IF NOT EXISTS "IX_student_academic_history_SchoolId_Class_Year" ON student_academic_history("SchoolId", "AcademicYear", "ClassName")`,
    `CREATE INDEX IF NOT EXISTS "IX_student_lifecycle_events_SchoolId_Student" ON student_lifecycle_events("SchoolId", "StudentId", "CreatedAtUtc")`,
    `CREATE INDEX IF NOT EXISTS "IX_student_certificates_SchoolId_Student" ON student_certificates("SchoolId", "StudentId", "CreatedAtUtc")`,
    `CREATE INDEX IF NOT EXISTS "IX_student_certificates_SchoolId_DocType" ON student_certificates("SchoolId", "DocumentType", "IssueDate")`,
    // --- Yearly Student Promotion & Academic Enrollment Management (non-destructive) ---
    `CREATE TABLE IF NOT EXISTS student_enrollments (
      "Id" uuid PRIMARY KEY,
      "SchoolId" uuid NOT NULL REFERENCES school_tenants("Id") ON DELETE CASCADE,
      "StudentId" uuid NOT NULL REFERENCES students("Id") ON DELETE CASCADE,
      "AcademicSessionId" uuid NOT NULL REFERENCES academic_sessions("Id") ON DELETE RESTRICT,
      "ClassRoomId" uuid NOT NULL REFERENCES class_rooms("Id") ON DELETE RESTRICT,
      "SectionId" uuid NOT NULL REFERENCES sections("Id") ON DELETE RESTRICT,
      "RollNo" text NOT NULL DEFAULT '',
      "EnrollmentStatus" varchar(32) NOT NULL DEFAULT 'Active',
      "PromotionStatus" varchar(32) NOT NULL DEFAULT 'Enrolled',
      "EnrollmentDate" date NOT NULL,
      "PreviousEnrollmentId" uuid NULL REFERENCES student_enrollments("Id") ON DELETE SET NULL,
      "PreviousClassRoomId" uuid NULL REFERENCES class_rooms("Id") ON DELETE SET NULL,
      "PreviousClassName" text NULL,
      "PreviousSectionId" uuid NULL REFERENCES sections("Id") ON DELETE SET NULL,
      "PreviousSectionName" text NULL,
      "IsCurrent" boolean NOT NULL DEFAULT true,
      "IsLocked" boolean NOT NULL DEFAULT false,
      "DecisionRemarks" text NULL,
      "DecidedByUserId" uuid NULL,
      "DecidedAtUtc" timestamptz NULL,
      "IdempotencyKey" varchar(96) NULL,
      "CreatedAtUtc" timestamptz NOT NULL DEFAULT now(),
      "UpdatedAtUtc" timestamptz NULL,
      UNIQUE("SchoolId", "StudentId", "AcademicSessionId")
    )`,
    `CREATE TABLE IF NOT EXISTS promotion_operations (
      "Id" uuid PRIMARY KEY,
      "SchoolId" uuid NOT NULL REFERENCES school_tenants("Id") ON DELETE CASCADE,
      "StudentId" uuid NOT NULL REFERENCES students("Id") ON DELETE CASCADE,
      "FromSessionId" uuid NULL REFERENCES academic_sessions("Id") ON DELETE SET NULL,
      "ToSessionId" uuid NULL REFERENCES academic_sessions("Id") ON DELETE SET NULL,
      "FromEnrollmentId" uuid NULL REFERENCES student_enrollments("Id") ON DELETE SET NULL,
      "ToEnrollmentId" uuid NULL REFERENCES student_enrollments("Id") ON DELETE SET NULL,
      "ActionType" varchar(32) NOT NULL,
      "Reason" text NULL,
      "IdempotencyKey" varchar(96) NULL,
      "BeforeSnapshot" jsonb NULL,
      "AfterSnapshot" jsonb NULL,
      "ActorUserId" uuid NULL,
      "ActorName" text NOT NULL,
      "CreatedAtUtc" timestamptz NOT NULL DEFAULT now()
    )`,
    `ALTER TABLE attendance_records ADD COLUMN IF NOT EXISTS "AcademicSessionId" uuid NULL REFERENCES academic_sessions("Id") ON DELETE SET NULL`,
    `ALTER TABLE attendance_records ADD COLUMN IF NOT EXISTS "EnrollmentId" uuid NULL REFERENCES student_enrollments("Id") ON DELETE SET NULL`,
    `ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "AcademicSessionId" uuid NULL REFERENCES academic_sessions("Id") ON DELETE SET NULL`,
    `ALTER TABLE exam_marks ADD COLUMN IF NOT EXISTS "EnrollmentId" uuid NULL REFERENCES student_enrollments("Id") ON DELETE SET NULL`,
    `ALTER TABLE student_fee_invoices ADD COLUMN IF NOT EXISTS "AcademicSessionId" uuid NULL REFERENCES academic_sessions("Id") ON DELETE SET NULL`,
    `ALTER TABLE student_fee_invoices ADD COLUMN IF NOT EXISTS "EnrollmentId" uuid NULL REFERENCES student_enrollments("Id") ON DELETE SET NULL`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "UX_student_enrollments_SchoolId_IdempotencyKey" ON student_enrollments("SchoolId", "IdempotencyKey") WHERE "IdempotencyKey" IS NOT NULL`,
    `CREATE INDEX IF NOT EXISTS "IX_student_enrollments_School_Session_Class_Sec" ON student_enrollments("SchoolId", "AcademicSessionId", "ClassRoomId", "SectionId")`,
    `CREATE INDEX IF NOT EXISTS "IX_student_enrollments_School_Student_Created" ON student_enrollments("SchoolId", "StudentId", "CreatedAtUtc")`,
    `CREATE INDEX IF NOT EXISTS "IX_student_enrollments_School_PromotionStatus" ON student_enrollments("SchoolId", "PromotionStatus")`,
    `CREATE INDEX IF NOT EXISTS "IX_promotion_operations_School_Created" ON promotion_operations("SchoolId", "CreatedAtUtc")`,
    `CREATE INDEX IF NOT EXISTS "IX_promotion_operations_School_Student" ON promotion_operations("SchoolId", "StudentId", "CreatedAtUtc")`,
    `CREATE INDEX IF NOT EXISTS "IX_promotion_operations_School_Sessions" ON promotion_operations("SchoolId", "FromSessionId", "ToSessionId")`,
    `CREATE INDEX IF NOT EXISTS "IX_attendance_records_School_Session" ON attendance_records("SchoolId", "AcademicSessionId")`,
    `CREATE INDEX IF NOT EXISTS "IX_exam_marks_School_Session" ON exam_marks("SchoolId", "AcademicSessionId")`,
    `CREATE INDEX IF NOT EXISTS "IX_student_fee_invoices_School_Session" ON student_fee_invoices("SchoolId", "AcademicSessionId")`,
  ];

  for (const stmt of schemaStatements) {
    await query(stmt);
  }

  // Safe, idempotent backfill: create initial enrollment rows for existing students in their school's active session.
  await query(`
    INSERT INTO student_enrollments (
      "Id", "SchoolId", "StudentId", "AcademicSessionId", "ClassRoomId", "SectionId",
      "RollNo", "EnrollmentStatus", "PromotionStatus", "EnrollmentDate",
      "IsCurrent", "IsLocked", "CreatedAtUtc"
    )
    SELECT
      gen_random_uuid(),
      s."SchoolId",
      s."Id",
      sess."Id",
      s."ClassRoomId",
      s."SectionId",
      COALESCE(s."RollNo", ''),
      CASE
        WHEN s."Status" = 'Active' THEN 'Active'
        WHEN s."Status" IN ('Graduated', 'Passed Out', 'Completed Academic Level') THEN 'Graduated'
        WHEN s."Status" = 'Transferred' THEN 'Transferred'
        WHEN s."Status" IN ('Dropped Out', 'Discontinued') THEN 'Discontinued'
        ELSE 'Completed'
      END,
      CASE
        WHEN s."Status" = 'Active' THEN 'Enrolled'
        WHEN s."Status" IN ('Graduated', 'Passed Out', 'Completed Academic Level') THEN 'Graduated'
        WHEN s."Status" = 'Transferred' THEN 'Transferred'
        WHEN s."Status" IN ('Dropped Out', 'Discontinued') THEN 'Discontinued'
        ELSE 'Enrolled'
      END,
      COALESCE(s."AdmissionDate", s."CreatedAtUtc"::date),
      (s."Status" = 'Active'),
      (s."Status" <> 'Active'),
      COALESCE(s."CreatedAtUtc", now())
    FROM students s
    JOIN academic_sessions sess
      ON sess."SchoolId" = s."SchoolId" AND sess."IsCurrent" = true
    ON CONFLICT ("SchoolId", "StudentId", "AcademicSessionId") DO NOTHING
  `).catch((err) => {
    // Fallback if pgcrypto gen_random_uuid() is unavailable in an older Postgres instance
    console.warn('[Bootstrap] Enrollment backfill via SQL skipped:', err instanceof Error ? err.message : err);
  });

  // Safely associate existing exam marks missing AcademicSessionId with their parent examination's session.
  await query(`
    UPDATE exam_marks m
       SET "AcademicSessionId" = ex."AcademicSessionId"
      FROM exam_subjects es
      JOIN examinations ex ON ex."Id" = es."ExaminationId"
     WHERE m."ExamSubjectId" = es."Id"
       AND m."AcademicSessionId" IS NULL
       AND ex."AcademicSessionId" IS NOT NULL
  `).catch(() => undefined);

  const now = new Date();

  const existingSettings = await queryOne<{ Id: string }>(
    'SELECT "Id" FROM platform_settings LIMIT 1',
  );
  if (!existingSettings) {
    await query(
      `INSERT INTO platform_settings (
        "Id", "PlatformName", "SupportEmail", "DefaultPortalTitle",
        "MinPasswordLength", "RequirePasswordChangeOnFirstLogin", "MaintenanceMode", "CreatedAtUtc"
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        crypto.randomUUID(),
        'School Management Platform',
        'support@schoolplatform.local',
        'School Portal',
        8,
        true,
        false,
        now,
      ],
    );
  }

  const planCountRow = await queryOne<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM subscription_plans',
  );
  if (Number(planCountRow?.count || 0) === 0) {
    const defaultPlans = [
      { code: 'STARTER', name: 'Starter', price: 3500, students: 300, staff: 35 },
      { code: 'STANDARD', name: 'Standard', price: 7500, students: 1200, staff: 120 },
      { code: 'ENTERPRISE', name: 'Enterprise', price: 15000, students: 5000, staff: 500 },
    ];
    for (const p of defaultPlans) {
      await query(
        `INSERT INTO subscription_plans (
          "Id", "Code", "Name", "MonthlyPrice", "CurrencyCode", "MaxStudents", "MaxStaff", "IsActive", "CreatedAtUtc"
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT ("Code") DO NOTHING`,
        [crypto.randomUUID(), p.code, p.name, p.price, 'NPR', p.students, p.staff, true, now],
      );
    }
  }

  const existingSuperAdmin = await queryOne<{ Id: string }>(
    'SELECT "Id" FROM app_users WHERE "Role" = $1 LIMIT 1',
    ['SuperAdmin'],
  );
  if (!existingSuperAdmin && SEED_SUPERADMIN.password) {
    const passwordHash = await bcrypt.hash(SEED_SUPERADMIN.password, 11);
    await query(
      `INSERT INTO app_users (
        "Id", "SchoolId", "Username", "NormalizedUsername", "Email", "FullName",
        "PasswordHash", "Role", "IsActive", "MustChangePassword", "CreatedAtUtc"
      ) VALUES ($1, NULL, $2, $3, $4, $5, $6, 'SuperAdmin', true, false, $7)`,
      [
        crypto.randomUUID(),
        SEED_SUPERADMIN.username,
        SEED_SUPERADMIN.username.toUpperCase(),
        SEED_SUPERADMIN.email,
        SEED_SUPERADMIN.fullName,
        passwordHash,
        now,
      ],
    );
  }
}
