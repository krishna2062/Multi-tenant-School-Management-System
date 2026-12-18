import crypto from 'node:crypto';
import { Router } from 'express';
import { query, queryOne, withTransaction } from '../db.ts';
import {
  assertUuid,
  asyncHandler,
  type AuthenticatedRequest,
  hashPassword,
  HttpError,
  requireAuth,
  requireRoles,
  requireSchoolId,
} from '../security.ts';

function toDateStr(val: Date | string): string {
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

export const studentsRouter = Router();
studentsRouter.use(requireAuth);

studentsRouter.get(
  '/',
  requireRoles('admin', 'teacher', 'hr', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 10));
    const search = String(req.query.search ?? '').trim();
    const className = String(req.query.className ?? '').trim();
    const status = String(req.query.status ?? '').trim();

    const conditions: string[] = [`s."SchoolId" = $1`];
    const params: unknown[] = [schoolId];

    if (search) {
      params.push(`%${search}%`);
      const p = `$${params.length}`;
      conditions.push(
        `(s."AdmissionNo" ILIKE ${p} OR s."FirstName" ILIKE ${p} OR s."LastName" ILIKE ${p})`,
      );
    }
    if (className) {
      params.push(className);
      conditions.push(`c."Name" = $${params.length}`);
    }
    if (status && ['Active', 'Transferred', 'Graduated', 'Archived'].includes(status)) {
      params.push(status);
      conditions.push(`s."Status" = $${params.length}`);
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const countRow = await queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS count
         FROM students s
         JOIN class_rooms c ON c."Id" = s."ClassRoomId"
         ${whereClause}`,
      params,
    );
    const totalCount = Number(countRow?.count ?? 0);

    const rows = await query<{
      Id: string;
      AdmissionNo: string;
      FirstName: string;
      LastName: string;
      Gender: string;
      DateOfBirth: Date | string;
      ClassName: string;
      SectionName: string;
      RollNo: string;
      GuardianName: string;
      GuardianPhone: string;
      Status: string;
    }>(
      `SELECT s."Id", s."AdmissionNo", s."FirstName", s."LastName", s."Gender",
              s."DateOfBirth", c."Name" AS "ClassName", sec."Name" AS "SectionName",
              s."RollNo", s."GuardianName", s."GuardianPhone", s."Status"
         FROM students s
         JOIN class_rooms c ON c."Id" = s."ClassRoomId"
         JOIN sections sec ON sec."Id" = s."SectionId"
         ${whereClause}
         ORDER BY s."CreatedAtUtc" DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, (page - 1) * pageSize],
    );

    res.json({
      items: rows.map((s) => ({
        id: s.Id,
        admissionNo: s.AdmissionNo,
        firstName: s.FirstName,
        lastName: s.LastName,
        gender: s.Gender,
        dateOfBirth: toDateStr(s.DateOfBirth),
        className: s.ClassName,
        sectionName: s.SectionName,
        rollNo: s.RollNo,
        guardianName: s.GuardianName,
        guardianPhone: s.GuardianPhone,
        status: s.Status,
      })),
      totalCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    });
  }),
);

studentsRouter.post(
  '/',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const body = req.body ?? {};
    const admissionNo = String(body.admissionNo ?? '').trim();
    const firstName = String(body.firstName ?? '').trim();
    const lastName = String(body.lastName ?? '').trim();
    const gender = String(body.gender ?? 'Male').trim();
    const dateOfBirth = String(body.dateOfBirth ?? '').trim();
    const className = String(body.className ?? '').trim();
    const sectionName = String(body.sectionName ?? '').trim();
    const rollNo = String(body.rollNo ?? '').trim();
    const guardianName = String(body.guardianName ?? '').trim();
    const guardianPhone = String(body.guardianPhone ?? '').trim();
    const guardianEmail = body.guardianEmail ? String(body.guardianEmail).trim() : null;

    const dup = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM students WHERE "SchoolId" = $1 AND "AdmissionNo" = $2 LIMIT 1',
      [schoolId, admissionNo],
    );
    if (dup) {
      throw new HttpError(
        409,
        `Admission number '${admissionNo}' already exists in this school.`,
        'DUPLICATE_ADMISSION_NO',
      );
    }

    const now = new Date();
    const studentId = crypto.randomUUID();
    const actor = req.currentUser!;

    const result = await withTransaction(async (client) => {
      let cls = await queryOne<{ Id: string; Name: string }>(
        'SELECT "Id", "Name" FROM class_rooms WHERE "SchoolId" = $1 AND LOWER("Name") = LOWER($2) LIMIT 1',
        [schoolId, className],
        client,
      );
      if (!cls) {
        cls = { Id: crypto.randomUUID(), Name: className };
        await query(
          `INSERT INTO class_rooms ("Id", "SchoolId", "Name", "NumericGrade", "CreatedAtUtc")
           VALUES ($1, $2, $3, 1, $4)`,
          [cls.Id, schoolId, cls.Name, now],
          client,
        );
      }

      let sec = await queryOne<{ Id: string; Name: string }>(
        'SELECT "Id", "Name" FROM sections WHERE "ClassRoomId" = $1 AND LOWER("Name") = LOWER($2) LIMIT 1',
        [cls.Id, sectionName],
        client,
      );
      if (!sec) {
        sec = { Id: crypto.randomUUID(), Name: sectionName };
        await query(
          `INSERT INTO sections ("Id", "SchoolId", "ClassRoomId", "Name", "Capacity", "CreatedAtUtc")
           VALUES ($1, $2, $3, $4, 40, $5)`,
          [sec.Id, schoolId, cls.Id, sec.Name, now],
          client,
        );
      }

      let studentUserId: string | null = null;
      const stLogin = body.studentPortalLogin;
      if (stLogin?.username && String(stLogin.username).trim()) {
        const sUsername = String(stLogin.username).trim();
        const norm = sUsername.toUpperCase();
        const existingUser = await queryOne<{ Id: string }>(
          'SELECT "Id" FROM app_users WHERE "NormalizedUsername" = $1 LIMIT 1',
          [norm],
          client,
        );
        if (existingUser) {
          throw new HttpError(
            409,
            `Student username '${sUsername}' is already taken.`,
            'DUPLICATE_USERNAME',
          );
        }
        studentUserId = crypto.randomUUID();
        const sHash = await hashPassword(String(stLogin.password ?? ''));
        await query(
          `INSERT INTO app_users (
            "Id", "SchoolId", "Username", "NormalizedUsername", "Email", "FullName",
            "PasswordHash", "Role", "IsActive", "MustChangePassword", "CreatedByUserId", "CreatedAtUtc"
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,'Student',true,true,$8,$9)`,
          [
            studentUserId,
            schoolId,
            sUsername,
            norm,
            String(stLogin.email ?? `${sUsername}@student.local`).trim(),
            `${firstName} ${lastName}`,
            sHash,
            actor.userId,
            now,
          ],
          client,
        );
      }

      await query(
        `INSERT INTO students (
          "Id", "SchoolId", "UserId", "ClassRoomId", "SectionId", "AdmissionNo",
          "FirstName", "LastName", "Gender", "DateOfBirth", "RollNo",
          "GuardianName", "GuardianPhone", "Status", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::date,$11,$12,$13,'Active',$14)`,
        [
          studentId,
          schoolId,
          studentUserId,
          cls.Id,
          sec.Id,
          admissionNo,
          firstName,
          lastName,
          gender,
          dateOfBirth,
          rollNo,
          guardianName,
          guardianPhone,
          now,
        ],
        client,
      );

      const pLogin = body.parentPortalLogin;
      if (pLogin?.username && String(pLogin.username).trim()) {
        const pUsername = String(pLogin.username).trim();
        const normP = pUsername.toUpperCase();
        const existingP = await queryOne<{ Id: string }>(
          'SELECT "Id" FROM app_users WHERE "NormalizedUsername" = $1 LIMIT 1',
          [normP],
          client,
        );
        if (existingP) {
          throw new HttpError(
            409,
            `Parent username '${pUsername}' is already taken.`,
            'DUPLICATE_USERNAME',
          );
        }
        const pUserId = crypto.randomUUID();
        const pEmail = String(
          pLogin.email || guardianEmail || `${pUsername}@parent.local`,
        ).trim();
        const pHash = await hashPassword(String(pLogin.password ?? ''));

        await query(
          `INSERT INTO app_users (
            "Id", "SchoolId", "Username", "NormalizedUsername", "Email", "FullName", "Phone",
            "PasswordHash", "Role", "IsActive", "MustChangePassword", "CreatedByUserId", "CreatedAtUtc"
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Parent',true,true,$9,$10)`,
          [
            pUserId,
            schoolId,
            pUsername,
            normP,
            pEmail,
            guardianName,
            guardianPhone,
            pHash,
            actor.userId,
            now,
          ],
          client,
        );

        const parentId = crypto.randomUUID();
        await query(
          `INSERT INTO parents ("Id", "SchoolId", "UserId", "FullName", "Phone", "Email", "CreatedAtUtc")
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [parentId, schoolId, pUserId, guardianName, guardianPhone, pEmail, now],
          client,
        );

        await query(
          `INSERT INTO student_parents ("Id", "SchoolId", "StudentId", "ParentId", "Relationship", "IsPrimary", "CreatedAtUtc")
           VALUES ($1,$2,$3,$4,'Guardian',true,$5)`,
          [crypto.randomUUID(), schoolId, studentId, parentId, now],
          client,
        );
      }

      return { className: cls.Name, sectionName: sec.Name };
    });

    res.json({
      id: studentId,
      admissionNo,
      firstName,
      lastName,
      gender,
      dateOfBirth,
      className: result.className,
      sectionName: result.sectionName,
      rollNo,
      guardianName,
      guardianPhone,
      status: 'Active',
    });
  }),
);

studentsRouter.put(
  '/:studentId',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const studentId = assertUuid(req.params.studentId, 'studentId');
    const body = req.body ?? {};

    const existing = await queryOne<{ Id: string; Status: string }>(
      'SELECT "Id", "Status" FROM students WHERE "Id" = $1 AND "SchoolId" = $2',
      [studentId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'Student record not found.', 'NOT_FOUND');
    }

    const admissionNo = String(body.admissionNo ?? '').trim();
    const dup = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM students WHERE "SchoolId" = $1 AND "Id" <> $2 AND "AdmissionNo" = $3 LIMIT 1',
      [schoolId, studentId, admissionNo],
    );
    if (dup) {
      throw new HttpError(
        409,
        `Admission number '${admissionNo}' already exists in this school.`,
        'DUPLICATE_ADMISSION_NO',
      );
    }

    const firstName = String(body.firstName ?? '').trim();
    const lastName = String(body.lastName ?? '').trim();
    const gender = String(body.gender ?? 'Male').trim();
    const dateOfBirth = String(body.dateOfBirth ?? '').trim();
    const className = String(body.className ?? '').trim();
    const sectionName = String(body.sectionName ?? '').trim();
    const rollNo = String(body.rollNo ?? '').trim();
    const guardianName = String(body.guardianName ?? '').trim();
    const guardianPhone = String(body.guardianPhone ?? '').trim();
    const status = ['Active', 'Transferred', 'Graduated', 'Archived'].includes(
      String(body.status ?? ''),
    )
      ? String(body.status)
      : existing.Status;
    const now = new Date();

    const result = await withTransaction(async (client) => {
      let cls = await queryOne<{ Id: string; Name: string }>(
        'SELECT "Id", "Name" FROM class_rooms WHERE "SchoolId" = $1 AND LOWER("Name") = LOWER($2) LIMIT 1',
        [schoolId, className],
        client,
      );
      if (!cls) {
        cls = { Id: crypto.randomUUID(), Name: className };
        await query(
          `INSERT INTO class_rooms ("Id", "SchoolId", "Name", "NumericGrade", "CreatedAtUtc")
           VALUES ($1, $2, $3, 1, $4)`,
          [cls.Id, schoolId, cls.Name, now],
          client,
        );
      }

      let sec = await queryOne<{ Id: string; Name: string }>(
        'SELECT "Id", "Name" FROM sections WHERE "ClassRoomId" = $1 AND LOWER("Name") = LOWER($2) LIMIT 1',
        [cls.Id, sectionName],
        client,
      );
      if (!sec) {
        sec = { Id: crypto.randomUUID(), Name: sectionName };
        await query(
          `INSERT INTO sections ("Id", "SchoolId", "ClassRoomId", "Name", "Capacity", "CreatedAtUtc")
           VALUES ($1, $2, $3, $4, 40, $5)`,
          [sec.Id, schoolId, cls.Id, sec.Name, now],
          client,
        );
      }

      await query(
        `UPDATE students
            SET "AdmissionNo" = $1, "FirstName" = $2, "LastName" = $3, "Gender" = $4,
                "DateOfBirth" = $5::date, "ClassRoomId" = $6, "SectionId" = $7, "RollNo" = $8,
                "GuardianName" = $9, "GuardianPhone" = $10, "Status" = $11, "UpdatedAtUtc" = $12
          WHERE "Id" = $13 AND "SchoolId" = $14`,
        [
          admissionNo,
          firstName,
          lastName,
          gender,
          dateOfBirth,
          cls.Id,
          sec.Id,
          rollNo,
          guardianName,
          guardianPhone,
          status,
          now,
          studentId,
          schoolId,
        ],
        client,
      );

      return { className: cls.Name, sectionName: sec.Name };
    });

    res.json({
      id: studentId,
      admissionNo,
      firstName,
      lastName,
      gender,
      dateOfBirth,
      className: result.className,
      sectionName: result.sectionName,
      rollNo,
      guardianName,
      guardianPhone,
      status,
    });
  }),
);

studentsRouter.delete(
  '/:studentId',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const studentId = assertUuid(req.params.studentId, 'studentId');

    const existing = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM students WHERE "Id" = $1 AND "SchoolId" = $2',
      [studentId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'Student record not found.', 'NOT_FOUND');
    }

    await withTransaction(async (client) => {
      await query(
        'DELETE FROM payment_records WHERE "StudentId" = $1 AND "SchoolId" = $2',
        [studentId, schoolId],
        client,
      );
      await query(
        'DELETE FROM student_fee_invoices WHERE "StudentId" = $1 AND "SchoolId" = $2',
        [studentId, schoolId],
        client,
      );
      await query(
        'DELETE FROM exam_marks WHERE "StudentId" = $1 AND "SchoolId" = $2',
        [studentId, schoolId],
        client,
      );
      await query(
        'DELETE FROM attendance_records WHERE "StudentId" = $1 AND "SchoolId" = $2',
        [studentId, schoolId],
        client,
      );
      await query(
        'DELETE FROM student_parents WHERE "StudentId" = $1 AND "SchoolId" = $2',
        [studentId, schoolId],
        client,
      );
      await query(
        'DELETE FROM students WHERE "Id" = $1 AND "SchoolId" = $2',
        [studentId, schoolId],
        client,
      );
    });

    res.status(204).send();
  }),
);

export const parentsRouter = Router();
parentsRouter.use(requireAuth);

parentsRouter.get(
  '/',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 10));
    const search = String(req.query.search ?? '').trim();

    const conditions: string[] = [`p."SchoolId" = $1`];
    const params: unknown[] = [schoolId];

    if (search) {
      params.push(`%${search}%`);
      const p = `$${params.length}`;
      conditions.push(`(p."FullName" ILIKE ${p} OR p."Phone" ILIKE ${p})`);
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const countRow = await queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM parents p ${whereClause}`,
      params,
    );
    const totalCount = Number(countRow?.count ?? 0);

    const rows = await query<{
      Id: string;
      FullName: string;
      Phone: string;
      Email: string;
      Occupation: string | null;
      LinkedStudentCount: string;
    }>(
      `SELECT p."Id", p."FullName", p."Phone", p."Email", p."Occupation",
              (SELECT COUNT(*) FROM student_parents sp WHERE sp."ParentId" = p."Id")::text AS "LinkedStudentCount"
         FROM parents p
         ${whereClause}
         ORDER BY p."CreatedAtUtc" DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, (page - 1) * pageSize],
    );

    res.json({
      items: rows.map((p) => ({
        id: p.Id,
        fullName: p.FullName,
        phone: p.Phone,
        email: p.Email,
        occupation: p.Occupation ?? undefined,
        linkedStudentCount: Number(p.LinkedStudentCount),
      })),
      totalCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    });
  }),
);

parentsRouter.post(
  '/',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const body = req.body ?? {};
    const fullName = String(body.fullName ?? '').trim();
    const phone = String(body.phone ?? '').trim();
    const email = String(body.email ?? '').trim();
    const occupation = body.occupation ? String(body.occupation).trim() : null;
    const now = new Date();
    const parentId = crypto.randomUUID();
    const actor = req.currentUser!;

    await withTransaction(async (client) => {
      let userId: string | null = null;
      if (body.portalLogin?.username && String(body.portalLogin.username).trim()) {
        const username = String(body.portalLogin.username).trim();
        const norm = username.toUpperCase();
        const dup = await queryOne<{ Id: string }>(
          'SELECT "Id" FROM app_users WHERE "NormalizedUsername" = $1 LIMIT 1',
          [norm],
          client,
        );
        if (dup) {
          throw new HttpError(409, `Username '${username}' already exists.`, 'DUPLICATE_USERNAME');
        }
        userId = crypto.randomUUID();
        const hash = await hashPassword(String(body.portalLogin.password ?? ''));
        await query(
          `INSERT INTO app_users (
            "Id", "SchoolId", "Username", "NormalizedUsername", "Email", "FullName", "Phone",
            "PasswordHash", "Role", "IsActive", "MustChangePassword", "CreatedByUserId", "CreatedAtUtc"
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Parent',true,true,$9,$10)`,
          [userId, schoolId, username, norm, email, fullName, phone, hash, actor.userId, now],
          client,
        );
      }

      await query(
        `INSERT INTO parents ("Id", "SchoolId", "UserId", "FullName", "Phone", "Email", "Occupation", "CreatedAtUtc")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [parentId, schoolId, userId, fullName, phone, email, occupation, now],
        client,
      );
    });

    res.json({
      id: parentId,
      fullName,
      phone,
      email,
      occupation: occupation ?? undefined,
      linkedStudentCount: 0,
    });
  }),
);

parentsRouter.put(
  '/:parentId',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const parentId = assertUuid(req.params.parentId, 'parentId');
    const body = req.body ?? {};
    const fullName = String(body.fullName ?? '').trim();
    const phone = String(body.phone ?? '').trim();
    const email = String(body.email ?? '').trim();
    const occupation = body.occupation ? String(body.occupation).trim() : null;

    const updated = await queryOne<{ Id: string }>(
      `UPDATE parents
          SET "FullName" = $1, "Phone" = $2, "Email" = $3, "Occupation" = $4, "UpdatedAtUtc" = $5
        WHERE "Id" = $6 AND "SchoolId" = $7
        RETURNING "Id"`,
      [fullName, phone, email, occupation, new Date(), parentId, schoolId],
    );
    if (!updated) {
      throw new HttpError(404, 'Parent record not found.', 'NOT_FOUND');
    }

    const countRow = await queryOne<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM student_parents WHERE "ParentId" = $1',
      [parentId],
    );

    res.json({
      id: parentId,
      fullName,
      phone,
      email,
      occupation: occupation ?? undefined,
      linkedStudentCount: Number(countRow?.count ?? 0),
    });
  }),
);

parentsRouter.delete(
  '/:parentId',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const parentId = assertUuid(req.params.parentId, 'parentId');
    const existing = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM parents WHERE "Id" = $1 AND "SchoolId" = $2',
      [parentId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'Parent record not found.', 'NOT_FOUND');
    }

    await withTransaction(async (client) => {
      await query(
        'DELETE FROM student_parents WHERE "ParentId" = $1 AND "SchoolId" = $2',
        [parentId, schoolId],
        client,
      );
      await query(
        'DELETE FROM parents WHERE "Id" = $1 AND "SchoolId" = $2',
        [parentId, schoolId],
        client,
      );
    });

    res.status(204).send();
  }),
);

parentsRouter.get(
  '/me/children',
  requireRoles('parent'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const userId = req.currentUser!.userId;

    const rows = await query<{
      StudentId: string;
      AdmissionNo: string;
      FirstName: string;
      LastName: string;
      ClassName: string;
      SectionName: string;
      RollNo: string;
      AttTotal: string;
      AttPresent: string;
      PendingFeeAmount: string;
    }>(
      `SELECT st."Id" AS "StudentId", st."AdmissionNo", st."FirstName", st."LastName",
              c."Name" AS "ClassName", sec."Name" AS "SectionName", st."RollNo",
              (SELECT COUNT(*) FROM attendance_records a WHERE a."StudentId" = st."Id")::text AS "AttTotal",
              (SELECT COUNT(*) FROM attendance_records a WHERE a."StudentId" = st."Id" AND a."Status" IN ('Present','Late'))::text AS "AttPresent",
              COALESCE((SELECT SUM(i."BalanceAmount") FROM student_fee_invoices i WHERE i."StudentId" = st."Id" AND i."Status" <> 'Void'), 0)::text AS "PendingFeeAmount"
         FROM student_parents sp
         JOIN parents p ON p."Id" = sp."ParentId"
         JOIN students st ON st."Id" = sp."StudentId"
         JOIN class_rooms c ON c."Id" = st."ClassRoomId"
         JOIN sections sec ON sec."Id" = st."SectionId"
        WHERE p."SchoolId" = $1 AND p."UserId" = $2`,
      [schoolId, userId],
    );

    res.json(
      rows.map((r) => {
        const total = Number(r.AttTotal);
        const present = Number(r.AttPresent);
        return {
          studentId: r.StudentId,
          admissionNo: r.AdmissionNo,
          fullName: `${r.FirstName} ${r.LastName}`,
          className: r.ClassName,
          sectionName: r.SectionName,
          rollNo: r.RollNo,
          attendanceRate: total > 0 ? Math.round((present * 1000) / total) / 10 : null,
          pendingFeeAmount: Number(r.PendingFeeAmount),
        };
      }),
    );
  }),
);
