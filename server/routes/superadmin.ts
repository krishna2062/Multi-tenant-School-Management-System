import crypto from 'node:crypto';
import { Router } from 'express';
import { query, queryOne, withTransaction } from '../db.ts';
import {
  assertPasswordPolicy,
  assertUuid,
  assertValidUsername,
  asyncHandler,
  type AuthenticatedRequest,
  type DbUserJoinedRow,
  hashPassword,
  HttpError,
  invalidateSchoolAuthCache,
  invalidateUserAuthCache,
  mapUserProfile,
  requireAuth,
  requireRoles,
  revokeAllSchoolRefreshTokens,
  revokeAllUserRefreshTokens,
  validateImageDataUrl,
  writeAuditLog,
} from '../security.ts';

export const superAdminRouter = Router();
superAdminRouter.use(requireAuth, requireRoles('superadmin'));

superAdminRouter.get(
  '/dashboard/summary',
  asyncHandler(async (_req, res) => {
    const row = await queryOne<{
      totalSchools: string;
      activeSchools: string;
      suspendedSchools: string;
      activeSubscriptionsCount: string;
      totalSchoolAdmins: string;
      totalTeachersAllSchools: string;
      totalStudentsAllSchools: string;
      totalParentsAllSchools: string;
    }>(`
      SELECT
        (SELECT COUNT(*) FROM school_tenants)::text AS "totalSchools",
        (SELECT COUNT(*) FROM school_tenants WHERE "Status" = 'Active')::text AS "activeSchools",
        (SELECT COUNT(*) FROM school_tenants WHERE "Status" = 'Suspended')::text AS "suspendedSchools",
        (SELECT COUNT(*) FROM school_tenants WHERE "Status" <> 'Suspended')::text AS "activeSubscriptionsCount",
        (SELECT COUNT(*) FROM app_users WHERE "Role" = 'Admin')::text AS "totalSchoolAdmins",
        (SELECT COUNT(*) FROM app_users WHERE "Role" = 'Teacher')::text AS "totalTeachersAllSchools",
        (SELECT COUNT(*) FROM students)::text AS "totalStudentsAllSchools",
        (SELECT COUNT(*) FROM parents)::text AS "totalParentsAllSchools"
    `);

    res.json({
      totalSchools: Number(row?.totalSchools ?? 0),
      activeSchools: Number(row?.activeSchools ?? 0),
      suspendedSchools: Number(row?.suspendedSchools ?? 0),
      totalSchoolAdmins: Number(row?.totalSchoolAdmins ?? 0),
      totalStudentsAllSchools: Number(row?.totalStudentsAllSchools ?? 0),
      totalTeachersAllSchools: Number(row?.totalTeachersAllSchools ?? 0),
      totalParentsAllSchools: Number(row?.totalParentsAllSchools ?? 0),
      activeSubscriptionsCount: Number(row?.activeSubscriptionsCount ?? 0),
    });
  }),
);

superAdminRouter.get(
  '/schools',
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 10));
    const search = String(req.query.search ?? '').trim();
    const status = String(req.query.status ?? '').trim();

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (search) {
      params.push(`%${search}%`);
      const p = `$${params.length}`;
      conditions.push(
        `(s."SchoolCode" ILIKE ${p} OR s."SchoolName" ILIKE ${p} OR s."Email" ILIKE ${p})`,
      );
    }

    if (status && ['Active', 'Suspended', 'Trial'].includes(status)) {
      params.push(status);
      conditions.push(`s."Status" = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRow = await queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM school_tenants s ${whereClause}`,
      params,
    );
    const totalCount = Number(countRow?.count ?? 0);

    const limitParam = params.length + 1;
    const offsetParam = params.length + 2;
    const rows = await query<{
      Id: string;
      SchoolCode: string;
      SchoolName: string;
      PortalTitle: string;
      Address: string;
      Phone: string;
      Email: string;
      SubscriptionPlan: string;
      MaxStudents: number;
      DateCalendarMode: string;
      ActiveSessionName: string;
      Status: string;
      LogoUrl: string | null;
      PanNo: string | null;
      BillPrefix: string | null;
      BillFormat: string | null;
      ResultFormat: string | null;
      ResultHeaderNote: string | null;
      PrincipalName: string | null;
      CreatedAtUtc: Date;
      PrimaryAdminUsername: string | null;
      PrimaryAdminName: string | null;
      PrimaryAdminEmail: string | null;
      StudentCount: string;
      TeacherCount: string;
      ParentCount: string;
    }>(
      `SELECT s."Id", s."SchoolCode", s."SchoolName", s."PortalTitle", s."Address", s."Phone",
              s."Email", s."SubscriptionPlan", s."MaxStudents", s."DateCalendarMode",
              s."ActiveSessionName", s."Status", s."LogoUrl", s."PanNo", s."BillPrefix",
              s."BillFormat", s."ResultFormat", s."ResultHeaderNote", s."PrincipalName", s."CreatedAtUtc",
              pa."Username" AS "PrimaryAdminUsername",
              pa."FullName" AS "PrimaryAdminName",
              pa."Email" AS "PrimaryAdminEmail",
              (SELECT COUNT(*) FROM students st WHERE st."SchoolId" = s."Id")::text AS "StudentCount",
              (SELECT COUNT(*) FROM app_users t WHERE t."SchoolId" = s."Id" AND t."Role" = 'Teacher')::text AS "TeacherCount",
              (SELECT COUNT(*) FROM parents p WHERE p."SchoolId" = s."Id")::text AS "ParentCount"
         FROM school_tenants s
         LEFT JOIN LATERAL (
           SELECT u."Username", u."FullName", u."Email"
             FROM app_users u
            WHERE u."SchoolId" = s."Id" AND u."Role" = 'Admin'
            ORDER BY u."CreatedAtUtc" ASC
            LIMIT 1
         ) pa ON true
         ${whereClause}
         ORDER BY s."CreatedAtUtc" DESC
         LIMIT $${limitParam} OFFSET $${offsetParam}`,
      [...params, pageSize, (page - 1) * pageSize],
    );

    res.json({
      items: rows.map((s) => ({
        id: s.Id,
        schoolCode: s.SchoolCode,
        schoolName: s.SchoolName,
        portalTitle: s.PortalTitle || s.SchoolName,
        address: s.Address,
        phone: s.Phone,
        email: s.Email,
        subscriptionPlan: s.SubscriptionPlan,
        maxStudents: Number(s.MaxStudents),
        dateCalendarMode: s.DateCalendarMode === 'AD' ? 'AD' : 'BS',
        activeSessionName: s.ActiveSessionName,
        logoUrl: s.LogoUrl ?? null,
        panNo: s.PanNo ?? null,
        billPrefix: s.BillPrefix || 'BILL',
        billFormat: s.BillFormat || 'standard',
        resultFormat: s.ResultFormat || 'standard',
        resultHeaderNote: s.ResultHeaderNote ?? null,
        principalName: s.PrincipalName ?? null,
        primaryAdminUsername: s.PrimaryAdminUsername ?? '—',
        primaryAdminName: s.PrimaryAdminName ?? 'Unassigned',
        primaryAdminEmail: s.PrimaryAdminEmail ?? '—',
        studentCount: Number(s.StudentCount),
        teacherCount: Number(s.TeacherCount),
        parentCount: Number(s.ParentCount),
        status: s.Status,
        createdAt: new Date(s.CreatedAtUtc).toISOString(),
      })),
      totalCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    });
  }),
);

superAdminRouter.post(
  '/schools',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = req.body ?? {};
    const schoolCode = String(body.schoolCode ?? '').trim().toUpperCase();
    const schoolName = String(body.schoolName ?? '').trim();
    const portalTitle = String(body.portalTitle ?? '').trim();
    const address = String(body.address ?? '').trim();
    const phone = String(body.phone ?? '').trim();
    const email = String(body.email ?? '').trim();
    const subscriptionPlan = String(body.subscriptionPlan ?? 'Standard').trim();
    const maxStudents = Number(body.maxStudents) || 1000;
    const dateCalendarMode = body.dateCalendarMode === 'AD' ? 'AD' : 'BS';
    const activeSessionName = String(body.activeSessionName ?? '2082/2083').trim();
    const adminFullName = String(body.adminFullName ?? '').trim();
    const adminUsername = String(body.adminUsername ?? '').trim();
    const adminEmail = String(body.adminEmail ?? '').trim();
    const adminPhone = body.adminPhone ? String(body.adminPhone).trim() : null;
    const adminPassword = String(body.adminPassword ?? '');
    const mustChangePassword = Boolean(body.mustChangePassword);
    const logoUrl = validateImageDataUrl(body.logoUrl, 'School logo');
    const panNo = body.panNo ? String(body.panNo).trim() : null;
    const billPrefix =
      String(body.billPrefix ?? 'BILL')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '')
        .slice(0, 16) || 'BILL';
    const billFormat = ['standard', 'modern', 'compact'].includes(String(body.billFormat ?? ''))
      ? String(body.billFormat)
      : 'standard';
    const resultFormat = ['standard', 'detailed', 'compact'].includes(String(body.resultFormat ?? ''))
      ? String(body.resultFormat)
      : 'standard';
    const resultHeaderNote = body.resultHeaderNote ? String(body.resultHeaderNote).trim() : null;
    const principalName = body.principalName ? String(body.principalName).trim() : null;

    if (!schoolCode || !schoolName || !adminUsername || !adminPassword) {
      throw new HttpError(400, 'School code, school name, admin username, and admin password are required.', 'VALIDATION_ERROR');
    }
    assertValidUsername(adminUsername);
    assertPasswordPolicy(adminPassword, 8);
    if (!logoUrl) {
      throw new HttpError(400, 'School logo is required when registering a school.', 'LOGO_REQUIRED');
    }

    const existingSchool = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM school_tenants WHERE UPPER("SchoolCode") = $1 LIMIT 1',
      [schoolCode],
    );
    if (existingSchool) {
      throw new HttpError(409, `School code '${body.schoolCode}' already exists.`, 'DUPLICATE_SCHOOL_CODE');
    }

    const normalizedAdminUsername = adminUsername.toUpperCase();
    const existingAdmin = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM app_users WHERE "NormalizedUsername" = $1 LIMIT 1',
      [normalizedAdminUsername],
    );
    if (existingAdmin) {
      throw new HttpError(409, `Username '${adminUsername}' is already taken.`, 'DUPLICATE_USERNAME');
    }

    const schoolId = crypto.randomUUID();
    const adminId = crypto.randomUUID();
    const deptId = crypto.randomUUID();
    const now = new Date();
    const passwordHash = await hashPassword(adminPassword);
    const actor = req.currentUser!;

    await withTransaction(async (client) => {
      await query(
        `INSERT INTO school_tenants (
          "Id", "SchoolCode", "SchoolName", "PortalTitle", "Tagline", "Address", "Phone", "Email",
          "CurrencyCode", "DateCalendarMode", "ActiveSessionName", "SubscriptionPlan", "MaxStudents",
          "Status", "LogoUrl", "PanNo", "BillPrefix", "BillFormat", "ResultFormat", "ResultHeaderNote",
          "PrincipalName", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'Active',$14,$15,$16,$17,$18,$19,$20,$21)`,
        [
          schoolId,
          schoolCode,
          schoolName,
          portalTitle || schoolName,
          'School Management Portal',
          address,
          phone,
          email,
          'NPR',
          dateCalendarMode,
          activeSessionName,
          subscriptionPlan,
          maxStudents,
          logoUrl,
          panNo,
          billPrefix,
          billFormat,
          resultFormat,
          resultHeaderNote,
          principalName,
          now,
        ],
        client,
      );

      await query(
        `INSERT INTO app_users (
          "Id", "SchoolId", "Username", "NormalizedUsername", "Email", "FullName", "Phone",
          "PasswordHash", "Role", "IsActive", "MustChangePassword", "CreatedByUserId", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Admin',true,$9,$10,$11)`,
        [
          adminId,
          schoolId,
          adminUsername,
          normalizedAdminUsername,
          adminEmail,
          adminFullName,
          adminPhone,
          passwordHash,
          mustChangePassword,
          actor.userId,
          now,
        ],
        client,
      );

      await query(
        `INSERT INTO departments ("Id", "SchoolId", "Name", "Description", "CreatedAtUtc")
         VALUES ($1, $2, 'Academics', 'Teaching & Faculty Department', $3)`,
        [deptId, schoolId, now],
        client,
      );

      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: 'CREATE_SCHOOL_AND_ADMIN',
          targetType: 'SchoolTenant',
          targetLabel: `${schoolCode} (${adminUsername})`,
          schoolId,
          schoolName,
          ipAddress: actor.ipAddress,
        },
        client,
      );
    });

    res.json({
      id: schoolId,
      schoolCode,
      schoolName,
      portalTitle: portalTitle || schoolName,
      address,
      phone,
      email,
      subscriptionPlan,
      maxStudents,
      dateCalendarMode,
      activeSessionName,
      logoUrl,
      panNo,
      billPrefix,
      billFormat,
      resultFormat,
      resultHeaderNote,
      principalName,
      primaryAdminUsername: adminUsername,
      primaryAdminName: adminFullName,
      primaryAdminEmail: adminEmail,
      studentCount: 0,
      teacherCount: 0,
      parentCount: 0,
      status: 'Active',
      createdAt: now.toISOString(),
    });
  }),
);

superAdminRouter.put(
  '/schools/:schoolId',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = assertUuid(req.params.schoolId, 'school ID');
    const body = req.body ?? {};
    const existing = await queryOne<{
      Id: string;
      SchoolCode: string;
      Status: string;
      CreatedAtUtc: Date;
    }>('SELECT "Id", "SchoolCode", "Status", "CreatedAtUtc" FROM school_tenants WHERE "Id" = $1', [
      schoolId,
    ]);
    if (!existing) {
      throw new HttpError(404, 'School not found.', 'NOT_FOUND');
    }

    const schoolName = String(body.schoolName ?? '').trim();
    const portalTitle = String(body.portalTitle ?? '').trim();
    const address = String(body.address ?? '').trim();
    const phone = String(body.phone ?? '').trim();
    const email = String(body.email ?? '').trim();
    const subscriptionPlan = String(body.subscriptionPlan ?? '').trim();
    const maxStudents = Number(body.maxStudents) || 1000;
    const dateCalendarMode = body.dateCalendarMode === 'AD' ? 'AD' : 'BS';
    const activeSessionName = String(body.activeSessionName ?? '').trim();
    const hasLogoField = Object.prototype.hasOwnProperty.call(body, 'logoUrl');
    const validatedLogo = hasLogoField ? validateImageDataUrl(body.logoUrl, 'School logo') : null;
    const panNo = body.panNo !== undefined ? String(body.panNo ?? '').trim() || null : undefined;
    const billPrefix =
      body.billPrefix !== undefined
        ? String(body.billPrefix ?? '')
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9-]/g, '')
            .slice(0, 16) || 'BILL'
        : undefined;
    const billFormat = ['standard', 'modern', 'compact'].includes(String(body.billFormat ?? ''))
      ? String(body.billFormat)
      : undefined;
    const resultFormat = ['standard', 'detailed', 'compact'].includes(String(body.resultFormat ?? ''))
      ? String(body.resultFormat)
      : undefined;
    const resultHeaderNote =
      body.resultHeaderNote !== undefined
        ? String(body.resultHeaderNote ?? '').trim() || null
        : undefined;
    const principalName =
      body.principalName !== undefined
        ? String(body.principalName ?? '').trim() || null
        : undefined;
    const now = new Date();
    const actor = req.currentUser!;

    await withTransaction(async (client) => {
      await query(
        `UPDATE school_tenants
            SET "SchoolName" = $1, "PortalTitle" = $2, "Address" = $3, "Phone" = $4,
                "Email" = $5, "SubscriptionPlan" = $6, "MaxStudents" = $7,
                "DateCalendarMode" = $8, "ActiveSessionName" = $9,
                "LogoUrl" = CASE WHEN $10 THEN $11 ELSE "LogoUrl" END,
                "PanNo" = CASE WHEN $12 THEN $13 ELSE "PanNo" END,
                "BillPrefix" = COALESCE($14, "BillPrefix"),
                "BillFormat" = COALESCE($15, "BillFormat"),
                "ResultFormat" = COALESCE($16, "ResultFormat"),
                "ResultHeaderNote" = CASE WHEN $17 THEN $18 ELSE "ResultHeaderNote" END,
                "PrincipalName" = CASE WHEN $19 THEN $20 ELSE "PrincipalName" END,
                "UpdatedAtUtc" = $21
          WHERE "Id" = $22`,
        [
          schoolName,
          portalTitle || schoolName,
          address,
          phone,
          email,
          subscriptionPlan,
          maxStudents,
          dateCalendarMode,
          activeSessionName,
          hasLogoField,
          validatedLogo,
          panNo !== undefined,
          panNo ?? null,
          billPrefix ?? null,
          billFormat ?? null,
          resultFormat ?? null,
          resultHeaderNote !== undefined,
          resultHeaderNote ?? null,
          principalName !== undefined,
          principalName ?? null,
          now,
          schoolId,
        ],
        client,
      );

      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: 'UPDATE_SCHOOL',
          targetType: 'SchoolTenant',
          targetLabel: existing.SchoolCode,
          schoolId,
          schoolName,
          ipAddress: actor.ipAddress,
        },
        client,
      );
    });

    const stats = await queryOne<{
      PrimaryAdminUsername: string | null;
      PrimaryAdminName: string | null;
      PrimaryAdminEmail: string | null;
      StudentCount: string;
      TeacherCount: string;
      ParentCount: string;
    }>(
      `SELECT
        (SELECT "Username" FROM app_users WHERE "SchoolId" = $1 AND "Role" = 'Admin' ORDER BY "CreatedAtUtc" ASC LIMIT 1) AS "PrimaryAdminUsername",
        (SELECT "FullName" FROM app_users WHERE "SchoolId" = $1 AND "Role" = 'Admin' ORDER BY "CreatedAtUtc" ASC LIMIT 1) AS "PrimaryAdminName",
        (SELECT "Email" FROM app_users WHERE "SchoolId" = $1 AND "Role" = 'Admin' ORDER BY "CreatedAtUtc" ASC LIMIT 1) AS "PrimaryAdminEmail",
        (SELECT COUNT(*) FROM students WHERE "SchoolId" = $1)::text AS "StudentCount",
        (SELECT COUNT(*) FROM app_users WHERE "SchoolId" = $1 AND "Role" = 'Teacher')::text AS "TeacherCount",
        (SELECT COUNT(*) FROM parents WHERE "SchoolId" = $1)::text AS "ParentCount"`,
      [schoolId],
    );

    const reloaded = await queryOne<{
      LogoUrl: string | null;
      PanNo: string | null;
      BillPrefix: string | null;
      BillFormat: string | null;
      ResultFormat: string | null;
      ResultHeaderNote: string | null;
      PrincipalName: string | null;
    }>(
      'SELECT "LogoUrl", "PanNo", "BillPrefix", "BillFormat", "ResultFormat", "ResultHeaderNote", "PrincipalName" FROM school_tenants WHERE "Id" = $1',
      [schoolId],
    );

    res.json({
      id: schoolId,
      schoolCode: existing.SchoolCode,
      schoolName,
      portalTitle: portalTitle || schoolName,
      address,
      phone,
      email,
      subscriptionPlan,
      maxStudents,
      dateCalendarMode,
      activeSessionName,
      logoUrl: reloaded?.LogoUrl ?? null,
      panNo: reloaded?.PanNo ?? null,
      billPrefix: reloaded?.BillPrefix || 'BILL',
      billFormat: reloaded?.BillFormat || 'standard',
      resultFormat: reloaded?.ResultFormat || 'standard',
      resultHeaderNote: reloaded?.ResultHeaderNote ?? null,
      principalName: reloaded?.PrincipalName ?? null,
      primaryAdminUsername: stats?.PrimaryAdminUsername ?? '—',
      primaryAdminName: stats?.PrimaryAdminName ?? 'Unassigned',
      primaryAdminEmail: stats?.PrimaryAdminEmail ?? '—',
      studentCount: Number(stats?.StudentCount ?? 0),
      teacherCount: Number(stats?.TeacherCount ?? 0),
      parentCount: Number(stats?.ParentCount ?? 0),
      status: existing.Status,
      createdAt: new Date(existing.CreatedAtUtc).toISOString(),
    });
  }),
);

superAdminRouter.patch(
  '/schools/:schoolId/status',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = assertUuid(req.params.schoolId, 'school ID');
    const status = String(req.body?.status ?? '').trim();
    if (!['Active', 'Suspended', 'Trial'].includes(status)) {
      throw new HttpError(400, `Invalid school status '${status}'.`, 'INVALID_STATUS');
    }

    const school = await queryOne<{ Id: string; SchoolCode: string; SchoolName: string }>(
      'SELECT "Id", "SchoolCode", "SchoolName" FROM school_tenants WHERE "Id" = $1',
      [schoolId],
    );
    if (!school) {
      throw new HttpError(404, 'School not found.', 'NOT_FOUND');
    }

    const actor = req.currentUser!;
    await withTransaction(async (client) => {
      await query(
        'UPDATE school_tenants SET "Status" = $1, "UpdatedAtUtc" = $2 WHERE "Id" = $3',
        [status, new Date(), schoolId],
        client,
      );
      if (status === 'Suspended') {
        await revokeAllSchoolRefreshTokens(schoolId, client);
      }
      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: `UPDATE_SCHOOL_STATUS_${status.toUpperCase()}`,
          targetType: 'SchoolTenant',
          targetLabel: school.SchoolCode,
          schoolId: school.Id,
          schoolName: school.SchoolName,
          ipAddress: actor.ipAddress,
        },
        client,
      );
    });

    invalidateSchoolAuthCache(schoolId);
    res.status(204).send();
  }),
);

superAdminRouter.delete(
  '/schools/:schoolId',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = assertUuid(req.params.schoolId, 'school ID');
    const school = await queryOne<{ Id: string; SchoolCode: string; SchoolName: string }>(
      'SELECT "Id", "SchoolCode", "SchoolName" FROM school_tenants WHERE "Id" = $1',
      [schoolId],
    );
    if (!school) {
      throw new HttpError(404, 'School not found.', 'NOT_FOUND');
    }

    const actor = req.currentUser!;
    await withTransaction(async (client) => {
      await revokeAllSchoolRefreshTokens(schoolId, client);
      const tables = [
        'payment_records',
        'student_fee_invoices',
        'discount_rules',
        'fee_structures',
        'expense_records',
        'payroll_records',
        'employee_documents',
        'employee_attendance',
        'exam_marks',
        'exam_routines',
        'exam_subjects',
        'examinations',
        'attendance_records',
        'student_parents',
        'homeworks',
        'timetable_slots',
        'class_subjects',
        'leave_requests',
        'notice_reads',
        'notices',
        'students',
        'parents',
        'employees',
        'departments',
        'sections',
        'class_rooms',
        'subjects',
        'academic_sessions',
        'app_users',
      ];
      for (const tbl of tables) {
        await query(`DELETE FROM ${tbl} WHERE "SchoolId" = $1`, [schoolId], client);
      }
      await query('DELETE FROM school_tenants WHERE "Id" = $1', [schoolId], client);
      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: 'DELETE_SCHOOL',
          targetType: 'SchoolTenant',
          targetLabel: school.SchoolCode,
          schoolId: null,
          schoolName: school.SchoolName,
          ipAddress: actor.ipAddress,
        },
        client,
      );
    });

    invalidateSchoolAuthCache(schoolId);
    res.status(204).send();
  }),
);

superAdminRouter.get(
  '/school-admins',
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 10));
    const search = String(req.query.search ?? '').trim();
    const schoolId = String(req.query.schoolId ?? '').trim();

    const conditions: string[] = [`u."Role" = 'Admin'`];
    const params: unknown[] = [];

    if (schoolId) {
      assertUuid(schoolId, 'schoolId');
      params.push(schoolId);
      conditions.push(`u."SchoolId" = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const p = `$${params.length}`;
      conditions.push(
        `(u."Username" ILIKE ${p} OR u."FullName" ILIKE ${p} OR u."Email" ILIKE ${p} OR COALESCE(s."SchoolName",'') ILIKE ${p})`,
      );
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const countRow = await queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS count
         FROM app_users u
         LEFT JOIN school_tenants s ON s."Id" = u."SchoolId"
         ${whereClause}`,
      params,
    );
    const totalCount = Number(countRow?.count ?? 0);

    const limitParam = params.length + 1;
    const offsetParam = params.length + 2;
    const rows = await query<DbUserJoinedRow>(
      `SELECT u."Id", u."SchoolId", s."SchoolCode", s."SchoolName", s."Status" AS "SchoolStatus",
              u."Username", u."NormalizedUsername", u."Email", u."FullName", u."Phone",
              u."PasswordHash", u."Role", u."IsActive", u."MustChangePassword", u."LastLoginAtUtc"
         FROM app_users u
         LEFT JOIN school_tenants s ON s."Id" = u."SchoolId"
         ${whereClause}
         ORDER BY u."CreatedAtUtc" DESC
         LIMIT $${limitParam} OFFSET $${offsetParam}`,
      [...params, pageSize, (page - 1) * pageSize],
    );

    res.json({
      items: rows.map(mapUserProfile),
      totalCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    });
  }),
);

superAdminRouter.post(
  '/school-admins',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = req.body ?? {};
    const schoolId = assertUuid(String(body.schoolId ?? ''), 'schoolId');
    const username = assertValidUsername(String(body.username ?? ''));
    const email = String(body.email ?? '').trim();
    const fullName = String(body.fullName ?? '').trim();
    const phone = body.phone ? String(body.phone).trim() : null;
    const password = assertPasswordPolicy(String(body.password ?? ''), 8);
    const mustChangePassword = Boolean(body.mustChangePassword);

    if (!fullName) {
      throw new HttpError(400, 'Full name, username, and password are required.', 'VALIDATION_ERROR');
    }

    const school = await queryOne<{ Id: string; SchoolCode: string; SchoolName: string; Status: string }>(
      'SELECT "Id", "SchoolCode", "SchoolName", "Status" FROM school_tenants WHERE "Id" = $1',
      [schoolId],
    );
    if (!school) {
      throw new HttpError(404, 'Target school not found.', 'NOT_FOUND');
    }

    const normalized = username.toUpperCase();
    const dup = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM app_users WHERE "NormalizedUsername" = $1 LIMIT 1',
      [normalized],
    );
    if (dup) {
      throw new HttpError(409, `Username '${username}' already exists.`, 'DUPLICATE_USERNAME');
    }

    const id = crypto.randomUUID();
    const now = new Date();
    const passwordHash = await hashPassword(password);
    const actor = req.currentUser!;

    await withTransaction(async (client) => {
      await query(
        `INSERT INTO app_users (
          "Id", "SchoolId", "Username", "NormalizedUsername", "Email", "FullName", "Phone",
          "PasswordHash", "Role", "IsActive", "MustChangePassword", "CreatedByUserId", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Admin',true,$9,$10,$11)`,
        [
          id,
          school.Id,
          username,
          normalized,
          email,
          fullName,
          phone,
          passwordHash,
          mustChangePassword,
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
          action: 'CREATE_SCHOOL_ADMIN',
          targetType: 'AppUser',
          targetLabel: username,
          schoolId: school.Id,
          schoolName: school.SchoolName,
          ipAddress: actor.ipAddress,
        },
        client,
      );
    });

    res.json(
      mapUserProfile({
        Id: id,
        SchoolId: school.Id,
        SchoolCode: school.SchoolCode,
        SchoolName: school.SchoolName,
        SchoolStatus: school.Status,
        Username: username,
        NormalizedUsername: normalized,
        Email: email,
        FullName: fullName,
        Phone: phone,
        PasswordHash: '',
        Role: 'Admin',
        IsActive: true,
        MustChangePassword: mustChangePassword,
        LastLoginAtUtc: null,
      }),
    );
  }),
);

superAdminRouter.put(
  '/school-admins/:userId',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const userId = assertUuid(req.params.userId, 'userId');
    const body = req.body ?? {};
    const existing = await queryOne<DbUserJoinedRow>(
      `SELECT u.*, s."SchoolCode", s."SchoolName", s."Status" AS "SchoolStatus"
         FROM app_users u
         LEFT JOIN school_tenants s ON s."Id" = u."SchoolId"
        WHERE u."Id" = $1 AND u."Role" = 'Admin'`,
      [userId],
    );
    if (!existing) {
      throw new HttpError(404, 'School Admin account not found.', 'NOT_FOUND');
    }

    const username = String(body.username ?? '').trim();
    const fullName = String(body.fullName ?? '').trim();
    const email = String(body.email ?? '').trim();
    const phone = body.phone ? String(body.phone).trim() : null;
    const normalized = username.toUpperCase();

    const dup = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM app_users WHERE "Id" <> $1 AND "NormalizedUsername" = $2 LIMIT 1',
      [userId, normalized],
    );
    if (dup) {
      throw new HttpError(409, `Username '${username}' already exists.`, 'DUPLICATE_USERNAME');
    }

    const actor = req.currentUser!;
    await withTransaction(async (client) => {
      await query(
        `UPDATE app_users
            SET "FullName" = $1, "Username" = $2, "NormalizedUsername" = $3,
                "Email" = $4, "Phone" = $5, "UpdatedAtUtc" = $6
          WHERE "Id" = $7`,
        [fullName, username, normalized, email, phone, new Date(), userId],
        client,
      );
      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: 'UPDATE_SCHOOL_ADMIN',
          targetType: 'AppUser',
          targetLabel: username,
          schoolId: existing.SchoolId,
          schoolName: existing.SchoolName,
          ipAddress: actor.ipAddress,
        },
        client,
      );
    });

    res.json(
      mapUserProfile({
        ...existing,
        Username: username,
        NormalizedUsername: normalized,
        FullName: fullName,
        Email: email,
        Phone: phone,
      }),
    );
  }),
);

superAdminRouter.delete(
  '/school-admins/:userId',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const userId = assertUuid(req.params.userId, 'userId');
    const existing = await queryOne<{
      Id: string;
      Username: string;
      SchoolId: string | null;
      SchoolName: string | null;
    }>(
      `SELECT u."Id", u."Username", u."SchoolId", s."SchoolName"
         FROM app_users u
         LEFT JOIN school_tenants s ON s."Id" = u."SchoolId"
        WHERE u."Id" = $1 AND u."Role" = 'Admin'`,
      [userId],
    );
    if (!existing) {
      throw new HttpError(404, 'School Admin account not found.', 'NOT_FOUND');
    }

    const actor = req.currentUser!;
    await withTransaction(async (client) => {
      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: 'DELETE_SCHOOL_ADMIN',
          targetType: 'AppUser',
          targetLabel: existing.Username,
          schoolId: existing.SchoolId,
          schoolName: existing.SchoolName,
          ipAddress: actor.ipAddress,
        },
        client,
      );
      await revokeAllUserRefreshTokens(userId, client);
      await query('DELETE FROM app_users WHERE "Id" = $1', [userId], client);
    });

    invalidateUserAuthCache(userId);
    res.status(204).send();
  }),
);

superAdminRouter.patch(
  '/school-admins/:userId/reset-password',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const userId = assertUuid(req.params.userId, 'userId');
    const newPassword = assertPasswordPolicy(String(req.body?.newPassword ?? ''), 8);
    const mustChangePassword = Boolean(req.body?.mustChangePassword);

    const existing = await queryOne<{
      Id: string;
      Username: string;
      SchoolId: string | null;
      SchoolName: string | null;
    }>(
      `SELECT u."Id", u."Username", u."SchoolId", s."SchoolName"
         FROM app_users u
         LEFT JOIN school_tenants s ON s."Id" = u."SchoolId"
        WHERE u."Id" = $1 AND u."Role" = 'Admin'`,
      [userId],
    );
    if (!existing) {
      throw new HttpError(404, 'School Admin account not found.', 'NOT_FOUND');
    }

    const nextHash = await hashPassword(newPassword);
    const actor = req.currentUser!;

    await withTransaction(async (client) => {
      await query(
        `UPDATE app_users
            SET "PasswordHash" = $1, "MustChangePassword" = $2, "UpdatedAtUtc" = $3
          WHERE "Id" = $4`,
        [nextHash, mustChangePassword, new Date(), userId],
        client,
      );
      await revokeAllUserRefreshTokens(userId, client);
      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: 'RESET_SCHOOL_ADMIN_PASSWORD',
          targetType: 'AppUser',
          targetLabel: existing.Username,
          schoolId: existing.SchoolId,
          schoolName: existing.SchoolName,
          ipAddress: actor.ipAddress,
        },
        client,
      );
    });

    invalidateUserAuthCache(userId);
    res.status(204).send();
  }),
);

superAdminRouter.patch(
  '/school-admins/:userId/status',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const userId = assertUuid(req.params.userId, 'userId');
    const isActive = Boolean(req.body?.isActive);
    const existing = await queryOne<{
      Id: string;
      Username: string;
      SchoolId: string | null;
      SchoolName: string | null;
    }>(
      `SELECT u."Id", u."Username", u."SchoolId", s."SchoolName"
         FROM app_users u
         LEFT JOIN school_tenants s ON s."Id" = u."SchoolId"
        WHERE u."Id" = $1 AND u."Role" = 'Admin'`,
      [userId],
    );
    if (!existing) {
      throw new HttpError(404, 'School Admin account not found.', 'NOT_FOUND');
    }

    const actor = req.currentUser!;
    await withTransaction(async (client) => {
      await query(
        'UPDATE app_users SET "IsActive" = $1, "UpdatedAtUtc" = $2 WHERE "Id" = $3',
        [isActive, new Date(), userId],
        client,
      );
      if (!isActive) {
        await revokeAllUserRefreshTokens(userId, client);
      }
      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: isActive ? 'ACTIVATE_SCHOOL_ADMIN' : 'SUSPEND_SCHOOL_ADMIN',
          targetType: 'AppUser',
          targetLabel: existing.Username,
          schoolId: existing.SchoolId,
          schoolName: existing.SchoolName,
          ipAddress: actor.ipAddress,
        },
        client,
      );
    });

    invalidateUserAuthCache(userId);
    res.status(204).send();
  }),
);

superAdminRouter.get(
  '/plans',
  asyncHandler(async (_req, res) => {
    const rows = await query<{
      Id: string;
      Code: string;
      Name: string;
      MonthlyPrice: string;
      CurrencyCode: string;
      MaxStudents: number;
      MaxStaff: number;
      IsActive: boolean;
      ActiveSchoolCount: string;
    }>(`
      SELECT p."Id", p."Code", p."Name", p."MonthlyPrice"::text, p."CurrencyCode",
             p."MaxStudents", p."MaxStaff", p."IsActive",
             (SELECT COUNT(*) FROM school_tenants s WHERE s."SubscriptionPlan" = p."Name")::text AS "ActiveSchoolCount"
        FROM subscription_plans p
       ORDER BY p."MonthlyPrice" ASC
    `);

    res.json(
      rows.map((p) => ({
        id: p.Id,
        code: p.Code,
        name: p.Name,
        monthlyPrice: Number(p.MonthlyPrice),
        currencyCode: p.CurrencyCode,
        maxStudents: Number(p.MaxStudents),
        maxStaff: Number(p.MaxStaff),
        activeSchoolCount: Number(p.ActiveSchoolCount),
        isActive: p.IsActive,
      })),
    );
  }),
);

superAdminRouter.post(
  '/plans',
  asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    const code = String(body.code ?? '').trim().toUpperCase();
    const name = String(body.name ?? '').trim();
    const monthlyPrice = Number(body.monthlyPrice) || 0;
    const currencyCode = String(body.currencyCode ?? 'NPR').trim().toUpperCase();
    const maxStudents = Number(body.maxStudents) || 500;
    const maxStaff = Number(body.maxStaff) || 50;

    const dup = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM subscription_plans WHERE "Code" = $1 LIMIT 1',
      [code],
    );
    if (dup) {
      throw new HttpError(409, `Plan code '${code}' already exists.`, 'DUPLICATE_PLAN');
    }

    const id = crypto.randomUUID();
    await query(
      `INSERT INTO subscription_plans (
        "Id", "Code", "Name", "MonthlyPrice", "CurrencyCode", "MaxStudents", "MaxStaff", "IsActive", "CreatedAtUtc"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8)`,
      [id, code, name, monthlyPrice, currencyCode, maxStudents, maxStaff, new Date()],
    );

    res.json({
      id,
      code,
      name,
      monthlyPrice,
      currencyCode,
      maxStudents,
      maxStaff,
      activeSchoolCount: 0,
      isActive: true,
    });
  }),
);

superAdminRouter.put(
  '/plans/:planId',
  asyncHandler(async (req, res) => {
    const planId = assertUuid(req.params.planId, 'planId');
    const body = req.body ?? {};
    const existing = await queryOne<{ Id: string; IsActive: boolean }>(
      'SELECT "Id", "IsActive" FROM subscription_plans WHERE "Id" = $1',
      [planId],
    );
    if (!existing) {
      throw new HttpError(404, 'Subscription plan not found.', 'NOT_FOUND');
    }

    const code = String(body.code ?? '').trim().toUpperCase();
    const name = String(body.name ?? '').trim();
    const monthlyPrice = Number(body.monthlyPrice) || 0;
    const currencyCode = String(body.currencyCode ?? 'NPR').trim().toUpperCase();
    const maxStudents = Number(body.maxStudents) || 500;
    const maxStaff = Number(body.maxStaff) || 50;

    const dup = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM subscription_plans WHERE "Id" <> $1 AND "Code" = $2 LIMIT 1',
      [planId, code],
    );
    if (dup) {
      throw new HttpError(409, `Plan code '${code}' already exists.`, 'DUPLICATE_PLAN');
    }

    await query(
      `UPDATE subscription_plans
          SET "Code" = $1, "Name" = $2, "MonthlyPrice" = $3, "CurrencyCode" = $4,
              "MaxStudents" = $5, "MaxStaff" = $6, "UpdatedAtUtc" = $7
        WHERE "Id" = $8`,
      [code, name, monthlyPrice, currencyCode, maxStudents, maxStaff, new Date(), planId],
    );

    const cnt = await queryOne<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM school_tenants WHERE "SubscriptionPlan" = $1',
      [name],
    );

    res.json({
      id: planId,
      code,
      name,
      monthlyPrice,
      currencyCode,
      maxStudents,
      maxStaff,
      activeSchoolCount: Number(cnt?.count ?? 0),
      isActive: existing.IsActive,
    });
  }),
);

superAdminRouter.delete(
  '/plans/:planId',
  asyncHandler(async (req, res) => {
    const planId = assertUuid(req.params.planId, 'planId');
    const deleted = await query<{ Id: string }>(
      'DELETE FROM subscription_plans WHERE "Id" = $1 RETURNING "Id"',
      [planId],
    );
    if (deleted.length === 0) {
      throw new HttpError(404, 'Subscription plan not found.', 'NOT_FOUND');
    }
    res.status(204).send();
  }),
);

superAdminRouter.get(
  '/notices',
  asyncHandler(async (_req, res) => {
    const rows = await query<{
      Id: string;
      Title: string;
      Body: string;
      AudienceRole: string;
      PublishedAtUtc: Date;
      PublishedByName: string;
    }>(
      `SELECT "Id", "Title", "Body", "AudienceRole", "PublishedAtUtc", "PublishedByName"
         FROM notices
        WHERE "SchoolId" IS NULL
        ORDER BY "PublishedAtUtc" DESC`,
    );

    res.json(
      rows.map((n) => ({
        id: n.Id,
        title: n.Title,
        body: n.Body,
        audienceRole: n.AudienceRole,
        publishedAt: new Date(n.PublishedAtUtc).toISOString(),
        publishedByName: n.PublishedByName,
        isRead: false,
      })),
    );
  }),
);

superAdminRouter.post(
  '/notices',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const title = String(req.body?.title ?? '').trim();
    const body = String(req.body?.body ?? '').trim();
    const audienceRole = String(req.body?.audienceRole ?? 'all').trim();
    const actor = req.currentUser!;
    const id = crypto.randomUUID();
    const now = new Date();

    await query(
      `INSERT INTO notices (
        "Id", "SchoolId", "Title", "Body", "AudienceRole", "PublishedAtUtc",
        "PublishedByUserId", "PublishedByName", "CreatedAtUtc"
      ) VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, $5)`,
      [id, title, body, audienceRole, now, actor.userId, actor.username],
    );

    res.json({
      id,
      title,
      body,
      audienceRole,
      publishedAt: now.toISOString(),
      publishedByName: actor.username,
      isRead: false,
    });
  }),
);

superAdminRouter.put(
  '/notices/:noticeId',
  asyncHandler(async (req, res) => {
    const noticeId = assertUuid(req.params.noticeId, 'noticeId');
    const title = String(req.body?.title ?? '').trim();
    const body = String(req.body?.body ?? '').trim();
    const audienceRole = String(req.body?.audienceRole ?? 'all').trim();

    const updated = await queryOne<{
      Id: string;
      PublishedAtUtc: Date;
      PublishedByName: string;
    }>(
      `UPDATE notices
          SET "Title" = $1, "Body" = $2, "AudienceRole" = $3, "UpdatedAtUtc" = $4
        WHERE "Id" = $5 AND "SchoolId" IS NULL
        RETURNING "Id", "PublishedAtUtc", "PublishedByName"`,
      [title, body, audienceRole, new Date(), noticeId],
    );

    if (!updated) {
      throw new HttpError(404, 'Global notice not found.', 'NOT_FOUND');
    }

    res.json({
      id: updated.Id,
      title,
      body,
      audienceRole,
      publishedAt: new Date(updated.PublishedAtUtc).toISOString(),
      publishedByName: updated.PublishedByName,
      isRead: false,
    });
  }),
);

superAdminRouter.delete(
  '/notices/:noticeId',
  asyncHandler(async (req, res) => {
    const noticeId = assertUuid(req.params.noticeId, 'noticeId');
    const deleted = await query<{ Id: string }>(
      'DELETE FROM notices WHERE "Id" = $1 AND "SchoolId" IS NULL RETURNING "Id"',
      [noticeId],
    );
    if (deleted.length === 0) {
      throw new HttpError(404, 'Global notice not found.', 'NOT_FOUND');
    }
    res.status(204).send();
  }),
);

superAdminRouter.get(
  '/audit-logs',
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 15));
    const search = String(req.query.search ?? '').trim();

    const params: unknown[] = [];
    let whereClause = '';
    if (search) {
      params.push(`%${search}%`);
      const p = `$${params.length}`;
      whereClause = `WHERE ("ActorUsername" ILIKE ${p} OR "Action" ILIKE ${p} OR "TargetLabel" ILIKE ${p} OR COALESCE("SchoolName",'') ILIKE ${p})`;
    }

    const countRow = await queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM platform_audit_logs ${whereClause}`,
      params,
    );
    const totalCount = Number(countRow?.count ?? 0);

    const rows = await query<{
      Id: string;
      ActorUsername: string;
      ActorRole: string;
      Action: string;
      TargetType: string;
      TargetLabel: string;
      SchoolName: string | null;
      IpAddress: string | null;
      CreatedAtUtc: Date;
    }>(
      `SELECT "Id", "ActorUsername", "ActorRole", "Action", "TargetType", "TargetLabel",
              "SchoolName", "IpAddress", "CreatedAtUtc"
         FROM platform_audit_logs
         ${whereClause}
         ORDER BY "CreatedAtUtc" DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, (page - 1) * pageSize],
    );

    res.json({
      items: rows.map((l) => ({
        id: l.Id,
        actorUsername: l.ActorUsername,
        actorRole: l.ActorRole,
        action: l.Action,
        targetType: l.TargetType,
        targetLabel: l.TargetLabel,
        schoolName: l.SchoolName ?? undefined,
        ipAddress: l.IpAddress ?? undefined,
        occurredAt: new Date(l.CreatedAtUtc).toISOString(),
      })),
      totalCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    });
  }),
);

superAdminRouter.get(
  '/settings',
  asyncHandler(async (_req, res) => {
    const setting = await queryOne<{
      PlatformName: string;
      SupportEmail: string;
      DefaultPortalTitle: string;
      MinPasswordLength: number;
      RequirePasswordChangeOnFirstLogin: boolean;
      MaintenanceMode: boolean;
    }>('SELECT * FROM platform_settings LIMIT 1');

    if (!setting) {
      res.json({
        platformName: 'Digital Administration Desk',
        supportEmail: 'support@schoolplatform.local',
        defaultPortalTitle: 'Digital Administration Desk',
        minPasswordLength: 8,
        requirePasswordChangeOnFirstLogin: true,
        maintenanceMode: false,
      });
      return;
    }

    res.json({
      platformName: setting.PlatformName,
      supportEmail: setting.SupportEmail,
      defaultPortalTitle: setting.DefaultPortalTitle,
      minPasswordLength: Number(setting.MinPasswordLength),
      requirePasswordChangeOnFirstLogin: setting.RequirePasswordChangeOnFirstLogin,
      maintenanceMode: setting.MaintenanceMode,
    });
  }),
);

superAdminRouter.put(
  '/settings',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = req.body ?? {};
    const platformName = String(body.platformName ?? 'Digital Administration Desk').trim();
    const supportEmail = String(body.supportEmail ?? 'support@schoolplatform.local').trim();
    const defaultPortalTitle = String(body.defaultPortalTitle ?? 'Digital Administration Desk').trim();
    const minPasswordLength = Math.min(32, Math.max(8, Number(body.minPasswordLength) || 8));
    const requirePasswordChangeOnFirstLogin = Boolean(body.requirePasswordChangeOnFirstLogin);
    const maintenanceMode = Boolean(body.maintenanceMode);
    const now = new Date();
    const actor = req.currentUser!;

    await withTransaction(async (client) => {
      const existing = await queryOne<{ Id: string }>(
        'SELECT "Id" FROM platform_settings LIMIT 1',
        [],
        client,
      );
      if (existing) {
        await query(
          `UPDATE platform_settings
              SET "PlatformName" = $1, "SupportEmail" = $2, "DefaultPortalTitle" = $3,
                  "MinPasswordLength" = $4, "RequirePasswordChangeOnFirstLogin" = $5,
                  "MaintenanceMode" = $6, "UpdatedAtUtc" = $7
            WHERE "Id" = $8`,
          [
            platformName,
            supportEmail,
            defaultPortalTitle,
            minPasswordLength,
            requirePasswordChangeOnFirstLogin,
            maintenanceMode,
            now,
            existing.Id,
          ],
          client,
        );
      } else {
        await query(
          `INSERT INTO platform_settings (
            "Id", "PlatformName", "SupportEmail", "DefaultPortalTitle",
            "MinPasswordLength", "RequirePasswordChangeOnFirstLogin", "MaintenanceMode", "CreatedAtUtc"
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            crypto.randomUUID(),
            platformName,
            supportEmail,
            defaultPortalTitle,
            minPasswordLength,
            requirePasswordChangeOnFirstLogin,
            maintenanceMode,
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
          action: 'UPDATE_PLATFORM_SETTINGS',
          targetType: 'PlatformSetting',
          targetLabel: platformName,
          ipAddress: actor.ipAddress,
        },
        client,
      );
    });

    res.json({
      platformName,
      supportEmail,
      defaultPortalTitle,
      minPasswordLength,
      requirePasswordChangeOnFirstLogin,
      maintenanceMode,
    });
  }),
);
