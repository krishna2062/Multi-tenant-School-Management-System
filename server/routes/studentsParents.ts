import crypto from 'node:crypto';
import { Router } from 'express';
import { query, queryOne, withTransaction } from '../db.ts';
import {
  assertPasswordPolicy,
  assertUuid,
  assertValidUsername,
  asyncHandler,
  type AuthenticatedRequest,
  hashPassword,
  HttpError,
  invalidateUserAuthCache,
  requireAuth,
  requireRoles,
  requireSchoolId,
  revokeAllUserRefreshTokens,
  validateImageDataUrl,
  writeAuditLog,
} from '../security.ts';
import { STUDENT_LIFECYCLE_STATUSES } from './alumni.ts';

function toDateStr(val: Date | string): string {
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

export const studentsRouter = Router();
studentsRouter.use(requireAuth);

studentsRouter.get(
  '/',
  requireRoles('admin', 'teacher', 'hr', 'accountant', 'exam_section'),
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
        `(s."AdmissionNo" ILIKE ${p} OR COALESCE(s."RegistrationNo", '') ILIKE ${p} OR s."FirstName" ILIKE ${p} OR s."LastName" ILIKE ${p} OR s."GuardianName" ILIKE ${p} OR s."RollNo" ILIKE ${p})`,
      );
    }
    if (className) {
      params.push(className);
      conditions.push(`c."Name" = $${params.length}`);
    }
    if (status && (STUDENT_LIFECYCLE_STATUSES as readonly string[]).includes(status)) {
      params.push(status);
      conditions.push(`s."Status" = $${params.length}`);
    }
    const batchId = String(req.query.batchId ?? '').trim();
    if (batchId) {
      assertUuid(batchId, 'batchId');
      params.push(batchId);
      conditions.push(`s."BatchId" = $${params.length}`);
    }
    const academicSessionId = String(req.query.academicSessionId ?? '').trim();
    let enrollmentJoin = '';
    let classExpr = 'c."Name"';
    let sectionExpr = 'sec."Name"';
    let rollExpr = 's."RollNo"';
    if (academicSessionId) {
      assertUuid(academicSessionId, 'academicSessionId');
      params.push(academicSessionId);
      enrollmentJoin = `JOIN student_enrollments enr ON enr."StudentId" = s."Id" AND enr."SchoolId" = s."SchoolId" AND enr."AcademicSessionId" = $${params.length}`;
      classExpr = 'ec."Name"';
      sectionExpr = 'esec."Name"';
      rollExpr = 'enr."RollNo"';
      // Replace class filter expression if present
      for (let i = 0; i < conditions.length; i += 1) {
        if (conditions[i].startsWith('c."Name" = ')) {
          conditions[i] = conditions[i].replace('c."Name"', 'ec."Name"');
        }
      }
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const countRow = await queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS count
         FROM students s
         JOIN class_rooms c ON c."Id" = s."ClassRoomId"
         ${enrollmentJoin ? `${enrollmentJoin} JOIN class_rooms ec ON ec."Id" = enr."ClassRoomId"` : ''}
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
      ClassName: string;
      SectionName: string;
      RollNo: string;
      GuardianName: string;
      GuardianPhone: string;
      PhotoUrl: string | null;
      Status: string;
      BatchId: string | null;
      BatchName: string | null;
      AdmissionBatchYear: number | null;
      AdmissionDate: Date | string | null;
      CreatedAtUtc: Date;
    }>(
      `SELECT s."Id", s."UserId", u."Username" AS "PortalUsername", u."IsActive" AS "PortalIsActive",
              s."AdmissionNo", s."RegistrationNo", s."FirstName", s."LastName", s."Gender",
              s."DateOfBirth", ${classExpr} AS "ClassName", ${sectionExpr} AS "SectionName",
              ${rollExpr} AS "RollNo", s."GuardianName", s."GuardianPhone",
              COALESCE(NULLIF(s."PhotoUrl", ''), u."PhotoUrl") AS "PhotoUrl", s."Status",
              s."BatchId", b."Name" AS "BatchName",
              COALESCE(s."AdmissionBatchYear", b."AdmissionYear", EXTRACT(YEAR FROM COALESCE(s."AdmissionDate", s."CreatedAtUtc"::date))::int) AS "AdmissionBatchYear",
              s."AdmissionDate", s."CreatedAtUtc"
         FROM students s
         JOIN class_rooms c ON c."Id" = s."ClassRoomId"
         JOIN sections sec ON sec."Id" = s."SectionId"
         ${enrollmentJoin ? `${enrollmentJoin} JOIN class_rooms ec ON ec."Id" = enr."ClassRoomId" JOIN sections esec ON esec."Id" = enr."SectionId"` : ''}
         LEFT JOIN student_batches b ON b."Id" = s."BatchId"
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
        portalIsActive: s.UserId ? Boolean(s.PortalIsActive) : null,
        admissionNo: s.AdmissionNo,
        registrationNo: s.RegistrationNo ?? null,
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
        batchId: s.BatchId ?? null,
        batchName: s.BatchName ?? (s.AdmissionBatchYear ? `Batch ${s.AdmissionBatchYear}` : null),
        admissionYear: s.AdmissionBatchYear ? Number(s.AdmissionBatchYear) : null,
        admissionDate: s.AdmissionDate ? toDateStr(s.AdmissionDate) : toDateStr(s.CreatedAtUtc),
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

      const registrationNo = body.registrationNo ? String(body.registrationNo).trim() : null;
      const admissionDate =
        body.admissionDate && /^\d{4}-\d{2}-\d{2}$/.test(String(body.admissionDate))
          ? String(body.admissionDate)
          : now.toISOString().slice(0, 10);
      const batchId = body.batchId ? assertUuid(String(body.batchId), 'batchId') : null;
      const admissionBatchYear =
        body.admissionBatchYear && Number.isInteger(Number(body.admissionBatchYear))
          ? Number(body.admissionBatchYear)
          : Number(admissionDate.slice(0, 4));
      const previousSchoolName = body.previousSchoolName ? String(body.previousSchoolName).trim() : null;
      const previousSchoolAddress = body.previousSchoolAddress
        ? String(body.previousSchoolAddress).trim()
        : null;
      const currentSess = await queryOne<{ Id: string; Name: string }>(
        'SELECT "Id", "Name" FROM academic_sessions WHERE "SchoolId" = $1 AND "IsCurrent" = true LIMIT 1',
        [schoolId],
        client,
      );

      await query(
        `INSERT INTO students (
          "Id", "SchoolId", "UserId", "ClassRoomId", "SectionId", "AdmissionNo", "RegistrationNo",
          "FirstName", "LastName", "Gender", "DateOfBirth", "RollNo",
          "GuardianName", "GuardianPhone", "PhotoUrl", "Status",
          "AdmissionDate", "AdmissionAcademicSessionId", "AdmissionClassName",
          "BatchId", "AdmissionBatchYear", "LastClassName", "LastSectionName",
          "LastAcademicSessionId", "LastAcademicYear",
          "PreviousSchoolName", "PreviousSchoolAddress", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::date,$12,$13,$14,$15,'Active',$16::date,$17,$18,$19,$20,$18,$21,$17,$22,$23,$24,$25)`,
        [
          studentId,
          schoolId,
          studentUserId,
          cls.Id,
          sec.Id,
          admissionNo,
          registrationNo,
          firstName,
          lastName,
          gender,
          dateOfBirth,
          rollNo,
          guardianName,
          guardianPhone,
          photoUrl,
          admissionDate,
          currentSess?.Id ?? null,
          cls.Name,
          batchId,
          admissionBatchYear,
          sec.Name,
          currentSess?.Name ?? String(admissionBatchYear),
          previousSchoolName,
          previousSchoolAddress,
          now,
        ],
        client,
      );

      await query(
        `INSERT INTO student_academic_history (
          "Id", "SchoolId", "StudentId", "AcademicSessionId", "AcademicYear",
          "ClassRoomId", "ClassName", "SectionId", "SectionName", "RollNo",
          "EnrollmentType", "PreviousSchoolName", "Remarks", "RecordedByUserId", "IsLocked", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Admitted',$11,'Initial admission record',$12,false,$13)`,
        [
          crypto.randomUUID(),
          schoolId,
          studentId,
          currentSess?.Id ?? null,
          currentSess?.Name ?? String(admissionBatchYear),
          cls.Id,
          cls.Name,
          sec.Id,
          sec.Name,
          rollNo,
          previousSchoolName,
          actor.userId,
          now,
        ],
        client,
      );

      if (currentSess?.Id) {
        await query(
          `INSERT INTO student_enrollments (
            "Id", "SchoolId", "StudentId", "AcademicSessionId", "ClassRoomId", "SectionId",
            "RollNo", "EnrollmentStatus", "PromotionStatus", "EnrollmentDate",
            "IsCurrent", "IsLocked", "CreatedAtUtc"
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,'Active','Enrolled',$8::date,true,false,$9)
          ON CONFLICT ("SchoolId", "StudentId", "AcademicSessionId") DO NOTHING`,
          [crypto.randomUUID(), schoolId, studentId, currentSess.Id, cls.Id, sec.Id, rollNo, admissionDate, now],
          client,
        );
      }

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
    const status = (STUDENT_LIFECYCLE_STATUSES as readonly string[]).includes(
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

      const hasRegNo = Object.prototype.hasOwnProperty.call(body, 'registrationNo');
      const registrationNo = hasRegNo && body.registrationNo ? String(body.registrationNo).trim() : null;
      const hasBatchId = Object.prototype.hasOwnProperty.call(body, 'batchId');
      const batchId = hasBatchId && body.batchId ? assertUuid(String(body.batchId), 'batchId') : null;
      const hasBatchYear = Object.prototype.hasOwnProperty.call(body, 'admissionBatchYear');
      const admissionBatchYear =
        hasBatchYear && Number.isInteger(Number(body.admissionBatchYear))
          ? Number(body.admissionBatchYear)
          : null;
      const hasAdmDate = Object.prototype.hasOwnProperty.call(body, 'admissionDate');
      const admissionDate =
        hasAdmDate && body.admissionDate && /^\d{4}-\d{2}-\d{2}$/.test(String(body.admissionDate))
          ? String(body.admissionDate)
          : null;
      const hasPrevSchool = Object.prototype.hasOwnProperty.call(body, 'previousSchoolName');
      const previousSchoolName =
        hasPrevSchool && body.previousSchoolName ? String(body.previousSchoolName).trim() : null;
      const hasPrevAddr = Object.prototype.hasOwnProperty.call(body, 'previousSchoolAddress');
      const previousSchoolAddress =
        hasPrevAddr && body.previousSchoolAddress ? String(body.previousSchoolAddress).trim() : null;

      await query(
        `UPDATE students
            SET "AdmissionNo" = $1, "FirstName" = $2, "LastName" = $3, "Gender" = $4,
                "DateOfBirth" = $5::date, "ClassRoomId" = $6, "SectionId" = $7, "RollNo" = $8,
                "GuardianName" = $9, "GuardianPhone" = $10, "Status" = $11,
                "PhotoUrl" = CASE WHEN $12 THEN $13 ELSE "PhotoUrl" END,
                "RegistrationNo" = CASE WHEN $14 THEN $15 ELSE "RegistrationNo" END,
                "BatchId" = CASE WHEN $16 THEN $17 ELSE "BatchId" END,
                "AdmissionBatchYear" = CASE WHEN $18 THEN $19 ELSE "AdmissionBatchYear" END,
                "AdmissionDate" = CASE WHEN $20 THEN $21::date ELSE "AdmissionDate" END,
                "PreviousSchoolName" = CASE WHEN $22 THEN $23 ELSE "PreviousSchoolName" END,
                "PreviousSchoolAddress" = CASE WHEN $24 THEN $25 ELSE "PreviousSchoolAddress" END,
                "UpdatedAtUtc" = $26
          WHERE "Id" = $27 AND "SchoolId" = $28`,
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
          hasRegNo,
          registrationNo,
          hasBatchId,
          batchId,
          hasBatchYear,
          admissionBatchYear,
          hasAdmDate,
          admissionDate,
          hasPrevSchool,
          previousSchoolName,
          hasPrevAddr,
          previousSchoolAddress,
          now,
          studentId,
          schoolId,
        ],
        client,
      );

      let portalUsername: string | null = null;
      let shouldDeactivate = false;
      if (existing.UserId) {
        shouldDeactivate = existing.Status === 'Active' && status !== 'Active';
        const linked = await queryOne<{ Username: string }>(
          `UPDATE app_users
              SET "FullName" = $1,
                  "PhotoUrl" = CASE WHEN $2 THEN $3 ELSE "PhotoUrl" END,
                  "IsActive" = CASE WHEN $4 THEN false ELSE "IsActive" END,
                  "UpdatedAtUtc" = $5
            WHERE "Id" = $6 AND "SchoolId" = $7
            RETURNING "Username"`,
          [`${firstName} ${lastName}`, hasPhotoField, photoUrl, shouldDeactivate, now, existing.UserId, schoolId],
          client,
        );
        if (shouldDeactivate) {
          await revokeAllUserRefreshTokens(existing.UserId, client);
        }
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
        shouldDeactivate,
      };
    });

    if (existing.UserId && result.shouldDeactivate) {
      invalidateUserAuthCache(existing.UserId);
    }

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
    const actor = req.currentUser!;
    const status = String(req.body?.status ?? '').trim();
    if (!(STUDENT_LIFECYCLE_STATUSES as readonly string[]).includes(status)) {
      throw new HttpError(400, 'Invalid student status.', 'VALIDATION_ERROR');
    }

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const disablePortal = status !== 'Active' && req.body?.disablePortalAccess !== false;

    const outcome = await withTransaction(async (client) => {
      const existing = await queryOne<{
        Id: string;
        UserId: string | null;
        Status: string;
        AdmissionNo: string;
        FirstName: string;
        LastName: string;
        ClassName: string;
        SectionName: string;
        LastAcademicYear: string | null;
      }>(
        `SELECT s."Id", s."UserId", s."Status", s."AdmissionNo", s."FirstName", s."LastName",
                c."Name" AS "ClassName", sec."Name" AS "SectionName", s."LastAcademicYear"
           FROM students s
           JOIN class_rooms c ON c."Id" = s."ClassRoomId"
           JOIN sections sec ON sec."Id" = s."SectionId"
          WHERE s."Id" = $1 AND s."SchoolId" = $2
          FOR UPDATE OF s`,
        [studentId, schoolId],
        client,
      );
      if (!existing) {
        throw new HttpError(404, 'Student record not found.', 'NOT_FOUND');
      }

      await query(
        `UPDATE students
            SET "Status" = $1,
                "LastClassName" = COALESCE("LastClassName", $2),
                "LastSectionName" = COALESCE("LastSectionName", $3),
                "LeavingDate" = CASE WHEN $1 = 'Active' THEN NULL ELSE COALESCE("LeavingDate", $4::date) END,
                "PassedOutYear" = CASE WHEN $1 IN ('Graduated', 'Passed Out', 'Completed Academic Level') THEN COALESCE("PassedOutYear", $5) ELSE "PassedOutYear" END,
                "GraduationYear" = CASE WHEN $1 = 'Graduated' THEN COALESCE("GraduationYear", $5) ELSE "GraduationYear" END,
                "LifecycleUpdatedAtUtc" = $6,
                "LifecycleUpdatedByUserId" = $7,
                "UpdatedAtUtc" = $6
          WHERE "Id" = $8 AND "SchoolId" = $9`,
        [
          status,
          existing.ClassName,
          existing.SectionName,
          todayStr,
          Number(todayStr.slice(0, 4)),
          now,
          actor.userId,
          studentId,
          schoolId,
        ],
        client,
      );

      let portalDisabled = false;
      if (existing.UserId && disablePortal) {
        await query(
          `UPDATE app_users SET "IsActive" = false, "UpdatedAtUtc" = $1 WHERE "Id" = $2 AND "SchoolId" = $3 AND "Role" = 'Student'`,
          [now, existing.UserId, schoolId],
          client,
        );
        await revokeAllUserRefreshTokens(existing.UserId, client);
        portalDisabled = true;
      }

      await query(
        `INSERT INTO student_lifecycle_events (
          "Id", "SchoolId", "StudentId", "FromStatus", "ToStatus", "EffectiveDate",
          "LastClassName", "LastSectionName", "LastAcademicYear", "PortalAccessDisabled",
          "ChangedByUserId", "ChangedByName", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,$10,$11,$12,$13)`,
        [
          crypto.randomUUID(),
          schoolId,
          studentId,
          existing.Status,
          status,
          todayStr,
          existing.ClassName,
          existing.SectionName,
          existing.LastAcademicYear,
          portalDisabled,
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
          action: `STUDENT_STATUS_${status.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`,
          targetType: 'Student',
          targetLabel: `${existing.FirstName} ${existing.LastName} (${existing.AdmissionNo}) [${existing.Status} -> ${status}]`,
          schoolId,
          ipAddress: actor.ipAddress,
        },
        client,
      );

      return { userId: existing.UserId, portalDisabled };
    });

    if (outcome.userId && outcome.portalDisabled) {
      invalidateUserAuthCache(outcome.userId);
    }

    res.json({ id: studentId, status, portalAccessDisabled: outcome.portalDisabled });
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
      PhotoUrl: string | null;
    }>(
      'SELECT "Id", "UserId", "FirstName", "LastName", "PhotoUrl" FROM students WHERE "Id" = $1 AND "SchoolId" = $2',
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
                  "PhotoUrl" = COALESCE(NULLIF("PhotoUrl", ''), $4),
                  "PasswordHash" = $5, "MustChangePassword" = $6,
                  "IsActive" = true, "UpdatedAtUtc" = $7
            WHERE "Id" = $8 AND "SchoolId" = $9`,
          [username, norm, email, student.PhotoUrl, hash, mustChangePassword, now, student.UserId, schoolId],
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
          "Id", "SchoolId", "Username", "NormalizedUsername", "Email", "FullName", "PhotoUrl",
          "PasswordHash", "Role", "IsActive", "MustChangePassword", "CreatedByUserId", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Student',true,$9,$10,$11)`,
        [
          newUserId,
          schoolId,
          username,
          norm,
          email || `${username}@student.local`,
          `${student.FirstName} ${student.LastName}`,
          student.PhotoUrl,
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

    const existing = await queryOne<{ Id: string; UserId: string | null; Status: string }>(
      'SELECT "Id", "UserId", "Status" FROM students WHERE "Id" = $1 AND "SchoolId" = $2',
      [studentId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'Student record not found.', 'NOT_FOUND');
    }

    if (existing.Status !== 'Active') {
      throw new HttpError(
        409,
        'Former or alumni student records cannot be permanently deleted. Historical records are retained permanently.',
        'HISTORICAL_RECORD_PROTECTED',
      );
    }

    const hasOfficialRecords = await queryOne<{ certCount: string; histCount: string }>(
      `SELECT (SELECT COUNT(*) FROM student_certificates WHERE "SchoolId" = $1 AND "StudentId" = $2)::text AS "certCount",
              (SELECT COUNT(*) FROM student_academic_history WHERE "SchoolId" = $1 AND "StudentId" = $2 AND "IsLocked" = true)::text AS "histCount"`,
      [schoolId, studentId],
    );
    if (
      Number(hasOfficialRecords?.certCount ?? 0) > 0 ||
      Number(hasOfficialRecords?.histCount ?? 0) > 0
    ) {
      throw new HttpError(
        409,
        'This student has locked academic history or issued certificates. Update their lifecycle status (Graduated, Transferred, or Discontinued) instead of deleting.',
        'HISTORICAL_RECORD_PROTECTED',
      );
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

studentsRouter.get(
  '/:studentId/profile',
  requireRoles('admin', 'teacher', 'hr', 'accountant', 'exam_section', 'parent', 'student'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const studentId = assertUuid(req.params.studentId, 'studentId');

    const stu = await queryOne<{
      Id: string;
      UserId: string | null;
      PortalUsername: string | null;
      PortalEmail: string | null;
      AdmissionNo: string;
      FirstName: string;
      LastName: string;
      Gender: string;
      DateOfBirth: Date | string;
      ClassRoomId: string;
      ClassName: string;
      SectionName: string;
      RollNo: string;
      GuardianName: string;
      GuardianPhone: string;
      PhotoUrl: string | null;
      Status: string;
      CreatedAtUtc: Date;
      ClassTeacherName: string | null;
      ClassTeacherPhotoUrl: string | null;
    }>(
      `SELECT s."Id", s."UserId", u."Username" AS "PortalUsername", u."Email" AS "PortalEmail",
              s."AdmissionNo", s."FirstName", s."LastName", s."Gender", s."DateOfBirth",
              s."ClassRoomId", c."Name" AS "ClassName", sec."Name" AS "SectionName", s."RollNo",
              s."GuardianName", s."GuardianPhone",
              COALESCE(NULLIF(s."PhotoUrl", ''), u."PhotoUrl") AS "PhotoUrl",
              s."Status", s."CreatedAtUtc",
              ct."FullName" AS "ClassTeacherName",
              COALESCE(NULLIF(ct."PhotoUrl", ''), ctu."PhotoUrl") AS "ClassTeacherPhotoUrl"
         FROM students s
         JOIN class_rooms c ON c."Id" = s."ClassRoomId"
         JOIN sections sec ON sec."Id" = s."SectionId"
         LEFT JOIN app_users u ON u."Id" = s."UserId"
         LEFT JOIN employees ct ON ct."Id" = c."ClassTeacherEmployeeId"
         LEFT JOIN app_users ctu ON ctu."Id" = ct."UserId"
        WHERE s."Id" = $1 AND s."SchoolId" = $2
        LIMIT 1`,
      [studentId, schoolId],
    );

    if (!stu) {
      throw new HttpError(404, 'Student record not found.', 'NOT_FOUND');
    }

    if (actor.role === 'student' && stu.UserId !== actor.userId) {
      throw new HttpError(403, 'You can only view your own student profile.', 'FORBIDDEN');
    }
    if (actor.role === 'parent') {
      const link = await queryOne<{ Id: string }>(
        `SELECT sp."Id"
           FROM student_parents sp
           JOIN parents p ON p."Id" = sp."ParentId"
          WHERE sp."StudentId" = $1 AND p."UserId" = $2 AND p."SchoolId" = $3
          LIMIT 1`,
        [studentId, actor.userId, schoolId],
      );
      if (!link) {
        throw new HttpError(403, 'You can only view linked children profiles.', 'FORBIDDEN');
      }
    }

    const parentRows = await query<{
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
    );

    const attCounts = await queryOne<{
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
        WHERE "StudentId" = $1 AND "SchoolId" = $2`,
      [studentId, schoolId],
    );

    const recentAtt = await query<{
      Id: string;
      AttendanceDate: Date | string;
      Status: string;
      Remarks: string | null;
    }>(
      `SELECT "Id", "AttendanceDate", "Status", "Remarks"
         FROM attendance_records
        WHERE "StudentId" = $1 AND "SchoolId" = $2
        ORDER BY "AttendanceDate" DESC
        LIMIT 12`,
      [studentId, schoolId],
    );

    const totalDays = Number(attCounts?.Total ?? 0);
    const presentCount = Number(attCounts?.Present ?? 0);
    const lateCount = Number(attCounts?.Late ?? 0);
    const absentCount = Number(attCounts?.Absent ?? 0);
    const excusedCount = Number(attCounts?.Excused ?? 0);

    const canViewFinance = ['admin', 'accountant', 'parent', 'student'].includes(actor.role);
    let finance: {
      totalGross: number;
      totalDiscount: number;
      totalNet: number;
      totalPaid: number;
      totalDue: number;
      status: string;
      recentInvoices: Array<{
        id: string;
        invoiceNo: string;
        title: string;
        dueDate: string;
        netAmount: number;
        paidAmount: number;
        balanceAmount: number;
        status: string;
      }>;
    } | null = null;

    if (canViewFinance) {
      const invRows = await query<{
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
          WHERE "StudentId" = $1 AND "SchoolId" = $2 AND "Status" <> 'Void'
          ORDER BY "CreatedAtUtc" DESC`,
        [studentId, schoolId],
      );
      const totalGross = invRows.reduce((acc, r) => acc + Number(r.GrossAmount), 0);
      const totalDiscount = invRows.reduce((acc, r) => acc + Number(r.DiscountAmount), 0);
      const totalNet = invRows.reduce((acc, r) => acc + Number(r.NetAmount), 0);
      const totalPaid = invRows.reduce((acc, r) => acc + Number(r.PaidAmount), 0);
      const totalDue = invRows.reduce((acc, r) => acc + Number(r.BalanceAmount), 0);
      const finStatus =
        invRows.length === 0 ? 'No Invoices' : totalDue <= 0 ? 'Paid' : totalPaid > 0 ? 'Partial' : 'Unpaid';
      finance = {
        totalGross,
        totalDiscount,
        totalNet,
        totalPaid,
        totalDue,
        status: finStatus,
        recentInvoices: invRows.slice(0, 8).map((r) => ({
          id: r.Id,
          invoiceNo: r.InvoiceNo,
          title: r.Title,
          dueDate: toDateStr(r.DueDate),
          netAmount: Number(r.NetAmount),
          paidAmount: Number(r.PaidAmount),
          balanceAmount: Number(r.BalanceAmount),
          status: r.Status,
        })),
      };
    }

    const publishedMarks = await query<{
      ExaminationId: string;
      ExaminationName: string;
      ExamType: string;
      StartDate: Date | string;
      TotalObtained: string;
      MaxTotal: string;
      AnyFailed: boolean;
    }>(
      `SELECT ex."Id" AS "ExaminationId", ex."Name" AS "ExaminationName", ex."ExamType", ex."StartDate",
              SUM(CASE WHEN m."IsAbsent" THEN 0 ELSE m."MarksObtained" END)::text AS "TotalObtained",
              SUM(COALESCE(es."MaxMarks", cs."FullMarks", sub."FullMarks", 100))::text AS "MaxTotal",
              BOOL_OR(m."IsAbsent" OR m."MarksObtained" < COALESCE(es."PassMarks", cs."PassMarks", sub."PassMarks", 40)) AS "AnyFailed"
         FROM exam_marks m
         JOIN exam_subjects es ON es."Id" = m."ExamSubjectId"
         JOIN examinations ex ON ex."Id" = es."ExaminationId"
         JOIN subjects sub ON sub."Id" = es."SubjectId"
         LEFT JOIN class_subjects cs ON cs."SchoolId" = $2 AND cs."ClassRoomId" = $3 AND cs."SubjectId" = es."SubjectId"
        WHERE m."StudentId" = $1 AND m."SchoolId" = $2 AND COALESCE(m."IsPublished", false) = true
        GROUP BY ex."Id", ex."Name", ex."ExamType", ex."StartDate"
        ORDER BY ex."StartDate" DESC`,
      [studentId, schoolId, stu.ClassRoomId],
    );

    const results = publishedMarks.map((r) => {
      const total = Number(r.TotalObtained) || 0;
      const maxTotal = Number(r.MaxTotal) || 0;
      const pct = maxTotal > 0 ? Math.round((total * 1000) / maxTotal) / 10 : 0;
      let grade = 'F';
      if (pct >= 90) grade = 'A+';
      else if (pct >= 80) grade = 'A';
      else if (pct >= 70) grade = 'B+';
      else if (pct >= 60) grade = 'B';
      else if (pct >= 50) grade = 'C+';
      else if (pct >= 40) grade = 'C';
      return {
        examinationId: r.ExaminationId,
        examinationName: r.ExaminationName,
        examType: r.ExamType,
        examDate: toDateStr(r.StartDate),
        totalMarks: total,
        maxTotalMarks: maxTotal,
        percentage: pct,
        grade,
        passStatus: r.AnyFailed ? 'Fail' : 'Pass',
      };
    });

    const leaveConditions: string[] = [`l."SchoolId" = $1`];
    const leaveParams: unknown[] = [schoolId, studentId];
    if (stu.UserId) {
      leaveParams.push(stu.UserId);
      leaveConditions.push(`(l."StudentId" = $2 OR l."RequesterUserId" = $3)`);
    } else {
      leaveConditions.push(`l."StudentId" = $2`);
    }

    const leaveRows = await query<{
      Id: string;
      RequesterUserId: string;
      RequesterName: string;
      RequesterFullName: string | null;
      RequesterRole: string | null;
      RequesterPhotoUrl: string | null;
      Scope: string;
      StudentId: string | null;
      LeaveType: string;
      FromDate: Date | string;
      ToDate: Date | string;
      Reason: string;
      Status: string;
      ReviewedByUserId: string | null;
      ReviewedByName: string | null;
      ReviewedByRole: string | null;
      ReviewedByPhotoUrl: string | null;
      ReviewRemarks: string | null;
      ReviewedAtUtc: Date | null;
      CreatedAtUtc: Date;
    }>(
      `SELECT l."Id", l."RequesterUserId", l."RequesterName",
              ru."FullName" AS "RequesterFullName", ru."Role" AS "RequesterRole",
              COALESCE(
                NULLIF(ru."PhotoUrl", ''),
                (SELECT e1."PhotoUrl" FROM employees e1 WHERE e1."UserId" = ru."Id" AND NULLIF(e1."PhotoUrl", '') IS NOT NULL LIMIT 1),
                (SELECT s1."PhotoUrl" FROM students s1 WHERE s1."UserId" = ru."Id" AND NULLIF(s1."PhotoUrl", '') IS NOT NULL LIMIT 1),
                (SELECT p1."PhotoUrl" FROM parents p1 WHERE p1."UserId" = ru."Id" AND NULLIF(p1."PhotoUrl", '') IS NOT NULL LIMIT 1)
              ) AS "RequesterPhotoUrl",
              l."Scope", l."StudentId", l."LeaveType", l."FromDate", l."ToDate",
              l."Reason", l."Status", l."ReviewedByUserId",
              rev."FullName" AS "ReviewedByName", rev."Role" AS "ReviewedByRole",
              COALESCE(
                NULLIF(rev."PhotoUrl", ''),
                (SELECT e2."PhotoUrl" FROM employees e2 WHERE e2."UserId" = rev."Id" AND NULLIF(e2."PhotoUrl", '') IS NOT NULL LIMIT 1)
              ) AS "ReviewedByPhotoUrl",
              l."ReviewRemarks", l."ReviewedAtUtc", l."CreatedAtUtc"
         FROM leave_requests l
         LEFT JOIN app_users ru ON ru."Id" = l."RequesterUserId"
         LEFT JOIN app_users rev ON rev."Id" = l."ReviewedByUserId"
        WHERE ${leaveConditions.join(' AND ')}
        ORDER BY l."CreatedAtUtc" DESC`,
      leaveParams,
    );

    res.json({
      student: {
        id: stu.Id,
        userId: stu.UserId,
        portalUsername: stu.PortalUsername,
        portalEmail: stu.PortalEmail,
        admissionNo: stu.AdmissionNo,
        firstName: stu.FirstName,
        lastName: stu.LastName,
        fullName: `${stu.FirstName} ${stu.LastName}`,
        gender: stu.Gender,
        dateOfBirth: toDateStr(stu.DateOfBirth),
        className: stu.ClassName,
        sectionName: stu.SectionName,
        rollNo: stu.RollNo,
        guardianName: stu.GuardianName,
        guardianPhone: stu.GuardianPhone,
        photoUrl: stu.PhotoUrl ?? null,
        status: stu.Status,
        classTeacherName: stu.ClassTeacherName,
        classTeacherPhotoUrl: stu.ClassTeacherPhotoUrl ?? null,
        admittedAt: new Date(stu.CreatedAtUtc).toISOString(),
      },
      parents: parentRows.map((p) => ({
        id: p.Id,
        fullName: p.FullName,
        phone: p.Phone,
        email: p.Email,
        occupation: p.Occupation ?? undefined,
        relationship: p.Relationship,
        isPrimary: p.IsPrimary,
        photoUrl: p.PhotoUrl ?? null,
      })),
      attendance: {
        totalDays,
        presentCount,
        absentCount,
        lateCount,
        excusedCount,
        attendanceRate:
          totalDays > 0 ? Math.round(((presentCount + lateCount) * 1000) / totalDays) / 10 : null,
        recent: recentAtt.map((a) => ({
          id: a.Id,
          date: toDateStr(a.AttendanceDate),
          status: a.Status,
          remarks: a.Remarks ?? undefined,
        })),
      },
      canViewFinance,
      finance,
      results,
      leaves: leaveRows.map((l) => ({
        id: l.Id,
        requesterName: l.RequesterFullName || l.RequesterName,
        requesterRole: l.RequesterRole ? String(l.RequesterRole).toLowerCase() : undefined,
        requesterPhotoUrl: l.RequesterPhotoUrl ?? null,
        studentId: l.StudentId ?? stu.Id,
        studentName: `${stu.FirstName} ${stu.LastName}`,
        studentPhotoUrl: stu.PhotoUrl ?? null,
        studentClass: `${stu.ClassName} · ${stu.SectionName}`,
        scope: l.Scope,
        leaveType: l.LeaveType,
        fromDate: toDateStr(l.FromDate),
        toDate: toDateStr(l.ToDate),
        reason: l.Reason,
        status: l.Status,
        reviewedByName: l.ReviewedByName ?? null,
        reviewedByRole: l.ReviewedByRole ? String(l.ReviewedByRole).toLowerCase() : null,
        reviewedByPhotoUrl: l.ReviewedByPhotoUrl ?? null,
        reviewRemarks: l.ReviewRemarks ?? null,
        reviewedAt: l.ReviewedAtUtc ? new Date(l.ReviewedAtUtc).toISOString() : null,
        createdAt: new Date(l.CreatedAtUtc).toISOString(),
      })),
    });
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
      `SELECT p."Id", p."FullName", p."Phone", p."Email",
              COALESCE(NULLIF(p."PhotoUrl", ''), u."PhotoUrl") AS "PhotoUrl", p."Occupation",
              (SELECT COUNT(*) FROM student_parents sp WHERE sp."ParentId" = p."Id")::text AS "LinkedStudentCount"
         FROM parents p
         LEFT JOIN app_users u ON u."Id" = p."UserId"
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
        const username = assertValidUsername(String(body.portalLogin.username));
        const parentPassword = assertPasswordPolicy(String(body.portalLogin.password ?? ''), 8);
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
        const hash = await hashPassword(parentPassword);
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
              c."Name" AS "ClassName", sec."Name" AS "SectionName", st."RollNo",
              COALESCE(NULLIF(st."PhotoUrl", ''), su."PhotoUrl") AS "PhotoUrl",
              (SELECT COUNT(*) FROM attendance_records a WHERE a."StudentId" = st."Id")::text AS "AttTotal",
              (SELECT COUNT(*) FROM attendance_records a WHERE a."StudentId" = st."Id" AND a."Status" IN ('Present','Late'))::text AS "AttPresent",
              COALESCE((SELECT SUM(i."BalanceAmount") FROM student_fee_invoices i WHERE i."StudentId" = st."Id" AND i."Status" <> 'Void'), 0)::text AS "PendingFeeAmount"
         FROM student_parents sp
         JOIN parents p ON p."Id" = sp."ParentId"
         JOIN students st ON st."Id" = sp."StudentId"
         JOIN class_rooms c ON c."Id" = st."ClassRoomId"
         JOIN sections sec ON sec."Id" = st."SectionId"
         LEFT JOIN app_users su ON su."Id" = st."UserId"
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
