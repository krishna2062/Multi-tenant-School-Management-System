import crypto from 'node:crypto';
import { Router } from 'express';
import type { PoolClient } from 'pg';
import { query, queryOne, withTransaction } from '../db.ts';
import {
  assertUuid,
  asyncHandler,
  type AuthenticatedRequest,
  HttpError,
  invalidateUserAuthCache,
  requireAuth,
  requireRoles,
  requireSchoolId,
  revokeAllUserRefreshTokens,
  writeAuditLog,
} from '../security.ts';

export const STUDENT_LIFECYCLE_STATUSES = [
  'Active',
  'Graduated',
  'Passed Out',
  'Transferred',
  'Dropped Out',
  'Discontinued',
  'Completed Academic Level',
  'Archived',
] as const;

export const FORMER_STUDENT_STATUSES = [
  'Graduated',
  'Passed Out',
  'Transferred',
  'Dropped Out',
  'Discontinued',
  'Completed Academic Level',
  'Archived',
] as const;

export const CERTIFICATE_DOCUMENT_TYPES = [
  'AcademicTranscript',
  'ClassMarksheet',
  'CharacterCertificate',
  'TransferCertificate',
  'ProvisionalCertificate',
  'GraduationCertificate',
] as const;

type DocumentType = (typeof CERTIFICATE_DOCUMENT_TYPES)[number];

const DOC_TYPE_PREFIX: Record<DocumentType, string> = {
  AcademicTranscript: 'TRN',
  ClassMarksheet: 'MKS',
  CharacterCertificate: 'CHR',
  TransferCertificate: 'TC',
  ProvisionalCertificate: 'PRV',
  GraduationCertificate: 'GRD',
};

function toDateStr(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function toOptionalInt(val: unknown, min = 1900, max = 2200): number | null {
  if (val === undefined || val === null || String(val).trim() === '') return null;
  const num = Number(val);
  if (!Number.isInteger(num) || num < min || num > max) return null;
  return num;
}

function toOptionalText(val: unknown, maxLen = 400): string | null {
  if (val === undefined || val === null) return null;
  const trimmed = String(val).trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function computeGradeAndGpa(percentage: number): { grade: string; gpa: number } {
  if (percentage >= 90) return { grade: 'A+', gpa: 4.0 };
  if (percentage >= 80) return { grade: 'A', gpa: 3.6 };
  if (percentage >= 70) return { grade: 'B+', gpa: 3.2 };
  if (percentage >= 60) return { grade: 'B', gpa: 2.8 };
  if (percentage >= 50) return { grade: 'C+', gpa: 2.4 };
  if (percentage >= 40) return { grade: 'C', gpa: 2.0 };
  return { grade: 'F', gpa: 0.0 };
}

function isValidIsoDate(value: string | null | undefined): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

function buildGeneratedCertificateNo(docType: DocumentType, issueDate: string): string {
  const year = issueDate.slice(0, 4);
  const rand = crypto.randomInt(100000, 999999);
  return `${DOC_TYPE_PREFIX[docType]}-${year}-${rand}`;
}

async function resolveTeacherClassIds(schoolId: string, userId: string): Promise<string[]> {
  const emp = await queryOne<{ Id: string }>(
    'SELECT "Id" FROM employees WHERE "SchoolId" = $1 AND "UserId" = $2 LIMIT 1',
    [schoolId, userId],
  );
  if (!emp) return [];
  const rows = await query<{ cid: string }>(
    `SELECT DISTINCT cid FROM (
       SELECT "Id" AS cid FROM class_rooms WHERE "SchoolId" = $1 AND "ClassTeacherEmployeeId" = $2
       UNION
       SELECT "ClassRoomId" AS cid FROM timetable_slots WHERE "SchoolId" = $1 AND "TeacherEmployeeId" = $2
     ) t`,
    [schoolId, emp.Id],
  );
  return rows.map((r) => r.cid);
}

async function fetchPublishedExamResultsForStudent(
  schoolId: string,
  studentId: string,
  examinationId?: string | null,
  client?: PoolClient,
) {
  const params: unknown[] = [schoolId, studentId];
  let examFilter = '';
  if (examinationId) {
    params.push(examinationId);
    examFilter = `AND ex."Id" = $${params.length}`;
  }

  const rows = await query<{
    ExaminationId: string;
    ExaminationName: string;
    ExamType: string;
    StartDate: Date | string;
    EndDate: Date | string;
    AcademicSessionName: string | null;
    ClassName: string;
    SubjectId: string;
    SubjectCode: string;
    SubjectName: string;
    MaxMarks: string;
    PassMarks: string;
    MarksObtained: string;
    IsAbsent: boolean;
    Remarks: string | null;
    PublishedAtUtc: Date | string | null;
  }>(
    `SELECT ex."Id" AS "ExaminationId",
            ex."Name" AS "ExaminationName",
            ex."ExamType",
            ex."StartDate",
            ex."EndDate",
            sess."Name" AS "AcademicSessionName",
            ec."Name" AS "ClassName",
            sub."Id" AS "SubjectId",
            sub."Code" AS "SubjectCode",
            sub."Name" AS "SubjectName",
            COALESCE(es."MaxMarks", cs."FullMarks", sub."FullMarks", 100)::text AS "MaxMarks",
            COALESCE(es."PassMarks", cs."PassMarks", sub."PassMarks", 40)::text AS "PassMarks",
            m."MarksObtained"::text AS "MarksObtained",
            m."IsAbsent",
            m."Remarks",
            m."PublishedAtUtc"
       FROM exam_marks m
       JOIN exam_subjects es ON es."Id" = m."ExamSubjectId"
       JOIN examinations ex ON ex."Id" = es."ExaminationId"
       JOIN subjects sub ON sub."Id" = es."SubjectId"
       JOIN class_rooms ec ON ec."Id" = es."ClassRoomId"
       LEFT JOIN academic_sessions sess ON sess."Id" = ex."AcademicSessionId"
       LEFT JOIN class_subjects cs
         ON cs."SchoolId" = $1 AND cs."ClassRoomId" = es."ClassRoomId" AND cs."SubjectId" = es."SubjectId"
      WHERE m."SchoolId" = $1
        AND m."StudentId" = $2
        AND COALESCE(m."IsPublished", false) = true
        ${examFilter}
      ORDER BY ex."StartDate" DESC, sub."Code" ASC, sub."Name" ASC`,
    params,
    client,
  );

  const grouped = new Map<
    string,
    {
      examinationId: string;
      examinationName: string;
      examType: string;
      examDate: string;
      academicYear: string | null;
      className: string;
      publishedAt: string | null;
      totalMarks: number;
      maxTotalMarks: number;
      anyFailed: boolean;
      subjects: Array<{
        subjectId: string;
        subjectCode: string;
        subjectName: string;
        maxMarks: number;
        passMarks: number;
        marksObtained: number;
        isAbsent: boolean;
        grade: string;
        gpa: number;
        status: 'Pass' | 'Fail' | 'Absent';
        remarks: string | null;
      }>;
    }
  >();

  for (const r of rows) {
    let exam = grouped.get(r.ExaminationId);
    if (!exam) {
      exam = {
        examinationId: r.ExaminationId,
        examinationName: r.ExaminationName,
        examType: r.ExamType,
        examDate: toDateStr(r.StartDate) || '',
        academicYear: r.AcademicSessionName ?? null,
        className: r.ClassName,
        publishedAt: r.PublishedAtUtc ? new Date(r.PublishedAtUtc).toISOString() : null,
        totalMarks: 0,
        maxTotalMarks: 0,
        anyFailed: false,
        subjects: [],
      };
      grouped.set(r.ExaminationId, exam);
    }

    const maxMarks = Number(r.MaxMarks) || 100;
    const passMarks = Number(r.PassMarks) || 40;
    const obtained = r.IsAbsent ? 0 : Number(r.MarksObtained) || 0;
    const pct = maxMarks > 0 ? (obtained * 100) / maxMarks : 0;
    const failed = r.IsAbsent || obtained < passMarks;
    const gradeInfo = r.IsAbsent
      ? { grade: 'AB', gpa: 0 }
      : failed
        ? { grade: 'F', gpa: 0 }
        : computeGradeAndGpa(pct);

    exam.totalMarks += obtained;
    exam.maxTotalMarks += maxMarks;
    if (failed) exam.anyFailed = true;
    exam.subjects.push({
      subjectId: r.SubjectId,
      subjectCode: r.SubjectCode,
      subjectName: r.SubjectName,
      maxMarks,
      passMarks,
      marksObtained: obtained,
      isAbsent: Boolean(r.IsAbsent),
      grade: gradeInfo.grade,
      gpa: gradeInfo.gpa,
      status: r.IsAbsent ? 'Absent' : failed ? 'Fail' : 'Pass',
      remarks: r.Remarks ?? null,
    });
  }

  return Array.from(grouped.values()).map((exam) => {
    const percentage =
      exam.maxTotalMarks > 0
        ? Math.round((exam.totalMarks * 10000) / exam.maxTotalMarks) / 100
        : 0;
    const { grade, gpa } = exam.anyFailed
      ? { grade: 'F', gpa: 0 }
      : computeGradeAndGpa(percentage);
    return {
      ...exam,
      totalMarks: Math.round(exam.totalMarks * 100) / 100,
      maxTotalMarks: Math.round(exam.maxTotalMarks * 100) / 100,
      percentage,
      grade,
      gpa,
      passStatus: (exam.anyFailed ? 'Fail' : 'Pass') as 'Pass' | 'Fail',
    };
  });
}

async function createHistorySnapshotTx(
  client: PoolClient,
  params: {
    schoolId: string;
    studentId: string;
    academicSessionId?: string | null;
    academicYear: string;
    classRoomId?: string | null;
    className: string;
    sectionId?: string | null;
    sectionName?: string | null;
    rollNo?: string | null;
    enrollmentType: string;
    promotionDate?: string | null;
    promotedToClass?: string | null;
    previousSchoolName?: string | null;
    remarks?: string | null;
    isLocked: boolean;
    recordedByUserId: string;
  },
) {
  // Real published exam result summary (if any)
  const results = await fetchPublishedExamResultsForStudent(
    params.schoolId,
    params.studentId,
    null,
    client,
  );
  const matchingExam =
    results.find(
      (r) =>
        r.className.toLowerCase() === params.className.toLowerCase() &&
        (!r.academicYear || r.academicYear === params.academicYear),
    ) ||
    results.find((r) => r.className.toLowerCase() === params.className.toLowerCase()) ||
    results[0] ||
    null;

  // Real attendance counts
  const att = await queryOne<{ Total: string; Present: string }>(
    `SELECT COUNT(*)::text AS "Total",
            COUNT(*) FILTER (WHERE "Status" IN ('Present', 'Late'))::text AS "Present"
       FROM attendance_records
      WHERE "SchoolId" = $1 AND "StudentId" = $2`,
    [params.schoolId, params.studentId],
    client,
  );
  const totalDays = Number(att?.Total ?? 0);
  const presentDays = Number(att?.Present ?? 0);
  const attendanceRate =
    totalDays > 0 ? Math.round((presentDays * 1000) / totalDays) / 10 : null;

  // Real assigned subjects snapshot
  let subjectsSnapshot: Array<{ code: string; name: string }> = [];
  if (params.classRoomId) {
    const subs = await query<{ Code: string; Name: string }>(
      `SELECT sub."Code", sub."Name"
         FROM class_subjects cs
         JOIN subjects sub ON sub."Id" = cs."SubjectId"
        WHERE cs."SchoolId" = $1 AND cs."ClassRoomId" = $2
        ORDER BY sub."Code" ASC, sub."Name" ASC`,
      [params.schoolId, params.classRoomId],
      client,
    );
    subjectsSnapshot = subs.map((s) => ({ code: s.Code, name: s.Name }));
  }

  const historyId = crypto.randomUUID();
  await query(
    `INSERT INTO student_academic_history (
      "Id", "SchoolId", "StudentId", "AcademicSessionId", "AcademicYear",
      "ClassRoomId", "ClassName", "SectionId", "SectionName", "RollNo",
      "EnrollmentType", "TotalMarksObtained", "TotalMaxMarks", "Percentage",
      "Gpa", "Grade", "ResultStatus", "AttendanceRate", "TotalAttendanceDays",
      "PresentDays", "SubjectsSnapshot", "PromotionDate", "PromotedToClass",
      "PreviousSchoolName", "Remarks", "RecordedByUserId", "IsLocked", "CreatedAtUtc"
    ) VALUES (
      $1,$2,$3,$4,$5,
      $6,$7,$8,$9,$10,
      $11,$12,$13,$14,
      $15,$16,$17,$18,$19,
      $20,$21::jsonb,$22::date,$23,
      $24,$25,$26,$27,$28
    )`,
    [
      historyId,
      params.schoolId,
      params.studentId,
      params.academicSessionId ?? null,
      params.academicYear,
      params.classRoomId ?? null,
      params.className,
      params.sectionId ?? null,
      params.sectionName ?? null,
      params.rollNo ?? null,
      params.enrollmentType,
      matchingExam ? matchingExam.totalMarks : null,
      matchingExam ? matchingExam.maxTotalMarks : null,
      matchingExam ? matchingExam.percentage : null,
      matchingExam ? matchingExam.gpa : null,
      matchingExam ? matchingExam.grade : null,
      matchingExam ? matchingExam.passStatus : null,
      attendanceRate,
      totalDays > 0 ? totalDays : null,
      totalDays > 0 ? presentDays : null,
      subjectsSnapshot.length > 0 ? JSON.stringify(subjectsSnapshot) : null,
      params.promotionDate ?? null,
      params.promotedToClass ?? null,
      params.previousSchoolName ?? null,
      params.remarks ?? null,
      params.recordedByUserId,
      params.isLocked,
      new Date(),
    ],
    client,
  );
  return historyId;
}

function buildFormerStudentFilter(
  schoolId: string,
  q: Record<string, unknown>,
  options: { includeActiveByDefault?: boolean } = {},
) {
  const conditions: string[] = [`s."SchoolId" = $1`];
  const params: unknown[] = [schoolId];

  const search = String(q.search ?? '').trim();
  if (search) {
    params.push(`%${search}%`);
    const p = `$${params.length}`;
    conditions.push(
      `(s."FirstName" ILIKE ${p} OR s."LastName" ILIKE ${p} OR (s."FirstName" || ' ' || s."LastName") ILIKE ${p} OR s."AdmissionNo" ILIKE ${p} OR COALESCE(s."RegistrationNo", '') ILIKE ${p} OR s."RollNo" ILIKE ${p} OR s."GuardianName" ILIKE ${p})`,
    );
  }

  const rawStatus = String(q.status ?? '').trim();
  if (rawStatus && rawStatus !== 'all') {
    const requested = rawStatus
      .split(',')
      .map((v) => v.trim())
      .filter((v) => (STUDENT_LIFECYCLE_STATUSES as readonly string[]).includes(v));
    if (requested.length === 1) {
      params.push(requested[0]);
      conditions.push(`s."Status" = $${params.length}`);
    } else if (requested.length > 1) {
      params.push(requested);
      conditions.push(`s."Status" = ANY($${params.length}::text[])`);
    }
  } else if (!options.includeActiveByDefault && String(q.includeActive ?? '') !== 'true') {
    params.push([...FORMER_STUDENT_STATUSES]);
    conditions.push(`s."Status" = ANY($${params.length}::text[])`);
  }

  const batchId = String(q.batchId ?? '').trim();
  if (batchId) {
    assertUuid(batchId, 'batchId');
    params.push(batchId);
    conditions.push(`s."BatchId" = $${params.length}`);
  }

  const batchYear = toOptionalInt(q.batchYear ?? q.admissionYear);
  if (batchYear !== null) {
    params.push(batchYear);
    const p = `$${params.length}`;
    conditions.push(
      `(s."AdmissionBatchYear" = ${p} OR b."AdmissionYear" = ${p} OR EXTRACT(YEAR FROM COALESCE(s."AdmissionDate", s."CreatedAtUtc"::date))::int = ${p})`,
    );
  }

  const academicYear = String(q.academicYear ?? '').trim();
  if (academicYear) {
    params.push(academicYear);
    const p = `$${params.length}`;
    conditions.push(
      `(s."LastAcademicYear" = ${p} OR EXISTS (SELECT 1 FROM student_academic_history h WHERE h."SchoolId" = $1 AND h."StudentId" = s."Id" AND h."AcademicYear" = ${p}))`,
    );
  }

  const className = String(q.className ?? '').trim();
  if (className) {
    params.push(className);
    const p = `$${params.length}`;
    conditions.push(`(COALESCE(NULLIF(s."LastClassName", ''), c."Name") = ${p})`);
  }

  const sectionName = String(q.sectionName ?? '').trim();
  if (sectionName) {
    params.push(sectionName);
    const p = `$${params.length}`;
    conditions.push(`(COALESCE(NULLIF(s."LastSectionName", ''), sec."Name") = ${p})`);
  }

  const passedOutYear = toOptionalInt(q.passedOutYear);
  if (passedOutYear !== null) {
    params.push(passedOutYear);
    conditions.push(`s."PassedOutYear" = $${params.length}`);
  }

  const graduationYear = toOptionalInt(q.graduationYear);
  if (graduationYear !== null) {
    params.push(graduationYear);
    conditions.push(`s."GraduationYear" = $${params.length}`);
  }

  return { whereClause: `WHERE ${conditions.join(' AND ')}`, params };
}

function resolveSortOrder(sortByRaw: unknown, sortDirRaw: unknown): string {
  const dir = String(sortDirRaw ?? 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  switch (String(sortByRaw ?? '')) {
    case 'name':
      return `s."FirstName" ${dir}, s."LastName" ${dir}`;
    case 'admissionNo':
      return `s."AdmissionNo" ${dir}`;
    case 'admissionYear':
      return `COALESCE(s."AdmissionBatchYear", b."AdmissionYear", EXTRACT(YEAR FROM COALESCE(s."AdmissionDate", s."CreatedAtUtc"::date))::int) ${dir} NULLS LAST`;
    case 'lastClass':
      return `COALESCE(NULLIF(s."LastClassName", ''), c."Name") ${dir}`;
    case 'passedOutYear':
      return `s."PassedOutYear" ${dir} NULLS LAST`;
    case 'leavingDate':
      return `s."LeavingDate" ${dir} NULLS LAST`;
    case 'status':
      return `s."Status" ${dir}`;
    default:
      return `COALESCE(s."LeavingDate", s."LifecycleUpdatedAtUtc"::date, s."CreatedAtUtc"::date) ${dir}, s."CreatedAtUtc" DESC`;
  }
}

export const alumniRouter = Router();
alumniRouter.use(requireAuth);

// 1. Dashboard & Reports Statistics (Admin only)
alumniRouter.get(
  '/stats',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const batchYear = toOptionalInt(req.query.batchYear);
    const academicYear = String(req.query.academicYear ?? '').trim() || null;

    const filterParams: unknown[] = [schoolId];
    const stuFilter: string[] = [`s."SchoolId" = $1`];
    if (batchYear !== null) {
      filterParams.push(batchYear);
      const p = `$${filterParams.length}`;
      stuFilter.push(
        `(s."AdmissionBatchYear" = ${p} OR b."AdmissionYear" = ${p} OR EXTRACT(YEAR FROM COALESCE(s."AdmissionDate", s."CreatedAtUtc"::date))::int = ${p})`,
      );
    }
    if (academicYear) {
      filterParams.push(academicYear);
      const p = `$${filterParams.length}`;
      stuFilter.push(
        `(s."LastAcademicYear" = ${p} OR EXISTS (SELECT 1 FROM student_academic_history h WHERE h."SchoolId" = $1 AND h."StudentId" = s."Id" AND h."AcademicYear" = ${p}))`,
      );
    }
    const stuWhere = stuFilter.join(' AND ');

    const [statusCounts, batchCounts, passedOutCounts, classCompletion, certStats, filterOptions] =
      await Promise.all([
        queryOne<{
          totalStudents: string;
          active: string;
          graduated: string;
          passedOut: string;
          transferred: string;
          droppedOut: string;
          discontinued: string;
          completedLevel: string;
          archived: string;
          formerTotal: string;
        }>(
          `SELECT COUNT(*)::text AS "totalStudents",
                  COUNT(*) FILTER (WHERE s."Status" = 'Active')::text AS "active",
                  COUNT(*) FILTER (WHERE s."Status" = 'Graduated')::text AS "graduated",
                  COUNT(*) FILTER (WHERE s."Status" = 'Passed Out')::text AS "passedOut",
                  COUNT(*) FILTER (WHERE s."Status" = 'Transferred')::text AS "transferred",
                  COUNT(*) FILTER (WHERE s."Status" = 'Dropped Out')::text AS "droppedOut",
                  COUNT(*) FILTER (WHERE s."Status" = 'Discontinued')::text AS "discontinued",
                  COUNT(*) FILTER (WHERE s."Status" = 'Completed Academic Level')::text AS "completedLevel",
                  COUNT(*) FILTER (WHERE s."Status" = 'Archived')::text AS "archived",
                  COUNT(*) FILTER (WHERE s."Status" <> 'Active')::text AS "formerTotal"
             FROM students s
             LEFT JOIN student_batches b ON b."Id" = s."BatchId"
            WHERE ${stuWhere}`,
          filterParams,
        ),
        query<{
          batchYear: string;
          batchName: string | null;
          total: string;
          active: string;
          graduated: string;
          transferred: string;
          discontinued: string;
        }>(
          `SELECT COALESCE(s."AdmissionBatchYear", b."AdmissionYear", EXTRACT(YEAR FROM COALESCE(s."AdmissionDate", s."CreatedAtUtc"::date))::int)::text AS "batchYear",
                  MAX(b."Name") AS "batchName",
                  COUNT(*)::text AS "total",
                  COUNT(*) FILTER (WHERE s."Status" = 'Active')::text AS "active",
                  COUNT(*) FILTER (WHERE s."Status" IN ('Graduated', 'Passed Out', 'Completed Academic Level'))::text AS "graduated",
                  COUNT(*) FILTER (WHERE s."Status" = 'Transferred')::text AS "transferred",
                  COUNT(*) FILTER (WHERE s."Status" IN ('Dropped Out', 'Discontinued'))::text AS "discontinued"
             FROM students s
             LEFT JOIN student_batches b ON b."Id" = s."BatchId"
            WHERE ${stuWhere}
            GROUP BY 1
            ORDER BY 1 DESC`,
          filterParams,
        ),
        query<{ year: string; count: string }>(
          `SELECT COALESCE(s."PassedOutYear", s."GraduationYear")::text AS "year",
                  COUNT(*)::text AS "count"
             FROM students s
             LEFT JOIN student_batches b ON b."Id" = s."BatchId"
            WHERE ${stuWhere} AND COALESCE(s."PassedOutYear", s."GraduationYear") IS NOT NULL
            GROUP BY 1
            ORDER BY 1 DESC`,
          filterParams,
        ),
        query<{ className: string; graduated: string; transferred: string; discontinued: string }>(
          `SELECT COALESCE(NULLIF(s."LastClassName", ''), c."Name") AS "className",
                  COUNT(*) FILTER (WHERE s."Status" IN ('Graduated', 'Passed Out', 'Completed Academic Level'))::text AS "graduated",
                  COUNT(*) FILTER (WHERE s."Status" = 'Transferred')::text AS "transferred",
                  COUNT(*) FILTER (WHERE s."Status" IN ('Dropped Out', 'Discontinued'))::text AS "discontinued"
             FROM students s
             JOIN class_rooms c ON c."Id" = s."ClassRoomId"
             LEFT JOIN student_batches b ON b."Id" = s."BatchId"
            WHERE ${stuWhere} AND s."Status" <> 'Active'
            GROUP BY 1
            ORDER BY 1 ASC`,
          filterParams,
        ),
        query<{ documentType: string; validCount: string; supersededCount: string; revokedCount: string }>(
          `SELECT sc."DocumentType" AS "documentType",
                  COUNT(*) FILTER (WHERE sc."VerificationStatus" = 'Valid')::text AS "validCount",
                  COUNT(*) FILTER (WHERE sc."VerificationStatus" = 'Superseded')::text AS "supersededCount",
                  COUNT(*) FILTER (WHERE sc."VerificationStatus" = 'Revoked')::text AS "revokedCount"
             FROM student_certificates sc
            WHERE sc."SchoolId" = $1
              ${academicYear ? 'AND sc."AcademicYear" = $2' : ''}
            GROUP BY sc."DocumentType"
            ORDER BY sc."DocumentType" ASC`,
          academicYear ? [schoolId, academicYear] : [schoolId],
        ),
        queryOne<{
          totalCertificates: string;
          validCertificates: string;
          reissuedCertificates: string;
        }>(
          `SELECT COUNT(*)::text AS "totalCertificates",
                  COUNT(*) FILTER (WHERE "VerificationStatus" = 'Valid')::text AS "validCertificates",
                  COUNT(*) FILTER (WHERE "ReissuedFromId" IS NOT NULL)::text AS "reissuedCertificates"
             FROM student_certificates
            WHERE "SchoolId" = $1
              ${academicYear ? 'AND "AcademicYear" = $2' : ''}`,
          academicYear ? [schoolId, academicYear] : [schoolId],
        ),
      ]);

    res.json({
      counts: {
        totalStudents: Number(statusCounts?.totalStudents ?? 0),
        active: Number(statusCounts?.active ?? 0),
        formerTotal: Number(statusCounts?.formerTotal ?? 0),
        graduated: Number(statusCounts?.graduated ?? 0),
        passedOut: Number(statusCounts?.passedOut ?? 0),
        transferred: Number(statusCounts?.transferred ?? 0),
        droppedOut: Number(statusCounts?.droppedOut ?? 0),
        discontinued: Number(statusCounts?.discontinued ?? 0),
        completedLevel: Number(statusCounts?.completedLevel ?? 0),
        archived: Number(statusCounts?.archived ?? 0),
      },
      certificates: {
        totalIssued: Number(filterOptions?.totalCertificates ?? 0),
        validCount: Number(filterOptions?.validCertificates ?? 0),
        reissuedCount: Number(filterOptions?.reissuedCertificates ?? 0),
        byType: certStats.map((c) => ({
          documentType: c.documentType,
          validCount: Number(c.validCount),
          supersededCount: Number(c.supersededCount),
          revokedCount: Number(c.revokedCount),
          total: Number(c.validCount) + Number(c.supersededCount) + Number(c.revokedCount),
        })),
      },
      byBatch: batchCounts.map((b) => ({
        batchYear: Number(b.batchYear),
        label: b.batchName || `Batch ${b.batchYear}`,
        total: Number(b.total),
        active: Number(b.active),
        graduated: Number(b.graduated),
        transferred: Number(b.transferred),
        discontinued: Number(b.discontinued),
      })),
      passedOutByYear: passedOutCounts.map((y) => ({
        year: Number(y.year),
        count: Number(y.count),
      })),
      classCompletion: classCompletion.map((c) => ({
        className: c.className,
        graduated: Number(c.graduated),
        transferred: Number(c.transferred),
        discontinued: Number(c.discontinued),
      })),
    });
  }),
);

// 2. Advanced Search & Filtering for Alumni / Former Students
alumniRouter.get(
  '/students',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 10));
    const { whereClause, params } = buildFormerStudentFilter(schoolId, req.query);
    const orderBy = resolveSortOrder(req.query.sortBy, req.query.sortDir);

    const countRow = await queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS count
         FROM students s
         JOIN class_rooms c ON c."Id" = s."ClassRoomId"
         JOIN sections sec ON sec."Id" = s."SectionId"
         LEFT JOIN student_batches b ON b."Id" = s."BatchId"
         ${whereClause}`,
      params,
    );
    const totalCount = Number(countRow?.count ?? 0);

    const rows = await query<{
      Id: string;
      UserId: string | null;
      PortalUsername: string | null;
      PortalIsActive: boolean | null;
      AdmissionNo: string;
      RegistrationNo: string | null;
      FirstName: string;
      LastName: string;
      Gender: string;
      DateOfBirth: Date | string;
      CurrentClassName: string;
      CurrentSectionName: string;
      LastClassName: string | null;
      LastSectionName: string | null;
      LastAcademicYear: string | null;
      RollNo: string;
      GuardianName: string;
      GuardianPhone: string;
      PhotoUrl: string | null;
      Status: string;
      BatchId: string | null;
      BatchName: string | null;
      AdmissionBatchYear: number | null;
      AdmissionDate: Date | string | null;
      PassedOutYear: number | null;
      GraduationYear: number | null;
      LeavingDate: Date | string | null;
      LeavingReason: string | null;
      TransferToSchool: string | null;
      TransferCertificateNo: string | null;
      FinalResultSummary: string | null;
      CreatedAtUtc: Date;
    }>(
      `SELECT s."Id", s."UserId", u."Username" AS "PortalUsername", u."IsActive" AS "PortalIsActive",
              s."AdmissionNo", s."RegistrationNo", s."FirstName", s."LastName", s."Gender",
              s."DateOfBirth", c."Name" AS "CurrentClassName", sec."Name" AS "CurrentSectionName",
              s."LastClassName", s."LastSectionName", s."LastAcademicYear", s."RollNo",
              s."GuardianName", s."GuardianPhone",
              COALESCE(NULLIF(s."PhotoUrl", ''), u."PhotoUrl") AS "PhotoUrl",
              s."Status", s."BatchId", b."Name" AS "BatchName",
              COALESCE(s."AdmissionBatchYear", b."AdmissionYear", EXTRACT(YEAR FROM COALESCE(s."AdmissionDate", s."CreatedAtUtc"::date))::int) AS "AdmissionBatchYear",
              s."AdmissionDate", s."PassedOutYear", s."GraduationYear",
              s."LeavingDate", s."LeavingReason", s."TransferToSchool", s."TransferCertificateNo",
              s."FinalResultSummary", s."CreatedAtUtc"
         FROM students s
         JOIN class_rooms c ON c."Id" = s."ClassRoomId"
         JOIN sections sec ON sec."Id" = s."SectionId"
         LEFT JOIN student_batches b ON b."Id" = s."BatchId"
         LEFT JOIN app_users u ON u."Id" = s."UserId"
         ${whereClause}
         ORDER BY ${orderBy}
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, (page - 1) * pageSize],
    );

    res.json({
      items: rows.map((s) => ({
        id: s.Id,
        userId: s.UserId,
        portalUsername: s.PortalUsername,
        hasPortalLogin: Boolean(s.UserId && s.PortalUsername),
        portalIsActive: s.UserId ? Boolean(s.PortalIsActive) : null,
        admissionNo: s.AdmissionNo,
        registrationNo: s.RegistrationNo ?? null,
        firstName: s.FirstName,
        lastName: s.LastName,
        fullName: `${s.FirstName} ${s.LastName}`,
        gender: s.Gender,
        dateOfBirth: toDateStr(s.DateOfBirth) || '',
        className: s.CurrentClassName,
        sectionName: s.CurrentSectionName,
        lastClassName: s.LastClassName || s.CurrentClassName,
        lastSectionName: s.LastSectionName || s.CurrentSectionName,
        lastAcademicYear: s.LastAcademicYear ?? null,
        rollNo: s.RollNo,
        guardianName: s.GuardianName,
        guardianPhone: s.GuardianPhone,
        photoUrl: s.PhotoUrl ?? null,
        status: s.Status,
        batchId: s.BatchId ?? null,
        batchName: s.BatchName ?? (s.AdmissionBatchYear ? `Batch ${s.AdmissionBatchYear}` : null),
        admissionYear: s.AdmissionBatchYear ? Number(s.AdmissionBatchYear) : null,
        admissionDate: toDateStr(s.AdmissionDate) || toDateStr(s.CreatedAtUtc),
        passedOutYear: s.PassedOutYear ?? null,
        graduationYear: s.GraduationYear ?? null,
        leavingDate: toDateStr(s.LeavingDate),
        leavingReason: s.LeavingReason ?? null,
        transferToSchool: s.TransferToSchool ?? null,
        transferCertificateNo: s.TransferCertificateNo ?? null,
        finalResultSummary: s.FinalResultSummary ?? null,
      })),
      totalCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    });
  }),
);

// 3. Export Filtered Alumni Records (CSV-ready JSON capped at 2000 rows)
alumniRouter.get(
  '/students/export',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const { whereClause, params } = buildFormerStudentFilter(schoolId, req.query);
    const orderBy = resolveSortOrder(req.query.sortBy, req.query.sortDir);

    const rows = await query<{
      AdmissionNo: string;
      RegistrationNo: string | null;
      FirstName: string;
      LastName: string;
      Gender: string;
      DateOfBirth: Date | string;
      BatchName: string | null;
      AdmissionBatchYear: number | null;
      AdmissionDate: Date | string | null;
      LastClassName: string | null;
      LastSectionName: string | null;
      CurrentClassName: string;
      CurrentSectionName: string;
      LastAcademicYear: string | null;
      PassedOutYear: number | null;
      GraduationYear: number | null;
      Status: string;
      LeavingDate: Date | string | null;
      LeavingReason: string | null;
      TransferToSchool: string | null;
      GuardianName: string;
      GuardianPhone: string;
      CreatedAtUtc: Date;
    }>(
      `SELECT s."AdmissionNo", s."RegistrationNo", s."FirstName", s."LastName", s."Gender",
              s."DateOfBirth", b."Name" AS "BatchName",
              COALESCE(s."AdmissionBatchYear", b."AdmissionYear", EXTRACT(YEAR FROM COALESCE(s."AdmissionDate", s."CreatedAtUtc"::date))::int) AS "AdmissionBatchYear",
              s."AdmissionDate", s."LastClassName", s."LastSectionName",
              c."Name" AS "CurrentClassName", sec."Name" AS "CurrentSectionName",
              s."LastAcademicYear", s."PassedOutYear", s."GraduationYear", s."Status",
              s."LeavingDate", s."LeavingReason", s."TransferToSchool",
              s."GuardianName", s."GuardianPhone", s."CreatedAtUtc"
         FROM students s
         JOIN class_rooms c ON c."Id" = s."ClassRoomId"
         JOIN sections sec ON sec."Id" = s."SectionId"
         LEFT JOIN student_batches b ON b."Id" = s."BatchId"
         ${whereClause}
         ORDER BY ${orderBy}
         LIMIT 2000`,
      params,
    );

    res.json({
      count: rows.length,
      items: rows.map((s) => ({
        admissionNo: s.AdmissionNo,
        registrationNo: s.RegistrationNo ?? '',
        fullName: `${s.FirstName} ${s.LastName}`,
        gender: s.Gender,
        dateOfBirth: toDateStr(s.DateOfBirth) || '',
        batch: s.BatchName || (s.AdmissionBatchYear ? `Batch ${s.AdmissionBatchYear}` : ''),
        admissionYear: s.AdmissionBatchYear ?? '',
        admissionDate: toDateStr(s.AdmissionDate) || toDateStr(s.CreatedAtUtc) || '',
        lastClass: s.LastClassName || s.CurrentClassName,
        lastSection: s.LastSectionName || s.CurrentSectionName,
        lastAcademicYear: s.LastAcademicYear ?? '',
        passedOutYear: s.PassedOutYear ?? '',
        graduationYear: s.GraduationYear ?? '',
        status: s.Status,
        leavingDate: toDateStr(s.LeavingDate) ?? '',
        leavingReason: s.LeavingReason ?? '',
        transferToSchool: s.TransferToSchool ?? '',
        guardianName: s.GuardianName,
        guardianPhone: s.GuardianPhone,
      })),
    });
  }),
);

// 4. Complete Historical Profile (9 tabs, accessible even when student login is deactivated)
alumniRouter.get(
  '/students/:studentId/record',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const studentId = assertUuid(req.params.studentId, 'studentId');

    const stu = await queryOne<{
      Id: string;
      UserId: string | null;
      PortalUsername: string | null;
      PortalEmail: string | null;
      PortalIsActive: boolean | null;
      PortalLastLoginAtUtc: Date | null;
      AdmissionNo: string;
      RegistrationNo: string | null;
      FirstName: string;
      LastName: string;
      Gender: string;
      DateOfBirth: Date | string;
      ClassName: string;
      SectionName: string;
      RollNo: string;
      GuardianName: string;
      GuardianPhone: string;
      PhotoUrl: string | null;
      Status: string;
      AdmissionDate: Date | string | null;
      AdmissionClassName: string | null;
      AdmissionSessionName: string | null;
      BatchId: string | null;
      BatchName: string | null;
      BatchCode: string | null;
      AdmissionBatchYear: number | null;
      LastClassName: string | null;
      LastSectionName: string | null;
      LastAcademicYear: string | null;
      PassedOutYear: number | null;
      GraduationYear: number | null;
      LeavingDate: Date | string | null;
      LeavingReason: string | null;
      TransferToSchool: string | null;
      TransferCertificateNo: string | null;
      PreviousSchoolName: string | null;
      PreviousSchoolAddress: string | null;
      FinalResultSummary: string | null;
      CompletionRemarks: string | null;
      LifecycleUpdatedAtUtc: Date | null;
      CreatedAtUtc: Date;
    }>(
      `SELECT s."Id", s."UserId", u."Username" AS "PortalUsername", u."Email" AS "PortalEmail",
              u."IsActive" AS "PortalIsActive", u."LastLoginAtUtc" AS "PortalLastLoginAtUtc",
              s."AdmissionNo", s."RegistrationNo", s."FirstName", s."LastName", s."Gender", s."DateOfBirth",
              c."Name" AS "ClassName", sec."Name" AS "SectionName", s."RollNo",
              s."GuardianName", s."GuardianPhone",
              COALESCE(NULLIF(s."PhotoUrl", ''), u."PhotoUrl") AS "PhotoUrl",
              s."Status", s."AdmissionDate", s."AdmissionClassName",
              admsess."Name" AS "AdmissionSessionName",
              s."BatchId", b."Name" AS "BatchName", b."BatchCode",
              COALESCE(s."AdmissionBatchYear", b."AdmissionYear", EXTRACT(YEAR FROM COALESCE(s."AdmissionDate", s."CreatedAtUtc"::date))::int) AS "AdmissionBatchYear",
              s."LastClassName", s."LastSectionName", s."LastAcademicYear",
              s."PassedOutYear", s."GraduationYear", s."LeavingDate", s."LeavingReason",
              s."TransferToSchool", s."TransferCertificateNo",
              s."PreviousSchoolName", s."PreviousSchoolAddress",
              s."FinalResultSummary", s."CompletionRemarks", s."LifecycleUpdatedAtUtc", s."CreatedAtUtc"
         FROM students s
         JOIN class_rooms c ON c."Id" = s."ClassRoomId"
         JOIN sections sec ON sec."Id" = s."SectionId"
         LEFT JOIN app_users u ON u."Id" = s."UserId"
         LEFT JOIN student_batches b ON b."Id" = s."BatchId"
         LEFT JOIN academic_sessions admsess ON admsess."Id" = s."AdmissionAcademicSessionId"
        WHERE s."Id" = $1 AND s."SchoolId" = $2
        LIMIT 1`,
      [studentId, schoolId],
    );

    if (!stu) {
      throw new HttpError(404, 'Student record not found.', 'NOT_FOUND');
    }

    const [
      parents,
      historyRows,
      examResults,
      attTotals,
      attMonthly,
      recentAtt,
      invoices,
      payments,
      certRows,
      lifecycleRows,
      auditRows,
    ] = await Promise.all([
      query<{
        Id: string;
        FullName: string;
        Phone: string;
        Email: string;
        Occupation: string | null;
        Relationship: string;
        IsPrimary: boolean;
        PhotoUrl: string | null;
      }>(
        `SELECT p."Id", p."FullName", p."Phone", p."Email", p."Occupation",
                sp."Relationship", sp."IsPrimary",
                COALESCE(NULLIF(p."PhotoUrl", ''), pu."PhotoUrl") AS "PhotoUrl"
           FROM student_parents sp
           JOIN parents p ON p."Id" = sp."ParentId"
           LEFT JOIN app_users pu ON pu."Id" = p."UserId"
          WHERE sp."StudentId" = $1 AND sp."SchoolId" = $2
          ORDER BY sp."IsPrimary" DESC, p."FullName" ASC`,
        [studentId, schoolId],
      ),
      query<{
        Id: string;
        AcademicSessionId: string | null;
        AcademicYear: string;
        ClassName: string;
        SectionName: string | null;
        RollNo: string | null;
        EnrollmentType: string;
        TotalMarksObtained: string | null;
        TotalMaxMarks: string | null;
        Percentage: string | null;
        Gpa: string | null;
        Grade: string | null;
        ResultStatus: string | null;
        AttendanceRate: string | null;
        TotalAttendanceDays: number | null;
        PresentDays: number | null;
        SubjectsSnapshot: Array<{ code: string; name: string }> | null;
        PromotionDate: Date | string | null;
        PromotedToClass: string | null;
        PreviousSchoolName: string | null;
        Remarks: string | null;
        IsLocked: boolean;
        CreatedAtUtc: Date;
      }>(
        `SELECT * FROM student_academic_history
          WHERE "SchoolId" = $1 AND "StudentId" = $2
          ORDER BY "AcademicYear" DESC, "CreatedAtUtc" DESC`,
        [schoolId, studentId],
      ),
      fetchPublishedExamResultsForStudent(schoolId, studentId),
      queryOne<{
        Total: string;
        Present: string;
        Absent: string;
        Late: string;
        Excused: string;
      }>(
        `SELECT COUNT(*)::text AS "Total",
                COUNT(*) FILTER (WHERE "Status" = 'Present')::text AS "Present",
                COUNT(*) FILTER (WHERE "Status" = 'Absent')::text AS "Absent",
                COUNT(*) FILTER (WHERE "Status" = 'Late')::text AS "Late",
                COUNT(*) FILTER (WHERE "Status" = 'Excused')::text AS "Excused"
           FROM attendance_records
          WHERE "SchoolId" = $1 AND "StudentId" = $2`,
        [schoolId, studentId],
      ),
      query<{
        Month: string;
        Total: string;
        Present: string;
        Absent: string;
        Late: string;
      }>(
        `SELECT TO_CHAR(DATE_TRUNC('month', "AttendanceDate"), 'YYYY-MM') AS "Month",
                COUNT(*)::text AS "Total",
                COUNT(*) FILTER (WHERE "Status" = 'Present')::text AS "Present",
                COUNT(*) FILTER (WHERE "Status" = 'Absent')::text AS "Absent",
                COUNT(*) FILTER (WHERE "Status" = 'Late')::text AS "Late"
           FROM attendance_records
          WHERE "SchoolId" = $1 AND "StudentId" = $2
          GROUP BY 1
          ORDER BY 1 DESC
          LIMIT 24`,
        [schoolId, studentId],
      ),
      query<{
        Id: string;
        AttendanceDate: Date | string;
        Status: string;
        Remarks: string | null;
      }>(
        `SELECT "Id", "AttendanceDate", "Status", "Remarks"
           FROM attendance_records
          WHERE "SchoolId" = $1 AND "StudentId" = $2
          ORDER BY "AttendanceDate" DESC
          LIMIT 25`,
        [schoolId, studentId],
      ),
      query<{
        Id: string;
        InvoiceNo: string;
        Title: string;
        DueDate: Date | string;
        GrossAmount: string;
        DiscountAmount: string;
        NetAmount: string;
        PaidAmount: string;
        BalanceAmount: string;
        Status: string;
      }>(
        `SELECT "Id", "InvoiceNo", "Title", "DueDate",
                "GrossAmount"::text, "DiscountAmount"::text, "NetAmount"::text,
                "PaidAmount"::text, "BalanceAmount"::text, "Status"
           FROM student_fee_invoices
          WHERE "SchoolId" = $1 AND "StudentId" = $2
          ORDER BY "CreatedAtUtc" DESC`,
        [schoolId, studentId],
      ),
      query<{
        Id: string;
        ReceiptNo: string;
        InvoiceNo: string;
        Amount: string;
        PaymentMethod: string;
        PaidAtUtc: Date;
        CollectedByName: string;
        IsReversed: boolean;
        ReversalReason: string | null;
      }>(
        `SELECT p."Id", p."ReceiptNo", i."InvoiceNo", p."Amount"::text, p."PaymentMethod",
                p."PaidAtUtc", p."CollectedByName", p."IsReversed", p."ReversalReason"
           FROM payment_records p
           JOIN student_fee_invoices i ON i."Id" = p."InvoiceId"
          WHERE p."SchoolId" = $1 AND p."StudentId" = $2
          ORDER BY p."PaidAtUtc" DESC`,
        [schoolId, studentId],
      ),
      query<{
        Id: string;
        DocumentType: string;
        CertificateNo: string;
        AcademicYear: string | null;
        ClassName: string | null;
        IssueDate: Date | string;
        IssuedByName: string;
        VerificationStatus: string;
        ReissuedFromId: string | null;
        ReissueReason: string | null;
        Remarks: string | null;
        CreatedAtUtc: Date;
      }>(
        `SELECT "Id", "DocumentType", "CertificateNo", "AcademicYear", "ClassName",
                "IssueDate", "IssuedByName", "VerificationStatus", "ReissuedFromId",
                "ReissueReason", "Remarks", "CreatedAtUtc"
           FROM student_certificates
          WHERE "SchoolId" = $1 AND "StudentId" = $2
          ORDER BY "CreatedAtUtc" DESC`,
        [schoolId, studentId],
      ),
      query<{
        Id: string;
        FromStatus: string;
        ToStatus: string;
        EffectiveDate: Date | string;
        Reason: string | null;
        LastClassName: string | null;
        LastSectionName: string | null;
        LastAcademicYear: string | null;
        PassedOutYear: number | null;
        GraduationYear: number | null;
        FinalResultSummary: string | null;
        TransferToSchool: string | null;
        TransferAddress: string | null;
        TransferCertificateNo: string | null;
        PortalAccessDisabled: boolean;
        Remarks: string | null;
        ChangedByName: string | null;
        CreatedAtUtc: Date;
      }>(
        `SELECT * FROM student_lifecycle_events
          WHERE "SchoolId" = $1 AND "StudentId" = $2
          ORDER BY "CreatedAtUtc" DESC`,
        [schoolId, studentId],
      ),
      query<{
        Id: string;
        ActorUsername: string;
        ActorRole: string;
        Action: string;
        TargetType: string;
        TargetLabel: string;
        IpAddress: string | null;
        CreatedAtUtc: Date;
      }>(
        `SELECT "Id", "ActorUsername", "ActorRole", "Action", "TargetType", "TargetLabel", "IpAddress", "CreatedAtUtc"
           FROM platform_audit_logs
          WHERE "SchoolId" = $1
            AND ("TargetLabel" ILIKE $2 OR "TargetLabel" ILIKE $3)
          ORDER BY "CreatedAtUtc" DESC
          LIMIT 50`,
        [schoolId, `%${stu.AdmissionNo}%`, `%${studentId}%`],
      ),
    ]);

    const totalDays = Number(attTotals?.Total ?? 0);
    const presentCount = Number(attTotals?.Present ?? 0);
    const lateCount = Number(attTotals?.Late ?? 0);
    const activeInvoices = invoices.filter((i) => i.Status !== 'Void');
    const totalNet = activeInvoices.reduce((acc, i) => acc + Number(i.NetAmount), 0);
    const totalPaid = activeInvoices.reduce((acc, i) => acc + Number(i.PaidAmount), 0);
    const totalDue = activeInvoices.reduce((acc, i) => acc + Number(i.BalanceAmount), 0);

    res.json({
      student: {
        id: stu.Id,
        userId: stu.UserId,
        portalUsername: stu.PortalUsername,
        portalEmail: stu.PortalEmail,
        portalIsActive: stu.UserId ? Boolean(stu.PortalIsActive) : null,
        portalLastLoginAt: stu.PortalLastLoginAtUtc ? new Date(stu.PortalLastLoginAtUtc).toISOString() : null,
        admissionNo: stu.AdmissionNo,
        registrationNo: stu.RegistrationNo ?? null,
        firstName: stu.FirstName,
        lastName: stu.LastName,
        fullName: `${stu.FirstName} ${stu.LastName}`,
        gender: stu.Gender,
        dateOfBirth: toDateStr(stu.DateOfBirth) || '',
        className: stu.ClassName,
        sectionName: stu.SectionName,
        rollNo: stu.RollNo,
        guardianName: stu.GuardianName,
        guardianPhone: stu.GuardianPhone,
        photoUrl: stu.PhotoUrl ?? null,
        status: stu.Status,
        admissionDate: toDateStr(stu.AdmissionDate) || toDateStr(stu.CreatedAtUtc),
        admissionClassName: stu.AdmissionClassName || stu.ClassName,
        admissionSessionName: stu.AdmissionSessionName ?? null,
        batchId: stu.BatchId ?? null,
        batchName: stu.BatchName ?? (stu.AdmissionBatchYear ? `Batch ${stu.AdmissionBatchYear}` : null),
        batchCode: stu.BatchCode ?? null,
        admissionYear: stu.AdmissionBatchYear ? Number(stu.AdmissionBatchYear) : null,
        lastClassName: stu.LastClassName || stu.ClassName,
        lastSectionName: stu.LastSectionName || stu.SectionName,
        lastAcademicYear: stu.LastAcademicYear ?? null,
        passedOutYear: stu.PassedOutYear ?? null,
        graduationYear: stu.GraduationYear ?? null,
        leavingDate: toDateStr(stu.LeavingDate),
        leavingReason: stu.LeavingReason ?? null,
        transferToSchool: stu.TransferToSchool ?? null,
        transferCertificateNo: stu.TransferCertificateNo ?? null,
        previousSchoolName: stu.PreviousSchoolName ?? null,
        previousSchoolAddress: stu.PreviousSchoolAddress ?? null,
        finalResultSummary: stu.FinalResultSummary ?? null,
        completionRemarks: stu.CompletionRemarks ?? null,
        lifecycleUpdatedAt: stu.LifecycleUpdatedAtUtc
          ? new Date(stu.LifecycleUpdatedAtUtc).toISOString()
          : null,
        createdAt: new Date(stu.CreatedAtUtc).toISOString(),
      },
      parents: parents.map((p) => ({
        id: p.Id,
        fullName: p.FullName,
        phone: p.Phone,
        email: p.Email,
        occupation: p.Occupation ?? null,
        relationship: p.Relationship,
        isPrimary: p.IsPrimary,
        photoUrl: p.PhotoUrl ?? null,
      })),
      academicHistory: historyRows.map((h) => ({
        id: h.Id,
        academicSessionId: h.AcademicSessionId,
        academicYear: h.AcademicYear,
        className: h.ClassName,
        sectionName: h.SectionName,
        rollNo: h.RollNo,
        enrollmentType: h.EnrollmentType,
        totalMarksObtained: h.TotalMarksObtained !== null ? Number(h.TotalMarksObtained) : null,
        totalMaxMarks: h.TotalMaxMarks !== null ? Number(h.TotalMaxMarks) : null,
        percentage: h.Percentage !== null ? Number(h.Percentage) : null,
        gpa: h.Gpa !== null ? Number(h.Gpa) : null,
        grade: h.Grade,
        resultStatus: h.ResultStatus,
        attendanceRate: h.AttendanceRate !== null ? Number(h.AttendanceRate) : null,
        totalAttendanceDays: h.TotalAttendanceDays,
        presentDays: h.PresentDays,
        subjectsSnapshot: h.SubjectsSnapshot ?? [],
        promotionDate: toDateStr(h.PromotionDate),
        promotedToClass: h.PromotedToClass,
        previousSchoolName: h.PreviousSchoolName,
        remarks: h.Remarks,
        isLocked: h.IsLocked,
        createdAt: new Date(h.CreatedAtUtc).toISOString(),
      })),
      examResults,
      attendance: {
        totalDays,
        presentCount,
        absentCount: Number(attTotals?.Absent ?? 0),
        lateCount,
        excusedCount: Number(attTotals?.Excused ?? 0),
        attendanceRate:
          totalDays > 0 ? Math.round(((presentCount + lateCount) * 1000) / totalDays) / 10 : null,
        monthly: attMonthly.map((m) => ({
          month: m.Month,
          total: Number(m.Total),
          present: Number(m.Present),
          absent: Number(m.Absent),
          late: Number(m.Late),
        })),
        recent: recentAtt.map((a) => ({
          id: a.Id,
          date: toDateStr(a.AttendanceDate) || '',
          status: a.Status,
          remarks: a.Remarks ?? null,
        })),
      },
      finance: {
        totalNet,
        totalPaid,
        totalDue,
        status:
          activeInvoices.length === 0
            ? 'No Invoices'
            : totalDue <= 0
              ? 'Paid'
              : totalPaid > 0
                ? 'Partial'
                : 'Unpaid',
        invoices: invoices.map((i) => ({
          id: i.Id,
          invoiceNo: i.InvoiceNo,
          title: i.Title,
          dueDate: toDateStr(i.DueDate) || '',
          grossAmount: Number(i.GrossAmount),
          discountAmount: Number(i.DiscountAmount),
          netAmount: Number(i.NetAmount),
          paidAmount: Number(i.PaidAmount),
          balanceAmount: Number(i.BalanceAmount),
          status: i.Status,
        })),
        payments: payments.map((p) => ({
          id: p.Id,
          receiptNo: p.ReceiptNo,
          invoiceNo: p.InvoiceNo,
          amount: Number(p.Amount),
          paymentMethod: p.PaymentMethod,
          paidAt: new Date(p.PaidAtUtc).toISOString(),
          collectedByName: p.CollectedByName,
          isReversed: p.IsReversed,
          reversalReason: p.ReversalReason,
        })),
      },
      certificates: certRows.map((c) => ({
        id: c.Id,
        documentType: c.DocumentType,
        certificateNo: c.CertificateNo,
        academicYear: c.AcademicYear,
        className: c.ClassName,
        issueDate: toDateStr(c.IssueDate) || '',
        issuedByName: c.IssuedByName,
        verificationStatus: c.VerificationStatus,
        reissuedFromId: c.ReissuedFromId,
        reissueReason: c.ReissueReason,
        remarks: c.Remarks,
        createdAt: new Date(c.CreatedAtUtc).toISOString(),
      })),
      lifecycleEvents: lifecycleRows.map((ev) => ({
        id: ev.Id,
        fromStatus: ev.FromStatus,
        toStatus: ev.ToStatus,
        effectiveDate: toDateStr(ev.EffectiveDate) || '',
        reason: ev.Reason,
        lastClassName: ev.LastClassName,
        lastSectionName: ev.LastSectionName,
        lastAcademicYear: ev.LastAcademicYear,
        passedOutYear: ev.PassedOutYear,
        graduationYear: ev.GraduationYear,
        finalResultSummary: ev.FinalResultSummary,
        transferToSchool: ev.TransferToSchool,
        transferAddress: ev.TransferAddress,
        transferCertificateNo: ev.TransferCertificateNo,
        portalAccessDisabled: ev.PortalAccessDisabled,
        remarks: ev.Remarks,
        changedByName: ev.ChangedByName,
        createdAt: new Date(ev.CreatedAtUtc).toISOString(),
      })),
      auditLogs: auditRows.map((a) => ({
        id: a.Id,
        actorUsername: a.ActorUsername,
        actorRole: a.ActorRole,
        action: a.Action,
        targetType: a.TargetType,
        targetLabel: a.TargetLabel,
        ipAddress: a.IpAddress,
        occurredAt: new Date(a.CreatedAtUtc).toISOString(),
      })),
    });
  }),
);

// 5. Transactional Lifecycle Status Transition (Never deletes records; disables portal login by default)
alumniRouter.post(
  '/students/:studentId/lifecycle',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const studentId = assertUuid(req.params.studentId, 'studentId');
    const actor = req.currentUser!;
    const body = req.body ?? {};

    const nextStatus = String(body.status ?? '').trim();
    if (!(STUDENT_LIFECYCLE_STATUSES as readonly string[]).includes(nextStatus)) {
      throw new HttpError(400, 'Invalid student lifecycle status.', 'VALIDATION_ERROR');
    }

    const effectiveDate = isValidIsoDate(String(body.effectiveDate ?? ''))
      ? String(body.effectiveDate)
      : new Date().toISOString().slice(0, 10);

    const disablePortalAccess =
      nextStatus !== 'Active'
        ? body.disablePortalAccess !== false
        : false;

    const now = new Date();
    const result = await withTransaction(async (client) => {
      const stu = await queryOne<{
        Id: string;
        UserId: string | null;
        AdmissionNo: string;
        FirstName: string;
        LastName: string;
        Status: string;
        ClassRoomId: string;
        SectionId: string;
        ClassName: string;
        SectionName: string;
        RollNo: string;
        LastAcademicYear: string | null;
        LastAcademicSessionId: string | null;
        AdmissionClassName: string | null;
        PreviousSchoolName: string | null;
      }>(
        `SELECT s."Id", s."UserId", s."AdmissionNo", s."FirstName", s."LastName", s."Status",
                s."ClassRoomId", s."SectionId", c."Name" AS "ClassName", sec."Name" AS "SectionName",
                s."RollNo", s."LastAcademicYear", s."LastAcademicSessionId",
                s."AdmissionClassName", s."PreviousSchoolName"
           FROM students s
           JOIN class_rooms c ON c."Id" = s."ClassRoomId"
           JOIN sections sec ON sec."Id" = s."SectionId"
          WHERE s."Id" = $1 AND s."SchoolId" = $2
          FOR UPDATE OF s`,
        [studentId, schoolId],
        client,
      );
      if (!stu) {
        throw new HttpError(404, 'Student record not found.', 'NOT_FOUND');
      }

      const currentSess = await queryOne<{ Id: string; Name: string }>(
        'SELECT "Id", "Name" FROM academic_sessions WHERE "SchoolId" = $1 AND "IsCurrent" = true LIMIT 1',
        [schoolId],
        client,
      );

      const lastClassName = toOptionalText(body.lastClassName, 100) || stu.ClassName;
      const lastSectionName = toOptionalText(body.lastSectionName, 100) || stu.SectionName;
      const lastAcademicYear =
        toOptionalText(body.lastAcademicYear, 60) || stu.LastAcademicYear || currentSess?.Name || String(now.getUTCFullYear());
      const passedOutYear = toOptionalInt(body.passedOutYear);
      const graduationYear = toOptionalInt(body.graduationYear);
      const reason = toOptionalText(body.reason, 500);
      const transferToSchool = toOptionalText(body.transferToSchool, 200);
      const transferAddress = toOptionalText(body.transferAddress, 300);
      const transferCertificateNo = toOptionalText(body.transferCertificateNo, 64);
      const finalResultSummary = toOptionalText(body.finalResultSummary, 250);
      const completionRemarks = toOptionalText(body.remarks, 500);

      const effectivePassedOut =
        passedOutYear ??
        (['Graduated', 'Passed Out', 'Completed Academic Level'].includes(nextStatus)
          ? Number(effectiveDate.slice(0, 4))
          : null);
      const effectiveGraduation =
        graduationYear ?? (nextStatus === 'Graduated' ? Number(effectiveDate.slice(0, 4)) : null);

      const registrationNo =
        body.registrationNo !== undefined ? toOptionalText(body.registrationNo, 80) : undefined;

      await query(
        `UPDATE students
            SET "Status" = $1,
                "RegistrationNo" = CASE WHEN $2 THEN $3 ELSE "RegistrationNo" END,
                "AdmissionClassName" = COALESCE("AdmissionClassName", $4),
                "LastClassName" = $5,
                "LastSectionName" = $6,
                "LastAcademicSessionId" = COALESCE($7, "LastAcademicSessionId"),
                "LastAcademicYear" = $8,
                "PassedOutYear" = CASE WHEN $9 = 'Active' THEN "PassedOutYear" ELSE COALESCE($10, "PassedOutYear") END,
                "GraduationYear" = CASE WHEN $9 = 'Active' THEN "GraduationYear" ELSE COALESCE($11, "GraduationYear") END,
                "LeavingDate" = CASE WHEN $9 = 'Active' THEN NULL ELSE $12::date END,
                "LeavingReason" = CASE WHEN $9 = 'Active' THEN NULL ELSE COALESCE($13, "LeavingReason") END,
                "TransferToSchool" = CASE WHEN $9 = 'Active' THEN NULL ELSE COALESCE($14, "TransferToSchool") END,
                "TransferCertificateNo" = CASE WHEN $9 = 'Active' THEN "TransferCertificateNo" ELSE COALESCE($15, "TransferCertificateNo") END,
                "FinalResultSummary" = COALESCE($16, "FinalResultSummary"),
                "CompletionRemarks" = COALESCE($17, "CompletionRemarks"),
                "LifecycleUpdatedAtUtc" = $18,
                "LifecycleUpdatedByUserId" = $19,
                "UpdatedAtUtc" = $18
          WHERE "Id" = $20 AND "SchoolId" = $21`,
        [
          nextStatus,
          registrationNo !== undefined,
          registrationNo ?? null,
          stu.ClassName,
          lastClassName,
          lastSectionName,
          currentSess?.Id ?? stu.LastAcademicSessionId,
          lastAcademicYear,
          nextStatus,
          effectivePassedOut,
          effectiveGraduation,
          effectiveDate,
          reason,
          transferToSchool,
          transferCertificateNo,
          finalResultSummary,
          completionRemarks,
          now,
          actor.userId,
          studentId,
          schoolId,
        ],
        client,
      );

      let portalDisabled = false;
      if (stu.UserId && nextStatus !== 'Active' && disablePortalAccess) {
        await query(
          `UPDATE app_users SET "IsActive" = false, "UpdatedAtUtc" = $1 WHERE "Id" = $2 AND "SchoolId" = $3 AND "Role" = 'Student'`,
          [now, stu.UserId, schoolId],
          client,
        );
        await revokeAllUserRefreshTokens(stu.UserId, client);
        portalDisabled = true;
      }

      const eventId = crypto.randomUUID();
      await query(
        `INSERT INTO student_lifecycle_events (
          "Id", "SchoolId", "StudentId", "FromStatus", "ToStatus", "EffectiveDate",
          "Reason", "LastClassName", "LastSectionName", "LastAcademicYear",
          "PassedOutYear", "GraduationYear", "FinalResultSummary", "TransferToSchool",
          "TransferAddress", "TransferCertificateNo", "PortalAccessDisabled",
          "Remarks", "ChangedByUserId", "ChangedByName", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
        [
          eventId,
          schoolId,
          studentId,
          stu.Status,
          nextStatus,
          effectiveDate,
          reason,
          lastClassName,
          lastSectionName,
          lastAcademicYear,
          effectivePassedOut,
          effectiveGraduation,
          finalResultSummary,
          transferToSchool,
          transferAddress,
          transferCertificateNo,
          portalDisabled,
          completionRemarks,
          actor.userId,
          actor.username,
          now,
        ],
        client,
      );

      // Snapshot final academic record when graduating, passing out, transferring, or completing level
      if (
        body.recordAcademicSnapshot !== false &&
        nextStatus !== 'Active' &&
        stu.Status === 'Active'
      ) {
        const enrollType =
          nextStatus === 'Graduated'
            ? 'Graduated'
            : nextStatus === 'Passed Out'
              ? 'PassedOut'
              : nextStatus === 'Transferred'
                ? 'Transferred'
                : 'Completed';
        await createHistorySnapshotTx(client, {
          schoolId,
          studentId,
          academicSessionId: currentSess?.Id ?? stu.LastAcademicSessionId,
          academicYear: lastAcademicYear,
          classRoomId: stu.ClassRoomId,
          className: lastClassName,
          sectionId: stu.SectionId,
          sectionName: lastSectionName,
          rollNo: stu.RollNo,
          enrollmentType: enrollType,
          promotionDate: effectiveDate,
          previousSchoolName: stu.PreviousSchoolName,
          remarks: reason || completionRemarks || `Lifecycle updated to ${nextStatus}`,
          isLocked: ['Graduated', 'Passed Out', 'Completed Academic Level'].includes(nextStatus),
          recordedByUserId: actor.userId,
        });
      }

      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: `STUDENT_STATUS_${nextStatus.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`,
          targetType: 'Student',
          targetLabel: `${stu.FirstName} ${stu.LastName} (${stu.AdmissionNo}) [${stu.Status} -> ${nextStatus}]`,
          schoolId,
          ipAddress: actor.ipAddress,
        },
        client,
      );

      return {
        eventId,
        studentUserId: stu.UserId,
        portalDisabled,
        status: nextStatus,
      };
    });

    if (result.studentUserId && result.portalDisabled) {
      invalidateUserAuthCache(result.studentUserId);
    }

    res.json({
      id: studentId,
      eventId: result.eventId,
      status: result.status,
      portalAccessDisabled: result.portalDisabled,
    });
  }),
);

// 6. Toggle Student Portal Access Independently from Lifecycle Status
alumniRouter.patch(
  '/students/:studentId/portal-access',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const studentId = assertUuid(req.params.studentId, 'studentId');
    const actor = req.currentUser!;
    const isActive = Boolean(req.body?.isActive);
    const reason = toOptionalText(req.body?.reason, 300);

    const stu = await queryOne<{
      Id: string;
      UserId: string | null;
      AdmissionNo: string;
      FirstName: string;
      LastName: string;
    }>(
      'SELECT "Id", "UserId", "AdmissionNo", "FirstName", "LastName" FROM students WHERE "Id" = $1 AND "SchoolId" = $2',
      [studentId, schoolId],
    );
    if (!stu) throw new HttpError(404, 'Student record not found.', 'NOT_FOUND');
    if (!stu.UserId) {
      throw new HttpError(400, 'This student does not have a portal login account.', 'NO_PORTAL_LOGIN');
    }

    await withTransaction(async (client) => {
      await query(
        `UPDATE app_users SET "IsActive" = $1, "UpdatedAtUtc" = $2 WHERE "Id" = $3 AND "SchoolId" = $4 AND "Role" = 'Student'`,
        [isActive, new Date(), stu.UserId, schoolId],
        client,
      );
      if (!isActive) {
        await revokeAllUserRefreshTokens(stu.UserId!, client);
      }
      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: isActive ? 'RESTORE_STUDENT_PORTAL_ACCESS' : 'DISABLE_STUDENT_PORTAL_ACCESS',
          targetType: 'Student',
          targetLabel: `${stu.FirstName} ${stu.LastName} (${stu.AdmissionNo})${reason ? ` - ${reason}` : ''}`,
          schoolId,
          ipAddress: actor.ipAddress,
        },
        client,
      );
    });

    invalidateUserAuthCache(stu.UserId);
    res.json({ studentId, userId: stu.UserId, portalIsActive: isActive });
  }),
);

// 7. Batch & Cohort Management
alumniRouter.get(
  '/batches',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const rows = await query<{
      Id: string;
      BatchCode: string;
      Name: string;
      AdmissionYear: number;
      ExpectedGraduationYear: number | null;
      Description: string | null;
      Status: string;
      TotalStudents: string;
      ActiveStudents: string;
      GraduatedStudents: string;
      TransferredStudents: string;
      DiscontinuedStudents: string;
      CreatedAtUtc: Date;
    }>(
      `SELECT b."Id", b."BatchCode", b."Name", b."AdmissionYear", b."ExpectedGraduationYear",
              b."Description", b."Status", b."CreatedAtUtc",
              COUNT(s."Id")::text AS "TotalStudents",
              COUNT(s."Id") FILTER (WHERE s."Status" = 'Active')::text AS "ActiveStudents",
              COUNT(s."Id") FILTER (WHERE s."Status" IN ('Graduated', 'Passed Out', 'Completed Academic Level'))::text AS "GraduatedStudents",
              COUNT(s."Id") FILTER (WHERE s."Status" = 'Transferred')::text AS "TransferredStudents",
              COUNT(s."Id") FILTER (WHERE s."Status" IN ('Dropped Out', 'Discontinued'))::text AS "DiscontinuedStudents"
         FROM student_batches b
         LEFT JOIN students s ON s."BatchId" = b."Id" AND s."SchoolId" = b."SchoolId"
        WHERE b."SchoolId" = $1
        GROUP BY b."Id"
        ORDER BY b."AdmissionYear" DESC, b."Name" ASC`,
      [schoolId],
    );

    res.json(
      rows.map((b) => ({
        id: b.Id,
        batchCode: b.BatchCode,
        name: b.Name,
        admissionYear: b.AdmissionYear,
        expectedGraduationYear: b.ExpectedGraduationYear,
        description: b.Description ?? '',
        status: b.Status,
        totalStudents: Number(b.TotalStudents),
        activeStudents: Number(b.ActiveStudents),
        graduatedStudents: Number(b.GraduatedStudents),
        transferredStudents: Number(b.TransferredStudents),
        discontinuedStudents: Number(b.DiscontinuedStudents),
        createdAt: new Date(b.CreatedAtUtc).toISOString(),
      })),
    );
  }),
);

alumniRouter.post(
  '/batches',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const body = req.body ?? {};
    const admissionYear = toOptionalInt(body.admissionYear);
    if (admissionYear === null) {
      throw new HttpError(400, 'Valid admission year is required.', 'VALIDATION_ERROR');
    }
    const name = toOptionalText(body.name, 120) || `Batch ${admissionYear}`;
    const batchCode = (
      toOptionalText(body.batchCode, 32) || `BATCH-${admissionYear}`
    ).toUpperCase();
    const expectedGraduationYear = toOptionalInt(body.expectedGraduationYear);
    const description = toOptionalText(body.description, 400);
    const status = ['Active', 'Completed', 'Archived'].includes(String(body.status ?? ''))
      ? String(body.status)
      : 'Active';

    const dup = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM student_batches WHERE "SchoolId" = $1 AND UPPER("BatchCode") = UPPER($2) LIMIT 1',
      [schoolId, batchCode],
    );
    if (dup) {
      throw new HttpError(409, `Batch code '${batchCode}' already exists.`, 'DUPLICATE_BATCH_CODE');
    }

    const batchId = crypto.randomUUID();
    const now = new Date();
    await withTransaction(async (client) => {
      await query(
        `INSERT INTO student_batches (
          "Id", "SchoolId", "BatchCode", "Name", "AdmissionYear",
          "ExpectedGraduationYear", "Description", "Status", "CreatedByUserId", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          batchId,
          schoolId,
          batchCode,
          name,
          admissionYear,
          expectedGraduationYear,
          description,
          status,
          actor.userId,
          now,
        ],
        client,
      );
      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: 'CREATE_STUDENT_BATCH',
          targetType: 'StudentBatch',
          targetLabel: `${name} (${batchCode})`,
          schoolId,
          ipAddress: actor.ipAddress,
        },
        client,
      );
    });

    res.status(201).json({
      id: batchId,
      batchCode,
      name,
      admissionYear,
      expectedGraduationYear,
      description: description ?? '',
      status,
      totalStudents: 0,
      activeStudents: 0,
      graduatedStudents: 0,
      transferredStudents: 0,
      discontinuedStudents: 0,
      createdAt: now.toISOString(),
    });
  }),
);

alumniRouter.put(
  '/batches/:batchId',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const batchId = assertUuid(req.params.batchId, 'batchId');
    const body = req.body ?? {};
    const existing = await queryOne<{ Id: string; AdmissionYear: number; BatchCode: string }>(
      'SELECT "Id", "AdmissionYear", "BatchCode" FROM student_batches WHERE "Id" = $1 AND "SchoolId" = $2',
      [batchId, schoolId],
    );
    if (!existing) throw new HttpError(404, 'Batch not found.', 'NOT_FOUND');

    const admissionYear = toOptionalInt(body.admissionYear) ?? existing.AdmissionYear;
    const name = toOptionalText(body.name, 120) || `Batch ${admissionYear}`;
    const batchCode = (toOptionalText(body.batchCode, 32) || existing.BatchCode).toUpperCase();
    const expectedGraduationYear = toOptionalInt(body.expectedGraduationYear);
    const description = toOptionalText(body.description, 400);
    const status = ['Active', 'Completed', 'Archived'].includes(String(body.status ?? ''))
      ? String(body.status)
      : 'Active';

    const dup = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM student_batches WHERE "SchoolId" = $1 AND "Id" <> $2 AND UPPER("BatchCode") = UPPER($3) LIMIT 1',
      [schoolId, batchId, batchCode],
    );
    if (dup) {
      throw new HttpError(409, `Batch code '${batchCode}' already exists.`, 'DUPLICATE_BATCH_CODE');
    }

    await query(
      `UPDATE student_batches
          SET "BatchCode" = $1, "Name" = $2, "AdmissionYear" = $3,
              "ExpectedGraduationYear" = $4, "Description" = $5, "Status" = $6, "UpdatedAtUtc" = $7
        WHERE "Id" = $8 AND "SchoolId" = $9`,
      [batchCode, name, admissionYear, expectedGraduationYear, description, status, new Date(), batchId, schoolId],
    );

    res.json({
      id: batchId,
      batchCode,
      name,
      admissionYear,
      expectedGraduationYear,
      description: description ?? '',
      status,
    });
  }),
);

alumniRouter.post(
  '/batches/:batchId/assign',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const batchId = assertUuid(req.params.batchId, 'batchId');
    const actor = req.currentUser!;
    const rawIds = Array.isArray(req.body?.studentIds) ? req.body.studentIds : [];
    const studentIds: string[] = rawIds.map((v: unknown) => assertUuid(String(v), 'studentId'));
    if (studentIds.length === 0) {
      throw new HttpError(400, 'Select at least one student to assign.', 'VALIDATION_ERROR');
    }
    if (studentIds.length > 500) {
      throw new HttpError(400, 'Cannot assign more than 500 students at once.', 'VALIDATION_ERROR');
    }

    const batch = await queryOne<{ Id: string; Name: string; BatchCode: string; AdmissionYear: number }>(
      'SELECT "Id", "Name", "BatchCode", "AdmissionYear" FROM student_batches WHERE "Id" = $1 AND "SchoolId" = $2',
      [batchId, schoolId],
    );
    if (!batch) throw new HttpError(404, 'Batch not found.', 'NOT_FOUND');

    let updatedCount = 0;
    await withTransaction(async (client) => {
      const updated = await query<{ Id: string }>(
        `UPDATE students
            SET "BatchId" = $1, "AdmissionBatchYear" = $2, "UpdatedAtUtc" = $3
          WHERE "SchoolId" = $4 AND "Id" = ANY($5::uuid[])
          RETURNING "Id"`,
        [batch.Id, batch.AdmissionYear, new Date(), schoolId, studentIds],
        client,
      );
      updatedCount = updated.length;
      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: 'ASSIGN_STUDENTS_TO_BATCH',
          targetType: 'StudentBatch',
          targetLabel: `${batch.Name} (${updatedCount} students)`,
          schoolId,
          ipAddress: actor.ipAddress,
        },
        client,
      );
    });

    res.json({ batchId, updatedCount });
  }),
);

alumniRouter.get(
  '/batches/:batchId/progression',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const batchId = assertUuid(req.params.batchId, 'batchId');
    const batch = await queryOne<{
      Id: string;
      BatchCode: string;
      Name: string;
      AdmissionYear: number;
      ExpectedGraduationYear: number | null;
      Status: string;
    }>(
      'SELECT "Id", "BatchCode", "Name", "AdmissionYear", "ExpectedGraduationYear", "Status" FROM student_batches WHERE "Id" = $1 AND "SchoolId" = $2',
      [batchId, schoolId],
    );
    if (!batch) throw new HttpError(404, 'Batch not found.', 'NOT_FOUND');

    const students = await query<{
      Id: string;
      AdmissionNo: string;
      RegistrationNo: string | null;
      FirstName: string;
      LastName: string;
      PhotoUrl: string | null;
      Status: string;
      CurrentClassName: string;
      CurrentSectionName: string;
      LastClassName: string | null;
      LastAcademicYear: string | null;
      PassedOutYear: number | null;
    }>(
      `SELECT s."Id", s."AdmissionNo", s."RegistrationNo", s."FirstName", s."LastName",
              COALESCE(NULLIF(s."PhotoUrl", ''), u."PhotoUrl") AS "PhotoUrl",
              s."Status", c."Name" AS "CurrentClassName", sec."Name" AS "CurrentSectionName",
              s."LastClassName", s."LastAcademicYear", s."PassedOutYear"
         FROM students s
         JOIN class_rooms c ON c."Id" = s."ClassRoomId"
         JOIN sections sec ON sec."Id" = s."SectionId"
         LEFT JOIN app_users u ON u."Id" = s."UserId"
        WHERE s."SchoolId" = $1 AND s."BatchId" = $2
        ORDER BY s."FirstName" ASC, s."LastName" ASC`,
      [schoolId, batchId],
    );

    const history = students.length
      ? await query<{
          StudentId: string;
          AcademicYear: string;
          ClassName: string;
          SectionName: string | null;
          EnrollmentType: string;
          Grade: string | null;
          ResultStatus: string | null;
        }>(
          `SELECT "StudentId", "AcademicYear", "ClassName", "SectionName", "EnrollmentType", "Grade", "ResultStatus"
             FROM student_academic_history
            WHERE "SchoolId" = $1 AND "StudentId" = ANY($2::uuid[])
            ORDER BY "AcademicYear" ASC, "CreatedAtUtc" ASC`,
          [schoolId, students.map((s) => s.Id)],
        )
      : [];

    const histMap = new Map<string, typeof history>();
    for (const h of history) {
      const arr = histMap.get(h.StudentId) ?? [];
      arr.push(h);
      histMap.set(h.StudentId, arr);
    }

    res.json({
      batch: {
        id: batch.Id,
        batchCode: batch.BatchCode,
        name: batch.Name,
        admissionYear: batch.AdmissionYear,
        expectedGraduationYear: batch.ExpectedGraduationYear,
        status: batch.Status,
      },
      students: students.map((s) => ({
        id: s.Id,
        admissionNo: s.AdmissionNo,
        registrationNo: s.RegistrationNo,
        fullName: `${s.FirstName} ${s.LastName}`,
        photoUrl: s.PhotoUrl ?? null,
        status: s.Status,
        currentClass: `${s.CurrentClassName} · ${s.CurrentSectionName}`,
        lastClassName: s.LastClassName || s.CurrentClassName,
        lastAcademicYear: s.LastAcademicYear,
        passedOutYear: s.PassedOutYear,
        progression: (histMap.get(s.Id) ?? []).map((h) => ({
          academicYear: h.AcademicYear,
          className: h.ClassName,
          sectionName: h.SectionName,
          enrollmentType: h.EnrollmentType,
          grade: h.Grade,
          resultStatus: h.ResultStatus,
        })),
      })),
    });
  }),
);

// 8. Academic History List (Admin full school; Teacher strictly assigned classes only)
alumniRouter.get(
  '/academic-history',
  requireRoles('admin', 'teacher'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 15));

    const conditions: string[] = [`h."SchoolId" = $1`];
    const params: unknown[] = [schoolId];

    if (actor.role === 'teacher') {
      const allowedClassIds = await resolveTeacherClassIds(schoolId, actor.userId);
      if (allowedClassIds.length === 0) {
        res.json({ items: [], totalCount: 0, page, pageSize, totalPages: 1 });
        return;
      }
      params.push(allowedClassIds);
      conditions.push(`s."ClassRoomId" = ANY($${params.length}::uuid[])`);
    }

    const studentId = String(req.query.studentId ?? '').trim();
    if (studentId) {
      assertUuid(studentId, 'studentId');
      params.push(studentId);
      conditions.push(`h."StudentId" = $${params.length}`);
    }
    const batchId = String(req.query.batchId ?? '').trim();
    if (batchId) {
      assertUuid(batchId, 'batchId');
      params.push(batchId);
      conditions.push(`s."BatchId" = $${params.length}`);
    }
    const academicYear = String(req.query.academicYear ?? '').trim();
    if (academicYear) {
      params.push(academicYear);
      conditions.push(`h."AcademicYear" = $${params.length}`);
    }
    const className = String(req.query.className ?? '').trim();
    if (className) {
      params.push(className);
      conditions.push(`h."ClassName" = $${params.length}`);
    }
    const enrollmentType = String(req.query.enrollmentType ?? '').trim();
    if (enrollmentType) {
      params.push(enrollmentType);
      conditions.push(`h."EnrollmentType" = $${params.length}`);
    }
    const search = String(req.query.search ?? '').trim();
    if (search) {
      params.push(`%${search}%`);
      const p = `$${params.length}`;
      conditions.push(
        `(s."FirstName" ILIKE ${p} OR s."LastName" ILIKE ${p} OR s."AdmissionNo" ILIKE ${p} OR COALESCE(s."RegistrationNo", '') ILIKE ${p} OR h."ClassName" ILIKE ${p})`,
      );
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const countRow = await queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS count
         FROM student_academic_history h
         JOIN students s ON s."Id" = h."StudentId"
         ${whereClause}`,
      params,
    );
    const totalCount = Number(countRow?.count ?? 0);

    const rows = await query<{
      Id: string;
      StudentId: string;
      AdmissionNo: string;
      RegistrationNo: string | null;
      FirstName: string;
      LastName: string;
      StudentStatus: string;
      PhotoUrl: string | null;
      AcademicYear: string;
      ClassName: string;
      SectionName: string | null;
      RollNo: string | null;
      EnrollmentType: string;
      TotalMarksObtained: string | null;
      TotalMaxMarks: string | null;
      Percentage: string | null;
      Gpa: string | null;
      Grade: string | null;
      ResultStatus: string | null;
      AttendanceRate: string | null;
      PromotedToClass: string | null;
      PromotionDate: Date | string | null;
      PreviousSchoolName: string | null;
      Remarks: string | null;
      IsLocked: boolean;
      CreatedAtUtc: Date;
    }>(
      `SELECT h."Id", h."StudentId", s."AdmissionNo", s."RegistrationNo",
              s."FirstName", s."LastName", s."Status" AS "StudentStatus",
              COALESCE(NULLIF(s."PhotoUrl", ''), u."PhotoUrl") AS "PhotoUrl",
              h."AcademicYear", h."ClassName", h."SectionName", h."RollNo",
              h."EnrollmentType", h."TotalMarksObtained"::text, h."TotalMaxMarks"::text,
              h."Percentage"::text, h."Gpa"::text, h."Grade", h."ResultStatus",
              h."AttendanceRate"::text, h."PromotedToClass", h."PromotionDate",
              h."PreviousSchoolName", h."Remarks", h."IsLocked", h."CreatedAtUtc"
         FROM student_academic_history h
         JOIN students s ON s."Id" = h."StudentId"
         LEFT JOIN app_users u ON u."Id" = s."UserId"
         ${whereClause}
         ORDER BY h."AcademicYear" DESC, h."CreatedAtUtc" DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, (page - 1) * pageSize],
    );

    res.json({
      items: rows.map((h) => ({
        id: h.Id,
        studentId: h.StudentId,
        admissionNo: h.AdmissionNo,
        registrationNo: h.RegistrationNo,
        studentName: `${h.FirstName} ${h.LastName}`,
        studentStatus: h.StudentStatus,
        photoUrl: h.PhotoUrl ?? null,
        academicYear: h.AcademicYear,
        className: h.ClassName,
        sectionName: h.SectionName,
        rollNo: h.RollNo,
        enrollmentType: h.EnrollmentType,
        totalMarksObtained: h.TotalMarksObtained !== null ? Number(h.TotalMarksObtained) : null,
        totalMaxMarks: h.TotalMaxMarks !== null ? Number(h.TotalMaxMarks) : null,
        percentage: h.Percentage !== null ? Number(h.Percentage) : null,
        gpa: h.Gpa !== null ? Number(h.Gpa) : null,
        grade: h.Grade,
        resultStatus: h.ResultStatus,
        attendanceRate: h.AttendanceRate !== null ? Number(h.AttendanceRate) : null,
        promotedToClass: h.PromotedToClass,
        promotionDate: toDateStr(h.PromotionDate),
        previousSchoolName: h.PreviousSchoolName,
        remarks: h.Remarks,
        isLocked: h.IsLocked,
        createdAt: new Date(h.CreatedAtUtc).toISOString(),
      })),
      totalCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    });
  }),
);

// 9. Create Permanent Academic History Record (or auto-snapshot live DB records)
alumniRouter.post(
  '/students/:studentId/academic-history',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const studentId = assertUuid(req.params.studentId, 'studentId');
    const actor = req.currentUser!;
    const body = req.body ?? {};

    const stu = await queryOne<{
      Id: string;
      AdmissionNo: string;
      FirstName: string;
      LastName: string;
      ClassRoomId: string;
      SectionId: string;
      ClassName: string;
      SectionName: string;
      RollNo: string;
    }>(
      `SELECT s."Id", s."AdmissionNo", s."FirstName", s."LastName",
              s."ClassRoomId", s."SectionId", c."Name" AS "ClassName", sec."Name" AS "SectionName", s."RollNo"
         FROM students s
         JOIN class_rooms c ON c."Id" = s."ClassRoomId"
         JOIN sections sec ON sec."Id" = s."SectionId"
        WHERE s."Id" = $1 AND s."SchoolId" = $2`,
      [studentId, schoolId],
    );
    if (!stu) throw new HttpError(404, 'Student record not found.', 'NOT_FOUND');

    const academicYear = toOptionalText(body.academicYear, 60);
    if (!academicYear) {
      throw new HttpError(400, 'Academic year is required.', 'VALIDATION_ERROR');
    }
    const className = toOptionalText(body.className, 100) || stu.ClassName;
    const sectionName = toOptionalText(body.sectionName, 100) || stu.SectionName;
    const rollNo = toOptionalText(body.rollNo, 32) || stu.RollNo;
    const enrollmentType = [
      'Admitted',
      'Enrolled',
      'Promoted',
      'Repeated',
      'Transferred',
      'Graduated',
      'PassedOut',
      'Completed',
    ].includes(String(body.enrollmentType ?? ''))
      ? String(body.enrollmentType)
      : 'Enrolled';

    const historyId = await withTransaction(async (client) => {
      let id: string;
      if (body.autoSnapshot) {
        id = await createHistorySnapshotTx(client, {
          schoolId,
          studentId,
          academicYear,
          classRoomId: stu.ClassRoomId,
          className,
          sectionId: stu.SectionId,
          sectionName,
          rollNo,
          enrollmentType,
          promotionDate: isValidIsoDate(body.promotionDate) ? body.promotionDate : null,
          promotedToClass: toOptionalText(body.promotedToClass, 100),
          previousSchoolName: toOptionalText(body.previousSchoolName, 200),
          remarks: toOptionalText(body.remarks, 500),
          isLocked: Boolean(body.isLocked),
          recordedByUserId: actor.userId,
        });
      } else {
        id = crypto.randomUUID();
        const totalMarksObtained =
          body.totalMarksObtained !== undefined && body.totalMarksObtained !== '' && body.totalMarksObtained !== null
            ? Number(body.totalMarksObtained)
            : null;
        const totalMaxMarks =
          body.totalMaxMarks !== undefined && body.totalMaxMarks !== '' && body.totalMaxMarks !== null
            ? Number(body.totalMaxMarks)
            : null;
        const pct =
          totalMarksObtained !== null && totalMaxMarks !== null && totalMaxMarks > 0
            ? Math.round((totalMarksObtained * 10000) / totalMaxMarks) / 100
            : null;
        const gradeInfo = pct !== null ? computeGradeAndGpa(pct) : null;

        await query(
          `INSERT INTO student_academic_history (
            "Id", "SchoolId", "StudentId", "AcademicYear", "ClassName", "SectionName", "RollNo",
            "EnrollmentType", "TotalMarksObtained", "TotalMaxMarks", "Percentage", "Gpa", "Grade",
            "ResultStatus", "PromotionDate", "PromotedToClass", "PreviousSchoolName", "Remarks",
            "RecordedByUserId", "IsLocked", "CreatedAtUtc"
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::date,$16,$17,$18,$19,$20,$21)`,
          [
            id,
            schoolId,
            studentId,
            academicYear,
            className,
            sectionName,
            rollNo,
            enrollmentType,
            totalMarksObtained,
            totalMaxMarks,
            pct,
            gradeInfo?.gpa ?? null,
            gradeInfo?.grade ?? toOptionalText(body.grade, 8),
            toOptionalText(body.resultStatus, 24),
            isValidIsoDate(body.promotionDate) ? body.promotionDate : null,
            toOptionalText(body.promotedToClass, 100),
            toOptionalText(body.previousSchoolName, 200),
            toOptionalText(body.remarks, 500),
            actor.userId,
            Boolean(body.isLocked),
            new Date(),
          ],
          client,
        );
      }

      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: 'RECORD_ACADEMIC_HISTORY',
          targetType: 'StudentAcademicHistory',
          targetLabel: `${stu.FirstName} ${stu.LastName} (${stu.AdmissionNo}) - ${className} (${academicYear})`,
          schoolId,
          ipAddress: actor.ipAddress,
        },
        client,
      );
      return id;
    });

    res.status(201).json({ id: historyId, studentId, academicYear, className });
  }),
);

// 10. Lock/Unlock Verified Historical Record
alumniRouter.patch(
  '/academic-history/:historyId/lock',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const historyId = assertUuid(req.params.historyId, 'historyId');
    const actor = req.currentUser!;
    const isLocked = Boolean(req.body?.isLocked);

    const updated = await queryOne<{ Id: string; StudentId: string; ClassName: string; AcademicYear: string }>(
      `UPDATE student_academic_history
          SET "IsLocked" = $1, "UpdatedAtUtc" = $2
        WHERE "Id" = $3 AND "SchoolId" = $4
        RETURNING "Id", "StudentId", "ClassName", "AcademicYear"`,
      [isLocked, new Date(), historyId, schoolId],
    );
    if (!updated) throw new HttpError(404, 'Academic history record not found.', 'NOT_FOUND');

    await writeAuditLog({
      actorUserId: actor.userId,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: isLocked ? 'LOCK_ACADEMIC_HISTORY' : 'UNLOCK_ACADEMIC_HISTORY',
      targetType: 'StudentAcademicHistory',
      targetLabel: `${updated.StudentId} - ${updated.ClassName} (${updated.AcademicYear})`,
      schoolId,
      ipAddress: actor.ipAddress,
    });

    res.json({ id: historyId, isLocked });
  }),
);

// 11. Bulk Student Promotion (Preserves full previous academic history, never overwrites)
alumniRouter.post(
  '/promote',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const body = req.body ?? {};
    const rawIds = Array.isArray(body.studentIds) ? body.studentIds : [];
    const studentIds: string[] = rawIds.map((v: unknown) => assertUuid(String(v), 'studentId'));
    const targetClassName = toOptionalText(body.targetClassName, 100);
    const targetSectionName = toOptionalText(body.targetSectionName, 100) || 'A';
    const previousAcademicYear = toOptionalText(body.previousAcademicYear, 60);
    const newAcademicYear = toOptionalText(body.newAcademicYear, 60);
    const promotionDate = isValidIsoDate(body.promotionDate)
      ? body.promotionDate
      : new Date().toISOString().slice(0, 10);

    if (studentIds.length === 0 || !targetClassName || !previousAcademicYear) {
      throw new HttpError(
        400,
        'Select students, previous academic year, and target class to promote.',
        'VALIDATION_ERROR',
      );
    }
    if (studentIds.length > 300) {
      throw new HttpError(400, 'Cannot promote more than 300 students in a single batch.', 'VALIDATION_ERROR');
    }

    const now = new Date();
    const promotedCount = await withTransaction(async (client) => {
      let targetCls = await queryOne<{ Id: string; Name: string }>(
        'SELECT "Id", "Name" FROM class_rooms WHERE "SchoolId" = $1 AND LOWER("Name") = LOWER($2) LIMIT 1',
        [schoolId, targetClassName],
        client,
      );
      if (!targetCls) {
        targetCls = { Id: crypto.randomUUID(), Name: targetClassName };
        await query(
          `INSERT INTO class_rooms ("Id", "SchoolId", "Name", "NumericGrade", "CreatedAtUtc") VALUES ($1,$2,$3,1,$4)`,
          [targetCls.Id, schoolId, targetCls.Name, now],
          client,
        );
      }

      let targetSec = await queryOne<{ Id: string; Name: string }>(
        'SELECT "Id", "Name" FROM sections WHERE "ClassRoomId" = $1 AND LOWER("Name") = LOWER($2) LIMIT 1',
        [targetCls.Id, targetSectionName],
        client,
      );
      if (!targetSec) {
        targetSec = { Id: crypto.randomUUID(), Name: targetSectionName };
        await query(
          `INSERT INTO sections ("Id", "SchoolId", "ClassRoomId", "Name", "Capacity", "CreatedAtUtc") VALUES ($1,$2,$3,$4,40,$5)`,
          [targetSec.Id, schoolId, targetCls.Id, targetSec.Name, now],
          client,
        );
      }

      const students = await query<{
        Id: string;
        AdmissionNo: string;
        ClassRoomId: string;
        SectionId: string;
        ClassName: string;
        SectionName: string;
        RollNo: string;
      }>(
        `SELECT s."Id", s."AdmissionNo", s."ClassRoomId", s."SectionId",
                c."Name" AS "ClassName", sec."Name" AS "SectionName", s."RollNo"
           FROM students s
           JOIN class_rooms c ON c."Id" = s."ClassRoomId"
           JOIN sections sec ON sec."Id" = s."SectionId"
          WHERE s."SchoolId" = $1 AND s."Id" = ANY($2::uuid[]) AND s."Status" = 'Active'
          FOR UPDATE OF s`,
        [schoolId, studentIds],
        client,
      );

      for (const s of students) {
        await createHistorySnapshotTx(client, {
          schoolId,
          studentId: s.Id,
          academicYear: previousAcademicYear,
          classRoomId: s.ClassRoomId,
          className: s.ClassName,
          sectionId: s.SectionId,
          sectionName: s.SectionName,
          rollNo: s.RollNo,
          enrollmentType: 'Promoted',
          promotionDate,
          promotedToClass: `${targetCls.Name} · ${targetSec.Name}`,
          remarks: `Promoted from ${s.ClassName} to ${targetCls.Name}`,
          isLocked: true,
          recordedByUserId: actor.userId,
        });

        await query(
          `UPDATE students
              SET "ClassRoomId" = $1, "SectionId" = $2,
                  "AdmissionClassName" = COALESCE("AdmissionClassName", $3),
                  "LastClassName" = $4, "LastSectionName" = $5,
                  "LastAcademicYear" = $6, "UpdatedAtUtc" = $7
            WHERE "Id" = $8 AND "SchoolId" = $9`,
          [
            targetCls.Id,
            targetSec.Id,
            s.ClassName,
            targetCls.Name,
            targetSec.Name,
            newAcademicYear || previousAcademicYear,
            now,
            s.Id,
            schoolId,
          ],
          client,
        );
      }

      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: 'PROMOTE_STUDENTS_BATCH',
          targetType: 'Student',
          targetLabel: `${students.length} students -> ${targetCls.Name} (${previousAcademicYear})`,
          schoolId,
          ipAddress: actor.ipAddress,
        },
        client,
      );

      return students.length;
    });

    res.json({ promotedCount, targetClassName, targetSectionName, promotionDate });
  }),
);

// 12. Certificates & Transcripts List
alumniRouter.get(
  '/certificates',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 15));

    const conditions: string[] = [`sc."SchoolId" = $1`];
    const params: unknown[] = [schoolId];

    const studentId = String(req.query.studentId ?? '').trim();
    if (studentId) {
      assertUuid(studentId, 'studentId');
      params.push(studentId);
      conditions.push(`sc."StudentId" = $${params.length}`);
    }
    const documentType = String(req.query.documentType ?? '').trim();
    if (documentType && (CERTIFICATE_DOCUMENT_TYPES as readonly string[]).includes(documentType)) {
      params.push(documentType);
      conditions.push(`sc."DocumentType" = $${params.length}`);
    }
    const verificationStatus = String(req.query.verificationStatus ?? '').trim();
    if (verificationStatus && ['Valid', 'Superseded', 'Revoked'].includes(verificationStatus)) {
      params.push(verificationStatus);
      conditions.push(`sc."VerificationStatus" = $${params.length}`);
    }
    const academicYear = String(req.query.academicYear ?? '').trim();
    if (academicYear) {
      params.push(academicYear);
      conditions.push(`sc."AcademicYear" = $${params.length}`);
    }
    const search = String(req.query.search ?? '').trim();
    if (search) {
      params.push(`%${search}%`);
      const p = `$${params.length}`;
      conditions.push(
        `(sc."CertificateNo" ILIKE ${p} OR s."FirstName" ILIKE ${p} OR s."LastName" ILIKE ${p} OR s."AdmissionNo" ILIKE ${p} OR COALESCE(s."RegistrationNo", '') ILIKE ${p})`,
      );
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const countRow = await queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS count
         FROM student_certificates sc
         JOIN students s ON s."Id" = sc."StudentId"
         ${whereClause}`,
      params,
    );
    const totalCount = Number(countRow?.count ?? 0);

    const rows = await query<{
      Id: string;
      StudentId: string;
      AdmissionNo: string;
      RegistrationNo: string | null;
      FirstName: string;
      LastName: string;
      StudentStatus: string;
      PhotoUrl: string | null;
      DocumentType: string;
      CertificateNo: string;
      AcademicYear: string | null;
      ClassName: string | null;
      ExaminationId: string | null;
      IssueDate: Date | string;
      IssuedByName: string;
      VerificationStatus: string;
      ReissuedFromId: string | null;
      ReissueReason: string | null;
      Remarks: string | null;
      CreatedAtUtc: Date;
    }>(
      `SELECT sc."Id", sc."StudentId", s."AdmissionNo", s."RegistrationNo",
              s."FirstName", s."LastName", s."Status" AS "StudentStatus",
              COALESCE(NULLIF(s."PhotoUrl", ''), u."PhotoUrl") AS "PhotoUrl",
              sc."DocumentType", sc."CertificateNo", sc."AcademicYear", sc."ClassName",
              sc."ExaminationId", sc."IssueDate", sc."IssuedByName", sc."VerificationStatus",
              sc."ReissuedFromId", sc."ReissueReason", sc."Remarks", sc."CreatedAtUtc"
         FROM student_certificates sc
         JOIN students s ON s."Id" = sc."StudentId"
         LEFT JOIN app_users u ON u."Id" = s."UserId"
         ${whereClause}
         ORDER BY sc."CreatedAtUtc" DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, (page - 1) * pageSize],
    );

    res.json({
      items: rows.map((c) => ({
        id: c.Id,
        studentId: c.StudentId,
        admissionNo: c.AdmissionNo,
        registrationNo: c.RegistrationNo,
        studentName: `${c.FirstName} ${c.LastName}`,
        studentStatus: c.StudentStatus,
        photoUrl: c.PhotoUrl ?? null,
        documentType: c.DocumentType,
        certificateNo: c.CertificateNo,
        academicYear: c.AcademicYear,
        className: c.ClassName,
        examinationId: c.ExaminationId,
        issueDate: toDateStr(c.IssueDate) || '',
        issuedByName: c.IssuedByName,
        verificationStatus: c.VerificationStatus,
        reissuedFromId: c.ReissuedFromId,
        reissueReason: c.ReissueReason,
        remarks: c.Remarks,
        createdAt: new Date(c.CreatedAtUtc).toISOString(),
      })),
      totalCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    });
  }),
);

// 13. Certificate Detail with Verified Payload Snapshot
alumniRouter.get(
  '/certificates/:certificateId',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const certificateId = assertUuid(req.params.certificateId, 'certificateId');

    const row = await queryOne<{
      Id: string;
      StudentId: string;
      DocumentType: string;
      CertificateNo: string;
      AcademicYear: string | null;
      ClassName: string | null;
      ExaminationId: string | null;
      IssueDate: Date | string;
      IssuedByName: string;
      VerificationStatus: string;
      ReissuedFromId: string | null;
      ReissueReason: string | null;
      Remarks: string | null;
      PayloadSnapshot: Record<string, unknown>;
      CreatedAtUtc: Date;
    }>(
      `SELECT "Id", "StudentId", "DocumentType", "CertificateNo", "AcademicYear", "ClassName",
              "ExaminationId", "IssueDate", "IssuedByName", "VerificationStatus",
              "ReissuedFromId", "ReissueReason", "Remarks", "PayloadSnapshot", "CreatedAtUtc"
         FROM student_certificates
        WHERE "Id" = $1 AND "SchoolId" = $2
        LIMIT 1`,
      [certificateId, schoolId],
    );
    if (!row) throw new HttpError(404, 'Certificate record not found.', 'NOT_FOUND');

    res.json({
      id: row.Id,
      studentId: row.StudentId,
      documentType: row.DocumentType,
      certificateNo: row.CertificateNo,
      academicYear: row.AcademicYear,
      className: row.ClassName,
      examinationId: row.ExaminationId,
      issueDate: toDateStr(row.IssueDate) || '',
      issuedByName: row.IssuedByName,
      verificationStatus: row.VerificationStatus,
      reissuedFromId: row.ReissuedFromId,
      reissueReason: row.ReissueReason,
      remarks: row.Remarks,
      snapshot: row.PayloadSnapshot,
      createdAt: new Date(row.CreatedAtUtc).toISOString(),
    });
  }),
);

// Helper to build verified immutable snapshot from REAL PostgreSQL records
async function buildVerifiedCertificateSnapshot(
  client: PoolClient,
  schoolId: string,
  studentId: string,
  documentType: DocumentType,
  examinationId: string | null,
  academicYear: string | null,
  className: string | null,
  issueDate: string,
  remarks: string | null,
) {
  const school = await queryOne<{
    SchoolName: string;
    Address: string;
    Phone: string;
    Email: string;
    LogoUrl: string | null;
    PrincipalName: string | null;
    PanNo: string | null;
    DateCalendarMode: string;
    ResultHeaderNote: string | null;
  }>(
    `SELECT "SchoolName", "Address", "Phone", "Email", "LogoUrl", "PrincipalName",
            "PanNo", "DateCalendarMode", "ResultHeaderNote"
       FROM school_tenants WHERE "Id" = $1 LIMIT 1`,
    [schoolId],
    client,
  );
  if (!school) throw new HttpError(404, 'School tenant not found.', 'NOT_FOUND');

  const stu = await queryOne<{
    Id: string;
    AdmissionNo: string;
    RegistrationNo: string | null;
    FirstName: string;
    LastName: string;
    Gender: string;
    DateOfBirth: Date | string;
    GuardianName: string;
    GuardianPhone: string;
    PhotoUrl: string | null;
    Status: string;
    ClassName: string;
    SectionName: string;
    RollNo: string;
    LastClassName: string | null;
    LastSectionName: string | null;
    LastAcademicYear: string | null;
    PassedOutYear: number | null;
    GraduationYear: number | null;
    AdmissionDate: Date | string | null;
    LeavingDate: Date | string | null;
    LeavingReason: string | null;
    TransferToSchool: string | null;
    FinalResultSummary: string | null;
    CreatedAtUtc: Date;
  }>(
    `SELECT s."Id", s."AdmissionNo", s."RegistrationNo", s."FirstName", s."LastName",
            s."Gender", s."DateOfBirth", s."GuardianName", s."GuardianPhone",
            COALESCE(NULLIF(s."PhotoUrl", ''), u."PhotoUrl") AS "PhotoUrl",
            s."Status", c."Name" AS "ClassName", sec."Name" AS "SectionName", s."RollNo",
            s."LastClassName", s."LastSectionName", s."LastAcademicYear",
            s."PassedOutYear", s."GraduationYear", s."AdmissionDate",
            s."LeavingDate", s."LeavingReason", s."TransferToSchool", s."FinalResultSummary", s."CreatedAtUtc"
       FROM students s
       JOIN class_rooms c ON c."Id" = s."ClassRoomId"
       JOIN sections sec ON sec."Id" = s."SectionId"
       LEFT JOIN app_users u ON u."Id" = s."UserId"
      WHERE s."Id" = $1 AND s."SchoolId" = $2
      LIMIT 1`,
    [studentId, schoolId],
    client,
  );
  if (!stu) throw new HttpError(404, 'Student record not found.', 'NOT_FOUND');

  const verifiedExams = await fetchPublishedExamResultsForStudent(
    schoolId,
    studentId,
    documentType === 'ClassMarksheet' ? examinationId : null,
    client,
  );

  // Strict guard: never generate fake academic results
  if (
    (documentType === 'AcademicTranscript' || documentType === 'ClassMarksheet') &&
    verifiedExams.length === 0
  ) {
    throw new HttpError(
      400,
      'Cannot issue an official transcript or marksheet without verified published examination records for this student.',
      'NO_VERIFIED_RESULTS',
    );
  }

  return {
    school: {
      schoolName: school.SchoolName,
      address: school.Address,
      phone: school.Phone,
      email: school.Email,
      logoUrl: school.LogoUrl,
      principalName: school.PrincipalName,
      panNo: school.PanNo,
      dateCalendarMode: school.DateCalendarMode,
      resultHeaderNote: school.ResultHeaderNote,
    },
    student: {
      id: stu.Id,
      admissionNo: stu.AdmissionNo,
      registrationNo: stu.RegistrationNo,
      fullName: `${stu.FirstName} ${stu.LastName}`,
      gender: stu.Gender,
      dateOfBirth: toDateStr(stu.DateOfBirth),
      guardianName: stu.GuardianName,
      guardianPhone: stu.GuardianPhone,
      photoUrl: stu.PhotoUrl,
      status: stu.Status,
      className: className || stu.LastClassName || stu.ClassName,
      sectionName: stu.LastSectionName || stu.SectionName,
      rollNo: stu.RollNo,
      academicYear: academicYear || stu.LastAcademicYear || null,
      admissionDate: toDateStr(stu.AdmissionDate) || toDateStr(stu.CreatedAtUtc),
      leavingDate: toDateStr(stu.LeavingDate),
      leavingReason: stu.LeavingReason,
      transferToSchool: stu.TransferToSchool,
      passedOutYear: stu.PassedOutYear,
      graduationYear: stu.GraduationYear,
      finalResultSummary: stu.FinalResultSummary,
    },
    issueDate,
    remarks,
    exams: verifiedExams,
  };
}

// 14. Issue Official Certificate or Transcript
alumniRouter.post(
  '/certificates',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const body = req.body ?? {};
    const studentId = assertUuid(String(body.studentId ?? ''), 'studentId');
    const documentType = String(body.documentType ?? '').trim() as DocumentType;
    if (!(CERTIFICATE_DOCUMENT_TYPES as readonly string[]).includes(documentType)) {
      throw new HttpError(400, 'Invalid document type.', 'VALIDATION_ERROR');
    }

    const issueDate = isValidIsoDate(body.issueDate)
      ? body.issueDate
      : new Date().toISOString().slice(0, 10);
    const examinationId = body.examinationId ? assertUuid(String(body.examinationId), 'examinationId') : null;
    const academicYear = toOptionalText(body.academicYear, 60);
    const className = toOptionalText(body.className, 100);
    const remarks = toOptionalText(body.remarks, 500);
    const requestedNo = toOptionalText(body.certificateNo, 64);
    const certificateNo = requestedNo
      ? requestedNo.toUpperCase()
      : buildGeneratedCertificateNo(documentType, issueDate);

    const created = await withTransaction(async (client) => {
      const dup = await queryOne<{ Id: string }>(
        'SELECT "Id" FROM student_certificates WHERE "SchoolId" = $1 AND UPPER("CertificateNo") = UPPER($2) LIMIT 1',
        [schoolId, certificateNo],
        client,
      );
      if (dup) {
        throw new HttpError(
          409,
          `Certificate number '${certificateNo}' already exists.`,
          'DUPLICATE_CERTIFICATE_NO',
        );
      }

      const snapshot = await buildVerifiedCertificateSnapshot(
        client,
        schoolId,
        studentId,
        documentType,
        examinationId,
        academicYear,
        className,
        issueDate,
        remarks,
      );

      const id = crypto.randomUUID();
      await query(
        `INSERT INTO student_certificates (
          "Id", "SchoolId", "StudentId", "DocumentType", "CertificateNo",
          "AcademicYear", "ClassName", "ExaminationId", "IssueDate",
          "IssuedByUserId", "IssuedByName", "VerificationStatus",
          "Remarks", "PayloadSnapshot", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::date,$10,$11,'Valid',$12,$13::jsonb,$14)`,
        [
          id,
          schoolId,
          studentId,
          documentType,
          certificateNo,
          snapshot.student.academicYear,
          snapshot.student.className,
          examinationId,
          issueDate,
          actor.userId,
          actor.username,
          remarks,
          JSON.stringify(snapshot),
          new Date(),
        ],
        client,
      );

      if (documentType === 'TransferCertificate') {
        await query(
          `UPDATE students SET "TransferCertificateNo" = $1, "UpdatedAtUtc" = $2 WHERE "Id" = $3 AND "SchoolId" = $4`,
          [certificateNo, new Date(), studentId, schoolId],
          client,
        );
      }

      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: 'ISSUE_STUDENT_CERTIFICATE',
          targetType: 'StudentCertificate',
          targetLabel: `${documentType} ${certificateNo} (${snapshot.student.admissionNo})`,
          schoolId,
          ipAddress: actor.ipAddress,
        },
        client,
      );

      return { id, certificateNo, snapshot };
    });

    res.status(201).json({
      id: created.id,
      studentId,
      documentType,
      certificateNo: created.certificateNo,
      issueDate,
      issuedByName: actor.username,
      verificationStatus: 'Valid',
      snapshot: created.snapshot,
    });
  }),
);

// 15. Reissue Certificate (Supersedes previous, preserves complete audit & reissue history)
alumniRouter.post(
  '/certificates/:certificateId/reissue',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const certificateId = assertUuid(req.params.certificateId, 'certificateId');
    const actor = req.currentUser!;
    const reissueReason = toOptionalText(req.body?.reason, 400);
    if (!reissueReason || reissueReason.length < 3) {
      throw new HttpError(400, 'Please provide a reason for reissuing this document.', 'VALIDATION_ERROR');
    }

    const issueDate = isValidIsoDate(req.body?.issueDate)
      ? req.body.issueDate
      : new Date().toISOString().slice(0, 10);
    const requestedNo = toOptionalText(req.body?.certificateNo, 64);

    const created = await withTransaction(async (client) => {
      const original = await queryOne<{
        Id: string;
        StudentId: string;
        DocumentType: DocumentType;
        CertificateNo: string;
        AcademicYear: string | null;
        ClassName: string | null;
        ExaminationId: string | null;
        Remarks: string | null;
      }>(
        `SELECT "Id", "StudentId", "DocumentType", "CertificateNo", "AcademicYear", "ClassName", "ExaminationId", "Remarks"
           FROM student_certificates
          WHERE "Id" = $1 AND "SchoolId" = $2
          FOR UPDATE`,
        [certificateId, schoolId],
        client,
      );
      if (!original) throw new HttpError(404, 'Original certificate not found.', 'NOT_FOUND');

      const newNo = requestedNo
        ? requestedNo.toUpperCase()
        : buildGeneratedCertificateNo(original.DocumentType, issueDate);

      const dup = await queryOne<{ Id: string }>(
        'SELECT "Id" FROM student_certificates WHERE "SchoolId" = $1 AND UPPER("CertificateNo") = UPPER($2) LIMIT 1',
        [schoolId, newNo],
        client,
      );
      if (dup) {
        throw new HttpError(409, `Certificate number '${newNo}' already exists.`, 'DUPLICATE_CERTIFICATE_NO');
      }

      const snapshot = await buildVerifiedCertificateSnapshot(
        client,
        schoolId,
        original.StudentId,
        original.DocumentType,
        original.ExaminationId,
        original.AcademicYear,
        original.ClassName,
        issueDate,
        toOptionalText(req.body?.remarks, 500) ?? original.Remarks,
      );

      await query(
        `UPDATE student_certificates SET "VerificationStatus" = 'Superseded', "UpdatedAtUtc" = $1 WHERE "Id" = $2 AND "SchoolId" = $3`,
        [new Date(), original.Id, schoolId],
        client,
      );

      const newId = crypto.randomUUID();
      await query(
        `INSERT INTO student_certificates (
          "Id", "SchoolId", "StudentId", "DocumentType", "CertificateNo",
          "AcademicYear", "ClassName", "ExaminationId", "IssueDate",
          "IssuedByUserId", "IssuedByName", "VerificationStatus",
          "ReissuedFromId", "ReissueReason", "Remarks", "PayloadSnapshot", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::date,$10,$11,'Valid',$12,$13,$14,$15::jsonb,$16)`,
        [
          newId,
          schoolId,
          original.StudentId,
          original.DocumentType,
          newNo,
          original.AcademicYear,
          original.ClassName,
          original.ExaminationId,
          issueDate,
          actor.userId,
          actor.username,
          original.Id,
          reissueReason,
          toOptionalText(req.body?.remarks, 500) ?? original.Remarks,
          JSON.stringify(snapshot),
          new Date(),
        ],
        client,
      );

      if (original.DocumentType === 'TransferCertificate') {
        await query(
          `UPDATE students SET "TransferCertificateNo" = $1, "UpdatedAtUtc" = $2 WHERE "Id" = $3 AND "SchoolId" = $4`,
          [newNo, new Date(), original.StudentId, schoolId],
          client,
        );
      }

      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: 'REISSUE_STUDENT_CERTIFICATE',
          targetType: 'StudentCertificate',
          targetLabel: `${original.DocumentType} ${original.CertificateNo} -> ${newNo} (${snapshot.student.admissionNo})`,
          schoolId,
          ipAddress: actor.ipAddress,
        },
        client,
      );

      return { id: newId, certificateNo: newNo, documentType: original.DocumentType, studentId: original.StudentId, snapshot };
    });

    res.status(201).json({
      id: created.id,
      studentId: created.studentId,
      documentType: created.documentType,
      certificateNo: created.certificateNo,
      reissuedFromId: certificateId,
      reissueReason,
      issueDate,
      issuedByName: actor.username,
      verificationStatus: 'Valid',
      snapshot: created.snapshot,
    });
  }),
);

// 16. Update Certificate Verification Status (Valid / Revoked)
alumniRouter.patch(
  '/certificates/:certificateId/status',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const certificateId = assertUuid(req.params.certificateId, 'certificateId');
    const actor = req.currentUser!;
    const verificationStatus = String(req.body?.verificationStatus ?? '').trim();
    if (!['Valid', 'Revoked'].includes(verificationStatus)) {
      throw new HttpError(400, 'Status must be Valid or Revoked.', 'VALIDATION_ERROR');
    }
    const reason = toOptionalText(req.body?.reason, 300);

    const updated = await queryOne<{ Id: string; CertificateNo: string; DocumentType: string }>(
      `UPDATE student_certificates
          SET "VerificationStatus" = $1, "UpdatedAtUtc" = $2
        WHERE "Id" = $3 AND "SchoolId" = $4
        RETURNING "Id", "CertificateNo", "DocumentType"`,
      [verificationStatus, new Date(), certificateId, schoolId],
    );
    if (!updated) throw new HttpError(404, 'Certificate record not found.', 'NOT_FOUND');

    await writeAuditLog({
      actorUserId: actor.userId,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: verificationStatus === 'Revoked' ? 'REVOKE_STUDENT_CERTIFICATE' : 'RESTORE_STUDENT_CERTIFICATE',
      targetType: 'StudentCertificate',
      targetLabel: `${updated.DocumentType} ${updated.CertificateNo}${reason ? ` - ${reason}` : ''}`,
      schoolId,
      ipAddress: actor.ipAddress,
    });

    res.json({ id: certificateId, verificationStatus });
  }),
);
