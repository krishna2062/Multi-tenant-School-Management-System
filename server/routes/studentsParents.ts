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
  validateImageDataUrl,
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
        `(s."AdmissionNo" ILIKE ${p} OR s."FirstName" ILIKE ${p} OR s."LastName" ILIKE ${p} OR s."GuardianName" ILIKE ${p} OR s."RollNo" ILIKE ${p})`,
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
      UserId: string | null;
      PortalUsername: string | null;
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
      PhotoUrl: string | null;
      Status: string;
    }>(
      `SELECT s."Id", s."UserId", u."Username" AS "PortalUsername",
              s."AdmissionNo", s."FirstName", s."LastName", s."Gender",
              s."DateOfBirth", c."Name" AS "ClassName", sec."Name" AS "SectionName",
              s."RollNo", s."GuardianName", s."GuardianPhone", s."PhotoUrl", s."Status"
         FROM students s
         JOIN class_rooms c ON c."Id" = s."ClassRoomId"
         JOIN sections sec ON sec."Id" = s."SectionId"
         LEFT JOIN app_users u ON u."Id" = s."UserId"
         ${whereClause}
         ORDER BY s."CreatedAtUtc" DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, (page - 1) * pageSize],
    );

    res.json({
      items: rows.map((s) => ({
        id: s.Id,
        userId: s.UserId,
        portalUsername: s.PortalUsername,
        hasPortalLogin: Boolean(s.UserId && s.PortalUsername),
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
        photoUrl: s.PhotoUrl ?? null,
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
    const photoUrl = validateImageDataUrl(body.photoUrl, 'Student photo');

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
      let studentPortalUsername: string | null = null;
      const stLogin = body.studentPortalLogin;
      if (stLogin?.username && String(stLogin.username).trim()) {
        const sUsername = String(stLogin.username).trim();
        const sPassword = String(stLogin.password ?? '');
        if (sPassword.length < 8) {
          throw new HttpError(400, 'Student password must be at least 8 characters.', 'WEAK_PASSWORD');
        }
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
        studentPortalUsername = sUsername;
        const sHash = await hashPassword(sPassword);
        await query(
          `INSERT INTO app_users (
            "Id", "SchoolId", "Username", "NormalizedUsername", "Email", "FullName", "PhotoUrl",
            "PasswordHash", "Role", "IsActive", "MustChangePassword", "CreatedByUserId", "CreatedAtUtc"
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Student',true,true,$9,$10)`,
          [
            studentUserId,
            schoolId,
            sUsername,
            norm,
            String(stLogin.email ?? `${sUsername}@student.local`).trim(),
            `${firstName} ${lastName}`,
            photoUrl,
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
          "GuardianName", "GuardianPhone", "PhotoUrl", "Status", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::date,$11,$12,$13,$14,'Active',$15)`,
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
          photoUrl,
          now,
        ],
        client,
      );

      const pLogin = body.parentPortalLogin;
      if (pLogin?.username && String(pLogin.username).trim()) {
        const pUsername = String(pLogin.username).trim();
        const pPassword = String(pLogin.password ?? '');
        if (pPassword.length < 8) {
          throw new HttpError(400, 'Parent password must be at least 8 characters.', 'WEAK_PASSWORD');
        }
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
        const pHash = await hashPassword(pPassword);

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

      const initInv = body.initialInvoice;
      if (initInv && Number(initInv.grossAmount) > 0) {
        const gross = Number(initInv.grossAmount) || 0;
        const discount = Math.max(0, Number(initInv.discountAmount) || 0);
        const net = Math.max(0, gross - discount);
        const invTitle = String(initInv.title ?? 'Admission & Tuition Fee').trim() || 'Admission & Tuition Fee';
        const dueDate = String(initInv.dueDate ?? now.toISOString().slice(0, 10)).trim();
        const invoiceNo = `INV-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomInt(1000, 9999)}`;
        await query(
          `INSERT INTO student_fee_invoices (
            "Id", "SchoolId", "InvoiceNo", "StudentId", "Title", "DueDate",
            "GrossAmount", "DiscountAmount", "NetAmount", "PaidAmount", "BalanceAmount",
            "Status", "CreatedAtUtc"
          ) VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,0,$9,$10,$11)`,
          [
            crypto.randomUUID(),
            schoolId,
            invoiceNo,
            studentId,
            invTitle,
            dueDate,
            gross,
            discount,
            net,
            net === 0 ? 'Paid' : 'Unpaid',
            now,
          ],
          client,
        );
      }

      return {
        className: cls.Name,
        sectionName: sec.Name,
        userId: studentUserId,
        portalUsername: studentPortalUsername,
        hasPortalLogin: Boolean(studentUserId),
      };
    });

    res.json({
      id: studentId,
      userId: result.userId,
      portalUsername: result.portalUsername,
      hasPortalLogin: result.hasPortalLogin,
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
      photoUrl,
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

    const existing = await queryOne<{ Id: string; UserId: string | null; Status: string }>(
      'SELECT "Id", "UserId", "Status" FROM students WHERE "Id" = $1 AND "SchoolId" = $2',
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
    const hasPhotoField = Object.prototype.hasOwnProperty.call(body, 'photoUrl');
    const photoUrl = hasPhotoField ? validateImageDataUrl(body.photoUrl, 'Student photo') : null;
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
                "GuardianName" = $9, "GuardianPhone" = $10, "Status" = $11,
                "PhotoUrl" = CASE WHEN $12 THEN $13 ELSE "PhotoUrl" END,
                "UpdatedAtUtc" = $14
          WHERE "Id" = $15 AND "SchoolId" = $16`,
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
          hasPhotoField,
          photoUrl,
          now,
          studentId,
          schoolId,
        ],
        client,
      );

      let portalUsername: string | null = null;
      if (existing.UserId) {
        const linked = await queryOne<{ Username: string }>(
          `UPDATE app_users
              SET "FullName" = $1,
                  "PhotoUrl" = CASE WHEN $2 THEN $3 ELSE "PhotoUrl" END,
                  "UpdatedAtUtc" = $4
            WHERE "Id" = $5 AND "SchoolId" = $6
            RETURNING "Username"`,
          [`${firstName} ${lastName}`, hasPhotoField, photoUrl, now, existing.UserId, schoolId],
          client,
        );
        portalUsername = linked?.Username ?? null;
      }

      const saved = await queryOne<{ PhotoUrl: string | null }>(
        'SELECT "PhotoUrl" FROM students WHERE "Id" = $1',
        [studentId],
        client,
      );

      return {
        className: cls.Name,
        sectionName: sec.Name,
        portalUsername,
        photoUrl: saved?.PhotoUrl ?? null,
      };
    });

    res.json({
      id: studentId,
      userId: existing.UserId,
      portalUsername: result.portalUsername,
      hasPortalLogin: Boolean(existing.UserId),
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
      photoUrl: result.photoUrl,
      status,
    });
  }),
);

studentsRouter.patch(
  '/:studentId/status',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const studentId = assertUuid(req.params.studentId, 'studentId');
    const status = String(req.body?.status ?? '').trim();
    if (!['Active', 'Transferred', 'Graduated', 'Archived'].includes(status)) {
      throw new HttpError(400, 'Invalid student status.', 'VALIDATION_ERROR');
    }

    const updated = await queryOne<{ Id: string }>(
      'UPDATE students SET "Status" = $1, "UpdatedAtUtc" = $2 WHERE "Id" = $3 AND "SchoolId" = $4 RETURNING "Id"',
      [status, new Date(), studentId, schoolId],
    );
    if (!updated) {
      throw new HttpError(404, 'Student record not found.', 'NOT_FOUND');
    }
    res.json({ id: studentId, status });
  }),
);

studentsRouter.post(
  '/:studentId/portal-login',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const studentId = assertUuid(req.params.studentId, 'studentId');
    const username = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    const email = String(req.body?.email ?? '').trim();
    const mustChangePassword =
      req.body?.mustChangePassword !== undefined ? Boolean(req.body.mustChangePassword) : true;

    if (!username || username.length < 3) {
      throw new HttpError(400, 'Username must be at least 3 characters.', 'VALIDATION_ERROR');
    }
    if (password.length < 8) {
      throw new HttpError(400, 'Password must be at least 8 characters.', 'WEAK_PASSWORD');
    }

    const student = await queryOne<{
      Id: string;
      UserId: string | null;
      FirstName: string;
      LastName: string;
    }>(
      'SELECT "Id", "UserId", "FirstName", "LastName" FROM students WHERE "Id" = $1 AND "SchoolId" = $2',
      [studentId, schoolId],
    );
    if (!student) {
      throw new HttpError(404, 'Student record not found.', 'NOT_FOUND');
    }

    const norm = username.toUpperCase();
    const now = new Date();
    const hash = await hashPassword(password);
    const actor = req.currentUser!;

    const finalUserId = await withTransaction(async (client) => {
      if (student.UserId) {
        const dup = await queryOne<{ Id: string }>(
          'SELECT "Id" FROM app_users WHERE "Id" <> $1 AND "NormalizedUsername" = $2 LIMIT 1',
          [student.UserId, norm],
          client,
        );
        if (dup) {
          throw new HttpError(409, `Username '${username}' already exists.`, 'DUPLICATE_USERNAME');
        }
        await query(
          `UPDATE app_users
              SET "Username" = $1, "NormalizedUsername" = $2,
                  "Email" = COALESCE(NULLIF($3, ''), "Email"),
                  "PasswordHash" = $4, "MustChangePassword" = $5,
                  "IsActive" = true, "UpdatedAtUtc" = $6
            WHERE "Id" = $7 AND "SchoolId" = $8`,
          [username, norm, email, hash, mustChangePassword, now, student.UserId, schoolId],
          client,
        );
        return student.UserId;
      }

      const dup = await queryOne<{ Id: string }>(
        'SELECT "Id" FROM app_users WHERE "NormalizedUsername" = $1 LIMIT 1',
        [norm],
        client,
      );
      if (dup) {
        throw new HttpError(409, `Username '${username}' already exists.`, 'DUPLICATE_USERNAME');
      }

      const newUserId = crypto.randomUUID();
      await query(
        `INSERT INTO app_users (
          "Id", "SchoolId", "Username", "NormalizedUsername", "Email", "FullName",
          "PasswordHash", "Role", "IsActive", "MustChangePassword", "CreatedByUserId", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,'Student',true,$8,$9,$10)`,
        [
          newUserId,
          schoolId,
          username,
          norm,
          email || `${username}@student.local`,
          `${student.FirstName} ${student.LastName}`,
          hash,
          mustChangePassword,
          actor.userId,
          now,
        ],
        client,
      );
      await query(
        'UPDATE students SET "UserId" = $1, "UpdatedAtUtc" = $2 WHERE "Id" = $3 AND "SchoolId" = $4',
        [newUserId, now, studentId, schoolId],
        client,
      );
      return newUserId;
    });

    res.json({
      studentId,
      userId: finalUserId,
      username,
      role: 'student',
    });
  }),
);

studentsRouter.delete(
  '/:studentId',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const studentId = assertUuid(req.params.studentId, 'studentId');

    const existing = await queryOne<{ Id: string; UserId: string | null }>(
      'SELECT "Id", "UserId" FROM students WHERE "Id" = $1 AND "SchoolId" = $2',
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
      if (existing.UserId) {
        await query(
          `DELETE FROM app_users WHERE "Id" = $1 AND "SchoolId" = $2 AND "Role" = 'Student'`,
          [existing.UserId, schoolId],
          client,
        );
      }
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
      PhotoUrl: string | null;
      Occupation: string | null;
      LinkedStudentCount: string;
    }>(
      `SELECT p."Id", p."FullName", p."Phone", p."Email", p."PhotoUrl", p."Occupation",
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
        photoUrl: p.PhotoUrl ?? null,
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
    const photoUrl = validateImageDataUrl(body.photoUrl, 'Parent photo');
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
            "Id", "SchoolId", "Username", "NormalizedUsername", "Email", "FullName", "Phone", "PhotoUrl",
            "PasswordHash", "Role", "IsActive", "MustChangePassword", "CreatedByUserId", "CreatedAtUtc"
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'Parent',true,true,$10,$11)`,
          [userId, schoolId, username, norm, email, fullName, phone, photoUrl, hash, actor.userId, now],
          client,
        );
      }

      await query(
        `INSERT INTO parents ("Id", "SchoolId", "UserId", "FullName", "Phone", "Email", "PhotoUrl", "Occupation", "CreatedAtUtc")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [parentId, schoolId, userId, fullName, phone, email, photoUrl, occupation, now],
        client,
      );
    });

    res.json({
      id: parentId,
      fullName,
      phone,
      email,
      photoUrl,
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
    const hasPhotoField = Object.prototype.hasOwnProperty.call(body, 'photoUrl');
    const photoUrl = hasPhotoField ? validateImageDataUrl(body.photoUrl, 'Parent photo') : null;
    const now = new Date();

    const updated = await queryOne<{ Id: string; UserId: string | null; PhotoUrl: string | null }>(
      `UPDATE parents
          SET "FullName" = $1, "Phone" = $2, "Email" = $3, "Occupation" = $4,
              "PhotoUrl" = CASE WHEN $5 THEN $6 ELSE "PhotoUrl" END,
              "UpdatedAtUtc" = $7
        WHERE "Id" = $8 AND "SchoolId" = $9
        RETURNING "Id", "UserId", "PhotoUrl"`,
      [fullName, phone, email, occupation, hasPhotoField, photoUrl, now, parentId, schoolId],
    );
    if (!updated) {
      throw new HttpError(404, 'Parent record not found.', 'NOT_FOUND');
    }

    if (updated.UserId) {
      await query(
        `UPDATE app_users
            SET "FullName" = $1, "Phone" = $2, "Email" = $3,
                "PhotoUrl" = CASE WHEN $4 THEN $5 ELSE "PhotoUrl" END,
                "UpdatedAtUtc" = $6
          WHERE "Id" = $7 AND "SchoolId" = $8`,
        [fullName, phone, email, hasPhotoField, photoUrl, now, updated.UserId, schoolId],
      );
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
      photoUrl: updated.PhotoUrl ?? null,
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
      PhotoUrl: string | null;
      AttTotal: string;
      AttPresent: string;
      PendingFeeAmount: string;
    }>(
      `SELECT st."Id" AS "StudentId", st."AdmissionNo", st."FirstName", st."LastName",
              c."Name" AS "ClassName", sec."Name" AS "SectionName", st."RollNo", st."PhotoUrl",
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
          photoUrl: r.PhotoUrl ?? null,
          attendanceRate: total > 0 ? Math.round((present * 1000) / total) / 10 : null,
          pendingFeeAmount: Number(r.PendingFeeAmount),
        };
      }),
    );
  }),
);
