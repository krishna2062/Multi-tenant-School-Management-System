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
  invalidateUserAuthCache,
  mapUserProfile,
  parseRoleKey,
  requireAuth,
  requireRoles,
  requireSchoolId,
  revokeAllUserRefreshTokens,
  validateImageDataUrl,
  writeAuditLog,
} from '../security.ts';

const SCHOOL_CREATABLE_DB_ROLES = new Set([
  'Teacher',
  'Student',
  'Parent',
  'Hr',
  'Accountant',
  'ExamSection',
]);

export const usersRouter = Router();
usersRouter.use(requireAuth, requireRoles('admin'));

usersRouter.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 10));
    const search = String(req.query.search ?? '').trim();
    const roleFilter = String(req.query.role ?? '').trim();

    const conditions: string[] = [`u."SchoolId" = $1`, `u."Role" <> 'SuperAdmin'`];
    const params: unknown[] = [schoolId];

    if (roleFilter) {
      const dbRole = parseRoleKey(roleFilter);
      params.push(dbRole);
      conditions.push(`u."Role" = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const p = `$${params.length}`;
      conditions.push(
        `(u."Username" ILIKE ${p} OR u."FullName" ILIKE ${p} OR u."Email" ILIKE ${p})`,
      );
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const countRow = await queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM app_users u ${whereClause}`,
      params,
    );
    const totalCount = Number(countRow?.count ?? 0);

    const rows = await query<DbUserJoinedRow>(
      `SELECT u."Id", u."SchoolId", s."SchoolCode", s."SchoolName", s."Status" AS "SchoolStatus",
              u."Username", u."NormalizedUsername", u."Email", u."FullName", u."Phone", u."PhotoUrl",
              u."PasswordHash", u."Role", u."IsActive", u."MustChangePassword", u."LastLoginAtUtc"
         FROM app_users u
         LEFT JOIN school_tenants s ON s."Id" = u."SchoolId"
         ${whereClause}
         ORDER BY u."CreatedAtUtc" DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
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

usersRouter.post(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const body = req.body ?? {};
    const dbRole = parseRoleKey(String(body.role ?? ''));
    if (!SCHOOL_CREATABLE_DB_ROLES.has(dbRole)) {
      throw new HttpError(
        403,
        'School Admin can only issue credentials for Teacher, Student, Parent, HR, Accountant, or Exam Section accounts. School Admin logins are issued by Super Admin.',
        'ROLE_PROVISION_FORBIDDEN',
      );
    }

    const school = await queryOne<{
      Id: string;
      SchoolCode: string;
      SchoolName: string;
      Status: string;
    }>(
      'SELECT "Id", "SchoolCode", "SchoolName", "Status" FROM school_tenants WHERE "Id" = $1',
      [schoolId],
    );
    if (!school) {
      throw new HttpError(404, 'School tenant not found.', 'NOT_FOUND');
    }

    const username = assertValidUsername(String(body.username ?? ''));
    const email = String(body.email ?? '').trim();
    const fullName = String(body.fullName ?? '').trim();
    const phone = body.phone ? String(body.phone).trim() : null;
    const password = assertPasswordPolicy(String(body.password ?? ''), 8);
    const mustChangePassword = body.mustChangePassword !== undefined ? Boolean(body.mustChangePassword) : true;
    const linkedEntityId = body.linkedEntityId ? String(body.linkedEntityId).trim() : null;

    if (!fullName) {
      throw new HttpError(400, 'Full name, username, and password are required.', 'VALIDATION_ERROR');
    }

    const normalized = username.toUpperCase();
    const dup = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM app_users WHERE "NormalizedUsername" = $1 LIMIT 1',
      [normalized],
    );
    if (dup) {
      throw new HttpError(409, `Username '${username}' already exists.`, 'DUPLICATE_USERNAME');
    }

    const userId = crypto.randomUUID();
    const now = new Date();
    const passwordHash = await hashPassword(password);
    const actor = req.currentUser!;

    await withTransaction(async (client) => {
      await query(
        `INSERT INTO app_users (
          "Id", "SchoolId", "Username", "NormalizedUsername", "Email", "FullName", "Phone",
          "PasswordHash", "Role", "IsActive", "MustChangePassword", "CreatedByUserId", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true,$10,$11,$12)`,
        [
          userId,
          schoolId,
          username,
          normalized,
          email,
          fullName,
          phone,
          passwordHash,
          dbRole,
          mustChangePassword,
          actor.userId,
          now,
        ],
        client,
      );

      if (linkedEntityId && /^[0-9a-f-]{36}$/i.test(linkedEntityId)) {
        if (dbRole === 'Student') {
          await query(
            'UPDATE students SET "UserId" = $1, "UpdatedAtUtc" = $2 WHERE "Id" = $3 AND "SchoolId" = $4',
            [userId, now, linkedEntityId, schoolId],
            client,
          );
        } else if (dbRole === 'Parent') {
          const st = await queryOne<{ Id: string; GuardianPhone: string }>(
            'SELECT "Id", "GuardianPhone" FROM students WHERE "Id" = $1 AND "SchoolId" = $2',
            [linkedEntityId, schoolId],
            client,
          );
          if (st) {
            const parentId = crypto.randomUUID();
            await query(
              `INSERT INTO parents ("Id", "SchoolId", "UserId", "FullName", "Phone", "Email", "CreatedAtUtc")
               VALUES ($1,$2,$3,$4,$5,$6,$7)`,
              [parentId, schoolId, userId, fullName, phone || st.GuardianPhone, email, now],
              client,
            );
            await query(
              `INSERT INTO student_parents ("Id", "SchoolId", "StudentId", "ParentId", "Relationship", "IsPrimary", "CreatedAtUtc")
               VALUES ($1,$2,$3,$4,'Guardian',true,$5)`,
              [crypto.randomUUID(), schoolId, st.Id, parentId, now],
              client,
            );
          }
        }
      }

      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: `ISSUE_${dbRole.toUpperCase()}_CREDENTIALS`,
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
        Id: userId,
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
        Role: dbRole,
        IsActive: true,
        MustChangePassword: mustChangePassword,
        LastLoginAtUtc: null,
      }),
    );
  }),
);

usersRouter.put(
  '/:userId',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const userId = assertUuid(req.params.userId, 'userId');
    const body = req.body ?? {};

    const existing = await queryOne<DbUserJoinedRow>(
      `SELECT u.*, s."SchoolCode", s."SchoolName", s."Status" AS "SchoolStatus"
         FROM app_users u
         LEFT JOIN school_tenants s ON s."Id" = u."SchoolId"
        WHERE u."Id" = $1 AND u."SchoolId" = $2`,
      [userId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'User account not found in your school.', 'NOT_FOUND');
    }
    if (existing.Role === 'SuperAdmin' || existing.Role === 'Admin') {
      throw new HttpError(
        403,
        'School Admin cannot modify Super Admin or School Admin credentials here.',
        'FORBIDDEN',
      );
    }

    const dbRole = parseRoleKey(String(body.role ?? ''));
    if (!SCHOOL_CREATABLE_DB_ROLES.has(dbRole)) {
      throw new HttpError(
        403,
        'Role must be teacher, student, parent, hr, accountant, or exam_section.',
        'FORBIDDEN',
      );
    }

    const username = assertValidUsername(String(body.username ?? ''));
    const email = String(body.email ?? '').trim();
    const fullName = String(body.fullName ?? '').trim();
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
            SET "Username" = $1, "NormalizedUsername" = $2, "Email" = $3,
                "FullName" = $4, "Phone" = $5, "Role" = $6, "UpdatedAtUtc" = $7
          WHERE "Id" = $8 AND "SchoolId" = $9`,
        [username, normalized, email, fullName, phone, dbRole, new Date(), userId, schoolId],
        client,
      );
      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: 'UPDATE_SCHOOL_USER',
          targetType: 'AppUser',
          targetLabel: username,
          schoolId,
          schoolName: existing.SchoolName,
          ipAddress: actor.ipAddress,
        },
        client,
      );
    });

    invalidateUserAuthCache(userId);
    res.json(
      mapUserProfile({
        ...existing,
        Username: username,
        NormalizedUsername: normalized,
        Email: email,
        FullName: fullName,
        Phone: phone,
        Role: dbRole,
      }),
    );
  }),
);

usersRouter.delete(
  '/:userId',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const userId = assertUuid(req.params.userId, 'userId');

    const existing = await queryOne<{
      Id: string;
      Username: string;
      Role: string;
      SchoolName: string | null;
    }>(
      `SELECT u."Id", u."Username", u."Role", s."SchoolName"
         FROM app_users u
         LEFT JOIN school_tenants s ON s."Id" = u."SchoolId"
        WHERE u."Id" = $1 AND u."SchoolId" = $2`,
      [userId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'User account not found in your school.', 'NOT_FOUND');
    }
    if (existing.Role === 'SuperAdmin' || existing.Role === 'Admin') {
      throw new HttpError(
        403,
        'Cannot delete Super Admin or School Admin from school portal.',
        'FORBIDDEN',
      );
    }

    const actor = req.currentUser!;
    await withTransaction(async (client) => {
      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: 'DELETE_SCHOOL_USER',
          targetType: 'AppUser',
          targetLabel: existing.Username,
          schoolId,
          schoolName: existing.SchoolName,
          ipAddress: actor.ipAddress,
        },
        client,
      );
      await revokeAllUserRefreshTokens(userId, client);
      await query(
        'DELETE FROM app_users WHERE "Id" = $1 AND "SchoolId" = $2',
        [userId, schoolId],
        client,
      );
    });

    invalidateUserAuthCache(userId);
    res.status(204).send();
  }),
);

usersRouter.patch(
  '/:userId/reset-password',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const userId = assertUuid(req.params.userId, 'userId');
    const newPassword = assertPasswordPolicy(String(req.body?.newPassword ?? ''), 8);
    const mustChangePassword = Boolean(req.body?.mustChangePassword);

    const existing = await queryOne<{
      Id: string;
      Username: string;
      Role: string;
      SchoolName: string | null;
    }>(
      `SELECT u."Id", u."Username", u."Role", s."SchoolName"
         FROM app_users u
         LEFT JOIN school_tenants s ON s."Id" = u."SchoolId"
        WHERE u."Id" = $1 AND u."SchoolId" = $2`,
      [userId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'User account not found in your school.', 'NOT_FOUND');
    }
    if (existing.Role === 'SuperAdmin' || existing.Role === 'Admin') {
      throw new HttpError(
        403,
        'School Admin cannot reset Super Admin or Admin passwords.',
        'FORBIDDEN',
      );
    }

    const nextHash = await hashPassword(newPassword);
    const actor = req.currentUser!;
    await withTransaction(async (client) => {
      await query(
        `UPDATE app_users
            SET "PasswordHash" = $1, "MustChangePassword" = $2, "UpdatedAtUtc" = $3
          WHERE "Id" = $4 AND "SchoolId" = $5`,
        [nextHash, mustChangePassword, new Date(), userId, schoolId],
        client,
      );
      await revokeAllUserRefreshTokens(userId, client);
      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: 'RESET_SCHOOL_USER_PASSWORD',
          targetType: 'AppUser',
          targetLabel: existing.Username,
          schoolId,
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

usersRouter.patch(
  '/:userId/status',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const userId = assertUuid(req.params.userId, 'userId');
    const isActive = Boolean(req.body?.isActive);

    const existing = await queryOne<{
      Id: string;
      Username: string;
      Role: string;
      SchoolName: string | null;
    }>(
      `SELECT u."Id", u."Username", u."Role", s."SchoolName"
         FROM app_users u
         LEFT JOIN school_tenants s ON s."Id" = u."SchoolId"
        WHERE u."Id" = $1 AND u."SchoolId" = $2`,
      [userId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'User account not found in your school.', 'NOT_FOUND');
    }
    if (existing.Role === 'SuperAdmin' || existing.Role === 'Admin') {
      throw new HttpError(
        403,
        'Cannot suspend Super Admin or School Admin from school portal.',
        'FORBIDDEN',
      );
    }

    const actor = req.currentUser!;
    await withTransaction(async (client) => {
      await query(
        'UPDATE app_users SET "IsActive" = $1, "UpdatedAtUtc" = $2 WHERE "Id" = $3 AND "SchoolId" = $4',
        [isActive, new Date(), userId, schoolId],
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
          action: isActive ? 'ACTIVATE_SCHOOL_USER' : 'SUSPEND_SCHOOL_USER',
          targetType: 'AppUser',
          targetLabel: existing.Username,
          schoolId,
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

export const settingsRouter = Router();
settingsRouter.use(requireAuth);

settingsRouter.get(
  '/school',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = req.currentUser?.schoolId;
    if (!schoolId) {
      const platform = await queryOne<{
        PlatformName: string;
        DefaultPortalTitle: string;
        SupportEmail: string;
      }>('SELECT "PlatformName", "DefaultPortalTitle", "SupportEmail" FROM platform_settings LIMIT 1');
      res.json({
        id: '00000000-0000-0000-0000-000000000000',
        schoolCode: 'PLATFORM',
        schoolName: platform?.PlatformName || 'School Management Platform',
        portalTitle: platform?.DefaultPortalTitle || 'Super Admin Console',
        tagline: 'Multi-School Academic Platform',
        address: 'Central Platform',
        phone: '—',
        email: platform?.SupportEmail || 'support@schoolplatform.local',
        currencyCode: 'NPR',
        dateCalendarMode: 'BS',
        activeSessionName: '2082/2083',
        logoUrl: null,
        panNo: null,
        billPrefix: 'BILL',
        billFormat: 'standard',
        resultFormat: 'standard',
        resultHeaderNote: null,
        principalName: null,
        finalGrade: null,
      });
      return;
    }

    const school = await queryOne<{
      Id: string;
      SchoolCode: string;
      SchoolName: string;
      PortalTitle: string;
      Tagline: string;
      Address: string;
      Phone: string;
      Email: string;
      CurrencyCode: string;
      DateCalendarMode: string;
      ActiveSessionName: string;
      LogoUrl: string | null;
      PanNo: string | null;
      BillPrefix: string | null;
      BillFormat: string | null;
      ResultFormat: string | null;
      ResultHeaderNote: string | null;
      PrincipalName: string | null;
      FinalGrade: number | null;
    }>('SELECT * FROM school_tenants WHERE "Id" = $1', [schoolId]);
    if (!school) {
      throw new HttpError(404, 'School settings not found.', 'NOT_FOUND');
    }

    res.json({
      id: school.Id,
      schoolCode: school.SchoolCode,
      schoolName: school.SchoolName,
      portalTitle: school.PortalTitle || school.SchoolName,
      tagline: school.Tagline,
      address: school.Address,
      phone: school.Phone,
      email: school.Email,
      currencyCode: school.CurrencyCode,
      dateCalendarMode: school.DateCalendarMode === 'AD' ? 'AD' : 'BS',
      activeSessionName: school.ActiveSessionName,
      logoUrl: school.LogoUrl ?? null,
      panNo: school.PanNo ?? null,
      billPrefix: school.BillPrefix || 'BILL',
      billFormat: school.BillFormat || 'standard',
      resultFormat: school.ResultFormat || 'standard',
      resultHeaderNote: school.ResultHeaderNote ?? null,
      principalName: school.PrincipalName ?? null,
      finalGrade: school.FinalGrade !== null && school.FinalGrade !== undefined ? Number(school.FinalGrade) : null,
    });
  }),
);

settingsRouter.put(
  '/school',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const body = req.body ?? {};
    const hasLogoField = Object.prototype.hasOwnProperty.call(body, 'logoUrl');
    const validatedLogo = hasLogoField ? validateImageDataUrl(body.logoUrl, 'School logo') : null;
    const allowedBillFormats = new Set(['standard', 'modern', 'compact']);
    const allowedResultFormats = new Set(['standard', 'detailed', 'compact']);
    const billFormat = allowedBillFormats.has(String(body.billFormat ?? ''))
      ? String(body.billFormat)
      : '';
    const resultFormat = allowedResultFormats.has(String(body.resultFormat ?? ''))
      ? String(body.resultFormat)
      : '';
    const billPrefix = String(body.billPrefix ?? '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 16);

    const hasFinalGrade = Object.prototype.hasOwnProperty.call(body, 'finalGrade');
    const rawFinalGrade = body.finalGrade;
    const finalGradeVal =
      rawFinalGrade === '' || rawFinalGrade === null || rawFinalGrade === undefined
        ? null
        : Number(rawFinalGrade);
    if (
      hasFinalGrade &&
      finalGradeVal !== null &&
      (!Number.isInteger(finalGradeVal) || finalGradeVal < 1 || finalGradeVal > 16)
    ) {
      throw new HttpError(400, 'Final grade must be a whole number between 1 and 16 (e.g. 10 or 12).', 'VALIDATION_ERROR');
    }

    const updated = await queryOne<{
      Id: string;
      SchoolCode: string;
      SchoolName: string;
      PortalTitle: string;
      Tagline: string;
      Address: string;
      Phone: string;
      Email: string;
      CurrencyCode: string;
      DateCalendarMode: string;
      ActiveSessionName: string;
      LogoUrl: string | null;
      PanNo: string | null;
      BillPrefix: string | null;
      BillFormat: string | null;
      ResultFormat: string | null;
      ResultHeaderNote: string | null;
      PrincipalName: string | null;
      FinalGrade: number | null;
    }>(
      `UPDATE school_tenants
          SET "SchoolName" = COALESCE(NULLIF($1,''), "SchoolName"),
              "PortalTitle" = COALESCE(NULLIF($2,''), "PortalTitle"),
              "Tagline" = COALESCE(NULLIF($3,''), "Tagline"),
              "Address" = COALESCE(NULLIF($4,''), "Address"),
              "Phone" = COALESCE(NULLIF($5,''), "Phone"),
              "Email" = COALESCE(NULLIF($6,''), "Email"),
              "CurrencyCode" = COALESCE(NULLIF($7,''), "CurrencyCode"),
              "DateCalendarMode" = $8,
              "ActiveSessionName" = COALESCE(NULLIF($9,''), "ActiveSessionName"),
              "LogoUrl" = CASE WHEN $10 THEN $11 ELSE "LogoUrl" END,
              "PanNo" = COALESCE($12, "PanNo"),
              "BillPrefix" = COALESCE(NULLIF($13,''), "BillPrefix"),
              "BillFormat" = COALESCE(NULLIF($14,''), "BillFormat"),
              "ResultFormat" = COALESCE(NULLIF($15,''), "ResultFormat"),
              "ResultHeaderNote" = COALESCE($16, "ResultHeaderNote"),
              "PrincipalName" = COALESCE($17, "PrincipalName"),
              "FinalGrade" = CASE WHEN $18 THEN $19 ELSE "FinalGrade" END,
              "UpdatedAtUtc" = $20
        WHERE "Id" = $21
        RETURNING *`,
      [
        String(body.schoolName ?? '').trim(),
        String(body.portalTitle ?? '').trim(),
        String(body.tagline ?? '').trim(),
        String(body.address ?? '').trim(),
        String(body.phone ?? '').trim(),
        String(body.email ?? '').trim(),
        String(body.currencyCode ?? '').trim().toUpperCase(),
        body.dateCalendarMode === 'AD' ? 'AD' : 'BS',
        String(body.activeSessionName ?? '').trim(),
        hasLogoField,
        validatedLogo,
        body.panNo !== undefined ? String(body.panNo ?? '').trim() || null : null,
        billPrefix,
        billFormat,
        resultFormat,
        body.resultHeaderNote !== undefined
          ? String(body.resultHeaderNote ?? '').trim() || null
          : null,
        body.principalName !== undefined ? String(body.principalName ?? '').trim() || null : null,
        hasFinalGrade,
        finalGradeVal,
        new Date(),
        schoolId,
      ],
    );

    if (!updated) {
      throw new HttpError(404, 'School settings not found.', 'NOT_FOUND');
    }

    res.json({
      id: updated.Id,
      schoolCode: updated.SchoolCode,
      schoolName: updated.SchoolName,
      portalTitle: updated.PortalTitle || updated.SchoolName,
      tagline: updated.Tagline,
      address: updated.Address,
      phone: updated.Phone,
      email: updated.Email,
      currencyCode: updated.CurrencyCode,
      dateCalendarMode: updated.DateCalendarMode === 'AD' ? 'AD' : 'BS',
      activeSessionName: updated.ActiveSessionName,
      logoUrl: updated.LogoUrl ?? null,
      panNo: updated.PanNo ?? null,
      billPrefix: updated.BillPrefix || 'BILL',
      billFormat: updated.BillFormat || 'standard',
      resultFormat: updated.ResultFormat || 'standard',
      resultHeaderNote: updated.ResultHeaderNote ?? null,
      principalName: updated.PrincipalName ?? null,
      finalGrade: updated.FinalGrade !== null && updated.FinalGrade !== undefined ? Number(updated.FinalGrade) : null,
    });
  }),
);

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

dashboardRouter.get(
  '/:role/summary',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const requestedRole = String(req.params.role ?? '').trim().toLowerCase();
    const validDashboardRoles = new Set([
      'admin',
      'teacher',
      'student',
      'parent',
      'hr',
      'accountant',
      'exam_section',
    ]);
    if (!validDashboardRoles.has(requestedRole)) {
      throw new HttpError(400, 'Invalid dashboard role requested.', 'INVALID_ROLE');
    }

    const actor = req.currentUser!;
    if (actor.role !== requestedRole && actor.role !== 'admin') {
      throw new HttpError(
        403,
        "You do not have permission to view another role's dashboard summary.",
        'FORBIDDEN',
      );
    }

    const schoolId = requireSchoolId(req);
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const monthStartStr = `${todayStr.slice(0, 7)}-01`;
    const monthStartUtc = new Date(`${monthStartStr}T00:00:00.000Z`);

    const allowFinance = requestedRole === 'admin' || requestedRole === 'accountant';
    const allowStaff = requestedRole === 'admin' || requestedRole === 'hr';
    const allowStudentCounts =
      requestedRole === 'admin' ||
      requestedRole === 'accountant' ||
      requestedRole === 'teacher' ||
      requestedRole === 'exam_section';
    const allowAttendance =
      requestedRole === 'admin' || requestedRole === 'hr' || requestedRole === 'teacher';
    const allowPendingLeaves =
      requestedRole === 'admin' || requestedRole === 'hr' || requestedRole === 'teacher';

    let totalStudents: number | null = null;
    let totalTeachers: number | null = null;
    let totalEmployees: number | null = null;
    let totalClasses: number | null = null;
    let todayAttendancePercent: number | null = null;
    let pendingLeavesCount: number | null = null;
    let monthlyFeeCollection: number | null = null;
    let outstandingFeesTotal: number | null = null;
    let monthlyExpensesTotal: number | null = null;
    let assignedClassesCount: number | null = null;
    let linkedChildrenCount: number | null = null;

    if (allowStudentCounts || allowStaff || allowAttendance || allowPendingLeaves || allowFinance) {
      const metricsRow = await queryOne<{
        totalStudents: string;
        totalTeachers: string;
        totalEmployees: string;
        totalClasses: string;
        pendingLeavesCount: string;
        todayAttTotal: string;
        todayAttPresent: string;
        monthlyFeeCollection: string;
        outstandingFeesTotal: string;
        monthlyExpensesTotal: string;
      }>(
        `SELECT
          CASE WHEN $5::boolean THEN (SELECT COUNT(*) FROM students WHERE "SchoolId" = $1 AND "Status" = 'Active') ELSE 0 END::text AS "totalStudents",
          CASE WHEN $6::boolean THEN (SELECT COUNT(*) FROM app_users WHERE "SchoolId" = $1 AND "Role" = 'Teacher' AND "IsActive" = true) ELSE 0 END::text AS "totalTeachers",
          CASE WHEN $6::boolean THEN (SELECT COUNT(*) FROM employees WHERE "SchoolId" = $1 AND "Status" = 'Active') ELSE 0 END::text AS "totalEmployees",
          CASE WHEN $5::boolean THEN (SELECT COUNT(*) FROM class_rooms WHERE "SchoolId" = $1) ELSE 0 END::text AS "totalClasses",
          CASE WHEN $7::boolean THEN (
            SELECT COUNT(*) FROM leave_requests
             WHERE "SchoolId" = $1 AND "Status" = 'Pending'
               AND ($8::boolean = false OR "Scope" = 'Student')
          ) ELSE 0 END::text AS "pendingLeavesCount",
          CASE WHEN $9::boolean THEN (SELECT COUNT(*) FROM attendance_records WHERE "SchoolId" = $1 AND "AttendanceDate" = $2::date) ELSE 0 END::text AS "todayAttTotal",
          CASE WHEN $9::boolean THEN (SELECT COUNT(*) FROM attendance_records WHERE "SchoolId" = $1 AND "AttendanceDate" = $2::date AND "Status" IN ('Present','Late')) ELSE 0 END::text AS "todayAttPresent",
          CASE WHEN $10::boolean THEN COALESCE((SELECT SUM("Amount") FROM payment_records WHERE "SchoolId" = $1 AND "IsReversed" = false AND "PaidAtUtc" >= $3), 0) ELSE 0 END::text AS "monthlyFeeCollection",
          CASE WHEN $10::boolean THEN COALESCE((SELECT SUM("BalanceAmount") FROM student_fee_invoices WHERE "SchoolId" = $1 AND "Status" <> 'Void'), 0) ELSE 0 END::text AS "outstandingFeesTotal",
          CASE WHEN $10::boolean THEN COALESCE((SELECT SUM("Amount") FROM expense_records WHERE "SchoolId" = $1 AND "ExpenseDate" >= $4::date), 0) ELSE 0 END::text AS "monthlyExpensesTotal"`,
        [
          schoolId,
          todayStr,
          monthStartUtc,
          monthStartStr,
          allowStudentCounts,
          allowStaff,
          allowPendingLeaves,
          requestedRole === 'teacher',
          allowAttendance,
          allowFinance,
        ],
      );

      if (allowStudentCounts) {
        totalStudents = Number(metricsRow?.totalStudents ?? 0);
        totalClasses = Number(metricsRow?.totalClasses ?? 0);
        assignedClassesCount = totalClasses;
      }
      if (allowStaff) {
        totalTeachers = Number(metricsRow?.totalTeachers ?? 0);
        totalEmployees = Number(metricsRow?.totalEmployees ?? 0);
      }
      if (allowPendingLeaves) {
        pendingLeavesCount = Number(metricsRow?.pendingLeavesCount ?? 0);
      }
      if (allowAttendance) {
        const attTotal = Number(metricsRow?.todayAttTotal ?? 0);
        const attPresent = Number(metricsRow?.todayAttPresent ?? 0);
        todayAttendancePercent =
          attTotal > 0 ? Math.round((attPresent * 1000) / attTotal) / 10 : null;
      }
      if (allowFinance) {
        monthlyFeeCollection = Number(metricsRow?.monthlyFeeCollection ?? 0);
        outstandingFeesTotal = Number(metricsRow?.outstandingFeesTotal ?? 0);
        monthlyExpensesTotal = Number(metricsRow?.monthlyExpensesTotal ?? 0);
      }
    }

    if (requestedRole === 'teacher') {
      const empRow = await queryOne<{ Id: string }>(
        'SELECT "Id" FROM employees WHERE "SchoolId" = $1 AND "UserId" = $2 LIMIT 1',
        [schoolId, actor.userId],
      );
      if (empRow) {
        const clsCount = await queryOne<{ count: string }>(
          `SELECT COUNT(DISTINCT cid)::text AS count FROM (
             SELECT "Id" AS cid FROM class_rooms WHERE "SchoolId" = $1 AND "ClassTeacherEmployeeId" = $2
             UNION
             SELECT "ClassRoomId" AS cid FROM timetable_slots WHERE "SchoolId" = $1 AND "TeacherEmployeeId" = $2
           ) t`,
          [schoolId, empRow.Id],
        );
        assignedClassesCount = Number(clsCount?.count ?? 0);
      } else {
        assignedClassesCount = 0;
      }
    }

    if (requestedRole === 'parent') {
      const childRow = await queryOne<{ count: string }>(
        `SELECT COUNT(*)::text AS count
           FROM student_parents sp
           JOIN parents p ON p."Id" = sp."ParentId"
          WHERE p."SchoolId" = $1 AND p."UserId" = $2`,
        [schoolId, actor.userId],
      );
      linkedChildrenCount = Number(childRow?.count ?? 0);
    }

    res.json({
      totalStudents,
      totalTeachers,
      totalEmployees,
      totalClasses,
      todayAttendancePercent,
      pendingLeavesCount,
      monthlyFeeCollection,
      outstandingFeesTotal,
      monthlyExpensesTotal,
      assignedClassesCount,
      pendingMarksEntries: null,
      linkedChildrenCount,
    });
  }),
);

dashboardRouter.get(
  '/reports-summary',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const today = new Date();
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const sixMonthsAgo = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 5, 1));
    const sixMonthsAgoStr = sixMonthsAgo.toISOString().slice(0, 10);

    const [
      classEnrollment,
      attSummary,
      examOverview,
      monthlyPayments,
      monthlyExpenses,
      activityCounts,
    ] = await Promise.all([
      query<{
        ClassId: string;
        ClassName: string;
        StudentCount: string;
        MaleCount: string;
        FemaleCount: string;
      }>(
        `SELECT c."Id" AS "ClassId", c."Name" AS "ClassName",
                COUNT(st."Id") FILTER (WHERE st."Status" = 'Active')::text AS "StudentCount",
                COUNT(st."Id") FILTER (WHERE st."Status" = 'Active' AND LOWER(COALESCE(st."Gender", '')) = 'male')::text AS "MaleCount",
                COUNT(st."Id") FILTER (WHERE st."Status" = 'Active' AND LOWER(COALESCE(st."Gender", '')) = 'female')::text AS "FemaleCount"
           FROM class_rooms c
           LEFT JOIN students st ON st."ClassRoomId" = c."Id" AND st."SchoolId" = $1
          WHERE c."SchoolId" = $1
          GROUP BY c."Id", c."Name", c."NumericGrade"
          ORDER BY c."NumericGrade" ASC, c."Name" ASC`,
        [schoolId],
      ),
      queryOne<{
        Total: string;
        Present: string;
        Absent: string;
        Late: string;
        Leave: string;
      }>(
        `SELECT COUNT(*)::text AS "Total",
                COUNT(*) FILTER (WHERE "Status" = 'Present')::text AS "Present",
                COUNT(*) FILTER (WHERE "Status" = 'Absent')::text AS "Absent",
                COUNT(*) FILTER (WHERE "Status" = 'Late')::text AS "Late",
                COUNT(*) FILTER (WHERE "Status" = 'Leave')::text AS "Leave"
           FROM attendance_records
          WHERE "SchoolId" = $1 AND "AttendanceDate" >= $2::date`,
        [schoolId, thirtyDaysAgo],
      ),
      queryOne<{
        TotalEntries: string;
        PublishedEntries: string;
        AvgPercent: string | null;
        PassedCount: string;
        FailedCount: string;
      }>(
        `SELECT COUNT(*)::text AS "TotalEntries",
                COUNT(*) FILTER (WHERE COALESCE(m."IsPublished", false) = true)::text AS "PublishedEntries",
                AVG(CASE WHEN es."MaxMarks" > 0 AND m."IsAbsent" = false THEN (m."MarksObtained" * 100.0 / es."MaxMarks") END)::text AS "AvgPercent",
                COUNT(*) FILTER (WHERE m."IsAbsent" = false AND m."MarksObtained" >= es."PassMarks")::text AS "PassedCount",
                COUNT(*) FILTER (WHERE m."IsAbsent" = true OR m."MarksObtained" < es."PassMarks")::text AS "FailedCount"
           FROM exam_marks m
           JOIN exam_subjects es ON es."Id" = m."ExamSubjectId"
          WHERE m."SchoolId" = $1`,
        [schoolId],
      ),
      query<{ Month: string; Total: string }>(
        `SELECT TO_CHAR(DATE_TRUNC('month', "PaidAtUtc"), 'YYYY-MM') AS "Month",
                COALESCE(SUM("Amount"), 0)::text AS "Total"
           FROM payment_records
          WHERE "SchoolId" = $1 AND "IsReversed" = false AND "PaidAtUtc" >= $2
          GROUP BY 1 ORDER BY 1 ASC`,
        [schoolId, sixMonthsAgo],
      ),
      query<{ Month: string; Total: string }>(
        `SELECT TO_CHAR(DATE_TRUNC('month', "ExpenseDate"), 'YYYY-MM') AS "Month",
                COALESCE(SUM("Amount"), 0)::text AS "Total"
           FROM expense_records
          WHERE "SchoolId" = $1 AND "ExpenseDate" >= $2::date
          GROUP BY 1 ORDER BY 1 ASC`,
        [schoolId, sixMonthsAgoStr],
      ),
      queryOne<{
        HomeworkCount: string;
        NoticeCount: string;
        SubjectCount: string;
        TimetableCount: string;
        PendingLeaves: string;
        ApprovedLeaves: string;
        TotalBilled: string;
        TotalCollected: string;
        TotalDiscounts: string;
        TotalExpenses: string;
      }>(
        `SELECT
          (SELECT COUNT(*) FROM homeworks WHERE "SchoolId" = $1)::text AS "HomeworkCount",
          (SELECT COUNT(*) FROM notices WHERE "SchoolId" = $1)::text AS "NoticeCount",
          (SELECT COUNT(*) FROM subjects WHERE "SchoolId" = $1 AND "IsActive" = true)::text AS "SubjectCount",
          (SELECT COUNT(*) FROM timetable_slots WHERE "SchoolId" = $1)::text AS "TimetableCount",
          (SELECT COUNT(*) FROM leave_requests WHERE "SchoolId" = $1 AND "Status" = 'Pending')::text AS "PendingLeaves",
          (SELECT COUNT(*) FROM leave_requests WHERE "SchoolId" = $1 AND "Status" = 'Approved')::text AS "ApprovedLeaves",
          COALESCE((SELECT SUM("NetAmount") FROM student_fee_invoices WHERE "SchoolId" = $1 AND "Status" <> 'Void'), 0)::text AS "TotalBilled",
          COALESCE((SELECT SUM("Amount") FROM payment_records WHERE "SchoolId" = $1 AND "IsReversed" = false), 0)::text AS "TotalCollected",
          COALESCE((SELECT SUM("DiscountAmount") FROM student_fee_invoices WHERE "SchoolId" = $1 AND "Status" <> 'Void'), 0)::text AS "TotalDiscounts",
          COALESCE((SELECT SUM("Amount") FROM expense_records WHERE "SchoolId" = $1), 0)::text AS "TotalExpenses"`,
        [schoolId],
      ),
    ]);

    const monthKeys: string[] = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1));
      monthKeys.push(d.toISOString().slice(0, 7));
    }
    const payMap = new Map(monthlyPayments.map((r) => [r.Month, Number(r.Total)]));
    const expMap = new Map(monthlyExpenses.map((r) => [r.Month, Number(r.Total)]));

    const attTotal = Number(attSummary?.Total ?? 0);
    const attPresentLike = Number(attSummary?.Present ?? 0) + Number(attSummary?.Late ?? 0);
    const examTotal = Number(examOverview?.PassedCount ?? 0) + Number(examOverview?.FailedCount ?? 0);

    res.json({
      enrollmentByClass: classEnrollment.map((c) => ({
        classId: c.ClassId,
        className: c.ClassName,
        studentCount: Number(c.StudentCount),
        maleCount: Number(c.MaleCount),
        femaleCount: Number(c.FemaleCount),
      })),
      attendance30d: {
        total: attTotal,
        present: Number(attSummary?.Present ?? 0),
        absent: Number(attSummary?.Absent ?? 0),
        late: Number(attSummary?.Late ?? 0),
        leave: Number(attSummary?.Leave ?? 0),
        ratePercent: attTotal > 0 ? Math.round((attPresentLike * 1000) / attTotal) / 10 : 0,
      },
      examSummary: {
        totalEntries: Number(examOverview?.TotalEntries ?? 0),
        publishedEntries: Number(examOverview?.PublishedEntries ?? 0),
        averagePercent: examOverview?.AvgPercent ? Math.round(Number(examOverview.AvgPercent) * 10) / 10 : 0,
        passedCount: Number(examOverview?.PassedCount ?? 0),
        failedCount: Number(examOverview?.FailedCount ?? 0),
        passRatePercent: examTotal > 0 ? Math.round((Number(examOverview?.PassedCount ?? 0) * 1000) / examTotal) / 10 : 0,
      },
      financeMonthly: monthKeys.map((m) => ({
        month: m,
        collected: payMap.get(m) ?? 0,
        expenses: expMap.get(m) ?? 0,
      })),
      totals: {
        totalBilled: Number(activityCounts?.TotalBilled ?? 0),
        totalCollected: Number(activityCounts?.TotalCollected ?? 0),
        totalDiscounts: Number(activityCounts?.TotalDiscounts ?? 0),
        totalExpenses: Number(activityCounts?.TotalExpenses ?? 0),
        homeworkCount: Number(activityCounts?.HomeworkCount ?? 0),
        noticeCount: Number(activityCounts?.NoticeCount ?? 0),
        subjectCount: Number(activityCounts?.SubjectCount ?? 0),
        timetableCount: Number(activityCounts?.TimetableCount ?? 0),
        pendingLeaves: Number(activityCounts?.PendingLeaves ?? 0),
        approvedLeaves: Number(activityCounts?.ApprovedLeaves ?? 0),
      },
    });
  }),
);
