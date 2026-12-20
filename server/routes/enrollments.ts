import crypto from 'node:crypto';
import { Router } from 'express';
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

export const ENROLLMENT_STATUSES = [
  'Active',
  'Completed',
  'Retained',
  'Transferred',
  'Discontinued',
  'Graduated',
] as const;

export const PROMOTION_OUTCOMES = [
  'Promoted',
  'Retained',
  'Transferred',
  'Discontinued',
  'Graduated',
] as const;

export const PROMOTION_STATUS_VALUES = [
  'Enrolled',
  'Pending',
  'Promoted',
  'Retained',
  'Transferred',
  'Discontinued',
  'Graduated',
] as const;

export type PromotionOutcome = (typeof PROMOTION_OUTCOMES)[number];

export interface PromotionRuleInput {
  studentId: string;
  studentName: string;
  currentEnrollmentStatus: string;
  currentPromotionStatus: string;
  isLocked: boolean;
  currentGrade: number;
  targetGrade: number | null;
  finalGrade: number;
  outcome: PromotionOutcome;
  hasTargetEnrollment: boolean;
  latestExamStatus: 'Pass' | 'Fail' | 'None';
  overrideFailedGuard?: boolean;
  targetRollNo?: string | null;
  duplicateRollInBatch?: boolean;
  duplicateRollInTarget?: boolean;
  remarks?: string | null;
}

export interface PromotionRuleResult {
  valid: boolean;
  createsNewEnrollment: boolean;
  nextStudentStatus: 'Active' | 'Transferred' | 'Discontinued' | 'Graduated';
  errors: string[];
  warnings: string[];
}

/**
 * Pure business-rule validator for yearly student promotion decisions.
 * Never mutates identity; enforces progression, retention, graduation, and duplicate-enrollment rules.
 */
export function evaluatePromotionRule(input: PromotionRuleInput): PromotionRuleResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const createsNewEnrollment = input.outcome === 'Promoted' || input.outcome === 'Retained';

  let nextStudentStatus: PromotionRuleResult['nextStudentStatus'] = 'Active';
  if (input.outcome === 'Transferred') nextStudentStatus = 'Transferred';
  else if (input.outcome === 'Discontinued') nextStudentStatus = 'Discontinued';
  else if (input.outcome === 'Graduated') nextStudentStatus = 'Graduated';

  if (input.isLocked) {
    errors.push(
      `Enrollment for ${input.studentName} is already finalized (${input.currentPromotionStatus}). Use Audited Correction if an authorized adjustment is required.`,
    );
  }

  if (
    input.currentEnrollmentStatus === 'Transferred' ||
    input.currentEnrollmentStatus === 'Discontinued' ||
    input.currentEnrollmentStatus === 'Graduated'
  ) {
    errors.push(
      `${input.studentName} is already marked ${input.currentEnrollmentStatus} and cannot receive a new yearly promotion decision.`,
    );
  }

  if (createsNewEnrollment) {
    if (input.hasTargetEnrollment) {
      errors.push(
        `${input.studentName} already has an enrollment record in the target academic year (duplicate enrollment blocked).`,
      );
    }
    if (input.targetGrade === null || Number.isNaN(input.targetGrade)) {
      errors.push(`Target class is required when outcome is ${input.outcome}.`);
    } else if (input.outcome === 'Promoted') {
      if (input.currentGrade >= input.finalGrade) {
        errors.push(
          `${input.studentName} is in the school's final grade (Grade ${input.currentGrade} / Final Grade ${input.finalGrade}). Mark as Graduated or Retained instead of promoting further.`,
        );
      } else if (input.targetGrade <= input.currentGrade) {
        errors.push(
          `Cannot promote ${input.studentName} from Grade ${input.currentGrade} to Grade ${input.targetGrade}. Promotion must move to a higher grade.`,
        );
      } else if (input.targetGrade - input.currentGrade > 1) {
        warnings.push(
          `Double promotion detected: Grade ${input.currentGrade} to Grade ${input.targetGrade}. Please verify before confirming.`,
        );
      }
      if (input.latestExamStatus === 'Fail') {
        if (input.overrideFailedGuard) {
          warnings.push(
            `${input.studentName} has a failing latest exam result (manual override applied).`,
          );
        } else {
          errors.push(
            `${input.studentName} has a failing latest exam result and cannot be auto-promoted. Mark as Retained or enable explicit admin override with remarks.`,
          );
        }
      } else if (input.latestExamStatus === 'None') {
        warnings.push(`No published examination result found for ${input.studentName} in the current academic year.`);
      }
    } else if (input.outcome === 'Retained') {
      if (input.targetGrade !== input.currentGrade) {
        errors.push(
          `Retained student ${input.studentName} must remain in the same grade (Grade ${input.currentGrade}), not Grade ${input.targetGrade}.`,
        );
      }
    }

    if (input.duplicateRollInBatch) {
      errors.push(`Duplicate roll number '${input.targetRollNo ?? ''}' assigned within this promotion batch for the same class/section.`);
    }
    if (input.duplicateRollInTarget) {
      errors.push(`Roll number '${input.targetRollNo ?? ''}' already exists in the target class/section for the target academic year.`);
    }
  } else if (input.outcome === 'Graduated') {
    if (input.currentGrade < input.finalGrade) {
      warnings.push(
        `${input.studentName} is in Grade ${input.currentGrade}, below configured final grade ${input.finalGrade}. Confirm graduation only if completing an exit level.`,
      );
    }
    if (input.latestExamStatus === 'Fail') {
      warnings.push(`${input.studentName} has a failing latest exam result. Confirm graduation decision carefully.`);
    }
  } else if (input.outcome === 'Transferred' || input.outcome === 'Discontinued') {
    if (input.hasTargetEnrollment) {
      warnings.push(`Student already has an enrollment in target year; it will not be deleted automatically.`);
    }
    warnings.push(`${input.studentName} will not receive a new academic year enrollment and portal login will be deactivated.`);
  }

  return {
    valid: errors.length === 0,
    createsNewEnrollment,
    nextStudentStatus,
    errors,
    warnings,
  };
}

function toDateStr(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

async function resolveFinalGrade(
  schoolId: string,
  client?: Parameters<Parameters<typeof withTransaction>[0]>[0],
): Promise<number> {
  const school = await queryOne<{ FinalGrade: number | null }>(
    'SELECT "FinalGrade" FROM school_tenants WHERE "Id" = $1',
    [schoolId],
    client,
  );
  if (school?.FinalGrade && Number.isInteger(Number(school.FinalGrade)) && Number(school.FinalGrade) > 0) {
    return Number(school.FinalGrade);
  }
  const maxRow = await queryOne<{ MaxGrade: string | null }>(
    'SELECT MAX("NumericGrade")::text AS "MaxGrade" FROM class_rooms WHERE "SchoolId" = $1',
    [schoolId],
    client,
  );
  const maxGrade = Number(maxRow?.MaxGrade ?? 10);
  return Number.isFinite(maxGrade) && maxGrade > 0 ? maxGrade : 10;
}

async function computeLatestExamStatusMap(
  schoolId: string,
  sessionId: string,
  studentIds: string[],
  client?: Parameters<Parameters<typeof withTransaction>[0]>[0],
): Promise<Map<string, { status: 'Pass' | 'Fail' | 'None'; percentage: number | null; grade: string | null; totalMarks: number | null; maxMarks: number | null }>> {
  const map = new Map<
    string,
    { status: 'Pass' | 'Fail' | 'None'; percentage: number | null; grade: string | null; totalMarks: number | null; maxMarks: number | null }
  >();
  if (studentIds.length === 0) return map;

  const rows = await query<{
    StudentId: string;
    ExamDate: Date | string;
    TotalObtained: string;
    MaxTotal: string;
    AnyFailed: boolean;
  }>(
    `SELECT DISTINCT ON (m."StudentId")
            m."StudentId",
            ex."StartDate" AS "ExamDate",
            SUM(CASE WHEN m."IsAbsent" THEN 0 ELSE m."MarksObtained" END)::text AS "TotalObtained",
            SUM(COALESCE(es."MaxMarks", sub."FullMarks", 100))::text AS "MaxTotal",
            BOOL_OR(m."IsAbsent" OR m."MarksObtained" < COALESCE(es."PassMarks", sub."PassMarks", 40)) AS "AnyFailed"
       FROM exam_marks m
       JOIN exam_subjects es ON es."Id" = m."ExamSubjectId"
       JOIN examinations ex ON ex."Id" = es."ExaminationId"
       JOIN subjects sub ON sub."Id" = es."SubjectId"
      WHERE m."SchoolId" = $1
        AND m."StudentId" = ANY($2::uuid[])
        AND COALESCE(m."IsPublished", false) = true
        AND (m."AcademicSessionId" = $3 OR ex."AcademicSessionId" = $3)
      GROUP BY m."StudentId", ex."Id", ex."StartDate"
      ORDER BY m."StudentId", ex."StartDate" DESC`,
    [schoolId, studentIds, sessionId],
    client,
  );

  for (const r of rows) {
    const total = Number(r.TotalObtained) || 0;
    const maxTotal = Number(r.MaxTotal) || 0;
    const pct = maxTotal > 0 ? Math.round((total * 1000) / maxTotal) / 10 : null;
    let grade: string | null = null;
    if (pct !== null) {
      if (pct >= 90) grade = 'A+';
      else if (pct >= 80) grade = 'A';
      else if (pct >= 70) grade = 'B+';
      else if (pct >= 60) grade = 'B';
      else if (pct >= 50) grade = 'C+';
      else if (pct >= 40) grade = 'C';
      else grade = 'F';
    }
    map.set(r.StudentId, {
      status: r.AnyFailed ? 'Fail' : 'Pass',
      percentage: pct,
      grade,
      totalMarks: total,
      maxMarks: maxTotal,
    });
  }

  return map;
}

interface PromotionDecisionPayload {
  enrollmentId: string;
  outcome: PromotionOutcome;
  targetClassRoomId?: string | null;
  targetSectionId?: string | null;
  targetRollNo?: string | null;
  remarks?: string | null;
  overrideFailedGuard?: boolean;
  transferToSchool?: string | null;
  transferCertificateNo?: string | null;
  leavingReason?: string | null;
}

function normalizeOutcome(raw: unknown): PromotionOutcome {
  const val = String(raw ?? '').trim();
  if ((PROMOTION_OUTCOMES as readonly string[]).includes(val)) {
    return val as PromotionOutcome;
  }
  throw new HttpError(
    400,
    `Outcome must be one of: ${PROMOTION_OUTCOMES.join(', ')}.`,
    'VALIDATION_ERROR',
  );
}

interface PreviewItem {
  enrollmentId: string;
  studentId: string;
  admissionNo: string;
  studentName: string;
  photoUrl: string | null;
  currentClassName: string;
  currentSectionName: string;
  currentGrade: number;
  currentRollNo: string;
  outcome: PromotionOutcome;
  targetClassRoomId: string | null;
  targetClassName: string | null;
  targetSectionId: string | null;
  targetSectionName: string | null;
  targetGrade: number | null;
  targetRollNo: string | null;
  latestExamStatus: 'Pass' | 'Fail' | 'None';
  latestExamPercentage: number | null;
  latestExamGrade: string | null;
  createsNewEnrollment: boolean;
  valid: boolean;
  errors: string[];
  warnings: string[];
}

async function buildPromotionPreview(
  schoolId: string,
  fromSessionId: string,
  toSessionId: string,
  decisions: PromotionDecisionPayload[],
  client?: Parameters<Parameters<typeof withTransaction>[0]>[0],
): Promise<{
  finalGrade: number;
  items: PreviewItem[];
  hasBlockingErrors: boolean;
  summary: {
    total: number;
    valid: number;
    blocked: number;
    promoted: number;
    retained: number;
    transferred: number;
    discontinued: number;
    graduated: number;
  };
}> {
  if (decisions.length === 0) {
    throw new HttpError(400, 'Select at least one student to preview promotion.', 'VALIDATION_ERROR');
  }

  const finalGrade = await resolveFinalGrade(schoolId, client);
  const enrollmentIds = decisions.map((d) => assertUuid(String(d.enrollmentId ?? ''), 'enrollmentId'));

  const [sourceRows, classes, sections, targetExistingRows] = await Promise.all([
    query<{
      Id: string;
      StudentId: string;
      AcademicSessionId: string;
      ClassRoomId: string;
      SectionId: string;
      RollNo: string;
      EnrollmentStatus: string;
      PromotionStatus: string;
      IsLocked: boolean;
      AdmissionNo: string;
      FirstName: string;
      LastName: string;
      PhotoUrl: string | null;
      ClassName: string;
      NumericGrade: number;
      SectionName: string;
    }>(
      `SELECT e."Id", e."StudentId", e."AcademicSessionId", e."ClassRoomId", e."SectionId",
              e."RollNo", e."EnrollmentStatus", e."PromotionStatus", e."IsLocked",
              s."AdmissionNo", s."FirstName", s."LastName",
              COALESCE(NULLIF(s."PhotoUrl", ''), u."PhotoUrl") AS "PhotoUrl",
              c."Name" AS "ClassName", c."NumericGrade", sec."Name" AS "SectionName"
         FROM student_enrollments e
         JOIN students s ON s."Id" = e."StudentId"
         LEFT JOIN app_users u ON u."Id" = s."UserId"
         JOIN class_rooms c ON c."Id" = e."ClassRoomId"
         JOIN sections sec ON sec."Id" = e."SectionId"
        WHERE e."SchoolId" = $1 AND e."AcademicSessionId" = $2 AND e."Id" = ANY($3::uuid[])`,
      [schoolId, fromSessionId, enrollmentIds],
      client,
    ),
    query<{ Id: string; Name: string; NumericGrade: number }>(
      'SELECT "Id", "Name", "NumericGrade" FROM class_rooms WHERE "SchoolId" = $1',
      [schoolId],
      client,
    ),
    query<{ Id: string; ClassRoomId: string; Name: string }>(
      'SELECT "Id", "ClassRoomId", "Name" FROM sections WHERE "SchoolId" = $1',
      [schoolId],
      client,
    ),
    query<{ StudentId: string; ClassRoomId: string; SectionId: string; RollNo: string }>(
      `SELECT "StudentId", "ClassRoomId", "SectionId", "RollNo"
         FROM student_enrollments
        WHERE "SchoolId" = $1 AND "AcademicSessionId" = $2`,
      [schoolId, toSessionId],
      client,
    ),
  ]);

  const sourceMap = new Map(sourceRows.map((r) => [r.Id, r]));
  const classMap = new Map(classes.map((c) => [c.Id, c]));
  const sectionMap = new Map(sections.map((s) => [s.Id, s]));
  const targetStudentSet = new Set(targetExistingRows.map((r) => r.StudentId));
  const targetRollSet = new Set(
    targetExistingRows
      .filter((r) => r.RollNo.trim() !== '')
      .map((r) => `${r.ClassRoomId}|${r.SectionId}|${r.RollNo.trim().toLowerCase()}`),
  );

  const studentIds = sourceRows.map((r) => r.StudentId);
  const examMap = await computeLatestExamStatusMap(schoolId, fromSessionId, studentIds, client);

  // Track duplicate roll numbers assigned within this same batch
  const batchRollCounts = new Map<string, number>();
  for (const d of decisions) {
    if (d.outcome !== 'Promoted' && d.outcome !== 'Retained') continue;
    const roll = String(d.targetRollNo ?? '').trim().toLowerCase();
    if (!roll || !d.targetClassRoomId || !d.targetSectionId) continue;
    const key = `${d.targetClassRoomId}|${d.targetSectionId}|${roll}`;
    batchRollCounts.set(key, (batchRollCounts.get(key) ?? 0) + 1);
  }

  const items: PreviewItem[] = [];
  for (const d of decisions) {
    const src = sourceMap.get(d.enrollmentId);
    if (!src) {
      throw new HttpError(404, `Enrollment record not found in source academic year.`, 'ENROLLMENT_NOT_FOUND');
    }

    const outcome = normalizeOutcome(d.outcome);
    const needsTarget = outcome === 'Promoted' || outcome === 'Retained';
    const targetCls = needsTarget && d.targetClassRoomId ? classMap.get(d.targetClassRoomId) ?? null : null;
    const targetSec = needsTarget && d.targetSectionId ? sectionMap.get(d.targetSectionId) ?? null : null;
    const targetRoll = needsTarget ? String(d.targetRollNo ?? '').trim() || src.RollNo || '' : null;

    const sectionMismatch = Boolean(targetCls && targetSec && targetSec.ClassRoomId !== targetCls.Id);
    const rollKey =
      needsTarget && targetCls && targetSec && targetRoll
        ? `${targetCls.Id}|${targetSec.Id}|${targetRoll.toLowerCase()}`
        : null;

    const examMeta = examMap.get(src.StudentId) ?? {
      status: 'None' as const,
      percentage: null,
      grade: null,
      totalMarks: null,
      maxMarks: null,
    };

    const rule = evaluatePromotionRule({
      studentId: src.StudentId,
      studentName: `${src.FirstName} ${src.LastName}`,
      currentEnrollmentStatus: src.EnrollmentStatus,
      currentPromotionStatus: src.PromotionStatus,
      isLocked: src.IsLocked,
      currentGrade: Number(src.NumericGrade),
      targetGrade: targetCls ? Number(targetCls.NumericGrade) : null,
      finalGrade,
      outcome,
      hasTargetEnrollment: targetStudentSet.has(src.StudentId),
      latestExamStatus: examMeta.status,
      overrideFailedGuard: Boolean(d.overrideFailedGuard),
      targetRollNo: targetRoll,
      duplicateRollInBatch: Boolean(rollKey && (batchRollCounts.get(rollKey) ?? 0) > 1),
      duplicateRollInTarget: Boolean(rollKey && targetRollSet.has(rollKey)),
      remarks: d.remarks ?? null,
    });

    const errors = [...rule.errors];
    if (needsTarget && d.targetClassRoomId && !targetCls) {
      errors.push('Selected target class was not found in this school.');
    }
    if (needsTarget && (!targetSec || sectionMismatch)) {
      errors.push('Selected target section does not belong to the selected target class.');
    }

    items.push({
      enrollmentId: src.Id,
      studentId: src.StudentId,
      admissionNo: src.AdmissionNo,
      studentName: `${src.FirstName} ${src.LastName}`,
      photoUrl: src.PhotoUrl ?? null,
      currentClassName: src.ClassName,
      currentSectionName: src.SectionName,
      currentGrade: Number(src.NumericGrade),
      currentRollNo: src.RollNo,
      outcome,
      targetClassRoomId: targetCls?.Id ?? null,
      targetClassName: targetCls?.Name ?? null,
      targetSectionId: targetSec?.Id ?? null,
      targetSectionName: targetSec?.Name ?? null,
      targetGrade: targetCls ? Number(targetCls.NumericGrade) : null,
      targetRollNo: targetRoll,
      latestExamStatus: examMeta.status,
      latestExamPercentage: examMeta.percentage,
      latestExamGrade: examMeta.grade,
      createsNewEnrollment: rule.createsNewEnrollment,
      valid: errors.length === 0,
      errors,
      warnings: rule.warnings,
    });
  }

  const summary = {
    total: items.length,
    valid: items.filter((i) => i.valid).length,
    blocked: items.filter((i) => !i.valid).length,
    promoted: items.filter((i) => i.outcome === 'Promoted').length,
    retained: items.filter((i) => i.outcome === 'Retained').length,
    transferred: items.filter((i) => i.outcome === 'Transferred').length,
    discontinued: items.filter((i) => i.outcome === 'Discontinued').length,
    graduated: items.filter((i) => i.outcome === 'Graduated').length,
  };

  return {
    finalGrade,
    items,
    hasBlockingErrors: summary.blocked > 0,
    summary,
  };
}

export const enrollmentsRouter = Router();
enrollmentsRouter.use(requireAuth);

// 1. List academic sessions with enrollment counts
enrollmentsRouter.get(
  '/sessions',
  requireRoles('admin', 'teacher', 'exam_section', 'accountant', 'hr'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const [sessions, finalGrade] = await Promise.all([
      query<{
        Id: string;
        Name: string;
        StartDate: Date | string;
        EndDate: Date | string;
        IsCurrent: boolean;
        EnrollmentCount: string;
        PendingCount: string;
      }>(
        `SELECT s."Id", s."Name", s."StartDate", s."EndDate", s."IsCurrent",
                (SELECT COUNT(*) FROM student_enrollments e WHERE e."SchoolId" = $1 AND e."AcademicSessionId" = s."Id")::text AS "EnrollmentCount",
                (SELECT COUNT(*) FROM student_enrollments e WHERE e."SchoolId" = $1 AND e."AcademicSessionId" = s."Id" AND e."IsLocked" = false AND e."EnrollmentStatus" = 'Active')::text AS "PendingCount"
           FROM academic_sessions s
          WHERE s."SchoolId" = $1
          ORDER BY s."IsCurrent" DESC, s."StartDate" DESC`,
        [schoolId],
      ),
      resolveFinalGrade(schoolId),
    ]);

    res.json({
      finalGrade,
      sessions: sessions.map((s) => ({
        id: s.Id,
        name: s.Name,
        startDate: toDateStr(s.StartDate) ?? '',
        endDate: toDateStr(s.EndDate) ?? '',
        isCurrent: s.IsCurrent,
        enrollmentCount: Number(s.EnrollmentCount),
        pendingPromotionCount: Number(s.PendingCount),
      })),
    });
  }),
);

// 2. Create academic year (optional atomic activation)
enrollmentsRouter.post(
  '/sessions',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const name = String(req.body?.name ?? '').trim();
    const startDate = String(req.body?.startDate ?? '').trim();
    const endDate = String(req.body?.endDate ?? '').trim();
    const isCurrent = Boolean(req.body?.isCurrent);

    if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      throw new HttpError(400, 'Academic year name and valid YYYY-MM-DD start/end dates are required.', 'VALIDATION_ERROR');
    }
    if (endDate <= startDate) {
      throw new HttpError(400, 'End date must be after start date.', 'VALIDATION_ERROR');
    }

    const id = crypto.randomUUID();
    const now = new Date();
    await withTransaction(async (client) => {
      const dup = await queryOne<{ Id: string }>(
        'SELECT "Id" FROM academic_sessions WHERE "SchoolId" = $1 AND LOWER("Name") = LOWER($2) LIMIT 1',
        [schoolId, name],
        client,
      );
      if (dup) {
        throw new HttpError(409, `Academic year '${name}' already exists.`, 'DUPLICATE_SESSION');
      }
      if (isCurrent) {
        await query(
          'UPDATE academic_sessions SET "IsCurrent" = false, "UpdatedAtUtc" = $1 WHERE "SchoolId" = $2 AND "IsCurrent" = true',
          [now, schoolId],
          client,
        );
        await query(
          'UPDATE school_tenants SET "ActiveSessionName" = $1, "UpdatedAtUtc" = $2 WHERE "Id" = $3',
          [name, now, schoolId],
          client,
        );
      }
      await query(
        `INSERT INTO academic_sessions ("Id", "SchoolId", "Name", "StartDate", "EndDate", "IsCurrent", "CreatedAtUtc")
         VALUES ($1,$2,$3,$4::date,$5::date,$6,$7)`,
        [id, schoolId, name, startDate, endDate, isCurrent, now],
        client,
      );
      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: isCurrent ? 'CREATE_AND_ACTIVATE_ACADEMIC_YEAR' : 'CREATE_ACADEMIC_YEAR',
          targetType: 'AcademicSession',
          targetLabel: name,
          schoolId,
          ipAddress: actor.ipAddress,
        },
        client,
      );
    });

    res.status(201).json({
      id,
      name,
      startDate,
      endDate,
      isCurrent,
      enrollmentCount: 0,
      pendingPromotionCount: 0,
    });
  }),
);

// 3. Activate academic year atomically
enrollmentsRouter.post(
  '/sessions/:sessionId/activate',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const sessionId = assertUuid(req.params.sessionId, 'sessionId');
    const now = new Date();

    const activated = await withTransaction(async (client) => {
      const target = await queryOne<{ Id: string; Name: string; StartDate: Date | string; EndDate: Date | string }>(
        'SELECT "Id", "Name", "StartDate", "EndDate" FROM academic_sessions WHERE "Id" = $1 AND "SchoolId" = $2 FOR UPDATE',
        [sessionId, schoolId],
        client,
      );
      if (!target) {
        throw new HttpError(404, 'Academic year not found.', 'NOT_FOUND');
      }
      await query(
        'UPDATE academic_sessions SET "IsCurrent" = false, "UpdatedAtUtc" = $1 WHERE "SchoolId" = $2 AND "IsCurrent" = true',
        [now, schoolId],
        client,
      );
      await query(
        'UPDATE academic_sessions SET "IsCurrent" = true, "UpdatedAtUtc" = $1 WHERE "Id" = $2 AND "SchoolId" = $3',
        [now, sessionId, schoolId],
        client,
      );
      await query(
        'UPDATE school_tenants SET "ActiveSessionName" = $1, "UpdatedAtUtc" = $2 WHERE "Id" = $3',
        [target.Name, now, schoolId],
        client,
      );
      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: 'ACTIVATE_ACADEMIC_YEAR',
          targetType: 'AcademicSession',
          targetLabel: target.Name,
          schoolId,
          ipAddress: actor.ipAddress,
        },
        client,
      );
      return target;
    });

    res.json({
      id: activated.Id,
      name: activated.Name,
      startDate: toDateStr(activated.StartDate) ?? '',
      endDate: toDateStr(activated.EndDate) ?? '',
      isCurrent: true,
    });
  }),
);

// 4. List/search enrollments for an academic year (never overwrites prior years)
enrollmentsRouter.get(
  '/',
  requireRoles('admin', 'teacher', 'exam_section', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 100));
    let academicSessionId = String(req.query.academicSessionId ?? '').trim();
    const classRoomId = String(req.query.classRoomId ?? '').trim();
    const sectionId = String(req.query.sectionId ?? '').trim();
    const admissionYear = String(req.query.admissionYear ?? '').trim();
    const enrollmentStatus = String(req.query.enrollmentStatus ?? '').trim();
    const promotionStatus = String(req.query.promotionStatus ?? '').trim();
    const search = String(req.query.search ?? '').trim();

    if (!academicSessionId) {
      const current = await queryOne<{ Id: string }>(
        'SELECT "Id" FROM academic_sessions WHERE "SchoolId" = $1 AND "IsCurrent" = true LIMIT 1',
        [schoolId],
      );
      if (!current) {
        res.json({ items: [], totalCount: 0, page, pageSize, totalPages: 1 });
        return;
      }
      academicSessionId = current.Id;
    } else {
      assertUuid(academicSessionId, 'academicSessionId');
    }

    const conditions: string[] = [`e."SchoolId" = $1`, `e."AcademicSessionId" = $2`];
    const params: unknown[] = [schoolId, academicSessionId];

    if (classRoomId) {
      assertUuid(classRoomId, 'classRoomId');
      params.push(classRoomId);
      conditions.push(`e."ClassRoomId" = $${params.length}`);
    }
    if (sectionId) {
      assertUuid(sectionId, 'sectionId');
      params.push(sectionId);
      conditions.push(`e."SectionId" = $${params.length}`);
    }
    if (admissionYear && /^\d{4}$/.test(admissionYear)) {
      params.push(Number(admissionYear));
      conditions.push(
        `COALESCE(s."AdmissionBatchYear", EXTRACT(YEAR FROM COALESCE(s."AdmissionDate", s."CreatedAtUtc"::date))::int) = $${params.length}`,
      );
    }
    if (enrollmentStatus && (ENROLLMENT_STATUSES as readonly string[]).includes(enrollmentStatus)) {
      params.push(enrollmentStatus);
      conditions.push(`e."EnrollmentStatus" = $${params.length}`);
    }
    if (promotionStatus && (PROMOTION_STATUS_VALUES as readonly string[]).includes(promotionStatus)) {
      params.push(promotionStatus);
      conditions.push(`e."PromotionStatus" = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const p = `$${params.length}`;
      conditions.push(
        `(s."AdmissionNo" ILIKE ${p} OR COALESCE(s."RegistrationNo", '') ILIKE ${p} OR s."FirstName" ILIKE ${p} OR s."LastName" ILIKE ${p} OR (s."FirstName" || ' ' || s."LastName") ILIKE ${p} OR e."RollNo" ILIKE ${p})`,
      );
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const countRow = await queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS count
         FROM student_enrollments e
         JOIN students s ON s."Id" = e."StudentId"
         ${whereClause}`,
      params,
    );
    const totalCount = Number(countRow?.count ?? 0);

    const rows = await query<{
      Id: string;
      StudentId: string;
      AcademicSessionId: string;
      AcademicYear: string;
      ClassRoomId: string;
      ClassName: string;
      NumericGrade: number;
      SectionId: string;
      SectionName: string;
      RollNo: string;
      EnrollmentStatus: string;
      PromotionStatus: string;
      EnrollmentDate: Date | string;
      PreviousClassName: string | null;
      PreviousSectionName: string | null;
      IsCurrent: boolean;
      IsLocked: boolean;
      DecisionRemarks: string | null;
      DecidedAtUtc: Date | null;
      AdmissionNo: string;
      RegistrationNo: string | null;
      FirstName: string;
      LastName: string;
      PhotoUrl: string | null;
      StudentStatus: string;
      AdmissionYear: number | null;
    }>(
      `SELECT e."Id", e."StudentId", e."AcademicSessionId", sess."Name" AS "AcademicYear",
              e."ClassRoomId", c."Name" AS "ClassName", c."NumericGrade",
              e."SectionId", sec."Name" AS "SectionName", e."RollNo",
              e."EnrollmentStatus", e."PromotionStatus", e."EnrollmentDate",
              e."PreviousClassName", e."PreviousSectionName",
              e."IsCurrent", e."IsLocked", e."DecisionRemarks", e."DecidedAtUtc",
              s."AdmissionNo", s."RegistrationNo", s."FirstName", s."LastName",
              COALESCE(NULLIF(s."PhotoUrl", ''), u."PhotoUrl") AS "PhotoUrl",
              s."Status" AS "StudentStatus",
              COALESCE(s."AdmissionBatchYear", EXTRACT(YEAR FROM COALESCE(s."AdmissionDate", s."CreatedAtUtc"::date))::int) AS "AdmissionYear"
         FROM student_enrollments e
         JOIN students s ON s."Id" = e."StudentId"
         JOIN academic_sessions sess ON sess."Id" = e."AcademicSessionId"
         JOIN class_rooms c ON c."Id" = e."ClassRoomId"
         JOIN sections sec ON sec."Id" = e."SectionId"
         LEFT JOIN app_users u ON u."Id" = s."UserId"
         ${whereClause}
         ORDER BY c."NumericGrade" ASC, sec."Name" ASC, e."RollNo" ASC, s."FirstName" ASC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, (page - 1) * pageSize],
    );

    const studentIds = rows.map((r) => r.StudentId);
    const examMap = await computeLatestExamStatusMap(schoolId, academicSessionId, studentIds);

    res.json({
      items: rows.map((r) => {
        const exam = examMap.get(r.StudentId);
        return {
          id: r.Id,
          studentId: r.StudentId,
          admissionNo: r.AdmissionNo,
          registrationNo: r.RegistrationNo ?? null,
          studentName: `${r.FirstName} ${r.LastName}`,
          photoUrl: r.PhotoUrl ?? null,
          studentStatus: r.StudentStatus,
          admissionYear: r.AdmissionYear ? Number(r.AdmissionYear) : null,
          academicSessionId: r.AcademicSessionId,
          academicYear: r.AcademicYear,
          classRoomId: r.ClassRoomId,
          className: r.ClassName,
          numericGrade: Number(r.NumericGrade),
          sectionId: r.SectionId,
          sectionName: r.SectionName,
          rollNo: r.RollNo,
          enrollmentStatus: r.EnrollmentStatus,
          promotionStatus: r.PromotionStatus,
          enrollmentDate: toDateStr(r.EnrollmentDate) ?? '',
          previousClassName: r.PreviousClassName ?? null,
          previousSectionName: r.PreviousSectionName ?? null,
          isCurrent: r.IsCurrent,
          isLocked: r.IsLocked,
          decisionRemarks: r.DecisionRemarks ?? null,
          decidedAt: r.DecidedAtUtc ? new Date(r.DecidedAtUtc).toISOString() : null,
          latestExamStatus: exam?.status ?? 'None',
          latestExamPercentage: exam?.percentage ?? null,
          latestExamGrade: exam?.grade ?? null,
        };
      }),
      totalCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    });
  }),
);

// 5. Dashboard & class-wise promotion statistics
enrollmentsRouter.get(
  '/summary',
  requireRoles('admin', 'teacher', 'exam_section'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    let sessionId = String(req.query.academicSessionId ?? '').trim();

    const sessions = await query<{ Id: string; Name: string; IsCurrent: boolean; StartDate: Date | string }>(
      'SELECT "Id", "Name", "IsCurrent", "StartDate" FROM academic_sessions WHERE "SchoolId" = $1 ORDER BY "StartDate" DESC',
      [schoolId],
    );

    const activeSession = sessionId
      ? sessions.find((s) => s.Id === assertUuid(sessionId, 'academicSessionId'))
      : sessions.find((s) => s.IsCurrent) ?? sessions[0];

    const finalGrade = await resolveFinalGrade(schoolId);
    if (!activeSession) {
      res.json({
        academicSessionId: null,
        academicYear: null,
        previousAcademicYear: null,
        finalGrade,
        totals: {
          currentYearTotal: 0,
          previousYearTotal: 0,
          promoted: 0,
          retained: 0,
          transferred: 0,
          discontinued: 0,
          graduated: 0,
          pending: 0,
        },
        byClass: [],
      });
      return;
    }

    const activeIdx = sessions.findIndex((s) => s.Id === activeSession.Id);
    const prevSession = activeIdx >= 0 && activeIdx + 1 < sessions.length ? sessions[activeIdx + 1] : null;

    const [totalsRow, prevCountRow, byClassRows] = await Promise.all([
      queryOne<{
        Total: string;
        Promoted: string;
        Retained: string;
        Transferred: string;
        Discontinued: string;
        Graduated: string;
        Pending: string;
      }>(
        `SELECT COUNT(*)::text AS "Total",
                COUNT(*) FILTER (WHERE "PromotionStatus" = 'Promoted')::text AS "Promoted",
                COUNT(*) FILTER (WHERE "PromotionStatus" = 'Retained')::text AS "Retained",
                COUNT(*) FILTER (WHERE "PromotionStatus" = 'Transferred')::text AS "Transferred",
                COUNT(*) FILTER (WHERE "PromotionStatus" = 'Discontinued')::text AS "Discontinued",
                COUNT(*) FILTER (WHERE "PromotionStatus" = 'Graduated')::text AS "Graduated",
                COUNT(*) FILTER (WHERE "PromotionStatus" IN ('Enrolled', 'Pending') AND "IsLocked" = false)::text AS "Pending"
           FROM student_enrollments
          WHERE "SchoolId" = $1 AND "AcademicSessionId" = $2`,
        [schoolId, activeSession.Id],
      ),
      prevSession
        ? queryOne<{ Total: string }>(
            'SELECT COUNT(*)::text AS "Total" FROM student_enrollments WHERE "SchoolId" = $1 AND "AcademicSessionId" = $2',
            [schoolId, prevSession.Id],
          )
        : Promise.resolve({ Total: '0' }),
      query<{
        ClassRoomId: string;
        ClassName: string;
        NumericGrade: number;
        Total: string;
        Promoted: string;
        Retained: string;
        Transferred: string;
        Discontinued: string;
        Graduated: string;
        Pending: string;
      }>(
        `SELECT c."Id" AS "ClassRoomId", c."Name" AS "ClassName", c."NumericGrade",
                COUNT(e."Id")::text AS "Total",
                COUNT(e."Id") FILTER (WHERE e."PromotionStatus" = 'Promoted')::text AS "Promoted",
                COUNT(e."Id") FILTER (WHERE e."PromotionStatus" = 'Retained')::text AS "Retained",
                COUNT(e."Id") FILTER (WHERE e."PromotionStatus" = 'Transferred')::text AS "Transferred",
                COUNT(e."Id") FILTER (WHERE e."PromotionStatus" = 'Discontinued')::text AS "Discontinued",
                COUNT(e."Id") FILTER (WHERE e."PromotionStatus" = 'Graduated')::text AS "Graduated",
                COUNT(e."Id") FILTER (WHERE e."PromotionStatus" IN ('Enrolled', 'Pending') AND e."IsLocked" = false)::text AS "Pending"
           FROM class_rooms c
           LEFT JOIN student_enrollments e
             ON e."SchoolId" = c."SchoolId" AND e."ClassRoomId" = c."Id" AND e."AcademicSessionId" = $2
          WHERE c."SchoolId" = $1
          GROUP BY c."Id", c."Name", c."NumericGrade"
          ORDER BY c."NumericGrade" ASC, c."Name" ASC`,
        [schoolId, activeSession.Id],
      ),
    ]);

    res.json({
      academicSessionId: activeSession.Id,
      academicYear: activeSession.Name,
      previousAcademicYear: prevSession?.Name ?? null,
      finalGrade,
      totals: {
        currentYearTotal: Number(totalsRow?.Total ?? 0),
        previousYearTotal: Number(prevCountRow?.Total ?? 0),
        promoted: Number(totalsRow?.Promoted ?? 0),
        retained: Number(totalsRow?.Retained ?? 0),
        transferred: Number(totalsRow?.Transferred ?? 0),
        discontinued: Number(totalsRow?.Discontinued ?? 0),
        graduated: Number(totalsRow?.Graduated ?? 0),
        pending: Number(totalsRow?.Pending ?? 0),
      },
      byClass: byClassRows.map((r) => ({
        classRoomId: r.ClassRoomId,
        className: r.ClassName,
        numericGrade: Number(r.NumericGrade),
        total: Number(r.Total),
        promoted: Number(r.Promoted),
        retained: Number(r.Retained),
        transferred: Number(r.Transferred),
        discontinued: Number(r.Discontinued),
        graduated: Number(r.Graduated),
        pending: Number(r.Pending),
      })),
    });
  }),
);

// 6. Full permanent-identity enrollment timeline for one student
enrollmentsRouter.get(
  '/students/:studentId/timeline',
  requireRoles('admin', 'teacher', 'exam_section', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const studentId = assertUuid(req.params.studentId, 'studentId');

    const student = await queryOne<{
      Id: string;
      AdmissionNo: string;
      RegistrationNo: string | null;
      FirstName: string;
      LastName: string;
      Status: string;
      AdmissionDate: Date | string | null;
      AdmissionClassName: string | null;
    }>(
      `SELECT "Id", "AdmissionNo", "RegistrationNo", "FirstName", "LastName", "Status",
              "AdmissionDate", "AdmissionClassName"
         FROM students
        WHERE "Id" = $1 AND "SchoolId" = $2`,
      [studentId, schoolId],
    );
    if (!student) {
      throw new HttpError(404, 'Student not found.', 'NOT_FOUND');
    }

    const rows = await query<{
      Id: string;
      AcademicSessionId: string;
      AcademicYear: string;
      ClassName: string;
      SectionName: string;
      RollNo: string;
      EnrollmentStatus: string;
      PromotionStatus: string;
      EnrollmentDate: Date | string;
      PreviousClassName: string | null;
      PreviousSectionName: string | null;
      IsCurrent: boolean;
      IsLocked: boolean;
      DecisionRemarks: string | null;
      DecidedAtUtc: Date | null;
    }>(
      `SELECT e."Id", e."AcademicSessionId", sess."Name" AS "AcademicYear",
              c."Name" AS "ClassName", sec."Name" AS "SectionName", e."RollNo",
              e."EnrollmentStatus", e."PromotionStatus", e."EnrollmentDate",
              e."PreviousClassName", e."PreviousSectionName",
              e."IsCurrent", e."IsLocked", e."DecisionRemarks", e."DecidedAtUtc"
         FROM student_enrollments e
         JOIN academic_sessions sess ON sess."Id" = e."AcademicSessionId"
         JOIN class_rooms c ON c."Id" = e."ClassRoomId"
         JOIN sections sec ON sec."Id" = e."SectionId"
        WHERE e."SchoolId" = $1 AND e."StudentId" = $2
        ORDER BY sess."StartDate" ASC, e."CreatedAtUtc" ASC`,
      [schoolId, studentId],
    );

    res.json({
      student: {
        id: student.Id,
        admissionNo: student.AdmissionNo,
        registrationNo: student.RegistrationNo,
        fullName: `${student.FirstName} ${student.LastName}`,
        status: student.Status,
        admissionDate: toDateStr(student.AdmissionDate),
        admissionClassName: student.AdmissionClassName,
      },
      enrollments: rows.map((r) => ({
        id: r.Id,
        academicSessionId: r.AcademicSessionId,
        academicYear: r.AcademicYear,
        className: r.ClassName,
        sectionName: r.SectionName,
        rollNo: r.RollNo,
        enrollmentStatus: r.EnrollmentStatus,
        promotionStatus: r.PromotionStatus,
        enrollmentDate: toDateStr(r.EnrollmentDate) ?? '',
        previousClassName: r.PreviousClassName,
        previousSectionName: r.PreviousSectionName,
        isCurrent: r.IsCurrent,
        isLocked: r.IsLocked,
        decisionRemarks: r.DecisionRemarks,
        decidedAt: r.DecidedAtUtc ? new Date(r.DecidedAtUtc).toISOString() : null,
      })),
    });
  }),
);

// 7. Dry-run promotion preview
enrollmentsRouter.post(
  '/preview',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const fromSessionId = assertUuid(String(req.body?.fromSessionId ?? ''), 'fromSessionId');
    const toSessionId = assertUuid(String(req.body?.toSessionId ?? ''), 'toSessionId');
    const decisions: PromotionDecisionPayload[] = Array.isArray(req.body?.decisions) ? req.body.decisions : [];

    if (fromSessionId === toSessionId) {
      throw new HttpError(400, 'Target academic year must be different from current academic year.', 'SAME_SESSION');
    }

    const preview = await buildPromotionPreview(schoolId, fromSessionId, toSessionId, decisions);
    res.json(preview);
  }),
);

async function executePromotionDecisionsTx(
  client: Parameters<Parameters<typeof withTransaction>[0]>[0],
  params: {
    schoolId: string;
    actor: NonNullable<AuthenticatedRequest['currentUser']>;
    fromSessionId: string;
    toSessionId: string;
    decisions: PromotionDecisionPayload[];
    enrollmentDate: string;
    idempotencyKey: string | null;
  },
): Promise<{
  processedCount: number;
  createdEnrollments: number;
  graduatedCount: number;
  transferredCount: number;
  discontinuedCount: number;
  deactivatedUserIds: string[];
}> {
  const { schoolId, actor, fromSessionId, toSessionId, decisions, enrollmentDate, idempotencyKey } = params;

  const fromSess = await queryOne<{ Id: string; Name: string }>(
    'SELECT "Id", "Name" FROM academic_sessions WHERE "Id" = $1 AND "SchoolId" = $2',
    [fromSessionId, schoolId],
    client,
  );
  const toSess = await queryOne<{ Id: string; Name: string }>(
    'SELECT "Id", "Name" FROM academic_sessions WHERE "Id" = $1 AND "SchoolId" = $2',
    [toSessionId, schoolId],
    client,
  );
  if (!fromSess || !toSess) {
    throw new HttpError(404, 'Selected academic year was not found in this school.', 'NOT_FOUND');
  }

  // Prevent duplicate batch replay when client passes idempotencyKey
  if (idempotencyKey) {
    const existingOp = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM promotion_operations WHERE "SchoolId" = $1 AND "IdempotencyKey" = $2 LIMIT 1',
      [schoolId, idempotencyKey],
      client,
    );
    if (existingOp) {
      throw new HttpError(
        409,
        'This promotion operation was already processed. Refresh to view updated enrollments.',
        'DUPLICATE_PROMOTION_OPERATION',
      );
    }
  }

  const preview = await buildPromotionPreview(schoolId, fromSessionId, toSessionId, decisions, client);
  if (preview.hasBlockingErrors) {
    const firstErr = preview.items.find((i) => !i.valid);
    const errorDetails: Record<string, string[]> = {};
    for (const blocked of preview.items.filter((i) => !i.valid)) {
      errorDetails[blocked.studentName] = blocked.errors;
    }
    throw new HttpError(
      400,
      firstErr?.errors[0] || 'One or more students failed promotion validation.',
      'PROMOTION_VALIDATION_FAILED',
      errorDetails,
    );
  }

  const now = new Date();
  const decisionById = new Map(decisions.map((d) => [d.enrollmentId, d]));
  const deactivatedUserIds: string[] = [];
  let createdEnrollments = 0;
  let graduatedCount = 0;
  let transferredCount = 0;
  let discontinuedCount = 0;

  for (const item of preview.items) {
    const rawDecision = decisionById.get(item.enrollmentId)!;
    const remarks = rawDecision.remarks ? String(rawDecision.remarks).trim() : null;

    // Lock the source enrollment row inside the transaction (never overwrite class/section/roll/year)
    const srcLocked = await queryOne<{
      Id: string;
      StudentId: string;
      ClassRoomId: string;
      SectionId: string;
      RollNo: string;
      EnrollmentStatus: string;
      PromotionStatus: string;
      IsLocked: boolean;
      UserId: string | null;
      StudentStatus: string;
    }>(
      `SELECT e."Id", e."StudentId", e."ClassRoomId", e."SectionId", e."RollNo",
              e."EnrollmentStatus", e."PromotionStatus", e."IsLocked",
              s."UserId", s."Status" AS "StudentStatus"
         FROM student_enrollments e
         JOIN students s ON s."Id" = e."StudentId"
        WHERE e."Id" = $1 AND e."SchoolId" = $2
        FOR UPDATE OF e, s`,
      [item.enrollmentId, schoolId],
      client,
    );
    if (!srcLocked) {
      throw new HttpError(404, `Source enrollment missing for ${item.studentName}.`, 'NOT_FOUND');
    }
    if (srcLocked.IsLocked) {
      throw new HttpError(
        409,
        `${item.studentName} has already been finalized in this academic year.`,
        'ENROLLMENT_ALREADY_LOCKED',
      );
    }

    const srcNextEnrollmentStatus =
      item.outcome === 'Promoted'
        ? 'Completed'
        : item.outcome === 'Retained'
          ? 'Retained'
          : item.outcome === 'Graduated'
            ? 'Graduated'
            : item.outcome === 'Transferred'
              ? 'Transferred'
              : 'Discontinued';

    // Update ONLY lifecycle decision flags on previous enrollment; preserve historical class/section/roll
    await query(
      `UPDATE student_enrollments
          SET "EnrollmentStatus" = $1,
              "PromotionStatus" = $2,
              "IsCurrent" = false,
              "IsLocked" = true,
              "DecisionRemarks" = $3,
              "DecidedByUserId" = $4,
              "DecidedAtUtc" = $5,
              "UpdatedAtUtc" = $5
        WHERE "Id" = $6 AND "SchoolId" = $7`,
      [srcNextEnrollmentStatus, item.outcome, remarks, actor.userId, now, srcLocked.Id, schoolId],
      client,
    );

    // Record immutable yearly academic snapshot in student_academic_history
    await query(
      `INSERT INTO student_academic_history (
        "Id", "SchoolId", "StudentId", "AcademicSessionId", "AcademicYear",
        "ClassRoomId", "ClassName", "SectionId", "SectionName", "RollNo",
        "EnrollmentType", "Percentage", "Grade", "ResultStatus",
        "PromotionDate", "PromotedToClass", "Remarks", "RecordedByUserId", "IsLocked", "CreatedAtUtc"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::date,$16,$17,$18,true,$19)`,
      [
        crypto.randomUUID(),
        schoolId,
        srcLocked.StudentId,
        fromSess.Id,
        fromSess.Name,
        srcLocked.ClassRoomId,
        item.currentClassName,
        srcLocked.SectionId,
        item.currentSectionName,
        srcLocked.RollNo,
        item.outcome,
        item.latestExamPercentage,
        item.latestExamGrade,
        item.latestExamStatus === 'None' ? null : item.latestExamStatus,
        enrollmentDate,
        item.targetClassName,
        remarks,
        actor.userId,
        now,
      ],
      client,
    );

    let newEnrollmentId: string | null = null;
    if (item.createsNewEnrollment && item.targetClassRoomId && item.targetSectionId) {
      newEnrollmentId = crypto.randomUUID();
      await query(
        `INSERT INTO student_enrollments (
          "Id", "SchoolId", "StudentId", "AcademicSessionId", "ClassRoomId", "SectionId",
          "RollNo", "EnrollmentStatus", "PromotionStatus", "EnrollmentDate",
          "PreviousEnrollmentId", "PreviousClassRoomId", "PreviousClassName",
          "PreviousSectionId", "PreviousSectionName",
          "IsCurrent", "IsLocked", "IdempotencyKey", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,'Active','Enrolled',$8::date,$9,$10,$11,$12,$13,true,false,$14,$15)`,
        [
          newEnrollmentId,
          schoolId,
          srcLocked.StudentId,
          toSess.Id,
          item.targetClassRoomId,
          item.targetSectionId,
          item.targetRollNo ?? '',
          enrollmentDate,
          srcLocked.Id,
          srcLocked.ClassRoomId,
          item.currentClassName,
          srcLocked.SectionId,
          item.currentSectionName,
          idempotencyKey ? `${idempotencyKey}:${srcLocked.StudentId}`.slice(0, 96) : null,
          now,
        ],
        client,
      );

      // Update current pointers on the SAME permanent student row (never create a new student!)
      await query(
        `UPDATE students
            SET "ClassRoomId" = $1,
                "SectionId" = $2,
                "RollNo" = $3,
                "LastClassName" = $4,
                "LastSectionName" = $5,
                "LastAcademicSessionId" = $6,
                "LastAcademicYear" = $7,
                "Status" = 'Active',
                "UpdatedAtUtc" = $8
          WHERE "Id" = $9 AND "SchoolId" = $10`,
        [
          item.targetClassRoomId,
          item.targetSectionId,
          item.targetRollNo ?? '',
          item.targetClassName,
          item.targetSectionName,
          toSess.Id,
          toSess.Name,
          now,
          srcLocked.StudentId,
          schoolId,
        ],
        client,
      );
      createdEnrollments += 1;
    } else {
      // Transferred, Discontinued, Graduated — do NOT create new academic year enrollment!
      const nextStatus =
        item.outcome === 'Graduated'
          ? 'Graduated'
          : item.outcome === 'Transferred'
            ? 'Transferred'
            : 'Discontinued';
      const passedYear = Number(enrollmentDate.slice(0, 4)) || now.getUTCFullYear();
      if (nextStatus === 'Graduated') graduatedCount += 1;
      if (nextStatus === 'Transferred') transferredCount += 1;
      if (nextStatus === 'Discontinued') discontinuedCount += 1;

      await query(
        `UPDATE students
            SET "Status" = $1,
                "LastClassName" = $2,
                "LastSectionName" = $3,
                "LastAcademicSessionId" = $4,
                "LastAcademicYear" = $5,
                "LeavingDate" = $6::date,
                "LeavingReason" = COALESCE($7, "LeavingReason"),
                "PassedOutYear" = CASE WHEN $1 = 'Graduated' THEN COALESCE("PassedOutYear", $8) ELSE "PassedOutYear" END,
                "GraduationYear" = CASE WHEN $1 = 'Graduated' THEN COALESCE("GraduationYear", $8) ELSE "GraduationYear" END,
                "TransferToSchool" = COALESCE($9, "TransferToSchool"),
                "TransferCertificateNo" = COALESCE($10, "TransferCertificateNo"),
                "LifecycleUpdatedAtUtc" = $11,
                "LifecycleUpdatedByUserId" = $12,
                "UpdatedAtUtc" = $11
          WHERE "Id" = $13 AND "SchoolId" = $14`,
        [
          nextStatus,
          item.currentClassName,
          item.currentSectionName,
          fromSess.Id,
          fromSess.Name,
          enrollmentDate,
          rawDecision.leavingReason ? String(rawDecision.leavingReason).trim() : remarks,
          passedYear,
          rawDecision.transferToSchool ? String(rawDecision.transferToSchool).trim() : null,
          rawDecision.transferCertificateNo ? String(rawDecision.transferCertificateNo).trim() : null,
          now,
          actor.userId,
          srcLocked.StudentId,
          schoolId,
        ],
        client,
      );

      let portalDisabled = false;
      if (srcLocked.UserId) {
        await query(
          `UPDATE app_users SET "IsActive" = false, "UpdatedAtUtc" = $1
            WHERE "Id" = $2 AND "SchoolId" = $3 AND "Role" = 'Student'`,
          [now, srcLocked.UserId, schoolId],
          client,
        );
        await revokeAllUserRefreshTokens(srcLocked.UserId, client);
        deactivatedUserIds.push(srcLocked.UserId);
        portalDisabled = true;
      }

      await query(
        `INSERT INTO student_lifecycle_events (
          "Id", "SchoolId", "StudentId", "FromStatus", "ToStatus", "EffectiveDate", "Reason",
          "LastClassName", "LastSectionName", "LastAcademicYear", "PassedOutYear", "GraduationYear",
          "TransferToSchool", "TransferCertificateNo", "PortalAccessDisabled", "Remarks",
          "ChangedByUserId", "ChangedByName", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
        [
          crypto.randomUUID(),
          schoolId,
          srcLocked.StudentId,
          srcLocked.StudentStatus,
          nextStatus,
          enrollmentDate,
          rawDecision.leavingReason ? String(rawDecision.leavingReason).trim() : `Yearly promotion: ${nextStatus}`,
          item.currentClassName,
          item.currentSectionName,
          fromSess.Name,
          nextStatus === 'Graduated' ? passedYear : null,
          nextStatus === 'Graduated' ? passedYear : null,
          rawDecision.transferToSchool ? String(rawDecision.transferToSchool).trim() : null,
          rawDecision.transferCertificateNo ? String(rawDecision.transferCertificateNo).trim() : null,
          portalDisabled,
          remarks,
          actor.userId,
          actor.username,
          now,
        ],
        client,
      );
    }

    const actionType =
      item.outcome === 'Promoted'
        ? 'Promote'
        : item.outcome === 'Retained'
          ? 'Retain'
          : item.outcome === 'Transferred'
            ? 'Transfer'
            : item.outcome === 'Discontinued'
              ? 'Discontinue'
              : 'Graduate';

    await query(
      `INSERT INTO promotion_operations (
        "Id", "SchoolId", "StudentId", "FromSessionId", "ToSessionId",
        "FromEnrollmentId", "ToEnrollmentId", "ActionType", "Reason", "IdempotencyKey",
        "BeforeSnapshot", "AfterSnapshot", "ActorUserId", "ActorName", "CreatedAtUtc"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13,$14,$15)`,
      [
        crypto.randomUUID(),
        schoolId,
        srcLocked.StudentId,
        fromSess.Id,
        item.createsNewEnrollment ? toSess.Id : null,
        srcLocked.Id,
        newEnrollmentId,
        actionType,
        remarks,
        idempotencyKey,
        JSON.stringify({
          academicYear: fromSess.Name,
          className: item.currentClassName,
          sectionName: item.currentSectionName,
          rollNo: srcLocked.RollNo,
          enrollmentStatus: srcLocked.EnrollmentStatus,
          promotionStatus: srcLocked.PromotionStatus,
        }),
        JSON.stringify({
          outcome: item.outcome,
          academicYear: item.createsNewEnrollment ? toSess.Name : fromSess.Name,
          className: item.targetClassName ?? item.currentClassName,
          sectionName: item.targetSectionName ?? item.currentSectionName,
          rollNo: item.targetRollNo ?? srcLocked.RollNo,
        }),
        actor.userId,
        actor.username,
        now,
      ],
      client,
    );
  }

  await writeAuditLog(
    {
      actorUserId: actor.userId,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: 'YEARLY_PROMOTION_COMMIT',
      targetType: 'StudentEnrollment',
      targetLabel: `${fromSess.Name} -> ${toSess.Name} (${preview.items.length} students: ${createdEnrollments} enrolled, ${graduatedCount} graduated, ${transferredCount} transferred, ${discontinuedCount} discontinued)`,
      schoolId,
      ipAddress: actor.ipAddress,
    },
    client,
  );

  return {
    processedCount: preview.items.length,
    createdEnrollments,
    graduatedCount,
    transferredCount,
    discontinuedCount,
    deactivatedUserIds,
  };
}

// 8. Transactional bulk yearly promotion
enrollmentsRouter.post(
  '/promote',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const fromSessionId = assertUuid(String(req.body?.fromSessionId ?? ''), 'fromSessionId');
    const toSessionId = assertUuid(String(req.body?.toSessionId ?? ''), 'toSessionId');
    const decisions: PromotionDecisionPayload[] = Array.isArray(req.body?.decisions) ? req.body.decisions : [];
    const enrollmentDate =
      req.body?.enrollmentDate && /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.enrollmentDate))
        ? String(req.body.enrollmentDate)
        : new Date().toISOString().slice(0, 10);
    const idempotencyKey = req.body?.idempotencyKey
      ? String(req.body.idempotencyKey).trim().slice(0, 90)
      : null;

    if (fromSessionId === toSessionId) {
      throw new HttpError(400, 'Target academic year must be different from current academic year.', 'SAME_SESSION');
    }

    const result = await withTransaction((client) =>
      executePromotionDecisionsTx(client, {
        schoolId,
        actor,
        fromSessionId,
        toSessionId,
        decisions,
        enrollmentDate,
        idempotencyKey,
      }),
    );

    for (const uid of result.deactivatedUserIds) {
      invalidateUserAuthCache(uid);
    }

    res.status(201).json({
      processedCount: result.processedCount,
      createdEnrollments: result.createdEnrollments,
      graduatedCount: result.graduatedCount,
      transferredCount: result.transferredCount,
      discontinuedCount: result.discontinuedCount,
    });
  }),
);

// 9. Individual student promotion / retention / graduation / transfer decision
enrollmentsRouter.post(
  '/:enrollmentId/decision',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const enrollmentId = assertUuid(req.params.enrollmentId, 'enrollmentId');
    const toSessionId = assertUuid(String(req.body?.toSessionId ?? ''), 'toSessionId');
    const outcome = normalizeOutcome(req.body?.outcome);
    const enrollmentDate =
      req.body?.enrollmentDate && /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.enrollmentDate))
        ? String(req.body.enrollmentDate)
        : new Date().toISOString().slice(0, 10);

    const src = await queryOne<{ AcademicSessionId: string }>(
      'SELECT "AcademicSessionId" FROM student_enrollments WHERE "Id" = $1 AND "SchoolId" = $2',
      [enrollmentId, schoolId],
    );
    if (!src) {
      throw new HttpError(404, 'Enrollment record not found.', 'NOT_FOUND');
    }

    const result = await withTransaction((client) =>
      executePromotionDecisionsTx(client, {
        schoolId,
        actor,
        fromSessionId: src.AcademicSessionId,
        toSessionId,
        decisions: [
          {
            enrollmentId,
            outcome,
            targetClassRoomId: req.body?.targetClassRoomId ?? null,
            targetSectionId: req.body?.targetSectionId ?? null,
            targetRollNo: req.body?.targetRollNo ?? null,
            remarks: req.body?.remarks ?? null,
            overrideFailedGuard: Boolean(req.body?.overrideFailedGuard),
            transferToSchool: req.body?.transferToSchool ?? null,
            transferCertificateNo: req.body?.transferCertificateNo ?? null,
            leavingReason: req.body?.leavingReason ?? null,
          },
        ],
        enrollmentDate,
        idempotencyKey: req.body?.idempotencyKey ? String(req.body.idempotencyKey).trim().slice(0, 90) : null,
      }),
    );

    for (const uid of result.deactivatedUserIds) {
      invalidateUserAuthCache(uid);
    }

    res.status(201).json({
      enrollmentId,
      outcome,
      createdEnrollments: result.createdEnrollments,
    });
  }),
);

// 10. Audited correction of an existing enrollment record (never deletes history)
enrollmentsRouter.post(
  '/:enrollmentId/correct',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const enrollmentId = assertUuid(req.params.enrollmentId, 'enrollmentId');
    const reason = String(req.body?.reason ?? '').trim();
    if (reason.length < 5) {
      throw new HttpError(400, 'Correction reason must be at least 5 characters for audit compliance.', 'VALIDATION_ERROR');
    }

    const targetClassRoomId = req.body?.classRoomId
      ? assertUuid(String(req.body.classRoomId), 'classRoomId')
      : null;
    const targetSectionId = req.body?.sectionId
      ? assertUuid(String(req.body.sectionId), 'sectionId')
      : null;
    const targetRollNo =
      req.body?.rollNo !== undefined ? String(req.body.rollNo ?? '').trim() : null;
    const nextEnrollmentStatus = req.body?.enrollmentStatus
      ? String(req.body.enrollmentStatus).trim()
      : null;
    const nextPromotionStatus = req.body?.promotionStatus
      ? String(req.body.promotionStatus).trim()
      : null;

    if (nextEnrollmentStatus && !(ENROLLMENT_STATUSES as readonly string[]).includes(nextEnrollmentStatus)) {
      throw new HttpError(400, 'Invalid enrollment status.', 'VALIDATION_ERROR');
    }
    if (nextPromotionStatus && !(PROMOTION_STATUS_VALUES as readonly string[]).includes(nextPromotionStatus)) {
      throw new HttpError(400, 'Invalid promotion status.', 'VALIDATION_ERROR');
    }

    const updated = await withTransaction(async (client) => {
      const existing = await queryOne<{
        Id: string;
        StudentId: string;
        AcademicSessionId: string;
        ClassRoomId: string;
        ClassName: string;
        SectionId: string;
        SectionName: string;
        RollNo: string;
        EnrollmentStatus: string;
        PromotionStatus: string;
        IsCurrent: boolean;
        AdmissionNo: string;
        FirstName: string;
        LastName: string;
      }>(
        `SELECT e."Id", e."StudentId", e."AcademicSessionId", e."ClassRoomId", c."Name" AS "ClassName",
                e."SectionId", sec."Name" AS "SectionName", e."RollNo",
                e."EnrollmentStatus", e."PromotionStatus", e."IsCurrent",
                s."AdmissionNo", s."FirstName", s."LastName"
           FROM student_enrollments e
           JOIN students s ON s."Id" = e."StudentId"
           JOIN class_rooms c ON c."Id" = e."ClassRoomId"
           JOIN sections sec ON sec."Id" = e."SectionId"
          WHERE e."Id" = $1 AND e."SchoolId" = $2
          FOR UPDATE OF e`,
        [enrollmentId, schoolId],
        client,
      );
      if (!existing) {
        throw new HttpError(404, 'Enrollment record not found.', 'NOT_FOUND');
      }

      const finalClassId = targetClassRoomId ?? existing.ClassRoomId;
      const finalSectionId = targetSectionId ?? existing.SectionId;
      const finalRollNo = targetRollNo !== null ? targetRollNo : existing.RollNo;
      const finalEnrStatus = nextEnrollmentStatus ?? existing.EnrollmentStatus;
      const finalProStatus = nextPromotionStatus ?? existing.PromotionStatus;

      const secMeta = await queryOne<{ Name: string; ClassRoomId: string }>(
        'SELECT "Name", "ClassRoomId" FROM sections WHERE "Id" = $1 AND "SchoolId" = $2',
        [finalSectionId, schoolId],
        client,
      );
      if (!secMeta || secMeta.ClassRoomId !== finalClassId) {
        throw new HttpError(400, 'Selected section does not belong to the selected class.', 'VALIDATION_ERROR');
      }
      const clsMeta = await queryOne<{ Name: string }>(
        'SELECT "Name" FROM class_rooms WHERE "Id" = $1 AND "SchoolId" = $2',
        [finalClassId, schoolId],
        client,
      );
      if (!clsMeta) {
        throw new HttpError(404, 'Selected class not found.', 'NOT_FOUND');
      }

      const now = new Date();
      await query(
        `UPDATE student_enrollments
            SET "ClassRoomId" = $1,
                "SectionId" = $2,
                "RollNo" = $3,
                "EnrollmentStatus" = $4,
                "PromotionStatus" = $5,
                "DecisionRemarks" = $6,
                "UpdatedAtUtc" = $7
          WHERE "Id" = $8 AND "SchoolId" = $9`,
        [
          finalClassId,
          finalSectionId,
          finalRollNo,
          finalEnrStatus,
          finalProStatus,
          `[CORRECTION] ${reason}`,
          now,
          enrollmentId,
          schoolId,
        ],
        client,
      );

      // Keep active student's current pointer synced only when correcting the active enrollment
      if (existing.IsCurrent) {
        await query(
          `UPDATE students
              SET "ClassRoomId" = $1, "SectionId" = $2, "RollNo" = $3, "UpdatedAtUtc" = $4
            WHERE "Id" = $5 AND "SchoolId" = $6`,
          [finalClassId, finalSectionId, finalRollNo, now, existing.StudentId, schoolId],
          client,
        );
      }

      const beforeSnapshot = {
        className: existing.ClassName,
        sectionName: existing.SectionName,
        rollNo: existing.RollNo,
        enrollmentStatus: existing.EnrollmentStatus,
        promotionStatus: existing.PromotionStatus,
      };
      const afterSnapshot = {
        className: clsMeta.Name,
        sectionName: secMeta.Name,
        rollNo: finalRollNo,
        enrollmentStatus: finalEnrStatus,
        promotionStatus: finalProStatus,
      };

      await query(
        `INSERT INTO promotion_operations (
          "Id", "SchoolId", "StudentId", "FromSessionId", "ToSessionId",
          "FromEnrollmentId", "ToEnrollmentId", "ActionType", "Reason",
          "BeforeSnapshot", "AfterSnapshot", "ActorUserId", "ActorName", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$4,$5,$5,'Correction',$6,$7::jsonb,$8::jsonb,$9,$10,$11)`,
        [
          crypto.randomUUID(),
          schoolId,
          existing.StudentId,
          existing.AcademicSessionId,
          enrollmentId,
          reason,
          JSON.stringify(beforeSnapshot),
          JSON.stringify(afterSnapshot),
          actor.userId,
          actor.username,
          now,
        ],
        client,
      );

      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: 'ENROLLMENT_CORRECTION',
          targetType: 'StudentEnrollment',
          targetLabel: `${existing.FirstName} ${existing.LastName} (${existing.AdmissionNo}): ${reason.slice(0, 80)}`,
          schoolId,
          ipAddress: actor.ipAddress,
        },
        client,
      );

      return { id: enrollmentId, beforeSnapshot, afterSnapshot };
    });

    res.json(updated);
  }),
);

// 11. Immutable promotion operations audit history
enrollmentsRouter.get(
  '/history',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 30));
    const actionType = String(req.query.actionType ?? '').trim();
    const studentId = String(req.query.studentId ?? '').trim();
    const search = String(req.query.search ?? '').trim();

    const conditions: string[] = [`op."SchoolId" = $1`];
    const params: unknown[] = [schoolId];

    if (actionType && ['Promote', 'Retain', 'Transfer', 'Discontinue', 'Graduate', 'Correction'].includes(actionType)) {
      params.push(actionType);
      conditions.push(`op."ActionType" = $${params.length}`);
    }
    if (studentId) {
      assertUuid(studentId, 'studentId');
      params.push(studentId);
      conditions.push(`op."StudentId" = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const p = `$${params.length}`;
      conditions.push(
        `(s."AdmissionNo" ILIKE ${p} OR s."FirstName" ILIKE ${p} OR s."LastName" ILIKE ${p} OR op."ActorName" ILIKE ${p} OR COALESCE(op."Reason", '') ILIKE ${p})`,
      );
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const countRow = await queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS count
         FROM promotion_operations op
         JOIN students s ON s."Id" = op."StudentId"
         ${whereClause}`,
      params,
    );
    const totalCount = Number(countRow?.count ?? 0);

    const rows = await query<{
      Id: string;
      StudentId: string;
      AdmissionNo: string;
      FirstName: string;
      LastName: string;
      FromSessionName: string | null;
      ToSessionName: string | null;
      FromEnrollmentId: string | null;
      ToEnrollmentId: string | null;
      ActionType: string;
      Reason: string | null;
      BeforeSnapshot: Record<string, unknown> | null;
      AfterSnapshot: Record<string, unknown> | null;
      ActorName: string;
      CreatedAtUtc: Date;
    }>(
      `SELECT op."Id", op."StudentId", s."AdmissionNo", s."FirstName", s."LastName",
              fs."Name" AS "FromSessionName", ts."Name" AS "ToSessionName",
              op."FromEnrollmentId", op."ToEnrollmentId",
              op."ActionType", op."Reason", op."BeforeSnapshot", op."AfterSnapshot",
              op."ActorName", op."CreatedAtUtc"
         FROM promotion_operations op
         JOIN students s ON s."Id" = op."StudentId"
         LEFT JOIN academic_sessions fs ON fs."Id" = op."FromSessionId"
         LEFT JOIN academic_sessions ts ON ts."Id" = op."ToSessionId"
         ${whereClause}
         ORDER BY op."CreatedAtUtc" DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, (page - 1) * pageSize],
    );

    res.json({
      items: rows.map((r) => ({
        id: r.Id,
        studentId: r.StudentId,
        admissionNo: r.AdmissionNo,
        studentName: `${r.FirstName} ${r.LastName}`,
        fromAcademicYear: r.FromSessionName,
        toAcademicYear: r.ToSessionName,
        fromEnrollmentId: r.FromEnrollmentId,
        toEnrollmentId: r.ToEnrollmentId,
        actionType: r.ActionType,
        reason: r.Reason,
        beforeSnapshot: r.BeforeSnapshot,
        afterSnapshot: r.AfterSnapshot,
        actorName: r.ActorName,
        createdAt: new Date(r.CreatedAtUtc).toISOString(),
      })),
      totalCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    });
  }),
);
