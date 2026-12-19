import crypto from 'node:crypto';
import { Router } from 'express';
import { query, queryOne, withTransaction } from '../db.ts';
import {
  assertUuid,
  asyncHandler,
  type AuthenticatedRequest,
  HttpError,
  requireAuth,
  requireRoles,
  requireSchoolId,
} from '../security.ts';

function toDateStr(val: Date | string): string {
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

const DAY_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function getDayLabel(day: number): string {
  return DAY_LABELS[day] ?? 'Monday';
}

function parseTimeToMinutes(value: string, label: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) {
    throw new HttpError(400, `${label} must be in HH:MM format.`, 'INVALID_TIME_FORMAT');
  }
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    throw new HttpError(400, `${label} is out of range (00:00-23:59).`, 'INVALID_TIME_FORMAT');
  }
  return hh * 60 + mm;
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

async function resolveTeacherEmployeeId(schoolId: string, userId: string): Promise<string | null> {
  const row = await queryOne<{ Id: string }>(
    'SELECT "Id" FROM employees WHERE "SchoolId" = $1 AND "UserId" = $2 LIMIT 1',
    [schoolId, userId],
  );
  return row?.Id ?? null;
}

async function syncClassSubjectsTx(
  client: Parameters<Parameters<typeof withTransaction>[0]>[0],
  schoolId: string,
  classId: string,
  subjectIds: string[] | undefined,
  newSubjects: unknown[] | undefined,
  now: Date,
): Promise<void> {
  const resolvedIds = new Set<string>();
  if (Array.isArray(subjectIds)) {
    for (const rawId of subjectIds) {
      const sid = assertUuid(String(rawId), 'subjectId');
      const found = await queryOne<{ Id: string }>(
        'SELECT "Id" FROM subjects WHERE "Id" = $1 AND "SchoolId" = $2',
        [sid, schoolId],
        client,
      );
      if (found) resolvedIds.add(found.Id);
    }
  }

  if (Array.isArray(newSubjects)) {
    for (const raw of newSubjects) {
      const item = (raw ?? {}) as Record<string, unknown>;
      const code = String(item.code ?? '').trim().toUpperCase();
      const name = String(item.name ?? '').trim();
      const type = String(item.type ?? 'Core').trim() || 'Core';
      const fullMarks = Math.max(1, Number(item.fullMarks) || 100);
      const passMarks = Math.max(0, Math.min(fullMarks, Number(item.passMarks) || 40));
      if (!code || !name) continue;
      const existing = await queryOne<{ Id: string }>(
        'SELECT "Id" FROM subjects WHERE "SchoolId" = $1 AND UPPER("Code") = $2 LIMIT 1',
        [schoolId, code],
        client,
      );
      if (existing) {
        resolvedIds.add(existing.Id);
      } else {
        const newId = crypto.randomUUID();
        await query(
          `INSERT INTO subjects ("Id", "SchoolId", "Code", "Name", "Type", "FullMarks", "PassMarks", "IsActive", "CreatedAtUtc")
           VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8)`,
          [newId, schoolId, code, name, type, fullMarks, passMarks, now],
          client,
        );
        resolvedIds.add(newId);
      }
    }
  }

  if (Array.isArray(subjectIds)) {
    await query(
      'DELETE FROM class_subjects WHERE "ClassRoomId" = $1 AND "SchoolId" = $2',
      [classId, schoolId],
      client,
    );
  }

  for (const sid of resolvedIds) {
    const subMeta = await queryOne<{ FullMarks: string; PassMarks: string }>(
      'SELECT COALESCE("FullMarks", 100)::text AS "FullMarks", COALESCE("PassMarks", 40)::text AS "PassMarks" FROM subjects WHERE "Id" = $1 AND "SchoolId" = $2',
      [sid, schoolId],
      client,
    );
    await query(
      `INSERT INTO class_subjects ("Id", "SchoolId", "ClassRoomId", "SubjectId", "FullMarks", "PassMarks", "CreatedAtUtc")
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT ("ClassRoomId", "SubjectId") DO NOTHING`,
      [
        crypto.randomUUID(),
        schoolId,
        classId,
        sid,
        Number(subMeta?.FullMarks ?? 100),
        Number(subMeta?.PassMarks ?? 40),
        now,
      ],
      client,
    );
  }
}

async function loadClassDto(schoolId: string, classId: string) {
  const row = await queryOne<{
    Id: string;
    Name: string;
    NumericGrade: number;
    ClassTeacherEmployeeId: string | null;
    ClassTeacherName: string | null;
    SectionCount: string;
    StudentCount: string;
  }>(
    `SELECT c."Id", c."Name", c."NumericGrade",
            c."ClassTeacherEmployeeId", emp."FullName" AS "ClassTeacherName",
            (SELECT COUNT(*) FROM sections s WHERE s."ClassRoomId" = c."Id")::text AS "SectionCount",
            (SELECT COUNT(*) FROM students st WHERE st."ClassRoomId" = c."Id" AND st."Status" = 'Active')::text AS "StudentCount"
       FROM class_rooms c
       LEFT JOIN employees emp ON emp."Id" = c."ClassTeacherEmployeeId"
      WHERE c."SchoolId" = $1 AND c."Id" = $2`,
    [schoolId, classId],
  );
  if (!row) return null;

  const subjectRows = await query<{
    Id: string;
    Code: string;
    Name: string;
    Type: string;
    FullMarks: string;
    PassMarks: string;
  }>(
    `SELECT sub."Id", sub."Code", sub."Name", sub."Type",
            COALESCE(cs."FullMarks", sub."FullMarks", 100)::text AS "FullMarks",
            COALESCE(cs."PassMarks", sub."PassMarks", 40)::text AS "PassMarks"
       FROM class_subjects cs
       JOIN subjects sub ON sub."Id" = cs."SubjectId"
      WHERE cs."SchoolId" = $1 AND cs."ClassRoomId" = $2
      ORDER BY sub."Code" ASC`,
    [schoolId, classId],
  );

  return {
    id: row.Id,
    name: row.Name,
    numericGrade: Number(row.NumericGrade),
    classTeacherEmployeeId: row.ClassTeacherEmployeeId ?? null,
    classTeacherName: row.ClassTeacherName ?? null,
    sectionCount: Number(row.SectionCount),
    studentCount: Number(row.StudentCount),
    subjects: subjectRows.map((s) => ({
      id: s.Id,
      code: s.Code,
      name: s.Name,
      type: s.Type,
      fullMarks: Number(s.FullMarks),
      passMarks: Number(s.PassMarks),
    })),
  };
}

async function resolveStudentClassScope(
  schoolId: string,
  userId: string,
): Promise<{ studentId: string; classRoomId: string; sectionId: string } | null> {
  const row = await queryOne<{ Id: string; ClassRoomId: string; SectionId: string }>(
    'SELECT "Id", "ClassRoomId", "SectionId" FROM students WHERE "SchoolId" = $1 AND "UserId" = $2 LIMIT 1',
    [schoolId, userId],
  );
  return row ? { studentId: row.Id, classRoomId: row.ClassRoomId, sectionId: row.SectionId } : null;
}

async function resolveParentChildIds(schoolId: string, userId: string): Promise<string[]> {
  const rows = await query<{ StudentId: string }>(
    `SELECT sp."StudentId"
       FROM student_parents sp
       JOIN parents p ON p."Id" = sp."ParentId"
      WHERE p."SchoolId" = $1 AND p."UserId" = $2`,
    [schoolId, userId],
  );
  return rows.map((r) => r.StudentId);
}

export const academicsRouter = Router();
academicsRouter.use(requireAuth);

// Academic Sessions
academicsRouter.get(
  '/sessions',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const rows = await query<{
      Id: string;
      Name: string;
      StartDate: Date | string;
      EndDate: Date | string;
      IsCurrent: boolean;
    }>(
      'SELECT "Id", "Name", "StartDate", "EndDate", "IsCurrent" FROM academic_sessions WHERE "SchoolId" = $1 ORDER BY "StartDate" DESC',
      [schoolId],
    );
    res.json(
      rows.map((s) => ({
        id: s.Id,
        name: s.Name,
        startDate: toDateStr(s.StartDate),
        endDate: toDateStr(s.EndDate),
        isCurrent: s.IsCurrent,
      })),
    );
  }),
);

academicsRouter.post(
  '/sessions',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const name = String(req.body?.name ?? '').trim();
    const startDate = String(req.body?.startDate ?? '').trim();
    const endDate = String(req.body?.endDate ?? '').trim();
    const isCurrent = Boolean(req.body?.isCurrent);
    const id = crypto.randomUUID();
    const now = new Date();

    await withTransaction(async (client) => {
      if (isCurrent) {
        await query(
          'UPDATE academic_sessions SET "IsCurrent" = false, "UpdatedAtUtc" = $1 WHERE "SchoolId" = $2 AND "IsCurrent" = true',
          [now, schoolId],
          client,
        );
      }
      await query(
        `INSERT INTO academic_sessions ("Id", "SchoolId", "Name", "StartDate", "EndDate", "IsCurrent", "CreatedAtUtc")
         VALUES ($1,$2,$3,$4::date,$5::date,$6,$7)`,
        [id, schoolId, name, startDate, endDate, isCurrent, now],
        client,
      );
    });

    res.json({ id, name, startDate, endDate, isCurrent });
  }),
);

academicsRouter.put(
  '/sessions/:sessionId',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const sessionId = assertUuid(req.params.sessionId, 'sessionId');
    const name = String(req.body?.name ?? '').trim();
    const startDate = String(req.body?.startDate ?? '').trim();
    const endDate = String(req.body?.endDate ?? '').trim();
    const isCurrent = Boolean(req.body?.isCurrent);
    const now = new Date();

    const updated = await withTransaction(async (client) => {
      const existing = await queryOne<{ Id: string }>(
        'SELECT "Id" FROM academic_sessions WHERE "Id" = $1 AND "SchoolId" = $2',
        [sessionId, schoolId],
        client,
      );
      if (!existing) return false;

      if (isCurrent) {
        await query(
          'UPDATE academic_sessions SET "IsCurrent" = false, "UpdatedAtUtc" = $1 WHERE "SchoolId" = $2 AND "Id" <> $3 AND "IsCurrent" = true',
          [now, schoolId, sessionId],
          client,
        );
      }
      await query(
        `UPDATE academic_sessions
            SET "Name" = $1, "StartDate" = $2::date, "EndDate" = $3::date, "IsCurrent" = $4, "UpdatedAtUtc" = $5
          WHERE "Id" = $6 AND "SchoolId" = $7`,
        [name, startDate, endDate, isCurrent, now, sessionId, schoolId],
        client,
      );
      return true;
    });

    if (!updated) {
      throw new HttpError(404, 'Academic session not found.', 'NOT_FOUND');
    }
    res.json({ id: sessionId, name, startDate, endDate, isCurrent });
  }),
);

academicsRouter.delete(
  '/sessions/:sessionId',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const sessionId = assertUuid(req.params.sessionId, 'sessionId');
    const deleted = await query<{ Id: string }>(
      'DELETE FROM academic_sessions WHERE "Id" = $1 AND "SchoolId" = $2 RETURNING "Id"',
      [sessionId, schoolId],
    );
    if (deleted.length === 0) {
      throw new HttpError(404, 'Academic session not found.', 'NOT_FOUND');
    }
    res.status(204).send();
  }),
);

// Classes & Sections
academicsRouter.get(
  '/classes',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const rows = await query<{
      Id: string;
      Name: string;
      NumericGrade: number;
      ClassTeacherEmployeeId: string | null;
      ClassTeacherName: string | null;
      SectionCount: string;
      StudentCount: string;
    }>(
      `SELECT c."Id", c."Name", c."NumericGrade",
              c."ClassTeacherEmployeeId", emp."FullName" AS "ClassTeacherName",
              (SELECT COUNT(*) FROM sections s WHERE s."ClassRoomId" = c."Id")::text AS "SectionCount",
              (SELECT COUNT(*) FROM students st WHERE st."ClassRoomId" = c."Id" AND st."Status" = 'Active')::text AS "StudentCount"
         FROM class_rooms c
         LEFT JOIN employees emp ON emp."Id" = c."ClassTeacherEmployeeId"
        WHERE c."SchoolId" = $1
        ORDER BY c."NumericGrade" ASC, c."Name" ASC`,
      [schoolId],
    );

    const assignedRows = await query<{
      ClassRoomId: string;
      Id: string;
      Code: string;
      Name: string;
      Type: string;
      FullMarks: string;
      PassMarks: string;
    }>(
      `SELECT cs."ClassRoomId", sub."Id", sub."Code", sub."Name", sub."Type",
              COALESCE(cs."FullMarks", sub."FullMarks", 100)::text AS "FullMarks",
              COALESCE(cs."PassMarks", sub."PassMarks", 40)::text AS "PassMarks"
         FROM class_subjects cs
         JOIN subjects sub ON sub."Id" = cs."SubjectId"
        WHERE cs."SchoolId" = $1
        ORDER BY sub."Code" ASC`,
      [schoolId],
    );

    const subjectsByClass = new Map<
      string,
      Array<{ id: string; code: string; name: string; type: string; fullMarks: number; passMarks: number }>
    >();
    for (const s of assignedRows) {
      const list = subjectsByClass.get(s.ClassRoomId) ?? [];
      list.push({
        id: s.Id,
        code: s.Code,
        name: s.Name,
        type: s.Type,
        fullMarks: Number(s.FullMarks),
        passMarks: Number(s.PassMarks),
      });
      subjectsByClass.set(s.ClassRoomId, list);
    }

    res.json(
      rows.map((c) => ({
        id: c.Id,
        name: c.Name,
        numericGrade: Number(c.NumericGrade),
        classTeacherEmployeeId: c.ClassTeacherEmployeeId ?? null,
        classTeacherName: c.ClassTeacherName ?? null,
        sectionCount: Number(c.SectionCount),
        studentCount: Number(c.StudentCount),
        subjects: subjectsByClass.get(c.Id) ?? [],
      })),
    );
  }),
);

academicsRouter.post(
  '/classes',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const body = req.body ?? {};
    const name = String(body.name ?? '').trim();
    if (!name) {
      throw new HttpError(400, 'Class name is required.', 'VALIDATION_ERROR');
    }
    const numericGrade = Number(body.numericGrade) || 1;
    const rawTeacherId = String(body.classTeacherEmployeeId ?? '').trim();
    const classTeacherEmployeeId = rawTeacherId ? assertUuid(rawTeacherId, 'classTeacherEmployeeId') : null;
    const subjectIds = Array.isArray(body.subjectIds) ? body.subjectIds.map(String) : undefined;
    const newSubjects = Array.isArray(body.newSubjects) ? body.newSubjects : undefined;
    const classId = crypto.randomUUID();
    const sectionId = crypto.randomUUID();
    const now = new Date();

    await withTransaction(async (client) => {
      if (classTeacherEmployeeId) {
        const emp = await queryOne<{ Id: string }>(
          'SELECT "Id" FROM employees WHERE "Id" = $1 AND "SchoolId" = $2',
          [classTeacherEmployeeId, schoolId],
          client,
        );
        if (!emp) {
          throw new HttpError(404, 'Selected class teacher not found.', 'NOT_FOUND');
        }
      }
      await query(
        `INSERT INTO class_rooms ("Id", "SchoolId", "Name", "NumericGrade", "ClassTeacherEmployeeId", "CreatedAtUtc")
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [classId, schoolId, name, numericGrade, classTeacherEmployeeId, now],
        client,
      );
      await query(
        `INSERT INTO sections ("Id", "SchoolId", "ClassRoomId", "Name", "Capacity", "CreatedAtUtc")
         VALUES ($1,$2,$3,'A',40,$4)`,
        [sectionId, schoolId, classId, now],
        client,
      );
      await syncClassSubjectsTx(client, schoolId, classId, subjectIds, newSubjects, now);
    });

    const dto = await loadClassDto(schoolId, classId);
    res.json(dto);
  }),
);

academicsRouter.put(
  '/classes/:classId',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const classId = assertUuid(req.params.classId, 'classId');
    const body = req.body ?? {};
    const name = String(body.name ?? '').trim();
    if (!name) {
      throw new HttpError(400, 'Class name is required.', 'VALIDATION_ERROR');
    }
    const numericGrade = Number(body.numericGrade) || 1;
    const hasTeacherField = Object.prototype.hasOwnProperty.call(body, 'classTeacherEmployeeId');
    const rawTeacherId = String(body.classTeacherEmployeeId ?? '').trim();
    const classTeacherEmployeeId = hasTeacherField
      ? rawTeacherId
        ? assertUuid(rawTeacherId, 'classTeacherEmployeeId')
        : null
      : undefined;
    const subjectIds = Array.isArray(body.subjectIds) ? body.subjectIds.map(String) : undefined;
    const newSubjects = Array.isArray(body.newSubjects) ? body.newSubjects : undefined;
    const now = new Date();

    const updated = await withTransaction(async (client) => {
      const existing = await queryOne<{ Id: string; ClassTeacherEmployeeId: string | null }>(
        'SELECT "Id", "ClassTeacherEmployeeId" FROM class_rooms WHERE "Id" = $1 AND "SchoolId" = $2',
        [classId, schoolId],
        client,
      );
      if (!existing) return false;

      if (classTeacherEmployeeId) {
        const emp = await queryOne<{ Id: string }>(
          'SELECT "Id" FROM employees WHERE "Id" = $1 AND "SchoolId" = $2',
          [classTeacherEmployeeId, schoolId],
          client,
        );
        if (!emp) {
          throw new HttpError(404, 'Selected class teacher not found.', 'NOT_FOUND');
        }
      }

      const nextTeacherId = hasTeacherField ? (classTeacherEmployeeId ?? null) : existing.ClassTeacherEmployeeId;
      await query(
        `UPDATE class_rooms
            SET "Name" = $1, "NumericGrade" = $2, "ClassTeacherEmployeeId" = $3, "UpdatedAtUtc" = $4
          WHERE "Id" = $5 AND "SchoolId" = $6`,
        [name, numericGrade, nextTeacherId, now, classId, schoolId],
        client,
      );

      if (subjectIds !== undefined || newSubjects !== undefined) {
        await syncClassSubjectsTx(client, schoolId, classId, subjectIds, newSubjects, now);
      }
      return true;
    });

    if (!updated) {
      throw new HttpError(404, 'Class not found.', 'NOT_FOUND');
    }

    const dto = await loadClassDto(schoolId, classId);
    res.json(dto);
  }),
);

academicsRouter.get(
  '/classes/:classId/subjects',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const classId = assertUuid(req.params.classId, 'classId');
    const rows = await query<{
      Id: string;
      Code: string;
      Name: string;
      Type: string;
      FullMarks: string;
      PassMarks: string;
    }>(
      `SELECT sub."Id", sub."Code", sub."Name", sub."Type",
              COALESCE(cs."FullMarks", sub."FullMarks", 100)::text AS "FullMarks",
              COALESCE(cs."PassMarks", sub."PassMarks", 40)::text AS "PassMarks"
         FROM class_subjects cs
         JOIN subjects sub ON sub."Id" = cs."SubjectId"
        WHERE cs."SchoolId" = $1 AND cs."ClassRoomId" = $2
        ORDER BY sub."Code" ASC`,
      [schoolId, classId],
    );
    res.json(
      rows.map((s) => ({
        id: s.Id,
        code: s.Code,
        name: s.Name,
        type: s.Type,
        fullMarks: Number(s.FullMarks),
        passMarks: Number(s.PassMarks),
      })),
    );
  }),
);

academicsRouter.put(
  '/classes/:classId/subjects',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const classId = assertUuid(req.params.classId, 'classId');
    const cls = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM class_rooms WHERE "Id" = $1 AND "SchoolId" = $2',
      [classId, schoolId],
    );
    if (!cls) {
      throw new HttpError(404, 'Class not found.', 'NOT_FOUND');
    }
    const subjectIds = Array.isArray(req.body?.subjectIds) ? req.body.subjectIds.map(String) : [];
    const newSubjects = Array.isArray(req.body?.newSubjects) ? req.body.newSubjects : undefined;
    const now = new Date();
    await withTransaction(async (client) => {
      await syncClassSubjectsTx(client, schoolId, classId, subjectIds, newSubjects, now);
    });
    const dto = await loadClassDto(schoolId, classId);
    res.json(dto?.subjects ?? []);
  }),
);

academicsRouter.delete(
  '/classes/:classId',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const classId = assertUuid(req.params.classId, 'classId');

    const cls = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM class_rooms WHERE "Id" = $1 AND "SchoolId" = $2',
      [classId, schoolId],
    );
    if (!cls) {
      throw new HttpError(404, 'Class not found.', 'NOT_FOUND');
    }

    const stu = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM students WHERE "ClassRoomId" = $1 AND "SchoolId" = $2 LIMIT 1',
      [classId, schoolId],
    );
    if (stu) {
      throw new HttpError(
        409,
        'Cannot delete class while students are enrolled. Reassign or remove students first.',
        'CLASS_IN_USE',
      );
    }

    await withTransaction(async (client) => {
      await query(
        'DELETE FROM class_subjects WHERE "ClassRoomId" = $1 AND "SchoolId" = $2',
        [classId, schoolId],
        client,
      );
      await query(
        'DELETE FROM timetable_slots WHERE "ClassRoomId" = $1 AND "SchoolId" = $2',
        [classId, schoolId],
        client,
      );
      await query(
        'DELETE FROM homeworks WHERE "ClassRoomId" = $1 AND "SchoolId" = $2',
        [classId, schoolId],
        client,
      );
      await query(
        'DELETE FROM sections WHERE "ClassRoomId" = $1 AND "SchoolId" = $2',
        [classId, schoolId],
        client,
      );
      await query(
        'DELETE FROM class_rooms WHERE "Id" = $1 AND "SchoolId" = $2',
        [classId, schoolId],
        client,
      );
    });

    res.status(204).send();
  }),
);

academicsRouter.get(
  '/sections',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const classId = String(req.query.classId ?? '').trim();
    const params: unknown[] = [schoolId];
    let filter = '';
    if (classId) {
      assertUuid(classId, 'classId');
      params.push(classId);
      filter = `AND s."ClassRoomId" = $2`;
    }

    const rows = await query<{
      Id: string;
      ClassRoomId: string;
      ClassName: string;
      Name: string;
      Capacity: number;
    }>(
      `SELECT s."Id", s."ClassRoomId", c."Name" AS "ClassName", s."Name", s."Capacity"
         FROM sections s
         JOIN class_rooms c ON c."Id" = s."ClassRoomId"
        WHERE s."SchoolId" = $1 ${filter}
        ORDER BY c."NumericGrade" ASC, s."Name" ASC`,
      params,
    );

    res.json(
      rows.map((s) => ({
        id: s.Id,
        classId: s.ClassRoomId,
        className: s.ClassName,
        name: s.Name,
        capacity: Number(s.Capacity),
      })),
    );
  }),
);

// Subjects
academicsRouter.get(
  '/subjects',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const classId = String(req.query.classId ?? '').trim();

    if (classId) {
      assertUuid(classId, 'classId');
      const rows = await query<{
        Id: string;
        Code: string;
        Name: string;
        Type: string;
        FullMarks: string;
        PassMarks: string;
        IsActive: boolean;
        AssignedClassCount: string;
      }>(
        `SELECT s."Id", s."Code", s."Name", s."Type",
                COALESCE(cs."FullMarks", s."FullMarks", 100)::text AS "FullMarks",
                COALESCE(cs."PassMarks", s."PassMarks", 40)::text AS "PassMarks",
                s."IsActive",
                (SELECT COUNT(*) FROM class_subjects c2 WHERE c2."SubjectId" = s."Id")::text AS "AssignedClassCount"
           FROM class_subjects cs
           JOIN subjects s ON s."Id" = cs."SubjectId"
          WHERE cs."SchoolId" = $1 AND cs."ClassRoomId" = $2
          ORDER BY s."Code" ASC`,
        [schoolId, classId],
      );
      res.json(
        rows.map((s) => ({
          id: s.Id,
          code: s.Code,
          name: s.Name,
          type: s.Type,
          fullMarks: Number(s.FullMarks),
          passMarks: Number(s.PassMarks),
          isActive: s.IsActive,
          assignedClassCount: Number(s.AssignedClassCount),
        })),
      );
      return;
    }

    const rows = await query<{
      Id: string;
      Code: string;
      Name: string;
      Type: string;
      FullMarks: string;
      PassMarks: string;
      IsActive: boolean;
      AssignedClassCount: string;
    }>(
      `SELECT s."Id", s."Code", s."Name", s."Type",
              COALESCE(s."FullMarks", 100)::text AS "FullMarks",
              COALESCE(s."PassMarks", 40)::text AS "PassMarks",
              s."IsActive",
              (SELECT COUNT(*) FROM class_subjects cs WHERE cs."SubjectId" = s."Id")::text AS "AssignedClassCount"
         FROM subjects s
        WHERE s."SchoolId" = $1
        ORDER BY s."Code" ASC`,
      [schoolId],
    );
    res.json(
      rows.map((s) => ({
        id: s.Id,
        code: s.Code,
        name: s.Name,
        type: s.Type,
        fullMarks: Number(s.FullMarks),
        passMarks: Number(s.PassMarks),
        isActive: s.IsActive,
        assignedClassCount: Number(s.AssignedClassCount),
      })),
    );
  }),
);

academicsRouter.post(
  '/subjects',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const code = String(req.body?.code ?? '').trim().toUpperCase();
    const name = String(req.body?.name ?? '').trim();
    const type = String(req.body?.type ?? 'Core').trim() || 'Core';
    const fullMarks = Math.max(1, Number(req.body?.fullMarks) || 100);
    const passMarks = Math.max(0, Math.min(fullMarks, Number(req.body?.passMarks) || 40));
    if (!code || !name) {
      throw new HttpError(400, 'Subject code and name are required.', 'VALIDATION_ERROR');
    }
    const id = crypto.randomUUID();

    const dup = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM subjects WHERE "SchoolId" = $1 AND UPPER("Code") = $2 LIMIT 1',
      [schoolId, code],
    );
    if (dup) {
      throw new HttpError(409, `Subject code '${code}' already exists.`, 'DUPLICATE_SUBJECT');
    }

    await query(
      `INSERT INTO subjects ("Id", "SchoolId", "Code", "Name", "Type", "FullMarks", "PassMarks", "IsActive", "CreatedAtUtc")
       VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8)`,
      [id, schoolId, code, name, type, fullMarks, passMarks, new Date()],
    );

    res.json({ id, code, name, type, fullMarks, passMarks, isActive: true, assignedClassCount: 0 });
  }),
);

academicsRouter.put(
  '/subjects/:subjectId',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const subjectId = assertUuid(req.params.subjectId, 'subjectId');
    const code = String(req.body?.code ?? '').trim().toUpperCase();
    const name = String(req.body?.name ?? '').trim();
    const type = String(req.body?.type ?? 'Core').trim() || 'Core';
    const fullMarks = Math.max(1, Number(req.body?.fullMarks) || 100);
    const passMarks = Math.max(0, Math.min(fullMarks, Number(req.body?.passMarks) || 40));

    const dup = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM subjects WHERE "SchoolId" = $1 AND "Id" <> $2 AND UPPER("Code") = $3 LIMIT 1',
      [schoolId, subjectId, code],
    );
    if (dup) {
      throw new HttpError(409, `Subject code '${code}' already exists.`, 'DUPLICATE_SUBJECT');
    }

    const updated = await queryOne<{ IsActive: boolean }>(
      `UPDATE subjects
          SET "Code" = $1, "Name" = $2, "Type" = $3, "FullMarks" = $4, "PassMarks" = $5, "UpdatedAtUtc" = $6
        WHERE "Id" = $7 AND "SchoolId" = $8
        RETURNING "IsActive"`,
      [code, name, type, fullMarks, passMarks, new Date(), subjectId, schoolId],
    );
    if (!updated) {
      throw new HttpError(404, 'Subject not found.', 'NOT_FOUND');
    }
    await query(
      `UPDATE class_subjects SET "FullMarks" = $1, "PassMarks" = $2, "UpdatedAtUtc" = $3
        WHERE "SubjectId" = $4 AND "SchoolId" = $5`,
      [fullMarks, passMarks, new Date(), subjectId, schoolId],
    );
    const countRow = await queryOne<{ cnt: string }>(
      'SELECT COUNT(*)::text AS cnt FROM class_subjects WHERE "SubjectId" = $1 AND "SchoolId" = $2',
      [subjectId, schoolId],
    );

    res.json({
      id: subjectId,
      code,
      name,
      type,
      fullMarks,
      passMarks,
      isActive: updated.IsActive,
      assignedClassCount: Number(countRow?.cnt ?? 0),
    });
  }),
);

academicsRouter.delete(
  '/subjects/:subjectId',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const subjectId = assertUuid(req.params.subjectId, 'subjectId');

    const existing = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM subjects WHERE "Id" = $1 AND "SchoolId" = $2',
      [subjectId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'Subject not found.', 'NOT_FOUND');
    }

    await withTransaction(async (client) => {
      await query(
        'DELETE FROM class_subjects WHERE "SubjectId" = $1 AND "SchoolId" = $2',
        [subjectId, schoolId],
        client,
      );
      await query(
        'DELETE FROM timetable_slots WHERE "SubjectId" = $1 AND "SchoolId" = $2',
        [subjectId, schoolId],
        client,
      );
      await query(
        'DELETE FROM homeworks WHERE "SubjectId" = $1 AND "SchoolId" = $2',
        [subjectId, schoolId],
        client,
      );
      await query(
        'DELETE FROM subjects WHERE "Id" = $1 AND "SchoolId" = $2',
        [subjectId, schoolId],
        client,
      );
    });

    res.status(204).send();
  }),
);

// Timetable
academicsRouter.get(
  '/timetable',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    let classId = String(req.query.classId ?? '').trim();
    let sectionId = String(req.query.sectionId ?? '').trim();
    let studentId = String(req.query.studentId ?? '').trim();
    let teacherEmployeeId = String(req.query.teacherEmployeeId ?? '').trim();
    const scopeParam = String(req.query.scope ?? '').trim().toLowerCase();

    if (actor.role === 'student') {
      const scope = await resolveStudentClassScope(schoolId, actor.userId);
      if (!scope) {
        res.json([]);
        return;
      }
      classId = scope.classRoomId;
      sectionId = scope.sectionId;
      studentId = '';
      teacherEmployeeId = '';
    } else if (actor.role === 'parent') {
      const childIds = await resolveParentChildIds(schoolId, actor.userId);
      if (childIds.length === 0) {
        res.json([]);
        return;
      }
      const targetStudentId = studentId && childIds.includes(studentId) ? studentId : childIds[0];
      studentId = targetStudentId;
      teacherEmployeeId = '';
    } else if (actor.role === 'teacher' && scopeParam !== 'all' && !classId && !teacherEmployeeId) {
      const myEmpId = await resolveTeacherEmployeeId(schoolId, actor.userId);
      if (!myEmpId) {
        res.json([]);
        return;
      }
      teacherEmployeeId = myEmpId;
    }

    const conditions: string[] = [`t."SchoolId" = $1`];
    const params: unknown[] = [schoolId];

    if (studentId) {
      assertUuid(studentId, 'studentId');
      const st = await queryOne<{ ClassRoomId: string; SectionId: string }>(
        'SELECT "ClassRoomId", "SectionId" FROM students WHERE "Id" = $1 AND "SchoolId" = $2',
        [studentId, schoolId],
      );
      if (!st) {
        res.json([]);
        return;
      }
      params.push(st.ClassRoomId, st.SectionId);
      conditions.push(
        `t."ClassRoomId" = $${params.length - 1} AND t."SectionId" = $${params.length}`,
      );
    } else {
      if (classId) {
        assertUuid(classId, 'classId');
        params.push(classId);
        conditions.push(`t."ClassRoomId" = $${params.length}`);
      }
      if (sectionId) {
        assertUuid(sectionId, 'sectionId');
        params.push(sectionId);
        conditions.push(`t."SectionId" = $${params.length}`);
      }
      if (teacherEmployeeId) {
        assertUuid(teacherEmployeeId, 'teacherEmployeeId');
        params.push(teacherEmployeeId);
        conditions.push(`t."TeacherEmployeeId" = $${params.length}`);
      }
    }

    const rows = await query<{
      Id: string;
      DayOfWeek: number;
      StartTime: string;
      EndTime: string;
      ClassRoomId: string;
      SectionId: string;
      SubjectId: string;
      TeacherEmployeeId: string;
      ClassName: string;
      SectionName: string;
      SubjectName: string;
      TeacherName: string;
      RoomNo: string;
    }>(
      `SELECT t."Id", t."DayOfWeek", t."StartTime", t."EndTime",
              t."ClassRoomId", t."SectionId", t."SubjectId", t."TeacherEmployeeId",
              c."Name" AS "ClassName", sec."Name" AS "SectionName",
              sub."Name" AS "SubjectName", emp."FullName" AS "TeacherName", t."RoomNo"
         FROM timetable_slots t
         JOIN class_rooms c ON c."Id" = t."ClassRoomId"
         JOIN sections sec ON sec."Id" = t."SectionId"
         JOIN subjects sub ON sub."Id" = t."SubjectId"
         JOIN employees emp ON emp."Id" = t."TeacherEmployeeId"
        WHERE ${conditions.join(' AND ')}
        ORDER BY t."DayOfWeek" ASC, t."StartTime" ASC`,
      params,
    );

    res.json(
      rows.map((t) => {
        let durationMinutes = 60;
        try {
          durationMinutes =
            parseTimeToMinutes(t.EndTime, 'endTime') - parseTimeToMinutes(t.StartTime, 'startTime');
        } catch {
          durationMinutes = 60;
        }
        return {
          id: t.Id,
          dayOfWeek: Number(t.DayOfWeek),
          dayLabel: getDayLabel(Number(t.DayOfWeek)),
          startTime: t.StartTime,
          endTime: t.EndTime,
          durationMinutes,
          classId: t.ClassRoomId,
          sectionId: t.SectionId,
          subjectId: t.SubjectId,
          teacherEmployeeId: t.TeacherEmployeeId,
          className: t.ClassName,
          sectionName: t.SectionName,
          subjectName: t.SubjectName,
          teacherName: t.TeacherName,
          roomNo: t.RoomNo,
        };
      }),
    );
  }),
);

async function validateTimetableSlot(
  schoolId: string,
  excludeSlotId: string | null,
  dayOfWeek: number,
  startTime: string,
  endTime: string,
  classId: string,
  sectionId: string,
  teacherEmployeeId: string,
): Promise<number> {
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
    throw new HttpError(400, 'Day of week must be between 0 (Sunday) and 6 (Saturday).', 'VALIDATION_ERROR');
  }
  const startMin = parseTimeToMinutes(startTime, 'Start time');
  const endMin = parseTimeToMinutes(endTime, 'End time');
  const durationMinutes = endMin - startMin;
  if (durationMinutes < 60) {
    throw new HttpError(
      400,
      'Each class period must be at least 1 hour (60 minutes) long.',
      'INVALID_SLOT_DURATION',
    );
  }

  const sameDayRows = await query<{
    Id: string;
    StartTime: string;
    EndTime: string;
    ClassRoomId: string;
    SectionId: string;
    TeacherEmployeeId: string;
    ClassName: string;
    SectionName: string;
    TeacherName: string;
  }>(
    `SELECT t."Id", t."StartTime", t."EndTime", t."ClassRoomId", t."SectionId", t."TeacherEmployeeId",
            c."Name" AS "ClassName", sec."Name" AS "SectionName", emp."FullName" AS "TeacherName"
       FROM timetable_slots t
       JOIN class_rooms c ON c."Id" = t."ClassRoomId"
       JOIN sections sec ON sec."Id" = t."SectionId"
       JOIN employees emp ON emp."Id" = t."TeacherEmployeeId"
      WHERE t."SchoolId" = $1 AND t."DayOfWeek" = $2`,
    [schoolId, dayOfWeek],
  );

  for (const row of sameDayRows) {
    if (excludeSlotId && row.Id === excludeSlotId) continue;
    let rStart = 0;
    let rEnd = 0;
    try {
      rStart = parseTimeToMinutes(row.StartTime, 'startTime');
      rEnd = parseTimeToMinutes(row.EndTime, 'endTime');
    } catch {
      continue;
    }
    const overlaps = startMin < rEnd && rStart < endMin;
    if (!overlaps) continue;
    if (row.TeacherEmployeeId === teacherEmployeeId) {
      throw new HttpError(
        409,
        `${row.TeacherName} is already assigned to ${row.ClassName} (${row.SectionName}) from ${row.StartTime} to ${row.EndTime} on ${getDayLabel(dayOfWeek)}.`,
        'TEACHER_SCHEDULE_CONFLICT',
      );
    }
    if (row.ClassRoomId === classId && row.SectionId === sectionId) {
      throw new HttpError(
        409,
        `${row.ClassName} (${row.SectionName}) already has a class from ${row.StartTime} to ${row.EndTime} on ${getDayLabel(dayOfWeek)}.`,
        'CLASS_SCHEDULE_CONFLICT',
      );
    }
  }
  return durationMinutes;
}

academicsRouter.post(
  '/timetable',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const body = req.body ?? {};
    const dayOfWeek = Number(body.dayOfWeek);
    const startTime = String(body.startTime ?? '').trim();
    const endTime = String(body.endTime ?? '').trim();
    const classId = assertUuid(String(body.classId ?? ''), 'classId');
    const sectionId = assertUuid(String(body.sectionId ?? ''), 'sectionId');
    const subjectId = assertUuid(String(body.subjectId ?? ''), 'subjectId');
    const teacherEmployeeId = assertUuid(String(body.teacherEmployeeId ?? ''), 'teacherEmployeeId');
    const roomNo = String(body.roomNo ?? '').trim();

    const durationMinutes = await validateTimetableSlot(
      schoolId,
      null,
      dayOfWeek,
      startTime,
      endTime,
      classId,
      sectionId,
      teacherEmployeeId,
    );

    const id = crypto.randomUUID();
    await query(
      `INSERT INTO timetable_slots (
        "Id", "SchoolId", "DayOfWeek", "StartTime", "EndTime",
        "ClassRoomId", "SectionId", "SubjectId", "TeacherEmployeeId", "RoomNo", "CreatedAtUtc"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [id, schoolId, dayOfWeek, startTime, endTime, classId, sectionId, subjectId, teacherEmployeeId, roomNo, new Date()],
    );

    const loaded = await queryOne<{
      ClassName: string;
      SectionName: string;
      SubjectName: string;
      TeacherName: string;
    }>(
      `SELECT c."Name" AS "ClassName", sec."Name" AS "SectionName",
              sub."Name" AS "SubjectName", emp."FullName" AS "TeacherName"
         FROM timetable_slots t
         JOIN class_rooms c ON c."Id" = t."ClassRoomId"
         JOIN sections sec ON sec."Id" = t."SectionId"
         JOIN subjects sub ON sub."Id" = t."SubjectId"
         JOIN employees emp ON emp."Id" = t."TeacherEmployeeId"
        WHERE t."Id" = $1`,
      [id],
    );

    res.json({
      id,
      dayOfWeek,
      dayLabel: getDayLabel(dayOfWeek),
      startTime,
      endTime,
      durationMinutes,
      classId,
      sectionId,
      subjectId,
      teacherEmployeeId,
      className: loaded?.ClassName ?? '',
      sectionName: loaded?.SectionName ?? '',
      subjectName: loaded?.SubjectName ?? '',
      teacherName: loaded?.TeacherName ?? '',
      roomNo,
    });
  }),
);

academicsRouter.put(
  '/timetable/:slotId',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const slotId = assertUuid(req.params.slotId, 'slotId');
    const body = req.body ?? {};
    const dayOfWeek = Number(body.dayOfWeek);
    const startTime = String(body.startTime ?? '').trim();
    const endTime = String(body.endTime ?? '').trim();
    const classId = assertUuid(String(body.classId ?? ''), 'classId');
    const sectionId = assertUuid(String(body.sectionId ?? ''), 'sectionId');
    const subjectId = assertUuid(String(body.subjectId ?? ''), 'subjectId');
    const teacherEmployeeId = assertUuid(String(body.teacherEmployeeId ?? ''), 'teacherEmployeeId');
    const roomNo = String(body.roomNo ?? '').trim();

    const durationMinutes = await validateTimetableSlot(
      schoolId,
      slotId,
      dayOfWeek,
      startTime,
      endTime,
      classId,
      sectionId,
      teacherEmployeeId,
    );

    const updated = await queryOne<{ Id: string }>(
      `UPDATE timetable_slots
          SET "DayOfWeek" = $1, "StartTime" = $2, "EndTime" = $3, "ClassRoomId" = $4,
              "SectionId" = $5, "SubjectId" = $6, "TeacherEmployeeId" = $7, "RoomNo" = $8, "UpdatedAtUtc" = $9
        WHERE "Id" = $10 AND "SchoolId" = $11
        RETURNING "Id"`,
      [dayOfWeek, startTime, endTime, classId, sectionId, subjectId, teacherEmployeeId, roomNo, new Date(), slotId, schoolId],
    );
    if (!updated) {
      throw new HttpError(404, 'Timetable slot not found.', 'NOT_FOUND');
    }

    const loaded = await queryOne<{
      ClassName: string;
      SectionName: string;
      SubjectName: string;
      TeacherName: string;
    }>(
      `SELECT c."Name" AS "ClassName", sec."Name" AS "SectionName",
              sub."Name" AS "SubjectName", emp."FullName" AS "TeacherName"
         FROM timetable_slots t
         JOIN class_rooms c ON c."Id" = t."ClassRoomId"
         JOIN sections sec ON sec."Id" = t."SectionId"
         JOIN subjects sub ON sub."Id" = t."SubjectId"
         JOIN employees emp ON emp."Id" = t."TeacherEmployeeId"
        WHERE t."Id" = $1`,
      [slotId],
    );

    res.json({
      id: slotId,
      dayOfWeek,
      dayLabel: getDayLabel(dayOfWeek),
      startTime,
      endTime,
      durationMinutes,
      classId,
      sectionId,
      subjectId,
      teacherEmployeeId,
      className: loaded?.ClassName ?? '',
      sectionName: loaded?.SectionName ?? '',
      subjectName: loaded?.SubjectName ?? '',
      teacherName: loaded?.TeacherName ?? '',
      roomNo,
    });
  }),
);

academicsRouter.delete(
  '/timetable/:slotId',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const slotId = assertUuid(req.params.slotId, 'slotId');
    const deleted = await query<{ Id: string }>(
      'DELETE FROM timetable_slots WHERE "Id" = $1 AND "SchoolId" = $2 RETURNING "Id"',
      [slotId, schoolId],
    );
    if (deleted.length === 0) {
      throw new HttpError(404, 'Timetable slot not found.', 'NOT_FOUND');
    }
    res.status(204).send();
  }),
);

// Homework
export const homeworkRouter = Router();
homeworkRouter.use(requireAuth);

homeworkRouter.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const classId = String(req.query.classId ?? '').trim();
    const studentId = String(req.query.studentId ?? '').trim();

    const conditions: string[] = [`h."SchoolId" = $1`];
    const params: unknown[] = [schoolId];

    if (actor.role === 'student') {
      const scope = await resolveStudentClassScope(schoolId, actor.userId);
      if (!scope) {
        res.json([]);
        return;
      }
      params.push(scope.classRoomId, scope.sectionId);
      conditions.push(`h."ClassRoomId" = $${params.length - 1} AND h."SectionId" = $${params.length}`);
    } else if (actor.role === 'parent') {
      const childIds = await resolveParentChildIds(schoolId, actor.userId);
      if (childIds.length === 0) {
        res.json([]);
        return;
      }
      const targetId = studentId && childIds.includes(studentId) ? studentId : childIds[0];
      const st = await queryOne<{ ClassRoomId: string; SectionId: string }>(
        'SELECT "ClassRoomId", "SectionId" FROM students WHERE "Id" = $1 AND "SchoolId" = $2',
        [targetId, schoolId],
      );
      if (!st) {
        res.json([]);
        return;
      }
      params.push(st.ClassRoomId, st.SectionId);
      conditions.push(`h."ClassRoomId" = $${params.length - 1} AND h."SectionId" = $${params.length}`);
    } else if (studentId) {
      assertUuid(studentId, 'studentId');
      const st = await queryOne<{ ClassRoomId: string; SectionId: string }>(
        'SELECT "ClassRoomId", "SectionId" FROM students WHERE "Id" = $1 AND "SchoolId" = $2',
        [studentId, schoolId],
      );
      if (st) {
        params.push(st.ClassRoomId, st.SectionId);
        conditions.push(`h."ClassRoomId" = $${params.length - 1} AND h."SectionId" = $${params.length}`);
      }
    } else if (classId) {
      assertUuid(classId, 'classId');
      params.push(classId);
      conditions.push(`h."ClassRoomId" = $${params.length}`);
    }

    const rows = await query<{
      Id: string;
      Title: string;
      ClassName: string;
      SectionName: string;
      SubjectName: string;
      TeacherName: string | null;
      AssignedDate: Date | string;
      DueDate: Date | string;
      Instructions: string;
    }>(
      `SELECT h."Id", h."Title", c."Name" AS "ClassName", sec."Name" AS "SectionName",
              sub."Name" AS "SubjectName", emp."FullName" AS "TeacherName",
              h."AssignedDate", h."DueDate", h."Instructions"
         FROM homeworks h
         JOIN class_rooms c ON c."Id" = h."ClassRoomId"
         JOIN sections sec ON sec."Id" = h."SectionId"
         JOIN subjects sub ON sub."Id" = h."SubjectId"
         LEFT JOIN employees emp ON emp."Id" = h."TeacherEmployeeId"
        WHERE ${conditions.join(' AND ')}
        ORDER BY h."DueDate" DESC`,
      params,
    );

    res.json(
      rows.map((h) => ({
        id: h.Id,
        title: h.Title,
        className: h.ClassName,
        sectionName: h.SectionName,
        subjectName: h.SubjectName,
        teacherName: h.TeacherName || 'Faculty',
        assignedDate: toDateStr(h.AssignedDate),
        dueDate: toDateStr(h.DueDate),
        instructions: h.Instructions,
      })),
    );
  }),
);

homeworkRouter.post(
  '/',
  requireRoles('admin', 'teacher'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const body = req.body ?? {};
    const classId = assertUuid(String(body.classId ?? ''), 'classId');
    const sectionId = assertUuid(String(body.sectionId ?? ''), 'sectionId');
    const subjectId = assertUuid(String(body.subjectId ?? ''), 'subjectId');
    const title = String(body.title ?? '').trim();
    const instructions = String(body.instructions ?? '').trim();
    const dueDate = String(body.dueDate ?? '').trim();
    const assignedDate = new Date().toISOString().slice(0, 10);

    const emp = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM employees WHERE "UserId" = $1 AND "SchoolId" = $2 LIMIT 1',
      [req.currentUser!.userId, schoolId],
    );

    const id = crypto.randomUUID();
    await query(
      `INSERT INTO homeworks (
        "Id", "SchoolId", "ClassRoomId", "SectionId", "SubjectId", "TeacherEmployeeId",
        "Title", "Instructions", "AssignedDate", "DueDate", "CreatedAtUtc"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::date,$10::date,$11)`,
      [
        id,
        schoolId,
        classId,
        sectionId,
        subjectId,
        emp?.Id ?? null,
        title,
        instructions,
        assignedDate,
        dueDate,
        new Date(),
      ],
    );

    const loaded = await queryOne<{
      ClassName: string;
      SectionName: string;
      SubjectName: string;
      TeacherName: string | null;
    }>(
      `SELECT c."Name" AS "ClassName", sec."Name" AS "SectionName",
              sub."Name" AS "SubjectName", emp."FullName" AS "TeacherName"
         FROM homeworks h
         JOIN class_rooms c ON c."Id" = h."ClassRoomId"
         JOIN sections sec ON sec."Id" = h."SectionId"
         JOIN subjects sub ON sub."Id" = h."SubjectId"
         LEFT JOIN employees emp ON emp."Id" = h."TeacherEmployeeId"
        WHERE h."Id" = $1`,
      [id],
    );

    res.json({
      id,
      title,
      className: loaded?.ClassName ?? '',
      sectionName: loaded?.SectionName ?? '',
      subjectName: loaded?.SubjectName ?? '',
      teacherName: loaded?.TeacherName || 'Faculty',
      assignedDate,
      dueDate,
      instructions,
    });
  }),
);

homeworkRouter.put(
  '/:homeworkId',
  requireRoles('admin', 'teacher'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const homeworkId = assertUuid(req.params.homeworkId, 'homeworkId');
    const body = req.body ?? {};
    const classId = assertUuid(String(body.classId ?? ''), 'classId');
    const sectionId = assertUuid(String(body.sectionId ?? ''), 'sectionId');
    const subjectId = assertUuid(String(body.subjectId ?? ''), 'subjectId');
    const title = String(body.title ?? '').trim();
    const instructions = String(body.instructions ?? '').trim();
    const dueDate = String(body.dueDate ?? '').trim();

    const updated = await queryOne<{ AssignedDate: Date | string }>(
      `UPDATE homeworks
          SET "ClassRoomId" = $1, "SectionId" = $2, "SubjectId" = $3,
              "Title" = $4, "Instructions" = $5, "DueDate" = $6::date, "UpdatedAtUtc" = $7
        WHERE "Id" = $8 AND "SchoolId" = $9
        RETURNING "AssignedDate"`,
      [classId, sectionId, subjectId, title, instructions, dueDate, new Date(), homeworkId, schoolId],
    );
    if (!updated) {
      throw new HttpError(404, 'Homework assignment not found.', 'NOT_FOUND');
    }

    const loaded = await queryOne<{
      ClassName: string;
      SectionName: string;
      SubjectName: string;
      TeacherName: string | null;
    }>(
      `SELECT c."Name" AS "ClassName", sec."Name" AS "SectionName",
              sub."Name" AS "SubjectName", emp."FullName" AS "TeacherName"
         FROM homeworks h
         JOIN class_rooms c ON c."Id" = h."ClassRoomId"
         JOIN sections sec ON sec."Id" = h."SectionId"
         JOIN subjects sub ON sub."Id" = h."SubjectId"
         LEFT JOIN employees emp ON emp."Id" = h."TeacherEmployeeId"
        WHERE h."Id" = $1`,
      [homeworkId],
    );

    res.json({
      id: homeworkId,
      title,
      className: loaded?.ClassName ?? '',
      sectionName: loaded?.SectionName ?? '',
      subjectName: loaded?.SubjectName ?? '',
      teacherName: loaded?.TeacherName || 'Faculty',
      assignedDate: toDateStr(updated.AssignedDate),
      dueDate,
      instructions,
    });
  }),
);

homeworkRouter.delete(
  '/:homeworkId',
  requireRoles('admin', 'teacher'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const homeworkId = assertUuid(req.params.homeworkId, 'homeworkId');
    const deleted = await query<{ Id: string }>(
      'DELETE FROM homeworks WHERE "Id" = $1 AND "SchoolId" = $2 RETURNING "Id"',
      [homeworkId, schoolId],
    );
    if (deleted.length === 0) {
      throw new HttpError(404, 'Homework assignment not found.', 'NOT_FOUND');
    }
    res.status(204).send();
  }),
);

// Attendance
export const attendanceRouter = Router();
attendanceRouter.use(requireAuth);

attendanceRouter.get(
  '/students',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const date = String(req.query.date ?? '').trim();
    const classId = String(req.query.classId ?? '').trim();
    const sectionId = String(req.query.sectionId ?? '').trim();
    let studentId = String(req.query.studentId ?? '').trim();

    const conditions: string[] = [`a."SchoolId" = $1`];
    const params: unknown[] = [schoolId];

    if (actor.role === 'student') {
      const scope = await resolveStudentClassScope(schoolId, actor.userId);
      if (!scope) {
        res.json([]);
        return;
      }
      studentId = scope.studentId;
    } else if (actor.role === 'parent') {
      const childIds = await resolveParentChildIds(schoolId, actor.userId);
      if (childIds.length === 0) {
        res.json([]);
        return;
      }
      if (studentId) {
        if (!childIds.includes(studentId)) {
          res.json([]);
          return;
        }
      } else {
        params.push(childIds);
        conditions.push(`a."StudentId" = ANY($${params.length}::uuid[])`);
      }
    }

    if (date) {
      params.push(date);
      conditions.push(`a."AttendanceDate" = $${params.length}::date`);
    }
    if (classId) {
      assertUuid(classId, 'classId');
      params.push(classId);
      conditions.push(`a."ClassRoomId" = $${params.length}`);
    }
    if (sectionId) {
      assertUuid(sectionId, 'sectionId');
      params.push(sectionId);
      conditions.push(`a."SectionId" = $${params.length}`);
    }
    if (studentId) {
      assertUuid(studentId, 'studentId');
      params.push(studentId);
      conditions.push(`a."StudentId" = $${params.length}`);
    }

    const rows = await query<{
      Id: string;
      StudentId: string;
      AdmissionNo: string;
      FirstName: string;
      LastName: string;
      ClassName: string;
      SectionName: string;
      AttendanceDate: Date | string;
      Status: string;
      Remarks: string | null;
    }>(
      `SELECT a."Id", a."StudentId", st."AdmissionNo", st."FirstName", st."LastName",
              c."Name" AS "ClassName", sec."Name" AS "SectionName",
              a."AttendanceDate", a."Status", a."Remarks"
         FROM attendance_records a
         JOIN students st ON st."Id" = a."StudentId"
         JOIN class_rooms c ON c."Id" = st."ClassRoomId"
         JOIN sections sec ON sec."Id" = st."SectionId"
        WHERE ${conditions.join(' AND ')}
        ORDER BY a."AttendanceDate" DESC`,
      params,
    );

    res.json(
      rows.map((a) => ({
        id: a.Id,
        studentId: a.StudentId,
        admissionNo: a.AdmissionNo,
        studentName: `${a.FirstName} ${a.LastName}`,
        className: a.ClassName,
        sectionName: a.SectionName,
        attendanceDate: toDateStr(a.AttendanceDate),
        status: a.Status,
        remarks: a.Remarks ?? undefined,
      })),
    );
  }),
);

attendanceRouter.post(
  '/students/batch',
  requireRoles('admin', 'teacher'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const body = req.body ?? {};
    const attendanceDate = String(body.attendanceDate ?? '').trim();
    const classId = assertUuid(String(body.classId ?? ''), 'classId');
    const sectionId = assertUuid(String(body.sectionId ?? ''), 'sectionId');
    const entries = Array.isArray(body.entries) ? body.entries : [];
    const now = new Date();

    await withTransaction(async (client) => {
      for (const entry of entries) {
        const studentId = assertUuid(String(entry.studentId ?? ''), 'studentId');
        const status = ['Present', 'Absent', 'Late', 'Excused'].includes(String(entry.status))
          ? String(entry.status)
          : 'Present';
        const remarks = entry.remarks ? String(entry.remarks) : null;

        await query(
          `INSERT INTO attendance_records (
            "Id", "SchoolId", "StudentId", "ClassRoomId", "SectionId",
            "AttendanceDate", "Status", "Remarks", "MarkedByUserId", "CreatedAtUtc"
          ) VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,$10)
          ON CONFLICT ("StudentId", "AttendanceDate") DO UPDATE
             SET "Status" = EXCLUDED."Status",
                 "Remarks" = EXCLUDED."Remarks",
                 "MarkedByUserId" = EXCLUDED."MarkedByUserId",
                 "UpdatedAtUtc" = $10`,
          [
            crypto.randomUUID(),
            schoolId,
            studentId,
            classId,
            sectionId,
            attendanceDate,
            status,
            remarks,
            actor.userId,
            now,
          ],
          client,
        );
      }
    });

    res.status(204).send();
  }),
);

// Examinations & Results
export const examinationsRouter = Router();

examinationsRouter.get(
  '/examinations',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const rows = await query<{
      Id: string;
      Name: string;
      ExamType: string;
      AcademicSessionName: string | null;
      StartDate: Date | string;
      EndDate: Date | string;
      Status: string;
    }>(
      `SELECT e."Id", e."Name", e."ExamType", s."Name" AS "AcademicSessionName",
              e."StartDate", e."EndDate", e."Status"
         FROM examinations e
         LEFT JOIN academic_sessions s ON s."Id" = e."AcademicSessionId"
        WHERE e."SchoolId" = $1
        ORDER BY e."StartDate" DESC`,
      [schoolId],
    );

    res.json(
      rows.map((e) => ({
        id: e.Id,
        name: e.Name,
        examType: e.ExamType,
        academicSessionName: e.AcademicSessionName || 'Active Session',
        startDate: toDateStr(e.StartDate),
        endDate: toDateStr(e.EndDate),
        status: e.Status,
      })),
    );
  }),
);

examinationsRouter.post(
  '/examinations',
  requireAuth,
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const name = String(req.body?.name ?? '').trim();
    const examType = String(req.body?.examType ?? '').trim();
    const startDate = String(req.body?.startDate ?? '').trim();
    const endDate = String(req.body?.endDate ?? '').trim();

    const currentSession = await queryOne<{ Id: string; Name: string }>(
      'SELECT "Id", "Name" FROM academic_sessions WHERE "SchoolId" = $1 AND "IsCurrent" = true LIMIT 1',
      [schoolId],
    );

    const id = crypto.randomUUID();
    await query(
      `INSERT INTO examinations (
        "Id", "SchoolId", "AcademicSessionId", "Name", "ExamType", "StartDate", "EndDate", "Status", "CreatedAtUtc"
      ) VALUES ($1,$2,$3,$4,$5,$6::date,$7::date,'Scheduled',$8)`,
      [id, schoolId, currentSession?.Id ?? null, name, examType, startDate, endDate, new Date()],
    );

    res.json({
      id,
      name,
      examType,
      academicSessionName: currentSession?.Name || 'Active Session',
      startDate,
      endDate,
      status: 'Scheduled',
    });
  }),
);

examinationsRouter.put(
  '/examinations/:examinationId',
  requireAuth,
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const examinationId = assertUuid(req.params.examinationId, 'examinationId');
    const name = String(req.body?.name ?? '').trim();
    const examType = String(req.body?.examType ?? '').trim();
    const startDate = String(req.body?.startDate ?? '').trim();
    const endDate = String(req.body?.endDate ?? '').trim();

    const updated = await queryOne<{ AcademicSessionId: string | null; Status: string }>(
      `UPDATE examinations
          SET "Name" = $1, "ExamType" = $2, "StartDate" = $3::date, "EndDate" = $4::date, "UpdatedAtUtc" = $5
        WHERE "Id" = $6 AND "SchoolId" = $7
        RETURNING "AcademicSessionId", "Status"`,
      [name, examType, startDate, endDate, new Date(), examinationId, schoolId],
    );
    if (!updated) {
      throw new HttpError(404, 'Examination not found.', 'NOT_FOUND');
    }

    let sessionName = 'Active Session';
    if (updated.AcademicSessionId) {
      const ses = await queryOne<{ Name: string }>(
        'SELECT "Name" FROM academic_sessions WHERE "Id" = $1',
        [updated.AcademicSessionId],
      );
      if (ses) sessionName = ses.Name;
    }

    res.json({
      id: examinationId,
      name,
      examType,
      academicSessionName: sessionName,
      startDate,
      endDate,
      status: updated.Status,
    });
  }),
);

examinationsRouter.delete(
  '/examinations/:examinationId',
  requireAuth,
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const examinationId = assertUuid(req.params.examinationId, 'examinationId');

    const existing = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM examinations WHERE "Id" = $1 AND "SchoolId" = $2',
      [examinationId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'Examination not found.', 'NOT_FOUND');
    }

    await withTransaction(async (client) => {
      await query(
        `DELETE FROM exam_marks
          WHERE "SchoolId" = $1 AND "ExamSubjectId" IN (
            SELECT "Id" FROM exam_subjects WHERE "ExaminationId" = $2 AND "SchoolId" = $1
          )`,
        [schoolId, examinationId],
        client,
      );
      await query(
        'DELETE FROM exam_subjects WHERE "ExaminationId" = $1 AND "SchoolId" = $2',
        [examinationId, schoolId],
        client,
      );
      await query(
        'DELETE FROM examinations WHERE "Id" = $1 AND "SchoolId" = $2',
        [examinationId, schoolId],
        client,
      );
    });

    res.status(204).send();
  }),
);

examinationsRouter.get(
  '/examinations/:examinationId/marks-sheet',
  requireAuth,
  requireRoles('admin', 'teacher'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const examinationId = assertUuid(req.params.examinationId, 'examinationId');
    const classId = assertUuid(String(req.query.classId ?? ''), 'classId');
    const sectionId = String(req.query.sectionId ?? '').trim();
    if (sectionId) assertUuid(sectionId, 'sectionId');

    const exam = await queryOne<{ Id: string; Name: string; ExamType: string; Status: string }>(
      'SELECT "Id", "Name", "ExamType", "Status" FROM examinations WHERE "Id" = $1 AND "SchoolId" = $2',
      [examinationId, schoolId],
    );
    if (!exam) {
      throw new HttpError(404, 'Examination not found.', 'NOT_FOUND');
    }

    const cls = await queryOne<{
      Id: string;
      Name: string;
      ClassTeacherEmployeeId: string | null;
      ClassTeacherName: string | null;
    }>(
      `SELECT c."Id", c."Name", c."ClassTeacherEmployeeId", emp."FullName" AS "ClassTeacherName"
         FROM class_rooms c
         LEFT JOIN employees emp ON emp."Id" = c."ClassTeacherEmployeeId"
        WHERE c."Id" = $1 AND c."SchoolId" = $2`,
      [classId, schoolId],
    );
    if (!cls) {
      throw new HttpError(404, 'Class not found.', 'NOT_FOUND');
    }

    const myEmpId = actor.role === 'teacher' ? await resolveTeacherEmployeeId(schoolId, actor.userId) : null;
    const isClassTeacher = actor.role === 'admin' || (myEmpId !== null && cls.ClassTeacherEmployeeId === myEmpId);

    // Load subjects assigned to this class; fall back to all school subjects if none assigned yet
    let subjects = await query<{
      Id: string;
      Code: string;
      Name: string;
      Type: string;
      FullMarks: string;
      PassMarks: string;
    }>(
      `SELECT sub."Id", sub."Code", sub."Name", sub."Type",
              COALESCE(cs."FullMarks", sub."FullMarks", 100)::text AS "FullMarks",
              COALESCE(cs."PassMarks", sub."PassMarks", 40)::text AS "PassMarks"
         FROM class_subjects cs
         JOIN subjects sub ON sub."Id" = cs."SubjectId"
        WHERE cs."SchoolId" = $1 AND cs."ClassRoomId" = $2
        ORDER BY sub."Code" ASC`,
      [schoolId, classId],
    );
    if (subjects.length === 0) {
      subjects = await query(
        `SELECT "Id", "Code", "Name", "Type",
                COALESCE("FullMarks", 100)::text AS "FullMarks",
                COALESCE("PassMarks", 40)::text AS "PassMarks"
           FROM subjects
          WHERE "SchoolId" = $1 AND "IsActive" = true
          ORDER BY "Code" ASC`,
        [schoolId],
      );
    }

    const studentParams: unknown[] = [schoolId, classId];
    let studentSectionFilter = '';
    if (sectionId) {
      studentParams.push(sectionId);
      studentSectionFilter = `AND st."SectionId" = $${studentParams.length}`;
    }

    const students = await query<{
      Id: string;
      AdmissionNo: string;
      RollNo: string;
      FirstName: string;
      LastName: string;
      SectionId: string;
      SectionName: string;
      PhotoUrl: string | null;
    }>(
      `SELECT st."Id", st."AdmissionNo", st."RollNo", st."FirstName", st."LastName",
              st."SectionId", sec."Name" AS "SectionName",
              COALESCE(st."PhotoUrl", u."PhotoUrl") AS "PhotoUrl"
         FROM students st
         JOIN sections sec ON sec."Id" = st."SectionId"
         LEFT JOIN app_users u ON u."Id" = st."UserId"
        WHERE st."SchoolId" = $1 AND st."ClassRoomId" = $2 AND st."Status" = 'Active' ${studentSectionFilter}
        ORDER BY st."RollNo" ASC, st."FirstName" ASC`,
      studentParams,
    );

    const markRows = await query<{
      StudentId: string;
      SubjectId: string;
      MarksObtained: string;
      IsAbsent: boolean;
      Remarks: string | null;
      IsPublished: boolean;
    }>(
      `SELECT m."StudentId", es."SubjectId", m."MarksObtained"::text,
              m."IsAbsent", m."Remarks", COALESCE(m."IsPublished", false) AS "IsPublished"
         FROM exam_marks m
         JOIN exam_subjects es ON es."Id" = m."ExamSubjectId"
        WHERE m."SchoolId" = $1 AND es."ExaminationId" = $2 AND es."ClassRoomId" = $3`,
      [schoolId, examinationId, classId],
    );

    const marks: Record<
      string,
      Record<string, { marksObtained: number; isAbsent: boolean; remarks: string; isPublished: boolean }>
    > = {};
    let publishedCount = 0;
    for (const m of markRows) {
      if (!marks[m.StudentId]) marks[m.StudentId] = {};
      marks[m.StudentId][m.SubjectId] = {
        marksObtained: Number(m.MarksObtained),
        isAbsent: Boolean(m.IsAbsent),
        remarks: m.Remarks ?? '',
        isPublished: Boolean(m.IsPublished),
      };
      if (m.IsPublished) publishedCount += 1;
    }

    res.json({
      examinationId: exam.Id,
      examinationName: exam.Name,
      examType: exam.ExamType,
      examStatus: exam.Status,
      classId: cls.Id,
      className: cls.Name,
      classTeacherEmployeeId: cls.ClassTeacherEmployeeId ?? null,
      classTeacherName: cls.ClassTeacherName ?? null,
      isClassTeacher,
      canEdit: actor.role === 'admin' || isClassTeacher || !cls.ClassTeacherEmployeeId,
      isClassPublished: exam.Status === 'Published' || (markRows.length > 0 && publishedCount === markRows.length),
      publishedMarkCount: publishedCount,
      totalMarkCount: markRows.length,
      subjects: subjects.map((s) => ({
        id: s.Id,
        code: s.Code,
        name: s.Name,
        type: s.Type,
        fullMarks: Number(s.FullMarks),
        passMarks: Number(s.PassMarks),
      })),
      students: students.map((st) => ({
        id: st.Id,
        admissionNo: st.AdmissionNo,
        rollNo: st.RollNo,
        fullName: `${st.FirstName} ${st.LastName}`,
        sectionId: st.SectionId,
        sectionName: st.SectionName,
        photoUrl: st.PhotoUrl ?? null,
      })),
      marks,
    });
  }),
);

examinationsRouter.put(
  '/examinations/:examinationId/marks-sheet',
  requireAuth,
  requireRoles('admin', 'teacher'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const examinationId = assertUuid(req.params.examinationId, 'examinationId');
    const body = req.body ?? {};
    const classId = assertUuid(String(body.classId ?? ''), 'classId');
    const entries = Array.isArray(body.entries) ? body.entries : [];
    const publishFlag = body.publish === undefined ? undefined : Boolean(body.publish);

    const exam = await queryOne<{ Id: string; StartDate: Date | string }>(
      'SELECT "Id", "StartDate" FROM examinations WHERE "Id" = $1 AND "SchoolId" = $2',
      [examinationId, schoolId],
    );
    if (!exam) {
      throw new HttpError(404, 'Examination not found.', 'NOT_FOUND');
    }

    const cls = await queryOne<{ Id: string; ClassTeacherEmployeeId: string | null; Name: string }>(
      'SELECT "Id", "ClassTeacherEmployeeId", "Name" FROM class_rooms WHERE "Id" = $1 AND "SchoolId" = $2',
      [classId, schoolId],
    );
    if (!cls) {
      throw new HttpError(404, 'Class not found.', 'NOT_FOUND');
    }

    if (actor.role === 'teacher') {
      const myEmpId = await resolveTeacherEmployeeId(schoolId, actor.userId);
      if (cls.ClassTeacherEmployeeId && cls.ClassTeacherEmployeeId !== myEmpId) {
        throw new HttpError(
          403,
          `Only the assigned Class Teacher for ${cls.Name} or School Admin can enter/publish marks for this class.`,
          'NOT_CLASS_TEACHER',
        );
      }
    }

    const now = new Date();
    const savedCount = await withTransaction(async (client) => {
      const examSubjectCache = new Map<string, { id: string; maxMarks: number }>();
      let count = 0;

      for (const rawEntry of entries) {
        const entry = (rawEntry ?? {}) as Record<string, unknown>;
        const studentId = assertUuid(String(entry.studentId ?? ''), 'studentId');
        const subjectId = assertUuid(String(entry.subjectId ?? ''), 'subjectId');
        const isAbsent = Boolean(entry.isAbsent);
        const rawMarks = entry.marksObtained;
        if (!isAbsent && (rawMarks === '' || rawMarks === null || rawMarks === undefined)) {
          continue;
        }
        const marksObtained = isAbsent ? 0 : Number(rawMarks);
        if (Number.isNaN(marksObtained) || marksObtained < 0) {
          throw new HttpError(400, 'Marks must be a non-negative number.', 'INVALID_MARKS');
        }
        const remarks = entry.remarks ? String(entry.remarks).trim() : null;

        let esMeta = examSubjectCache.get(subjectId);
        if (!esMeta) {
          const existingEs = await queryOne<{ Id: string; MaxMarks: string }>(
            `SELECT "Id", "MaxMarks"::text FROM exam_subjects
              WHERE "SchoolId" = $1 AND "ExaminationId" = $2 AND "ClassRoomId" = $3 AND "SubjectId" = $4
              LIMIT 1`,
            [schoolId, examinationId, classId, subjectId],
            client,
          );
          if (existingEs) {
            esMeta = { id: existingEs.Id, maxMarks: Number(existingEs.MaxMarks) };
          } else {
            const subInfo = await queryOne<{ FullMarks: string; PassMarks: string }>(
              `SELECT COALESCE(cs."FullMarks", s."FullMarks", 100)::text AS "FullMarks",
                      COALESCE(cs."PassMarks", s."PassMarks", 40)::text AS "PassMarks"
                 FROM subjects s
                 LEFT JOIN class_subjects cs
                   ON cs."SubjectId" = s."Id" AND cs."ClassRoomId" = $2 AND cs."SchoolId" = $1
                WHERE s."Id" = $3 AND s."SchoolId" = $1`,
              [schoolId, classId, subjectId],
              client,
            );
            const maxMarks = Number(subInfo?.FullMarks ?? 100);
            const passMarks = Number(subInfo?.PassMarks ?? 40);
            const newEsId = crypto.randomUUID();
            await query(
              `INSERT INTO exam_subjects (
                "Id", "SchoolId", "ExaminationId", "ClassRoomId", "SubjectId",
                "ExamDate", "MaxMarks", "PassMarks", "CreatedAtUtc"
              ) VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9)`,
              [
                newEsId,
                schoolId,
                examinationId,
                classId,
                subjectId,
                toDateStr(exam.StartDate),
                maxMarks,
                passMarks,
                now,
              ],
              client,
            );
            esMeta = { id: newEsId, maxMarks };
          }
          examSubjectCache.set(subjectId, esMeta);
        }

        if (marksObtained > esMeta.maxMarks) {
          throw new HttpError(
            400,
            `Marks (${marksObtained}) cannot exceed full marks (${esMeta.maxMarks}).`,
            'INVALID_MARKS',
          );
        }

        if (publishFlag === undefined) {
          await query(
            `INSERT INTO exam_marks (
              "Id", "SchoolId", "ExamSubjectId", "StudentId", "MarksObtained",
              "IsAbsent", "Remarks", "IsPublished", "EnteredByUserId", "CreatedAtUtc"
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,false,$8,$9)
            ON CONFLICT ("ExamSubjectId", "StudentId") DO UPDATE
               SET "MarksObtained" = EXCLUDED."MarksObtained",
                   "IsAbsent" = EXCLUDED."IsAbsent",
                   "Remarks" = EXCLUDED."Remarks",
                   "EnteredByUserId" = EXCLUDED."EnteredByUserId",
                   "UpdatedAtUtc" = $9`,
            [
              crypto.randomUUID(),
              schoolId,
              esMeta.id,
              studentId,
              marksObtained,
              isAbsent,
              remarks,
              actor.userId,
              now,
            ],
            client,
          );
        } else {
          await query(
            `INSERT INTO exam_marks (
              "Id", "SchoolId", "ExamSubjectId", "StudentId", "MarksObtained",
              "IsAbsent", "Remarks", "IsPublished", "EnteredByUserId", "CreatedAtUtc"
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
            ON CONFLICT ("ExamSubjectId", "StudentId") DO UPDATE
               SET "MarksObtained" = EXCLUDED."MarksObtained",
                   "IsAbsent" = EXCLUDED."IsAbsent",
                   "Remarks" = EXCLUDED."Remarks",
                   "IsPublished" = EXCLUDED."IsPublished",
                   "EnteredByUserId" = EXCLUDED."EnteredByUserId",
                   "UpdatedAtUtc" = $10`,
            [
              crypto.randomUUID(),
              schoolId,
              esMeta.id,
              studentId,
              marksObtained,
              isAbsent,
              remarks,
              publishFlag,
              actor.userId,
              now,
            ],
            client,
          );
        }
        count += 1;
      }

      if (publishFlag === true) {
        await query(
          `UPDATE exam_marks SET "IsPublished" = true, "UpdatedAtUtc" = $1
            WHERE "SchoolId" = $2 AND "ExamSubjectId" IN (
              SELECT "Id" FROM exam_subjects WHERE "SchoolId" = $2 AND "ExaminationId" = $3 AND "ClassRoomId" = $4
            )`,
          [now, schoolId, examinationId, classId],
          client,
        );
      }

      return count;
    });

    res.json({ savedCount, published: publishFlag ?? false });
  }),
);

examinationsRouter.post(
  '/examinations/:examinationId/publish',
  requireAuth,
  requireRoles('admin', 'teacher'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const examinationId = assertUuid(req.params.examinationId, 'examinationId');
    const rawClassId = String(req.body?.classId ?? '').trim();
    const published = req.body?.published !== false;
    const now = new Date();

    const exam = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM examinations WHERE "Id" = $1 AND "SchoolId" = $2',
      [examinationId, schoolId],
    );
    if (!exam) {
      throw new HttpError(404, 'Examination not found.', 'NOT_FOUND');
    }

    if (rawClassId) {
      const classId = assertUuid(rawClassId, 'classId');
      const cls = await queryOne<{ Id: string; ClassTeacherEmployeeId: string | null; Name: string }>(
        'SELECT "Id", "ClassTeacherEmployeeId", "Name" FROM class_rooms WHERE "Id" = $1 AND "SchoolId" = $2',
        [classId, schoolId],
      );
      if (!cls) {
        throw new HttpError(404, 'Class not found.', 'NOT_FOUND');
      }
      if (actor.role === 'teacher') {
        const myEmpId = await resolveTeacherEmployeeId(schoolId, actor.userId);
        if (cls.ClassTeacherEmployeeId && cls.ClassTeacherEmployeeId !== myEmpId) {
          throw new HttpError(
            403,
            `Only the assigned Class Teacher for ${cls.Name} or School Admin can publish this class result.`,
            'NOT_CLASS_TEACHER',
          );
        }
      }
      await query(
        `UPDATE exam_marks SET "IsPublished" = $1, "UpdatedAtUtc" = $2
          WHERE "SchoolId" = $3 AND "ExamSubjectId" IN (
            SELECT "Id" FROM exam_subjects WHERE "SchoolId" = $3 AND "ExaminationId" = $4 AND "ClassRoomId" = $5
          )`,
        [published, now, schoolId, examinationId, classId],
        undefined,
      );
      res.json({ examinationId, classId, published });
      return;
    }

    if (actor.role !== 'admin') {
      throw new HttpError(
        403,
        'Teachers can only publish results for their assigned class.',
        'FORBIDDEN',
      );
    }

    await withTransaction(async (client) => {
      await query(
        `UPDATE examinations SET "Status" = $1, "UpdatedAtUtc" = $2
          WHERE "Id" = $3 AND "SchoolId" = $4`,
        [published ? 'Published' : 'Scheduled', now, examinationId, schoolId],
        client,
      );
      await query(
        `UPDATE exam_marks SET "IsPublished" = $1, "UpdatedAtUtc" = $2
          WHERE "SchoolId" = $3 AND "ExamSubjectId" IN (
            SELECT "Id" FROM exam_subjects WHERE "SchoolId" = $3 AND "ExaminationId" = $4
          )`,
        [published, now, schoolId, examinationId],
        client,
      );
    });
    res.json({ examinationId, published });
  }),
);

examinationsRouter.get(
  '/results',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const examinationId = String(req.query.examinationId ?? '').trim();
    const classId = String(req.query.classId ?? '').trim();
    let studentId = String(req.query.studentId ?? '').trim();
    const onlyPublished = actor.role === 'student' || actor.role === 'parent';

    const conditions: string[] = [`m."SchoolId" = $1`];
    const params: unknown[] = [schoolId];

    if (actor.role === 'student') {
      const scope = await resolveStudentClassScope(schoolId, actor.userId);
      if (!scope) {
        res.json([]);
        return;
      }
      studentId = scope.studentId;
    } else if (actor.role === 'parent') {
      const childIds = await resolveParentChildIds(schoolId, actor.userId);
      if (childIds.length === 0) {
        res.json([]);
        return;
      }
      if (studentId) {
        if (!childIds.includes(studentId)) {
          res.json([]);
          return;
        }
      } else {
        params.push(childIds);
        conditions.push(`m."StudentId" = ANY($${params.length}::uuid[])`);
      }
    } else if (actor.role === 'teacher') {
      const myEmpId = await resolveTeacherEmployeeId(schoolId, actor.userId);
      if (myEmpId) {
        const classRows = await query<{ ClassRoomId: string }>(
          `SELECT DISTINCT "Id" AS "ClassRoomId" FROM class_rooms WHERE "SchoolId" = $1 AND "ClassTeacherEmployeeId" = $2
           UNION
           SELECT DISTINCT "ClassRoomId" FROM timetable_slots WHERE "SchoolId" = $1 AND "TeacherEmployeeId" = $2`,
          [schoolId, myEmpId],
        );
        const teacherClassIds = classRows.map((r) => r.ClassRoomId);
        if (teacherClassIds.length > 0) {
          params.push(teacherClassIds);
          conditions.push(`es."ClassRoomId" = ANY($${params.length}::uuid[])`);
        }
      }
    }

    if (examinationId) {
      assertUuid(examinationId, 'examinationId');
      params.push(examinationId);
      conditions.push(`es."ExaminationId" = $${params.length}`);
    }
    if (classId && actor.role !== 'student' && actor.role !== 'parent') {
      assertUuid(classId, 'classId');
      params.push(classId);
      conditions.push(`es."ClassRoomId" = $${params.length}`);
    }
    if (studentId) {
      assertUuid(studentId, 'studentId');
      params.push(studentId);
      conditions.push(`m."StudentId" = $${params.length}`);
    }
    if (onlyPublished) {
      conditions.push(`(COALESCE(m."IsPublished", false) = true OR e."Status" = 'Published')`);
    }

    const rows = await query<{
      ExaminationId: string;
      ExaminationName: string;
      ExamType: string;
      ExamStartDate: Date | string;
      ExamStatus: string;
      StudentId: string;
      FirstName: string;
      LastName: string;
      AdmissionNo: string;
      RollNo: string;
      PhotoUrl: string | null;
      ClassId: string;
      ClassName: string;
      SectionName: string;
      SubjectId: string;
      SubjectCode: string;
      SubjectName: string;
      MarksObtained: string;
      MaxMarks: string;
      PassMarks: string;
      IsAbsent: boolean;
      Remarks: string | null;
      IsPublished: boolean;
    }>(
      `SELECT es."ExaminationId", e."Name" AS "ExaminationName", e."ExamType",
              e."StartDate" AS "ExamStartDate", e."Status" AS "ExamStatus",
              m."StudentId", st."FirstName", st."LastName", st."AdmissionNo", st."RollNo",
              COALESCE(st."PhotoUrl", u."PhotoUrl") AS "PhotoUrl",
              c."Id" AS "ClassId", c."Name" AS "ClassName", sec."Name" AS "SectionName",
              sub."Id" AS "SubjectId", sub."Code" AS "SubjectCode", sub."Name" AS "SubjectName",
              m."MarksObtained"::text, es."MaxMarks"::text, es."PassMarks"::text,
              m."IsAbsent", m."Remarks", COALESCE(m."IsPublished", false) AS "IsPublished"
         FROM exam_marks m
         JOIN exam_subjects es ON es."Id" = m."ExamSubjectId"
         JOIN examinations e ON e."Id" = es."ExaminationId"
         JOIN subjects sub ON sub."Id" = es."SubjectId"
         JOIN students st ON st."Id" = m."StudentId"
         JOIN class_rooms c ON c."Id" = st."ClassRoomId"
         JOIN sections sec ON sec."Id" = st."SectionId"
         LEFT JOIN app_users u ON u."Id" = st."UserId"
        WHERE ${conditions.join(' AND ')}
        ORDER BY e."StartDate" DESC, c."NumericGrade" ASC, st."RollNo" ASC, sub."Code" ASC`,
      params,
    );

    const grouped = new Map<string, typeof rows>();
    for (const r of rows) {
      const key = `${r.ExaminationId}:${r.StudentId}`;
      const arr = grouped.get(key) ?? [];
      arr.push(r);
      grouped.set(key, arr);
    }

    const results = Array.from(grouped.entries()).map(([key, items]) => {
      const first = items[0];
      const totalMarks = items.reduce((acc, x) => acc + (x.IsAbsent ? 0 : Number(x.MarksObtained)), 0);
      const maxTotalMarks = items.reduce((acc, x) => acc + Number(x.MaxMarks), 0);
      const percentage =
        maxTotalMarks > 0 ? Math.round((totalMarks * 10000) / maxTotalMarks) / 100 : 0;
      const passed = items.every(
        (x) => !x.IsAbsent && Number(x.MarksObtained) >= Number(x.PassMarks),
      );
      const { grade, gpa } = computeGradeAndGpa(percentage);
      const isPublished =
        first.ExamStatus === 'Published' || items.every((x) => Boolean(x.IsPublished));

      return {
        id: key,
        examinationId: first.ExaminationId,
        examinationName: first.ExaminationName,
        examType: first.ExamType,
        examDate: toDateStr(first.ExamStartDate),
        studentId: first.StudentId,
        studentName: `${first.FirstName} ${first.LastName}`,
        studentPhotoUrl: first.PhotoUrl ?? null,
        admissionNo: first.AdmissionNo,
        rollNo: first.RollNo,
        classId: first.ClassId,
        className: first.ClassName,
        sectionName: first.SectionName,
        totalMarks,
        maxTotalMarks,
        percentage,
        grade: passed ? grade : 'F',
        gpa: passed ? gpa : 0,
        passStatus: passed ? 'Pass' : 'Fail',
        isPublished,
        subjects: items.map((s) => {
          const obtained = s.IsAbsent ? 0 : Number(s.MarksObtained);
          const max = Number(s.MaxMarks);
          const pass = Number(s.PassMarks);
          const subPct = max > 0 ? (obtained * 100) / max : 0;
          const subGrade = s.IsAbsent ? 'AB' : obtained < pass ? 'F' : computeGradeAndGpa(subPct).grade;
          return {
            subjectId: s.SubjectId,
            subjectCode: s.SubjectCode,
            subjectName: s.SubjectName,
            marksObtained: obtained,
            maxMarks: max,
            passMarks: pass,
            isAbsent: s.IsAbsent,
            grade: subGrade,
            status: s.IsAbsent ? 'Absent' : obtained >= pass ? 'Pass' : 'Fail',
            remarks: s.Remarks ?? undefined,
          };
        }),
      };
    });

    res.json(results);
  }),
);

examinationsRouter.post(
  '/marks/batch',
  requireAuth,
  requireRoles('admin', 'teacher'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const examSubjectId = assertUuid(String(req.body?.examSubjectId ?? ''), 'examSubjectId');
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    const now = new Date();

    await withTransaction(async (client) => {
      for (const entry of entries) {
        const studentId = assertUuid(String(entry.studentId ?? ''), 'studentId');
        const marksObtained = Number(entry.marksObtained) || 0;
        const isAbsent = Boolean(entry.isAbsent);
        const remarks = entry.remarks ? String(entry.remarks) : null;

        await query(
          `INSERT INTO exam_marks (
            "Id", "SchoolId", "ExamSubjectId", "StudentId", "MarksObtained",
            "IsAbsent", "Remarks", "EnteredByUserId", "CreatedAtUtc"
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
          ON CONFLICT ("ExamSubjectId", "StudentId") DO UPDATE
             SET "MarksObtained" = EXCLUDED."MarksObtained",
                 "IsAbsent" = EXCLUDED."IsAbsent",
                 "Remarks" = EXCLUDED."Remarks",
                 "EnteredByUserId" = EXCLUDED."EnteredByUserId",
                 "UpdatedAtUtc" = $9`,
          [
            crypto.randomUUID(),
            schoolId,
            examSubjectId,
            studentId,
            marksObtained,
            isAbsent,
            remarks,
            actor.userId,
            now,
          ],
          client,
        );
      }
    });

    res.status(204).send();
  }),
);
