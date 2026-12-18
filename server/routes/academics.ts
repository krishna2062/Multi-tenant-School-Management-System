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
      SectionCount: string;
      StudentCount: string;
    }>(
      `SELECT c."Id", c."Name", c."NumericGrade",
              (SELECT COUNT(*) FROM sections s WHERE s."ClassRoomId" = c."Id")::text AS "SectionCount",
              (SELECT COUNT(*) FROM students st WHERE st."ClassRoomId" = c."Id" AND st."Status" = 'Active')::text AS "StudentCount"
         FROM class_rooms c
        WHERE c."SchoolId" = $1
        ORDER BY c."NumericGrade" ASC, c."Name" ASC`,
      [schoolId],
    );
    res.json(
      rows.map((c) => ({
        id: c.Id,
        name: c.Name,
        numericGrade: Number(c.NumericGrade),
        sectionCount: Number(c.SectionCount),
        studentCount: Number(c.StudentCount),
      })),
    );
  }),
);

academicsRouter.post(
  '/classes',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const name = String(req.body?.name ?? '').trim();
    const numericGrade = Number(req.body?.numericGrade) || 1;
    const classId = crypto.randomUUID();
    const sectionId = crypto.randomUUID();
    const now = new Date();

    await withTransaction(async (client) => {
      await query(
        `INSERT INTO class_rooms ("Id", "SchoolId", "Name", "NumericGrade", "CreatedAtUtc")
         VALUES ($1,$2,$3,$4,$5)`,
        [classId, schoolId, name, numericGrade, now],
        client,
      );
      await query(
        `INSERT INTO sections ("Id", "SchoolId", "ClassRoomId", "Name", "Capacity", "CreatedAtUtc")
         VALUES ($1,$2,$3,'A',40,$4)`,
        [sectionId, schoolId, classId, now],
        client,
      );
    });

    res.json({ id: classId, name, numericGrade, sectionCount: 1, studentCount: 0 });
  }),
);

academicsRouter.put(
  '/classes/:classId',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const classId = assertUuid(req.params.classId, 'classId');
    const name = String(req.body?.name ?? '').trim();
    const numericGrade = Number(req.body?.numericGrade) || 1;

    const updated = await queryOne<{ Id: string }>(
      `UPDATE class_rooms
          SET "Name" = $1, "NumericGrade" = $2, "UpdatedAtUtc" = $3
        WHERE "Id" = $4 AND "SchoolId" = $5
        RETURNING "Id"`,
      [name, numericGrade, new Date(), classId, schoolId],
    );
    if (!updated) {
      throw new HttpError(404, 'Class not found.', 'NOT_FOUND');
    }

    const counts = await queryOne<{ secCount: string; stuCount: string }>(
      `SELECT
        (SELECT COUNT(*) FROM sections WHERE "ClassRoomId" = $1)::text AS "secCount",
        (SELECT COUNT(*) FROM students WHERE "ClassRoomId" = $1 AND "Status" = 'Active')::text AS "stuCount"`,
      [classId],
    );

    res.json({
      id: classId,
      name,
      numericGrade,
      sectionCount: Number(counts?.secCount ?? 0),
      studentCount: Number(counts?.stuCount ?? 0),
    });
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
    const rows = await query<{
      Id: string;
      Code: string;
      Name: string;
      Type: string;
      IsActive: boolean;
    }>(
      'SELECT "Id", "Code", "Name", "Type", "IsActive" FROM subjects WHERE "SchoolId" = $1 ORDER BY "Code" ASC',
      [schoolId],
    );
    res.json(
      rows.map((s) => ({
        id: s.Id,
        code: s.Code,
        name: s.Name,
        type: s.Type,
        isActive: s.IsActive,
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
    const type = String(req.body?.type ?? 'Core').trim();
    const id = crypto.randomUUID();

    const dup = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM subjects WHERE "SchoolId" = $1 AND "Code" = $2 LIMIT 1',
      [schoolId, code],
    );
    if (dup) {
      throw new HttpError(409, `Subject code '${code}' already exists.`, 'DUPLICATE_SUBJECT');
    }

    await query(
      `INSERT INTO subjects ("Id", "SchoolId", "Code", "Name", "Type", "IsActive", "CreatedAtUtc")
       VALUES ($1,$2,$3,$4,$5,true,$6)`,
      [id, schoolId, code, name, type, new Date()],
    );

    res.json({ id, code, name, type, isActive: true });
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
    const type = String(req.body?.type ?? 'Core').trim();

    const dup = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM subjects WHERE "SchoolId" = $1 AND "Id" <> $2 AND "Code" = $3 LIMIT 1',
      [schoolId, subjectId, code],
    );
    if (dup) {
      throw new HttpError(409, `Subject code '${code}' already exists.`, 'DUPLICATE_SUBJECT');
    }

    const updated = await queryOne<{ IsActive: boolean }>(
      `UPDATE subjects
          SET "Code" = $1, "Name" = $2, "Type" = $3, "UpdatedAtUtc" = $4
        WHERE "Id" = $5 AND "SchoolId" = $6
        RETURNING "IsActive"`,
      [code, name, type, new Date(), subjectId, schoolId],
    );
    if (!updated) {
      throw new HttpError(404, 'Subject not found.', 'NOT_FOUND');
    }

    res.json({ id: subjectId, code, name, type, isActive: updated.IsActive });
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

    if (actor.role === 'student') {
      const scope = await resolveStudentClassScope(schoolId, actor.userId);
      if (!scope) {
        res.json([]);
        return;
      }
      classId = scope.classRoomId;
      sectionId = scope.sectionId;
      studentId = '';
    } else if (actor.role === 'parent') {
      const childIds = await resolveParentChildIds(schoolId, actor.userId);
      if (childIds.length === 0) {
        res.json([]);
        return;
      }
      const targetStudentId = studentId && childIds.includes(studentId) ? studentId : childIds[0];
      studentId = targetStudentId;
    }

    const conditions: string[] = [`t."SchoolId" = $1`];
    const params: unknown[] = [schoolId];

    if (studentId) {
      assertUuid(studentId, 'studentId');
      const st = await queryOne<{ ClassRoomId: string; SectionId: string }>(
        'SELECT "ClassRoomId", "SectionId" FROM students WHERE "Id" = $1 AND "SchoolId" = $2',
        [studentId, schoolId],
      );
      if (st) {
        params.push(st.ClassRoomId, st.SectionId);
        conditions.push(
          `t."ClassRoomId" = $${params.length - 1} AND t."SectionId" = $${params.length}`,
        );
      }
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
    }

    const rows = await query<{
      Id: string;
      DayOfWeek: number;
      StartTime: string;
      EndTime: string;
      ClassName: string;
      SectionName: string;
      SubjectName: string;
      TeacherName: string;
      RoomNo: string;
    }>(
      `SELECT t."Id", t."DayOfWeek", t."StartTime", t."EndTime",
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
      rows.map((t) => ({
        id: t.Id,
        dayOfWeek: Number(t.DayOfWeek),
        dayLabel: getDayLabel(Number(t.DayOfWeek)),
        startTime: t.StartTime,
        endTime: t.EndTime,
        className: t.ClassName,
        sectionName: t.SectionName,
        subjectName: t.SubjectName,
        teacherName: t.TeacherName,
        roomNo: t.RoomNo,
      })),
    );
  }),
);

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

examinationsRouter.post(
  '/examinations/:examinationId/publish',
  requireAuth,
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const examinationId = assertUuid(req.params.examinationId, 'examinationId');
    const updated = await query<{ Id: string }>(
      `UPDATE examinations SET "Status" = 'Published', "UpdatedAtUtc" = $1
        WHERE "Id" = $2 AND "SchoolId" = $3 RETURNING "Id"`,
      [new Date(), examinationId, schoolId],
    );
    if (updated.length === 0) {
      throw new HttpError(404, 'Examination not found.', 'NOT_FOUND');
    }
    res.status(204).send();
  }),
);

examinationsRouter.get(
  '/results',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const examinationId = String(req.query.examinationId ?? '').trim();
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
    }

    if (examinationId) {
      assertUuid(examinationId, 'examinationId');
      params.push(examinationId);
      conditions.push(`es."ExaminationId" = $${params.length}`);
    }
    if (studentId) {
      assertUuid(studentId, 'studentId');
      params.push(studentId);
      conditions.push(`m."StudentId" = $${params.length}`);
    }
    if (onlyPublished) {
      conditions.push(`e."Status" = 'Published'`);
    }

    const rows = await query<{
      ExaminationId: string;
      ExaminationName: string;
      ExamStatus: string;
      StudentId: string;
      FirstName: string;
      LastName: string;
      AdmissionNo: string;
      ClassName: string;
      MarksObtained: string;
      MaxMarks: string;
      PassMarks: string;
      IsAbsent: boolean;
    }>(
      `SELECT es."ExaminationId", e."Name" AS "ExaminationName", e."Status" AS "ExamStatus",
              m."StudentId", st."FirstName", st."LastName", st."AdmissionNo", c."Name" AS "ClassName",
              m."MarksObtained"::text, es."MaxMarks"::text, es."PassMarks"::text, m."IsAbsent"
         FROM exam_marks m
         JOIN exam_subjects es ON es."Id" = m."ExamSubjectId"
         JOIN examinations e ON e."Id" = es."ExaminationId"
         JOIN students st ON st."Id" = m."StudentId"
         JOIN class_rooms c ON c."Id" = st."ClassRoomId"
        WHERE ${conditions.join(' AND ')}`,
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
      const totalMarks = items.reduce((acc, x) => acc + Number(x.MarksObtained), 0);
      const maxTotalMarks = items.reduce((acc, x) => acc + Number(x.MaxMarks), 0);
      const percentage =
        maxTotalMarks > 0 ? Math.round((totalMarks * 10000) / maxTotalMarks) / 100 : 0;
      const passed = items.every(
        (x) => !x.IsAbsent && Number(x.MarksObtained) >= Number(x.PassMarks),
      );
      const grade =
        percentage >= 90
          ? 'A+'
          : percentage >= 80
            ? 'A'
            : percentage >= 70
              ? 'B+'
              : percentage >= 60
                ? 'B'
                : percentage >= 50
                  ? 'C+'
                  : percentage >= 40
                    ? 'C'
                    : 'F';

      return {
        id: key,
        examinationName: first.ExaminationName,
        studentName: `${first.FirstName} ${first.LastName}`,
        admissionNo: first.AdmissionNo,
        className: first.ClassName,
        totalMarks,
        maxTotalMarks,
        percentage,
        grade,
        passStatus: passed ? 'Pass' : 'Fail',
        isPublished: first.ExamStatus === 'Published',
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
