import crypto from 'node:crypto';
import { Router } from 'express';
import { query, queryOne, withTransaction } from '../db.ts';
import {
  assertNonNegativeFiniteAmount,
  assertPasswordPolicy,
  assertUuid,
  assertValidUsername,
  asyncHandler,
  type AuthenticatedRequest,
  hashPassword,
  HttpError,
  parseRoleKey,
  requireAuth,
  requireRoles,
  requireSchoolId,
  sanitizeFileName,
  toRoleKey,
  validateImageDataUrl,
  writeAuditLog,
} from '../security.ts';

function toDateStr(val: Date | string): string {
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function randomDigits(): number {
  return crypto.randomInt(1000, 9999);
}

function yyyymmdd(): string {
  return new Date().toISOString().slice(0, 10).replace(/-/g, '');
}

async function resolveStudentIdForUser(schoolId: string, userId: string): Promise<string | null> {
  const row = await queryOne<{ Id: string }>(
    'SELECT "Id" FROM students WHERE "SchoolId" = $1 AND "UserId" = $2 LIMIT 1',
    [schoolId, userId],
  );
  return row?.Id ?? null;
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

export const financeRouter = Router();
financeRouter.use(requireAuth);

// Live Financial Summary, Expense Breakdown & Per-Student Fee Ledger
financeRouter.get(
  '/summary',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);

    const [totalsRow, expenseCategories, ledgerRows] = await Promise.all([
      queryOne<{
        totalBilled: string;
        totalCollected: string;
        totalPending: string;
        totalDiscounts: string;
        totalExpenses: string;
        totalInvoices: string;
        paidInvoicesCount: string;
        partialInvoicesCount: string;
        unpaidInvoicesCount: string;
        activeStudentCount: string;
      }>(
        `SELECT
          COALESCE((SELECT SUM("NetAmount") FROM student_fee_invoices WHERE "SchoolId" = $1 AND "Status" <> 'Void'), 0)::text AS "totalBilled",
          COALESCE((SELECT SUM("PaidAmount") FROM student_fee_invoices WHERE "SchoolId" = $1 AND "Status" <> 'Void'), 0)::text AS "totalCollected",
          COALESCE((SELECT SUM("BalanceAmount") FROM student_fee_invoices WHERE "SchoolId" = $1 AND "Status" <> 'Void'), 0)::text AS "totalPending",
          COALESCE((SELECT SUM("DiscountAmount") FROM student_fee_invoices WHERE "SchoolId" = $1 AND "Status" <> 'Void'), 0)::text AS "totalDiscounts",
          COALESCE((SELECT SUM("Amount") FROM expense_records WHERE "SchoolId" = $1), 0)::text AS "totalExpenses",
          (SELECT COUNT(*) FROM student_fee_invoices WHERE "SchoolId" = $1 AND "Status" <> 'Void')::text AS "totalInvoices",
          (SELECT COUNT(*) FROM student_fee_invoices WHERE "SchoolId" = $1 AND "Status" = 'Paid')::text AS "paidInvoicesCount",
          (SELECT COUNT(*) FROM student_fee_invoices WHERE "SchoolId" = $1 AND "Status" = 'Partial')::text AS "partialInvoicesCount",
          (SELECT COUNT(*) FROM student_fee_invoices WHERE "SchoolId" = $1 AND "Status" = 'Unpaid')::text AS "unpaidInvoicesCount",
          (SELECT COUNT(*) FROM students WHERE "SchoolId" = $1 AND "Status" = 'Active')::text AS "activeStudentCount"`,
        [schoolId],
      ),
      query<{
        Category: string;
        TotalAmount: string;
        Count: string;
      }>(
        `SELECT "Category", COALESCE(SUM("Amount"), 0)::text AS "TotalAmount", COUNT(*)::text AS "Count"
           FROM expense_records
          WHERE "SchoolId" = $1
          GROUP BY "Category"
          ORDER BY SUM("Amount") DESC, "Category" ASC`,
        [schoolId],
      ),
      query<{
        StudentId: string;
        AdmissionNo: string;
        FirstName: string;
        LastName: string;
        ClassName: string;
        SectionName: string;
        RollNo: string;
        TotalGross: string;
        TotalDiscount: string;
        TotalNet: string;
        TotalPaid: string;
        TotalDue: string;
        InvoiceCount: string;
        LastPaymentDate: Date | string | null;
      }>(
        `SELECT st."Id" AS "StudentId", st."AdmissionNo", st."FirstName", st."LastName",
                c."Name" AS "ClassName", sec."Name" AS "SectionName", st."RollNo",
                COALESCE(SUM(CASE WHEN i."Status" <> 'Void' THEN i."GrossAmount" ELSE 0 END), 0)::text AS "TotalGross",
                COALESCE(SUM(CASE WHEN i."Status" <> 'Void' THEN i."DiscountAmount" ELSE 0 END), 0)::text AS "TotalDiscount",
                COALESCE(SUM(CASE WHEN i."Status" <> 'Void' THEN i."NetAmount" ELSE 0 END), 0)::text AS "TotalNet",
                COALESCE(SUM(CASE WHEN i."Status" <> 'Void' THEN i."PaidAmount" ELSE 0 END), 0)::text AS "TotalPaid",
                COALESCE(SUM(CASE WHEN i."Status" <> 'Void' THEN i."BalanceAmount" ELSE 0 END), 0)::text AS "TotalDue",
                COUNT(CASE WHEN i."Status" <> 'Void' THEN 1 END)::text AS "InvoiceCount",
                (SELECT MAX(p."PaidAtUtc") FROM payment_records p WHERE p."StudentId" = st."Id" AND p."IsReversed" = false) AS "LastPaymentDate"
           FROM students st
           JOIN class_rooms c ON c."Id" = st."ClassRoomId"
           JOIN sections sec ON sec."Id" = st."SectionId"
           LEFT JOIN student_fee_invoices i ON i."StudentId" = st."Id" AND i."SchoolId" = st."SchoolId"
          WHERE st."SchoolId" = $1
          GROUP BY st."Id", st."AdmissionNo", st."FirstName", st."LastName", c."Name", sec."Name", st."RollNo"
          ORDER BY COALESCE(SUM(CASE WHEN i."Status" <> 'Void' THEN i."BalanceAmount" ELSE 0 END), 0) DESC, st."FirstName" ASC`,
        [schoolId],
      ),
    ]);

    const totalBilled = Number(totalsRow?.totalBilled ?? 0);
    const totalCollected = Number(totalsRow?.totalCollected ?? 0);
    const totalPending = Number(totalsRow?.totalPending ?? 0);
    const totalDiscounts = Number(totalsRow?.totalDiscounts ?? 0);
    const totalExpenses = Number(totalsRow?.totalExpenses ?? 0);

    res.json({
      totals: {
        totalBilled,
        totalCollected,
        totalPending,
        totalDiscounts,
        totalExpenses,
        netBalance: totalCollected - totalExpenses,
        totalInvoices: Number(totalsRow?.totalInvoices ?? 0),
        paidInvoicesCount: Number(totalsRow?.paidInvoicesCount ?? 0),
        partialInvoicesCount: Number(totalsRow?.partialInvoicesCount ?? 0),
        unpaidInvoicesCount: Number(totalsRow?.unpaidInvoicesCount ?? 0),
        activeStudentCount: Number(totalsRow?.activeStudentCount ?? 0),
      },
      expensesByCategory: expenseCategories.map((e) => ({
        category: e.Category || 'General',
        totalAmount: Number(e.TotalAmount),
        count: Number(e.Count),
      })),
      studentLedgers: ledgerRows.map((row) => {
        const invoiceCount = Number(row.InvoiceCount);
        const totalNet = Number(row.TotalNet);
        const totalPaid = Number(row.TotalPaid);
        const totalDue = Number(row.TotalDue);
        let status: 'Paid' | 'Partial' | 'Unpaid' | 'No Invoices' = 'No Invoices';
        if (invoiceCount > 0) {
          if (totalDue <= 0) status = 'Paid';
          else if (totalPaid > 0) status = 'Partial';
          else status = 'Unpaid';
        }
        return {
          studentId: row.StudentId,
          admissionNo: row.AdmissionNo,
          studentName: `${row.FirstName} ${row.LastName}`,
          className: row.ClassName,
          sectionName: row.SectionName,
          rollNo: row.RollNo,
          totalGross: Number(row.TotalGross),
          totalDiscount: Number(row.TotalDiscount),
          totalNet,
          totalPaid,
          totalDue,
          invoiceCount,
          status,
          lastPaymentDate: row.LastPaymentDate ? toDateStr(row.LastPaymentDate) : null,
        };
      }),
    });
  }),
);

// Fee Structures
financeRouter.get(
  '/fee-structures',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const rows = await query<{
      Id: string;
      ClassName: string;
      FeeName: string;
      Category: string;
      Amount: string;
      Frequency: string;
      IsActive: boolean;
    }>(
      'SELECT "Id", "ClassName", "FeeName", "Category", "Amount"::text, "Frequency", "IsActive" FROM fee_structures WHERE "SchoolId" = $1 ORDER BY "ClassName" ASC, "FeeName" ASC',
      [schoolId],
    );
    res.json(
      rows.map((f) => ({
        id: f.Id,
        className: f.ClassName,
        feeName: f.FeeName,
        category: f.Category,
        amount: Number(f.Amount),
        frequency: f.Frequency,
        isActive: f.IsActive,
      })),
    );
  }),
);

financeRouter.post(
  '/fee-structures',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const className = String(req.body?.className ?? '').trim();
    const feeName = String(req.body?.feeName ?? '').trim();
    const category = String(req.body?.category ?? '').trim();
    const amount = assertNonNegativeFiniteAmount(req.body?.amount, 'Fee amount', { allowZero: true });
    const frequency = ['OneTime', 'Monthly', 'Quarterly', 'Annual'].includes(
      String(req.body?.frequency ?? ''),
    )
      ? String(req.body?.frequency)
      : 'Monthly';

    const id = crypto.randomUUID();
    await query(
      `INSERT INTO fee_structures (
        "Id", "SchoolId", "ClassName", "FeeName", "Category", "Amount", "Frequency", "IsActive", "CreatedAtUtc"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8)`,
      [id, schoolId, className, feeName, category, amount, frequency, new Date()],
    );

    res.json({ id, className, feeName, category, amount, frequency, isActive: true });
  }),
);

financeRouter.put(
  '/fee-structures/:feeStructureId',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const feeStructureId = assertUuid(req.params.feeStructureId, 'feeStructureId');
    const className = String(req.body?.className ?? '').trim();
    const feeName = String(req.body?.feeName ?? '').trim();
    const category = String(req.body?.category ?? '').trim();
    const amount = assertNonNegativeFiniteAmount(req.body?.amount, 'Fee amount', { allowZero: true });
    const frequency = ['OneTime', 'Monthly', 'Quarterly', 'Annual'].includes(
      String(req.body?.frequency ?? ''),
    )
      ? String(req.body?.frequency)
      : 'Monthly';

    const updated = await queryOne<{ IsActive: boolean }>(
      `UPDATE fee_structures
          SET "ClassName" = $1, "FeeName" = $2, "Category" = $3, "Amount" = $4,
              "Frequency" = $5, "UpdatedAtUtc" = $6
        WHERE "Id" = $7 AND "SchoolId" = $8
        RETURNING "IsActive"`,
      [className, feeName, category, amount, frequency, new Date(), feeStructureId, schoolId],
    );
    if (!updated) {
      throw new HttpError(404, 'Fee structure not found.', 'NOT_FOUND');
    }

    res.json({
      id: feeStructureId,
      className,
      feeName,
      category,
      amount,
      frequency,
      isActive: updated.IsActive,
    });
  }),
);

financeRouter.delete(
  '/fee-structures/:feeStructureId',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const feeStructureId = assertUuid(req.params.feeStructureId, 'feeStructureId');
    const deleted = await query<{ Id: string }>(
      'DELETE FROM fee_structures WHERE "Id" = $1 AND "SchoolId" = $2 RETURNING "Id"',
      [feeStructureId, schoolId],
    );
    if (deleted.length === 0) {
      throw new HttpError(404, 'Fee structure not found.', 'NOT_FOUND');
    }
    res.status(204).send();
  }),
);

// Invoices
financeRouter.get(
  '/invoices',
  requireRoles('admin', 'accountant', 'student', 'parent'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 10));
    const status = String(req.query.status ?? '').trim();
    const search = String(req.query.search ?? '').trim();
    let studentId = String(req.query.studentId ?? '').trim();

    const conditions: string[] = [`i."SchoolId" = $1`];
    const params: unknown[] = [schoolId];

    if (actor.role === 'student') {
      const myStudentId = await resolveStudentIdForUser(schoolId, actor.userId);
      if (!myStudentId) {
        res.json({ items: [], totalCount: 0, page, pageSize, totalPages: 1 });
        return;
      }
      studentId = myStudentId;
    } else if (actor.role === 'parent') {
      const childIds = await resolveParentChildIds(schoolId, actor.userId);
      if (childIds.length === 0) {
        res.json({ items: [], totalCount: 0, page, pageSize, totalPages: 1 });
        return;
      }
      if (studentId) {
        if (!childIds.includes(studentId)) {
          res.json({ items: [], totalCount: 0, page, pageSize, totalPages: 1 });
          return;
        }
      } else {
        params.push(childIds);
        conditions.push(`i."StudentId" = ANY($${params.length}::uuid[])`);
      }
    }

    if (studentId) {
      assertUuid(studentId, 'studentId');
      params.push(studentId);
      conditions.push(`i."StudentId" = $${params.length}`);
    }
    if (status && ['Unpaid', 'Partial', 'Paid', 'Void'].includes(status)) {
      params.push(status);
      conditions.push(`i."Status" = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const p = `$${params.length}`;
      conditions.push(
        `(i."InvoiceNo" ILIKE ${p} OR st."FirstName" ILIKE ${p} OR st."LastName" ILIKE ${p})`,
      );
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const countRow = await queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS count
         FROM student_fee_invoices i
         JOIN students st ON st."Id" = i."StudentId"
         ${whereClause}`,
      params,
    );
    const totalCount = Number(countRow?.count ?? 0);

    const rows = await query<{
      Id: string;
      InvoiceNo: string;
      StudentId: string;
      FirstName: string;
      LastName: string;
      AdmissionNo: string;
      ClassName: string;
      Title: string;
      DueDate: Date | string;
      GrossAmount: string;
      DiscountAmount: string;
      NetAmount: string;
      PaidAmount: string;
      BalanceAmount: string;
      Status: string;
    }>(
      `SELECT i."Id", i."InvoiceNo", i."StudentId", st."FirstName", st."LastName",
              st."AdmissionNo", c."Name" AS "ClassName", i."Title", i."DueDate",
              i."GrossAmount"::text, i."DiscountAmount"::text, i."NetAmount"::text,
              i."PaidAmount"::text, i."BalanceAmount"::text, i."Status"
         FROM student_fee_invoices i
         JOIN students st ON st."Id" = i."StudentId"
         JOIN class_rooms c ON c."Id" = st."ClassRoomId"
         ${whereClause}
         ORDER BY i."CreatedAtUtc" DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, (page - 1) * pageSize],
    );

    res.json({
      items: rows.map((i) => ({
        id: i.Id,
        invoiceNo: i.InvoiceNo,
        studentId: i.StudentId,
        studentName: `${i.FirstName} ${i.LastName}`,
        admissionNo: i.AdmissionNo,
        className: i.ClassName,
        title: i.Title,
        dueDate: toDateStr(i.DueDate),
        grossAmount: Number(i.GrossAmount),
        discountAmount: Number(i.DiscountAmount),
        netAmount: Number(i.NetAmount),
        paidAmount: Number(i.PaidAmount),
        balanceAmount: Number(i.BalanceAmount),
        status: i.Status,
      })),
      totalCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    });
  }),
);

financeRouter.post(
  '/invoices',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const studentId = assertUuid(String(req.body?.studentId ?? ''), 'studentId');
    const title = String(req.body?.title ?? '').trim();
    const dueDate = String(req.body?.dueDate ?? '').trim();
    const grossAmount = assertNonNegativeFiniteAmount(req.body?.grossAmount, 'Gross amount', { allowZero: true });
    const discountAmount = assertNonNegativeFiniteAmount(req.body?.discountAmount ?? 0, 'Discount amount', { allowZero: true });
    if (discountAmount > grossAmount) {
      throw new HttpError(400, 'Discount amount cannot exceed gross amount.', 'INVALID_AMOUNT');
    }

    const student = await queryOne<{
      Id: string;
      FirstName: string;
      LastName: string;
      AdmissionNo: string;
      ClassName: string;
    }>(
      `SELECT st."Id", st."FirstName", st."LastName", st."AdmissionNo", c."Name" AS "ClassName"
         FROM students st
         JOIN class_rooms c ON c."Id" = st."ClassRoomId"
        WHERE st."Id" = $1 AND st."SchoolId" = $2`,
      [studentId, schoolId],
    );
    if (!student) {
      throw new HttpError(404, 'Student not found.', 'NOT_FOUND');
    }

    const schoolMeta = await queryOne<{ BillPrefix: string | null }>(
      'SELECT "BillPrefix" FROM school_tenants WHERE "Id" = $1',
      [schoolId],
    );
    const rawPrefix = (schoolMeta?.BillPrefix || 'BILL')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '');
    const prefix = rawPrefix || 'BILL';

    const netAmount = Math.max(0, grossAmount - discountAmount);
    const status = netAmount === 0 ? 'Paid' : 'Unpaid';
    const invoiceNo = `${prefix}-${yyyymmdd()}-${randomDigits()}`;
    const id = crypto.randomUUID();

    const activeSess = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM academic_sessions WHERE "SchoolId" = $1 AND "IsCurrent" = true LIMIT 1',
      [schoolId],
    );
    const activeEnr = activeSess
      ? await queryOne<{ Id: string }>(
          'SELECT "Id" FROM student_enrollments WHERE "SchoolId" = $1 AND "StudentId" = $2 AND "AcademicSessionId" = $3 LIMIT 1',
          [schoolId, student.Id, activeSess.Id],
        )
      : null;

    await query(
      `INSERT INTO student_fee_invoices (
        "Id", "SchoolId", "InvoiceNo", "StudentId", "Title", "DueDate",
        "GrossAmount", "DiscountAmount", "NetAmount", "PaidAmount", "BalanceAmount",
        "Status", "AcademicSessionId", "EnrollmentId", "CreatedAtUtc"
      ) VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,0,$9,$10,$11,$12,$13)`,
      [
        id,
        schoolId,
        invoiceNo,
        student.Id,
        title,
        dueDate,
        grossAmount,
        discountAmount,
        netAmount,
        status,
        activeSess?.Id ?? null,
        activeEnr?.Id ?? null,
        new Date(),
      ],
    );

    res.json({
      id,
      invoiceNo,
      studentId: student.Id,
      studentName: `${student.FirstName} ${student.LastName}`,
      admissionNo: student.AdmissionNo,
      className: student.ClassName,
      title,
      dueDate,
      grossAmount,
      discountAmount,
      netAmount,
      paidAmount: 0,
      balanceAmount: netAmount,
      status,
    });
  }),
);

financeRouter.put(
  '/invoices/:invoiceId',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const invoiceId = assertUuid(req.params.invoiceId, 'invoiceId');
    const title = String(req.body?.title ?? '').trim();
    const dueDate = String(req.body?.dueDate ?? '').trim();
    const grossAmount = assertNonNegativeFiniteAmount(req.body?.grossAmount, 'Gross amount', { allowZero: true });
    const discountAmount = assertNonNegativeFiniteAmount(req.body?.discountAmount ?? 0, 'Discount amount', { allowZero: true });
    if (discountAmount > grossAmount) {
      throw new HttpError(400, 'Discount amount cannot exceed gross amount.', 'INVALID_AMOUNT');
    }
    const requestedStatus = String(req.body?.status ?? '');

    const existing = await queryOne<{
      Id: string;
      InvoiceNo: string;
      StudentId: string;
      PaidAmount: string;
      FirstName: string;
      LastName: string;
      AdmissionNo: string;
      ClassName: string;
    }>(
      `SELECT i."Id", i."InvoiceNo", i."StudentId", i."PaidAmount"::text,
              st."FirstName", st."LastName", st."AdmissionNo", c."Name" AS "ClassName"
         FROM student_fee_invoices i
         JOIN students st ON st."Id" = i."StudentId"
         JOIN class_rooms c ON c."Id" = st."ClassRoomId"
        WHERE i."Id" = $1 AND i."SchoolId" = $2`,
      [invoiceId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'Invoice not found.', 'NOT_FOUND');
    }

    const paidAmount = Number(existing.PaidAmount);
    const netAmount = Math.max(0, grossAmount - discountAmount);
    const balanceAmount = Math.max(0, netAmount - paidAmount);
    const status = ['Unpaid', 'Partial', 'Paid', 'Void'].includes(requestedStatus)
      ? requestedStatus
      : balanceAmount <= 0
        ? 'Paid'
        : paidAmount > 0
          ? 'Partial'
          : 'Unpaid';

    await query(
      `UPDATE student_fee_invoices
          SET "Title" = $1, "DueDate" = $2::date, "GrossAmount" = $3, "DiscountAmount" = $4,
              "NetAmount" = $5, "BalanceAmount" = $6, "Status" = $7, "UpdatedAtUtc" = $8
        WHERE "Id" = $9 AND "SchoolId" = $10`,
      [title, dueDate, grossAmount, discountAmount, netAmount, balanceAmount, status, new Date(), invoiceId, schoolId],
    );

    res.json({
      id: invoiceId,
      invoiceNo: existing.InvoiceNo,
      studentId: existing.StudentId,
      studentName: `${existing.FirstName} ${existing.LastName}`,
      admissionNo: existing.AdmissionNo,
      className: existing.ClassName,
      title,
      dueDate,
      grossAmount,
      discountAmount,
      netAmount,
      paidAmount,
      balanceAmount,
      status,
    });
  }),
);

financeRouter.patch(
  '/invoices/:invoiceId/status',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const invoiceId = assertUuid(req.params.invoiceId, 'invoiceId');
    const requestedStatus = String(req.body?.status ?? '').trim();
    if (!['Unpaid', 'Partial', 'Paid', 'Void'].includes(requestedStatus)) {
      throw new HttpError(400, 'Status must be Unpaid, Partial, Paid, or Void.', 'VALIDATION_ERROR');
    }
    const paymentMethod = String(req.body?.paymentMethod ?? 'Cash').trim() || 'Cash';
    const recordPayment = req.body?.recordPayment !== false;
    const now = new Date();

    const updated = await withTransaction(async (client) => {
      const inv = await queryOne<{
        Id: string;
        InvoiceNo: string;
        StudentId: string;
        Title: string;
        DueDate: Date | string;
        GrossAmount: string;
        DiscountAmount: string;
        NetAmount: string;
        PaidAmount: string;
        BalanceAmount: string;
        FirstName: string;
        LastName: string;
        AdmissionNo: string;
        ClassName: string;
      }>(
        `SELECT i."Id", i."InvoiceNo", i."StudentId", i."Title", i."DueDate",
                i."GrossAmount"::text, i."DiscountAmount"::text, i."NetAmount"::text,
                i."PaidAmount"::text, i."BalanceAmount"::text,
                st."FirstName", st."LastName", st."AdmissionNo", c."Name" AS "ClassName"
           FROM student_fee_invoices i
           JOIN students st ON st."Id" = i."StudentId"
           JOIN class_rooms c ON c."Id" = st."ClassRoomId"
          WHERE i."Id" = $1 AND i."SchoolId" = $2
          FOR UPDATE`,
        [invoiceId, schoolId],
        client,
      );
      if (!inv) {
        throw new HttpError(404, 'Invoice not found.', 'NOT_FOUND');
      }

      const netAmount = Number(inv.NetAmount);
      let paidAmount = Number(inv.PaidAmount);
      let balanceAmount = Number(inv.BalanceAmount);

      if (requestedStatus === 'Paid') {
        if (recordPayment && balanceAmount > 0) {
          const receiptNo = `RCP-${yyyymmdd()}-${randomDigits()}`;
          await query(
            `INSERT INTO payment_records (
              "Id", "SchoolId", "ReceiptNo", "InvoiceId", "StudentId", "Amount",
              "PaymentMethod", "ReferenceNo", "PaidAtUtc", "CollectedByUserId",
              "CollectedByName", "IsReversed", "CreatedAtUtc"
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,false,$9)`,
            [
              crypto.randomUUID(),
              schoolId,
              receiptNo,
              inv.Id,
              inv.StudentId,
              balanceAmount,
              paymentMethod,
              'Status marked Paid',
              now,
              actor.userId,
              actor.username,
            ],
            client,
          );
          paidAmount = netAmount;
        }
        balanceAmount = 0;
      } else if (requestedStatus === 'Void') {
        balanceAmount = 0;
      } else {
        balanceAmount = Math.max(0, netAmount - paidAmount);
      }

      await query(
        `UPDATE student_fee_invoices
            SET "PaidAmount" = $1, "BalanceAmount" = $2, "Status" = $3, "UpdatedAtUtc" = $4
          WHERE "Id" = $5 AND "SchoolId" = $6`,
        [paidAmount, balanceAmount, requestedStatus, now, invoiceId, schoolId],
        client,
      );

      return {
        id: inv.Id,
        invoiceNo: inv.InvoiceNo,
        studentId: inv.StudentId,
        studentName: `${inv.FirstName} ${inv.LastName}`,
        admissionNo: inv.AdmissionNo,
        className: inv.ClassName,
        title: inv.Title,
        dueDate: toDateStr(inv.DueDate),
        grossAmount: Number(inv.GrossAmount),
        discountAmount: Number(inv.DiscountAmount),
        netAmount,
        paidAmount,
        balanceAmount,
        status: requestedStatus,
      };
    });

    res.json(updated);
  }),
);

financeRouter.delete(
  '/invoices/:invoiceId',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const invoiceId = assertUuid(req.params.invoiceId, 'invoiceId');
    const existing = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM student_fee_invoices WHERE "Id" = $1 AND "SchoolId" = $2',
      [invoiceId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'Invoice not found.', 'NOT_FOUND');
    }

    await withTransaction(async (client) => {
      await query(
        'DELETE FROM payment_records WHERE "InvoiceId" = $1 AND "SchoolId" = $2',
        [invoiceId, schoolId],
        client,
      );
      await query(
        'DELETE FROM student_fee_invoices WHERE "Id" = $1 AND "SchoolId" = $2',
        [invoiceId, schoolId],
        client,
      );
    });
    res.status(204).send();
  }),
);

financeRouter.post(
  '/invoices/bulk',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const body = req.body ?? {};
    const title = String(body.title ?? '').trim().slice(0, 160);
    const dueDate = String(body.dueDate ?? '').trim();
    const classRoomId = body.classRoomId ? assertUuid(String(body.classRoomId), 'classRoomId') : null;
    const skipDuplicates = body.skipDuplicates !== false;
    const feeStructureIds: string[] = Array.isArray(body.feeStructureIds)
      ? body.feeStructureIds.map((id: unknown) => assertUuid(String(id), 'feeStructureId'))
      : [];

    if (!title || !dueDate) {
      throw new HttpError(400, 'Invoice title and due date are required.', 'VALIDATION_ERROR');
    }

    let grossAmount = 0;
    if (feeStructureIds.length > 0) {
      const structures = await query<{ Amount: string }>(
        `SELECT "Amount"::text
           FROM fee_structures
          WHERE "SchoolId" = $1 AND "Id" = ANY($2::uuid[]) AND "IsActive" = true`,
        [schoolId, feeStructureIds],
      );
      if (structures.length === 0) {
        throw new HttpError(400, 'No valid active fee structures selected.', 'VALIDATION_ERROR');
      }
      grossAmount = structures.reduce((acc, s) => acc + Number(s.Amount), 0);
      grossAmount = assertNonNegativeFiniteAmount(grossAmount, 'Gross amount', { allowZero: false });
    } else {
      grossAmount = assertNonNegativeFiniteAmount(body.grossAmount, 'Gross amount', { allowZero: false });
    }

    const discountAmount = assertNonNegativeFiniteAmount(body.discountAmount ?? 0, 'Discount amount', {
      allowZero: true,
    });
    if (discountAmount > grossAmount) {
      throw new HttpError(400, 'Discount amount cannot exceed gross amount.', 'INVALID_AMOUNT');
    }

    const netAmount = Math.max(0, grossAmount - discountAmount);
    const status = netAmount === 0 ? 'Paid' : 'Unpaid';

    const schoolMeta = await queryOne<{ BillPrefix: string | null }>(
      'SELECT "BillPrefix" FROM school_tenants WHERE "Id" = $1',
      [schoolId],
    );
    const rawPrefix = (schoolMeta?.BillPrefix || 'BILL')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '');
    const prefix = rawPrefix || 'BILL';

    const result = await withTransaction(async (client) => {
      const students = classRoomId
        ? await query<{ Id: string }>(
            'SELECT "Id" FROM students WHERE "SchoolId" = $1 AND "ClassRoomId" = $2 AND "Status" = \'Active\'',
            [schoolId, classRoomId],
            client,
          )
        : await query<{ Id: string }>(
            'SELECT "Id" FROM students WHERE "SchoolId" = $1 AND "Status" = \'Active\'',
            [schoolId],
            client,
          );

      if (students.length === 0) {
        return { createdCount: 0, skippedCount: 0, totalNetAmount: 0 };
      }

      let existingSet = new Set<string>();
      if (skipDuplicates) {
        const dupRows = await query<{ StudentId: string }>(
          `SELECT "StudentId"
             FROM student_fee_invoices
            WHERE "SchoolId" = $1 AND LOWER("Title") = LOWER($2) AND "Status" <> 'Void'`,
          [schoolId, title],
          client,
        );
        existingSet = new Set(dupRows.map((d) => d.StudentId));
      }

      const now = new Date();
      let createdCount = 0;
      let skippedCount = 0;
      const dateTag = yyyymmdd();

      const activeSess = await queryOne<{ Id: string }>(
        'SELECT "Id" FROM academic_sessions WHERE "SchoolId" = $1 AND "IsCurrent" = true LIMIT 1',
        [schoolId],
        client,
      );
      const enrRows = activeSess
        ? await query<{ Id: string; StudentId: string }>(
            'SELECT "Id", "StudentId" FROM student_enrollments WHERE "SchoolId" = $1 AND "AcademicSessionId" = $2',
            [schoolId, activeSess.Id],
            client,
          )
        : [];
      const enrByStudent = new Map(enrRows.map((e) => [e.StudentId, e.Id]));

      for (const st of students) {
        if (skipDuplicates && existingSet.has(st.Id)) {
          skippedCount += 1;
          continue;
        }
        const invoiceNo = `${prefix}-${dateTag}-${crypto.randomInt(10000, 99999)}`;
        await query(
          `INSERT INTO student_fee_invoices (
            "Id", "SchoolId", "InvoiceNo", "StudentId", "Title", "DueDate",
            "GrossAmount", "DiscountAmount", "NetAmount", "PaidAmount", "BalanceAmount",
            "Status", "AcademicSessionId", "EnrollmentId", "CreatedAtUtc"
          ) VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,0,$9,$10,$11,$12,$13)`,
          [
            crypto.randomUUID(),
            schoolId,
            invoiceNo,
            st.Id,
            title,
            dueDate,
            grossAmount,
            discountAmount,
            netAmount,
            status,
            activeSess?.Id ?? null,
            enrByStudent.get(st.Id) ?? null,
            now,
          ],
          client,
        );
        createdCount += 1;
      }

      await writeAuditLog(
        {
          actorUserId: req.currentUser!.userId,
          actorUsername: req.currentUser!.username,
          actorRole: req.currentUser!.role,
          action: 'BULK_GENERATE_INVOICES',
          targetType: 'StudentFeeInvoice',
          targetLabel: `${title} (${createdCount} created)`,
          schoolId,
          ipAddress: req.currentUser!.ipAddress,
        },
        client,
      );

      return {
        createdCount,
        skippedCount,
        totalNetAmount: Math.round(createdCount * netAmount * 100) / 100,
      };
    });

    res.status(201).json(result);
  }),
);

// Payments
financeRouter.get(
  '/payments',
  requireRoles('admin', 'accountant', 'student', 'parent'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    let studentId = String(req.query.studentId ?? '').trim();

    const conditions: string[] = [`p."SchoolId" = $1`];
    const params: unknown[] = [schoolId];

    if (actor.role === 'student') {
      const myStudentId = await resolveStudentIdForUser(schoolId, actor.userId);
      if (!myStudentId) {
        res.json([]);
        return;
      }
      studentId = myStudentId;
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
        conditions.push(`p."StudentId" = ANY($${params.length}::uuid[])`);
      }
    }

    if (studentId) {
      assertUuid(studentId, 'studentId');
      params.push(studentId);
      conditions.push(`p."StudentId" = $${params.length}`);
    }

    const rows = await query<{
      Id: string;
      ReceiptNo: string;
      InvoiceNo: string;
      InvoiceTitle: string;
      AdmissionNo: string;
      ClassName: string;
      FirstName: string;
      LastName: string;
      Amount: string;
      PaymentMethod: string;
      PaidAtUtc: Date;
      CollectedByName: string;
      IsReversed: boolean;
      ReversalReason: string | null;
      ReversedAtUtc: Date | null;
    }>(
      `SELECT p."Id", p."ReceiptNo", i."InvoiceNo", i."Title" AS "InvoiceTitle",
              st."AdmissionNo", c."Name" AS "ClassName", st."FirstName", st."LastName",
              p."Amount"::text, p."PaymentMethod", p."PaidAtUtc", p."CollectedByName",
              p."IsReversed", p."ReversalReason", p."ReversedAtUtc"
         FROM payment_records p
         JOIN student_fee_invoices i ON i."Id" = p."InvoiceId"
         JOIN students st ON st."Id" = i."StudentId"
         JOIN class_rooms c ON c."Id" = st."ClassRoomId"
        WHERE ${conditions.join(' AND ')}
        ORDER BY p."PaidAtUtc" DESC`,
      params,
    );

    res.json(
      rows.map((p) => ({
        id: p.Id,
        receiptNo: p.ReceiptNo,
        invoiceNo: p.InvoiceNo,
        invoiceTitle: p.InvoiceTitle,
        admissionNo: p.AdmissionNo,
        className: p.ClassName,
        studentName: `${p.FirstName} ${p.LastName}`,
        amount: Number(p.Amount),
        paymentMethod: p.PaymentMethod,
        paidAt: new Date(p.PaidAtUtc).toISOString(),
        collectedByName: p.CollectedByName,
        isReversed: p.IsReversed,
        reversalReason: p.ReversalReason ?? undefined,
        reversedAt: p.ReversedAtUtc ? new Date(p.ReversedAtUtc).toISOString() : undefined,
      })),
    );
  }),
);

financeRouter.post(
  '/payments',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const invoiceId = assertUuid(String(req.body?.invoiceId ?? ''), 'invoiceId');
    const amount = assertNonNegativeFiniteAmount(req.body?.amount, 'Payment amount', { allowZero: false });
    const paymentMethod = String(req.body?.paymentMethod ?? 'Cash').trim();
    const referenceNo = req.body?.referenceNo ? String(req.body.referenceNo).trim() : null;

    const paymentId = crypto.randomUUID();
    const receiptNo = `RCP-${yyyymmdd()}-${randomDigits()}`;
    const now = new Date();

    const invoiceMeta = await withTransaction(async (client) => {
      const inv = await queryOne<{
        Id: string;
        InvoiceNo: string;
        StudentId: string;
        NetAmount: string;
        PaidAmount: string;
        BalanceAmount: string;
        FirstName: string;
        LastName: string;
      }>(
        `SELECT i."Id", i."InvoiceNo", i."StudentId", i."NetAmount"::text,
                i."PaidAmount"::text, i."BalanceAmount"::text,
                st."FirstName", st."LastName"
           FROM student_fee_invoices i
           JOIN students st ON st."Id" = i."StudentId"
          WHERE i."Id" = $1 AND i."SchoolId" = $2
          FOR UPDATE`,
        [invoiceId, schoolId],
        client,
      );
      if (!inv) {
        throw new HttpError(404, 'Invoice not found.', 'NOT_FOUND');
      }

      const currentBalance = Number(inv.BalanceAmount);
      if (amount <= 0 || amount > currentBalance) {
        throw new HttpError(
          400,
          'Payment amount must be positive and cannot exceed remaining balance.',
          'INVALID_PAYMENT_AMOUNT',
        );
      }

      await query(
        `INSERT INTO payment_records (
          "Id", "SchoolId", "ReceiptNo", "InvoiceId", "StudentId", "Amount",
          "PaymentMethod", "ReferenceNo", "PaidAtUtc", "CollectedByUserId",
          "CollectedByName", "IsReversed", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,false,$9)`,
        [
          paymentId,
          schoolId,
          receiptNo,
          inv.Id,
          inv.StudentId,
          amount,
          paymentMethod,
          referenceNo,
          now,
          actor.userId,
          actor.username,
        ],
        client,
      );

      const newPaid = Number(inv.PaidAmount) + amount;
      const newBalance = Math.max(0, Number(inv.NetAmount) - newPaid);
      const nextStatus = newBalance <= 0 ? 'Paid' : 'Partial';

      await query(
        `UPDATE student_fee_invoices
            SET "PaidAmount" = $1, "BalanceAmount" = $2, "Status" = $3, "UpdatedAtUtc" = $4
          WHERE "Id" = $5 AND "SchoolId" = $6`,
        [newPaid, newBalance, nextStatus, now, inv.Id, schoolId],
        client,
      );

      return inv;
    });

    res.json({
      id: paymentId,
      receiptNo,
      invoiceNo: invoiceMeta.InvoiceNo,
      studentName: `${invoiceMeta.FirstName} ${invoiceMeta.LastName}`,
      amount,
      paymentMethod,
      paidAt: now.toISOString(),
      collectedByName: actor.username,
      isReversed: false,
    });
  }),
);

// Expenses
financeRouter.get(
  '/expenses',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const rows = await query<{
      Id: string;
      ExpenseNo: string;
      Category: string;
      Title: string;
      Amount: string;
      ExpenseDate: Date | string;
      VendorName: string;
      PaymentMethod: string;
    }>(
      `SELECT "Id", "ExpenseNo", "Category", "Title", "Amount"::text,
              "ExpenseDate", "VendorName", "PaymentMethod"
         FROM expense_records
        WHERE "SchoolId" = $1
        ORDER BY "ExpenseDate" DESC`,
      [schoolId],
    );
    res.json(
      rows.map((e) => ({
        id: e.Id,
        expenseNo: e.ExpenseNo,
        category: e.Category,
        title: e.Title,
        amount: Number(e.Amount),
        expenseDate: toDateStr(e.ExpenseDate),
        vendorName: e.VendorName,
        paymentMethod: e.PaymentMethod,
      })),
    );
  }),
);

financeRouter.post(
  '/expenses',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const category = String(req.body?.category ?? '').trim();
    const title = String(req.body?.title ?? '').trim();
    const amount = assertNonNegativeFiniteAmount(req.body?.amount, 'Expense amount', { allowZero: false });
    const expenseDate = String(req.body?.expenseDate ?? '').trim();
    const vendorName = String(req.body?.vendorName ?? '').trim();
    const paymentMethod = String(req.body?.paymentMethod ?? '').trim();
    const id = crypto.randomUUID();
    const expenseNo = `EXP-${yyyymmdd()}-${randomDigits()}`;

    await query(
      `INSERT INTO expense_records (
        "Id", "SchoolId", "ExpenseNo", "Category", "Title", "Amount",
        "ExpenseDate", "VendorName", "PaymentMethod", "RecordedByUserId", "CreatedAtUtc"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8,$9,$10,$11)`,
      [
        id,
        schoolId,
        expenseNo,
        category,
        title,
        amount,
        expenseDate,
        vendorName,
        paymentMethod,
        req.currentUser!.userId,
        new Date(),
      ],
    );

    res.json({ id, expenseNo, category, title, amount, expenseDate, vendorName, paymentMethod });
  }),
);

financeRouter.put(
  '/expenses/:expenseId',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const expenseId = assertUuid(req.params.expenseId, 'expenseId');
    const category = String(req.body?.category ?? '').trim();
    const title = String(req.body?.title ?? '').trim();
    const amount = assertNonNegativeFiniteAmount(req.body?.amount, 'Expense amount', { allowZero: false });
    const expenseDate = String(req.body?.expenseDate ?? '').trim();
    const vendorName = String(req.body?.vendorName ?? '').trim();
    const paymentMethod = String(req.body?.paymentMethod ?? '').trim();

    const updated = await queryOne<{ ExpenseNo: string }>(
      `UPDATE expense_records
          SET "Category" = $1, "Title" = $2, "Amount" = $3, "ExpenseDate" = $4::date,
              "VendorName" = $5, "PaymentMethod" = $6, "UpdatedAtUtc" = $7
        WHERE "Id" = $8 AND "SchoolId" = $9
        RETURNING "ExpenseNo"`,
      [category, title, amount, expenseDate, vendorName, paymentMethod, new Date(), expenseId, schoolId],
    );
    if (!updated) {
      throw new HttpError(404, 'Expense record not found.', 'NOT_FOUND');
    }

    res.json({
      id: expenseId,
      expenseNo: updated.ExpenseNo,
      category,
      title,
      amount,
      expenseDate,
      vendorName,
      paymentMethod,
    });
  }),
);

financeRouter.delete(
  '/expenses/:expenseId',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const expenseId = assertUuid(req.params.expenseId, 'expenseId');
    const deleted = await query<{ Id: string }>(
      'DELETE FROM expense_records WHERE "Id" = $1 AND "SchoolId" = $2 RETURNING "Id"',
      [expenseId, schoolId],
    );
    if (deleted.length === 0) {
      throw new HttpError(404, 'Expense record not found.', 'NOT_FOUND');
    }
    res.status(204).send();
  }),
);

financeRouter.post(
  '/payments/:paymentId/reverse',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const paymentId = assertUuid(req.params.paymentId, 'paymentId');
    const reason = String(req.body?.reason ?? '').trim().slice(0, 300);

    if (reason.length < 3) {
      throw new HttpError(
        400,
        'Please provide a clear reason (at least 3 characters) to reverse this payment.',
        'VALIDATION_ERROR',
      );
    }

    const now = new Date();
    const reversed = await withTransaction(async (client) => {
      const payment = await queryOne<{
        Id: string;
        ReceiptNo: string;
        InvoiceId: string;
        Amount: string;
        IsReversed: boolean;
      }>(
        `SELECT "Id", "ReceiptNo", "InvoiceId", "Amount"::text, "IsReversed"
           FROM payment_records
          WHERE "Id" = $1 AND "SchoolId" = $2
          FOR UPDATE`,
        [paymentId, schoolId],
        client,
      );
      if (!payment) {
        throw new HttpError(404, 'Payment record not found.', 'NOT_FOUND');
      }
      if (payment.IsReversed) {
        throw new HttpError(409, 'This payment has already been reversed.', 'ALREADY_REVERSED');
      }

      const invoice = await queryOne<{
        Id: string;
        NetAmount: string;
        PaidAmount: string;
        Status: string;
      }>(
        `SELECT "Id", "NetAmount"::text, "PaidAmount"::text, "Status"
           FROM student_fee_invoices
          WHERE "Id" = $1 AND "SchoolId" = $2
          FOR UPDATE`,
        [payment.InvoiceId, schoolId],
        client,
      );
      if (!invoice) {
        throw new HttpError(404, 'Linked invoice not found.', 'NOT_FOUND');
      }

      await query(
        `UPDATE payment_records
            SET "IsReversed" = true,
                "ReversalReason" = $1,
                "ReversedAtUtc" = $2,
                "ReversedByUserId" = $3
          WHERE "Id" = $4 AND "SchoolId" = $5`,
        [reason, now, actor.userId, paymentId, schoolId],
        client,
      );

      const sumRow = await queryOne<{ TotalPaid: string }>(
        `SELECT COALESCE(SUM("Amount"), 0)::text AS "TotalPaid"
           FROM payment_records
          WHERE "InvoiceId" = $1 AND "SchoolId" = $2 AND "IsReversed" = false`,
        [invoice.Id, schoolId],
        client,
      );
      const nextPaid = Number(sumRow?.TotalPaid ?? 0);
      const netAmount = Number(invoice.NetAmount);
      const nextBalance = Math.max(0, Math.round((netAmount - nextPaid) * 100) / 100);
      const nextStatus =
        invoice.Status === 'Void'
          ? 'Void'
          : nextBalance <= 0
            ? 'Paid'
            : nextPaid > 0
              ? 'Partial'
              : 'Unpaid';

      await query(
        `UPDATE student_fee_invoices
            SET "PaidAmount" = $1, "BalanceAmount" = $2, "Status" = $3, "UpdatedAtUtc" = $4
          WHERE "Id" = $5 AND "SchoolId" = $6`,
        [nextPaid, nextBalance, nextStatus, now, invoice.Id, schoolId],
        client,
      );

      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorUsername: actor.username,
          actorRole: actor.role,
          action: 'REVERSE_PAYMENT',
          targetType: 'PaymentRecord',
          targetLabel: `${payment.ReceiptNo} (${reason.slice(0, 60)})`,
          schoolId,
          ipAddress: actor.ipAddress,
        },
        client,
      );

      return {
        id: payment.Id,
        receiptNo: payment.ReceiptNo,
        isReversed: true,
        reversalReason: reason,
        reversedAt: now.toISOString(),
        invoicePaidAmount: nextPaid,
        invoiceBalanceAmount: nextBalance,
        invoiceStatus: nextStatus,
      };
    });

    res.json(reversed);
  }),
);

// Discount & Scholarship Rules
const VALID_DISCOUNT_CATEGORIES = new Set([
  'Scholarship',
  'Sibling',
  'Merit',
  'Staff Ward',
  'Financial Aid',
  'Early Bird',
  'Other',
]);

financeRouter.get(
  '/discounts',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const rows = await query<{
      Id: string;
      Name: string;
      Category: string;
      DiscountType: string;
      Value: string;
      Description: string | null;
      IsActive: boolean;
      CreatedAtUtc: Date;
    }>(
      `SELECT "Id", "Name", "Category", "DiscountType", "Value"::text,
              "Description", "IsActive", "CreatedAtUtc"
         FROM discount_rules
        WHERE "SchoolId" = $1
        ORDER BY "CreatedAtUtc" DESC`,
      [schoolId],
    );

    res.json(
      rows.map((d) => ({
        id: d.Id,
        name: d.Name,
        category: d.Category,
        discountType: d.DiscountType as 'Percentage' | 'Fixed',
        value: Number(d.Value),
        description: d.Description ?? '',
        isActive: d.IsActive,
        createdAt: new Date(d.CreatedAtUtc).toISOString(),
      })),
    );
  }),
);

financeRouter.get(
  '/discounts/applied',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const rows = await query<{
      Id: string;
      InvoiceNo: string;
      StudentName: string;
      AdmissionNo: string;
      ClassName: string;
      Title: string;
      GrossAmount: string;
      DiscountAmount: string;
      NetAmount: string;
      Status: string;
      DueDate: Date | string;
    }>(
      `SELECT i."Id", i."InvoiceNo",
              (st."FirstName" || ' ' || st."LastName") AS "StudentName",
              st."AdmissionNo", c."Name" AS "ClassName",
              i."Title", i."GrossAmount"::text, i."DiscountAmount"::text,
              i."NetAmount"::text, i."Status", i."DueDate"
         FROM student_fee_invoices i
         JOIN students st ON st."Id" = i."StudentId"
         JOIN class_rooms c ON c."Id" = st."ClassRoomId"
        WHERE i."SchoolId" = $1 AND i."DiscountAmount" > 0 AND i."Status" <> 'Void'
        ORDER BY i."CreatedAtUtc" DESC`,
      [schoolId],
    );

    res.json(
      rows.map((r) => ({
        id: r.Id,
        invoiceNo: r.InvoiceNo,
        studentName: r.StudentName,
        admissionNo: r.AdmissionNo,
        className: r.ClassName,
        title: r.Title,
        grossAmount: Number(r.GrossAmount),
        discountAmount: Number(r.DiscountAmount),
        netAmount: Number(r.NetAmount),
        status: r.Status,
        dueDate: toDateStr(r.DueDate),
      })),
    );
  }),
);

financeRouter.post(
  '/discounts',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const body = req.body ?? {};
    const name = String(body.name ?? '').trim().slice(0, 120);
    const rawCat = String(body.category ?? 'Scholarship').trim();
    const category = VALID_DISCOUNT_CATEGORIES.has(rawCat) ? rawCat : 'Other';
    const discountType = body.discountType === 'Fixed' ? 'Fixed' : 'Percentage';
    const value = assertNonNegativeFiniteAmount(body.value, 'Discount value', { allowZero: false });
    const description = String(body.description ?? '').trim().slice(0, 300) || null;
    if (!name) {
      throw new HttpError(400, 'Discount rule name is required.', 'VALIDATION_ERROR');
    }
    if (discountType === 'Percentage' && value > 100) {
      throw new HttpError(400, 'Percentage discount cannot exceed 100%.', 'INVALID_AMOUNT');
    }

    const id = crypto.randomUUID();
    const now = new Date();
    await query(
      `INSERT INTO discount_rules (
        "Id", "SchoolId", "Name", "Category", "DiscountType", "Value",
        "Description", "IsActive", "CreatedAtUtc"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8)`,
      [id, schoolId, name, category, discountType, value, description, now],
    );

    res.status(201).json({
      id,
      name,
      category,
      discountType,
      value,
      description: description ?? '',
      isActive: true,
      createdAt: now.toISOString(),
    });
  }),
);

financeRouter.put(
  '/discounts/:ruleId',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const ruleId = assertUuid(req.params.ruleId, 'ruleId');
    const body = req.body ?? {};
    const name = String(body.name ?? '').trim().slice(0, 120);
    const rawCat = String(body.category ?? 'Scholarship').trim();
    const category = VALID_DISCOUNT_CATEGORIES.has(rawCat) ? rawCat : 'Other';
    const discountType = body.discountType === 'Fixed' ? 'Fixed' : 'Percentage';
    const value = assertNonNegativeFiniteAmount(body.value, 'Discount value', { allowZero: false });
    const description = String(body.description ?? '').trim().slice(0, 300) || null;
    const isActive = body.isActive !== undefined ? Boolean(body.isActive) : true;

    if (!name) {
      throw new HttpError(400, 'Discount rule name is required.', 'VALIDATION_ERROR');
    }
    if (discountType === 'Percentage' && value > 100) {
      throw new HttpError(400, 'Percentage discount cannot exceed 100%.', 'INVALID_AMOUNT');
    }

    const updated = await queryOne<{ CreatedAtUtc: Date }>(
      `UPDATE discount_rules
          SET "Name" = $1, "Category" = $2, "DiscountType" = $3, "Value" = $4,
              "Description" = $5, "IsActive" = $6, "UpdatedAtUtc" = $7
        WHERE "Id" = $8 AND "SchoolId" = $9
        RETURNING "CreatedAtUtc"`,
      [name, category, discountType, value, description, isActive, new Date(), ruleId, schoolId],
    );
    if (!updated) {
      throw new HttpError(404, 'Discount rule not found.', 'NOT_FOUND');
    }

    res.json({
      id: ruleId,
      name,
      category,
      discountType,
      value,
      description: description ?? '',
      isActive,
      createdAt: new Date(updated.CreatedAtUtc).toISOString(),
    });
  }),
);

financeRouter.delete(
  '/discounts/:ruleId',
  requireRoles('admin', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const ruleId = assertUuid(req.params.ruleId, 'ruleId');
    const deleted = await query<{ Id: string }>(
      'DELETE FROM discount_rules WHERE "Id" = $1 AND "SchoolId" = $2 RETURNING "Id"',
      [ruleId, schoolId],
    );
    if (deleted.length === 0) {
      throw new HttpError(404, 'Discount rule not found.', 'NOT_FOUND');
    }
    res.status(204).send();
  }),
);

// HR & Leave
export const hrRouter = Router();
hrRouter.use(requireAuth);

hrRouter.get(
  '/employees',
  requireRoles('admin', 'hr'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 10));
    const search = String(req.query.search ?? '').trim();
    const department = String(req.query.department ?? '').trim();
    const status = String(req.query.status ?? '').trim();
    const roleFilter = String(req.query.role ?? '').trim().toLowerCase();

    const conditions: string[] = [`e."SchoolId" = $1`];
    const params: unknown[] = [schoolId];

    if (search) {
      params.push(`%${search}%`);
      const p = `$${params.length}`;
      conditions.push(
        `(e."FullName" ILIKE ${p} OR e."EmployeeCode" ILIKE ${p} OR e."Designation" ILIKE ${p} OR COALESCE(u."Username", '') ILIKE ${p})`,
      );
    }
    if (department) {
      params.push(department);
      conditions.push(`d."Name" = $${params.length}`);
    }
    if (status && ['Active', 'OnLeave', 'Resigned', 'Terminated'].includes(status)) {
      params.push(status);
      conditions.push(`e."Status" = $${params.length}`);
    }
    if (roleFilter === 'none') {
      conditions.push(`e."UserId" IS NULL`);
    } else if (roleFilter && ['teacher', 'hr', 'accountant', 'exam_section'].includes(roleFilter)) {
      params.push(parseRoleKey(roleFilter));
      conditions.push(`u."Role" = $${params.length}`);
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const countRow = await queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS count
         FROM employees e
         JOIN departments d ON d."Id" = e."DepartmentId"
         LEFT JOIN app_users u ON u."Id" = e."UserId"
         ${whereClause}`,
      params,
    );
    const totalCount = Number(countRow?.count ?? 0);

    const rows = await query<{
      Id: string;
      UserId: string | null;
      PortalUsername: string | null;
      PortalRole: string | null;
      PortalIsActive: boolean | null;
      EmployeeCode: string;
      FullName: string;
      DepartmentName: string;
      Designation: string;
      Phone: string;
      Email: string;
      JoiningDate: Date | string;
      EmploymentType: string;
      Status: string;
      PhotoUrl: string | null;
    }>(
      `SELECT e."Id", e."UserId", u."Username" AS "PortalUsername",
              u."Role" AS "PortalRole", u."IsActive" AS "PortalIsActive",
              e."EmployeeCode", e."FullName", d."Name" AS "DepartmentName",
              e."Designation", e."Phone", e."Email", e."JoiningDate",
              e."EmploymentType", e."Status", COALESCE(NULLIF(e."PhotoUrl", ''), u."PhotoUrl") AS "PhotoUrl"
         FROM employees e
         JOIN departments d ON d."Id" = e."DepartmentId"
         LEFT JOIN app_users u ON u."Id" = e."UserId"
         ${whereClause}
         ORDER BY e."CreatedAtUtc" DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, (page - 1) * pageSize],
    );

    res.json({
      items: rows.map((e) => ({
        id: e.Id,
        userId: e.UserId,
        portalUsername: e.PortalUsername,
        portalRole: e.PortalRole ? toRoleKey(e.PortalRole) : null,
        portalIsActive: e.PortalIsActive,
        employeeCode: e.EmployeeCode,
        fullName: e.FullName,
        departmentName: e.DepartmentName,
        designation: e.Designation,
        phone: e.Phone,
        email: e.Email,
        joiningDate: toDateStr(e.JoiningDate),
        employmentType: e.EmploymentType,
        status: e.Status,
        photoUrl: e.PhotoUrl ?? null,
      })),
      totalCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    });
  }),
);

function mapEmploymentTypeDb(raw: string): string {
  if (raw === 'Part-Time' || raw === 'PartTime') return 'PartTime';
  if (raw === 'Contract') return 'Contract';
  return 'FullTime';
}

hrRouter.post(
  '/employees',
  requireRoles('admin', 'hr'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const body = req.body ?? {};
    const employeeCode = String(body.employeeCode ?? '').trim();
    const fullName = String(body.fullName ?? '').trim();
    const departmentName = String(body.departmentName ?? '').trim();
    const designation = String(body.designation ?? '').trim();
    const phone = String(body.phone ?? '').trim();
    const email = String(body.email ?? '').trim();
    const joiningDate = String(body.joiningDate ?? '').trim();
    const empType = mapEmploymentTypeDb(String(body.employmentType ?? 'Full-Time'));
    const photoUrl = validateImageDataUrl(body.photoUrl, 'employee photo');

    const dup = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM employees WHERE "SchoolId" = $1 AND "EmployeeCode" = $2 LIMIT 1',
      [schoolId, employeeCode],
    );
    if (dup) {
      throw new HttpError(
        409,
        `Employee code '${employeeCode}' already exists in this school.`,
        'DUPLICATE_EMPLOYEE_CODE',
      );
    }

    const now = new Date();
    const employeeId = crypto.randomUUID();
    const actor = req.currentUser!;

    const txResult = await withTransaction(async (client) => {
      let dept = await queryOne<{ Id: string; Name: string }>(
        'SELECT "Id", "Name" FROM departments WHERE "SchoolId" = $1 AND LOWER("Name") = LOWER($2) LIMIT 1',
        [schoolId, departmentName],
        client,
      );
      if (!dept) {
        dept = { Id: crypto.randomUUID(), Name: departmentName };
        await query(
          `INSERT INTO departments ("Id", "SchoolId", "Name", "Description", "CreatedAtUtc")
           VALUES ($1,$2,$3,$4,$5)`,
          [dept.Id, schoolId, dept.Name, `${dept.Name} Department`, now],
          client,
        );
      }

      let userId: string | null = null;
      let portalUsername: string | null = null;
      let portalRole: string | null = null;
      if (body.portalLogin?.username && String(body.portalLogin.username).trim()) {
        const username = assertValidUsername(String(body.portalLogin.username));
        const rawPassword = assertPasswordPolicy(String(body.portalLogin.password ?? ''), 8);
        const norm = username.toUpperCase();
        const dupUser = await queryOne<{ Id: string }>(
          'SELECT "Id" FROM app_users WHERE "NormalizedUsername" = $1 LIMIT 1',
          [norm],
          client,
        );
        if (dupUser) {
          throw new HttpError(409, `Username '${username}' already exists.`, 'DUPLICATE_USERNAME');
        }
        const dbRole = parseRoleKey(String(body.portalLogin.role ?? ''));
        if (!['Teacher', 'Hr', 'Accountant', 'ExamSection'].includes(dbRole)) {
          throw new HttpError(
            403,
            'Employee login role must be teacher, hr, accountant, or exam_section.',
            'FORBIDDEN',
          );
        }
        const mustChangePassword =
          body.portalLogin.mustChangePassword !== undefined
            ? Boolean(body.portalLogin.mustChangePassword)
            : true;
        userId = crypto.randomUUID();
        portalUsername = username;
        portalRole = toRoleKey(dbRole);
        const hash = await hashPassword(rawPassword);
        await query(
          `INSERT INTO app_users (
            "Id", "SchoolId", "Username", "NormalizedUsername", "Email", "FullName", "Phone",
            "PhotoUrl", "PasswordHash", "Role", "IsActive", "MustChangePassword", "CreatedByUserId", "CreatedAtUtc"
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true,$11,$12,$13)`,
          [
            userId,
            schoolId,
            username,
            norm,
            email,
            fullName,
            phone,
            photoUrl,
            hash,
            dbRole,
            mustChangePassword,
            actor.userId,
            now,
          ],
          client,
        );
      }

      await query(
        `INSERT INTO employees (
          "Id", "SchoolId", "UserId", "DepartmentId", "EmployeeCode", "FullName",
          "Designation", "Phone", "Email", "PhotoUrl", "JoiningDate", "EmploymentType", "Status", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::date,$12,'Active',$13)`,
        [
          employeeId,
          schoolId,
          userId,
          dept.Id,
          employeeCode,
          fullName,
          designation,
          phone,
          email,
          photoUrl,
          joiningDate,
          empType,
          now,
        ],
        client,
      );

      return {
        deptName: dept.Name,
        userId,
        portalUsername,
        portalRole,
      };
    });

    res.json({
      id: employeeId,
      userId: txResult.userId,
      portalUsername: txResult.portalUsername,
      portalRole: txResult.portalRole,
      portalIsActive: txResult.userId ? true : null,
      employeeCode,
      fullName,
      departmentName: txResult.deptName,
      designation,
      phone,
      email,
      joiningDate,
      employmentType: empType,
      status: 'Active',
      photoUrl,
    });
  }),
);

hrRouter.put(
  '/employees/:employeeId',
  requireRoles('admin', 'hr'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const employeeId = assertUuid(req.params.employeeId, 'employeeId');
    const body = req.body ?? {};
    const employeeCode = String(body.employeeCode ?? '').trim();
    const fullName = String(body.fullName ?? '').trim();
    const departmentName = String(body.departmentName ?? '').trim();
    const designation = String(body.designation ?? '').trim();
    const phone = String(body.phone ?? '').trim();
    const email = String(body.email ?? '').trim();
    const joiningDate = String(body.joiningDate ?? '').trim();
    const empType = mapEmploymentTypeDb(String(body.employmentType ?? 'Full-Time'));
    const hasPhotoField = Object.prototype.hasOwnProperty.call(body, 'photoUrl');
    const photoUrl = hasPhotoField ? validateImageDataUrl(body.photoUrl, 'employee photo') : undefined;

    const existing = await queryOne<{ Status: string; UserId: string | null; PhotoUrl: string | null }>(
      'SELECT "Status", "UserId", "PhotoUrl" FROM employees WHERE "Id" = $1 AND "SchoolId" = $2',
      [employeeId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'Employee record not found.', 'NOT_FOUND');
    }

    const dup = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM employees WHERE "SchoolId" = $1 AND "Id" <> $2 AND "EmployeeCode" = $3 LIMIT 1',
      [schoolId, employeeId, employeeCode],
    );
    if (dup) {
      throw new HttpError(
        409,
        `Employee code '${employeeCode}' already exists in this school.`,
        'DUPLICATE_EMPLOYEE_CODE',
      );
    }

    const status = ['Active', 'OnLeave', 'Resigned', 'Terminated'].includes(
      String(body.status ?? ''),
    )
      ? String(body.status)
      : existing.Status;
    const now = new Date();

    const txResult = await withTransaction(async (client) => {
      let dept = await queryOne<{ Id: string; Name: string }>(
        'SELECT "Id", "Name" FROM departments WHERE "SchoolId" = $1 AND LOWER("Name") = LOWER($2) LIMIT 1',
        [schoolId, departmentName],
        client,
      );
      if (!dept) {
        dept = { Id: crypto.randomUUID(), Name: departmentName };
        await query(
          `INSERT INTO departments ("Id", "SchoolId", "Name", "Description", "CreatedAtUtc")
           VALUES ($1,$2,$3,$4,$5)`,
          [dept.Id, schoolId, dept.Name, `${dept.Name} Department`, now],
          client,
        );
      }

      const nextPhotoUrl = hasPhotoField ? (photoUrl ?? null) : existing.PhotoUrl;
      await query(
        `UPDATE employees
            SET "EmployeeCode" = $1, "FullName" = $2, "DepartmentId" = $3, "Designation" = $4,
                "Phone" = $5, "Email" = $6, "PhotoUrl" = $7, "JoiningDate" = $8::date, "EmploymentType" = $9,
                "Status" = $10, "UpdatedAtUtc" = $11
          WHERE "Id" = $12 AND "SchoolId" = $13`,
        [
          employeeCode,
          fullName,
          dept.Id,
          designation,
          phone,
          email,
          nextPhotoUrl,
          joiningDate,
          empType,
          status,
          now,
          employeeId,
          schoolId,
        ],
        client,
      );

      let portalUsername: string | null = null;
      let portalRole: string | null = null;
      let portalIsActive: boolean | null = null;

      if (existing.UserId) {
        let nextDbRole: string | null = null;
        if (body.portalRole && req.currentUser?.role === 'admin') {
          const parsed = parseRoleKey(String(body.portalRole));
          if (['Teacher', 'Hr', 'Accountant', 'ExamSection'].includes(parsed)) {
            nextDbRole = parsed;
          }
        }
        const linkedUser = await queryOne<{
          Username: string;
          Role: string;
          IsActive: boolean;
        }>(
          `UPDATE app_users
              SET "FullName" = $1, "Email" = $2, "Phone" = $3, "PhotoUrl" = $4,
                  "Role" = COALESCE($5, "Role"), "UpdatedAtUtc" = $6
            WHERE "Id" = $7 AND "SchoolId" = $8
            RETURNING "Username", "Role", "IsActive"`,
          [fullName, email, phone, nextPhotoUrl, nextDbRole, now, existing.UserId, schoolId],
          client,
        );
        if (linkedUser) {
          portalUsername = linkedUser.Username;
          portalRole = toRoleKey(linkedUser.Role);
          portalIsActive = linkedUser.IsActive;
        }
      }

      return {
        deptName: dept.Name,
        portalUsername,
        portalRole,
        portalIsActive,
        photoUrl: nextPhotoUrl,
      };
    });

    res.json({
      id: employeeId,
      userId: existing.UserId,
      portalUsername: txResult.portalUsername,
      portalRole: txResult.portalRole,
      portalIsActive: txResult.portalIsActive,
      employeeCode,
      fullName,
      departmentName: txResult.deptName,
      designation,
      phone,
      email,
      joiningDate,
      employmentType: empType,
      status,
      photoUrl: txResult.photoUrl,
    });
  }),
);

hrRouter.post(
  '/employees/:employeeId/portal-login',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const employeeId = assertUuid(req.params.employeeId, 'employeeId');
    const body = req.body ?? {};
    const username = String(body.username ?? '').trim();
    const password = String(body.password ?? '');
    const dbRole = parseRoleKey(String(body.role ?? ''));
    if (!['Teacher', 'Hr', 'Accountant', 'ExamSection'].includes(dbRole)) {
      throw new HttpError(
        403,
        'Staff portal role must be teacher, hr, accountant, or exam_section.',
        'FORBIDDEN',
      );
    }
    if (!username || username.length < 3) {
      throw new HttpError(400, 'Username must be at least 3 characters.', 'VALIDATION_ERROR');
    }

    const emp = await queryOne<{
      Id: string;
      UserId: string | null;
      FullName: string;
      Email: string;
      Phone: string;
      PhotoUrl: string | null;
    }>(
      'SELECT "Id", "UserId", "FullName", "Email", "Phone", "PhotoUrl" FROM employees WHERE "Id" = $1 AND "SchoolId" = $2',
      [employeeId, schoolId],
    );
    if (!emp) {
      throw new HttpError(404, 'Employee record not found.', 'NOT_FOUND');
    }

    const mustChangePassword =
      body.mustChangePassword !== undefined ? Boolean(body.mustChangePassword) : true;
    const norm = username.toUpperCase();
    const now = new Date();
    const actor = req.currentUser!;

    if (!emp.UserId) {
      assertPasswordPolicy(password, 8);
    } else if (password) {
      assertPasswordPolicy(password, 8);
    }

    const nextHash = password ? await hashPassword(password) : null;

    const finalUserId = await withTransaction(async (client) => {
      if (emp.UserId) {
        const dup = await queryOne<{ Id: string }>(
          'SELECT "Id" FROM app_users WHERE "Id" <> $1 AND "NormalizedUsername" = $2 LIMIT 1',
          [emp.UserId, norm],
          client,
        );
        if (dup) {
          throw new HttpError(409, `Username '${username}' already exists.`, 'DUPLICATE_USERNAME');
        }
        await query(
          `UPDATE app_users
              SET "Username" = $1, "NormalizedUsername" = $2, "Role" = $3,
                  "PhotoUrl" = COALESCE(NULLIF("PhotoUrl", ''), $4),
                  "PasswordHash" = COALESCE($5, "PasswordHash"),
                  "MustChangePassword" = CASE WHEN $5 IS NOT NULL THEN $6 ELSE "MustChangePassword" END,
                  "IsActive" = true, "UpdatedAtUtc" = $7
            WHERE "Id" = $8 AND "SchoolId" = $9`,
          [username, norm, dbRole, emp.PhotoUrl, nextHash, mustChangePassword, now, emp.UserId, schoolId],
          client,
        );
        return emp.UserId;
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
          "Id", "SchoolId", "Username", "NormalizedUsername", "Email", "FullName", "Phone", "PhotoUrl",
          "PasswordHash", "Role", "IsActive", "MustChangePassword", "CreatedByUserId", "CreatedAtUtc"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true,$11,$12,$13)`,
        [
          newUserId,
          schoolId,
          username,
          norm,
          emp.Email,
          emp.FullName,
          emp.Phone,
          emp.PhotoUrl,
          nextHash,
          dbRole,
          mustChangePassword,
          actor.userId,
          now,
        ],
        client,
      );
      await query(
        'UPDATE employees SET "UserId" = $1, "UpdatedAtUtc" = $2 WHERE "Id" = $3 AND "SchoolId" = $4',
        [newUserId, now, employeeId, schoolId],
        client,
      );
      return newUserId;
    });

    res.json({
      employeeId,
      userId: finalUserId,
      username,
      role: toRoleKey(dbRole),
      isActive: true,
    });
  }),
);

hrRouter.delete(
  '/employees/:employeeId',
  requireRoles('admin', 'hr'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const employeeId = assertUuid(req.params.employeeId, 'employeeId');
    const existing = await queryOne<{ Id: string; UserId: string | null }>(
      'SELECT "Id", "UserId" FROM employees WHERE "Id" = $1 AND "SchoolId" = $2',
      [employeeId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'Employee record not found.', 'NOT_FOUND');
    }

    await withTransaction(async (client) => {
      await query(
        'DELETE FROM timetable_slots WHERE "TeacherEmployeeId" = $1 AND "SchoolId" = $2',
        [employeeId, schoolId],
        client,
      );
      await query(
        'UPDATE homeworks SET "TeacherEmployeeId" = NULL WHERE "TeacherEmployeeId" = $1 AND "SchoolId" = $2',
        [employeeId, schoolId],
        client,
      );
      await query(
        'DELETE FROM employees WHERE "Id" = $1 AND "SchoolId" = $2',
        [employeeId, schoolId],
        client,
      );
      if (existing.UserId) {
        await query(
          `DELETE FROM app_users WHERE "Id" = $1 AND "SchoolId" = $2 AND "Role" IN ('Teacher', 'Hr', 'Accountant', 'ExamSection')`,
          [existing.UserId, schoolId],
          client,
        );
      }
    });

    res.status(204).send();
  }),
);

hrRouter.get(
  '/departments',
  requireRoles('admin', 'hr'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const rows = await query<{
      Id: string;
      Name: string;
      Description: string;
      EmployeeCount: string;
    }>(
      `SELECT d."Id", d."Name", d."Description",
              (SELECT COUNT(*) FROM employees e WHERE e."DepartmentId" = d."Id")::text AS "EmployeeCount"
         FROM departments d
        WHERE d."SchoolId" = $1
        ORDER BY d."Name" ASC`,
      [schoolId],
    );
    res.json(
      rows.map((d) => ({
        id: d.Id,
        name: d.Name,
        description: d.Description,
        employeeCount: Number(d.EmployeeCount),
      })),
    );
  }),
);

interface LeaveJoinedRow {
  Id: string;
  RequesterUserId: string;
  RequesterName: string;
  RequesterFullName: string | null;
  RequesterRole: string | null;
  RequesterPhotoUrl: string | null;
  Scope: string;
  StudentId: string | null;
  StudentFirstName: string | null;
  StudentLastName: string | null;
  StudentPhotoUrl: string | null;
  StudentClassName: string | null;
  StudentSectionName: string | null;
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
}

const LEAVE_JOINED_SELECT = `
  SELECT l."Id", l."RequesterUserId", l."RequesterName",
         ru."FullName" AS "RequesterFullName", ru."Role" AS "RequesterRole",
         COALESCE(
           NULLIF(ru."PhotoUrl", ''),
           (SELECT e1."PhotoUrl" FROM employees e1 WHERE e1."UserId" = ru."Id" AND NULLIF(e1."PhotoUrl", '') IS NOT NULL LIMIT 1),
           (SELECT s1."PhotoUrl" FROM students s1 WHERE s1."UserId" = ru."Id" AND NULLIF(s1."PhotoUrl", '') IS NOT NULL LIMIT 1),
           (SELECT p1."PhotoUrl" FROM parents p1 WHERE p1."UserId" = ru."Id" AND NULLIF(p1."PhotoUrl", '') IS NOT NULL LIMIT 1)
         ) AS "RequesterPhotoUrl",
         l."Scope", l."StudentId",
         st."FirstName" AS "StudentFirstName", st."LastName" AS "StudentLastName",
         COALESCE(NULLIF(st."PhotoUrl", ''), stu."PhotoUrl") AS "StudentPhotoUrl",
         c."Name" AS "StudentClassName", sec."Name" AS "StudentSectionName",
         l."LeaveType", l."FromDate", l."ToDate", l."Reason", l."Status",
         l."ReviewedByUserId",
         rev."FullName" AS "ReviewedByName", rev."Role" AS "ReviewedByRole",
         COALESCE(
           NULLIF(rev."PhotoUrl", ''),
           (SELECT e2."PhotoUrl" FROM employees e2 WHERE e2."UserId" = rev."Id" AND NULLIF(e2."PhotoUrl", '') IS NOT NULL LIMIT 1)
         ) AS "ReviewedByPhotoUrl",
         l."ReviewRemarks", l."ReviewedAtUtc", l."CreatedAtUtc"
    FROM leave_requests l
    LEFT JOIN app_users ru ON ru."Id" = l."RequesterUserId"
    LEFT JOIN students st ON st."Id" = l."StudentId"
    LEFT JOIN app_users stu ON stu."Id" = st."UserId"
    LEFT JOIN class_rooms c ON c."Id" = st."ClassRoomId"
    LEFT JOIN sections sec ON sec."Id" = st."SectionId"
    LEFT JOIN app_users rev ON rev."Id" = l."ReviewedByUserId"
`;

function mapLeaveRow(l: LeaveJoinedRow) {
  return {
    id: l.Id,
    requesterUserId: l.RequesterUserId,
    requesterName: l.RequesterFullName || l.RequesterName,
    requesterRole: l.RequesterRole ? toRoleKey(l.RequesterRole) : undefined,
    requesterPhotoUrl: l.RequesterPhotoUrl ?? null,
    scope: l.Scope,
    studentId: l.StudentId ?? null,
    studentName:
      l.StudentFirstName && l.StudentLastName
        ? `${l.StudentFirstName} ${l.StudentLastName}`
        : null,
    studentPhotoUrl: l.StudentPhotoUrl ?? null,
    studentClass:
      l.StudentClassName && l.StudentSectionName
        ? `${l.StudentClassName} · ${l.StudentSectionName}`
        : l.StudentClassName ?? null,
    leaveType: l.LeaveType,
    fromDate: toDateStr(l.FromDate),
    toDate: toDateStr(l.ToDate),
    reason: l.Reason,
    status: l.Status,
    reviewedByName: l.ReviewedByName ?? null,
    reviewedByRole: l.ReviewedByRole ? toRoleKey(l.ReviewedByRole) : null,
    reviewedByPhotoUrl: l.ReviewedByPhotoUrl ?? null,
    reviewRemarks: l.ReviewRemarks ?? null,
    reviewedAt: l.ReviewedAtUtc ? new Date(l.ReviewedAtUtc).toISOString() : null,
    createdAt: new Date(l.CreatedAtUtc).toISOString(),
  };
}

hrRouter.get(
  '/leaves',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const scope = String(req.query.scope ?? '').trim();
    const status = String(req.query.status ?? '').trim();
    const studentIdFilter = String(req.query.studentId ?? '').trim();

    const conditions: string[] = [`l."SchoolId" = $1`];
    const params: unknown[] = [schoolId];

    if (actor.role === 'student') {
      const ownStu = await queryOne<{ Id: string }>(
        'SELECT "Id" FROM students WHERE "SchoolId" = $1 AND "UserId" = $2 LIMIT 1',
        [schoolId, actor.userId],
      );
      params.push(actor.userId);
      const uParam = `$${params.length}`;
      if (ownStu) {
        params.push(ownStu.Id);
        conditions.push(`(l."RequesterUserId" = ${uParam} OR l."StudentId" = $${params.length})`);
      } else {
        conditions.push(`l."RequesterUserId" = ${uParam}`);
      }
    } else if (actor.role === 'parent') {
      const childRows = await query<{ StudentId: string }>(
        `SELECT sp."StudentId"
           FROM student_parents sp
           JOIN parents p ON p."Id" = sp."ParentId"
          WHERE p."SchoolId" = $1 AND p."UserId" = $2`,
        [schoolId, actor.userId],
      );
      const childIds = childRows.map((c) => c.StudentId);
      params.push(actor.userId);
      const uParam = `$${params.length}`;
      if (childIds.length > 0) {
        params.push(childIds);
        conditions.push(`(l."RequesterUserId" = ${uParam} OR l."StudentId" = ANY($${params.length}::uuid[]))`);
      } else {
        conditions.push(`l."RequesterUserId" = ${uParam}`);
      }
    } else if (actor.role === 'teacher') {
      params.push(actor.userId);
      conditions.push(`(l."Scope" = 'Student' OR l."RequesterUserId" = $${params.length})`);
    } else if (actor.role === 'accountant' || actor.role === 'exam_section') {
      // Non-HR staff roles may only view their own submitted leave requests.
      params.push(actor.userId);
      conditions.push(`l."RequesterUserId" = $${params.length}`);
    } else if (actor.role !== 'admin' && actor.role !== 'hr') {
      throw new HttpError(403, 'You do not have permission to view leave requests.', 'FORBIDDEN');
    }

    if (scope && ['Student', 'Staff'].includes(scope)) {
      params.push(scope);
      conditions.push(`l."Scope" = $${params.length}`);
    }
    if (status && ['Pending', 'Approved', 'Rejected', 'Cancelled'].includes(status)) {
      params.push(status);
      conditions.push(`l."Status" = $${params.length}`);
    }
    if (studentIdFilter) {
      assertUuid(studentIdFilter, 'studentId');
      params.push(studentIdFilter);
      conditions.push(`l."StudentId" = $${params.length}`);
    }

    const rows = await query<LeaveJoinedRow>(
      `${LEAVE_JOINED_SELECT}
        WHERE ${conditions.join(' AND ')}
        ORDER BY l."CreatedAtUtc" DESC`,
      params,
    );

    res.json(rows.map(mapLeaveRow));
  }),
);

hrRouter.post(
  '/leaves',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const scope = actor.role === 'student' || actor.role === 'parent' ? 'Student' : 'Staff';
    const leaveType = String(req.body?.leaveType ?? '').trim().slice(0, 64);
    const fromDate = String(req.body?.fromDate ?? '').trim();
    const toDate = String(req.body?.toDate ?? '').trim();
    const reason = String(req.body?.reason ?? '').trim();

    if (!leaveType || !fromDate || !toDate || !reason) {
      throw new HttpError(400, 'Leave type, dates, and reason are required.', 'VALIDATION_ERROR');
    }
    if (reason.length > 2000) {
      throw new HttpError(400, 'Leave reason must not exceed 2000 characters.', 'VALIDATION_ERROR');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
      throw new HttpError(400, 'Dates must use YYYY-MM-DD format.', 'INVALID_DATE');
    }
    if (fromDate > toDate) {
      throw new HttpError(400, 'End date cannot be earlier than start date.', 'INVALID_DATE_RANGE');
    }

    let studentId: string | null = null;
    if (actor.role === 'student') {
      const ownStu = await queryOne<{ Id: string }>(
        'SELECT "Id" FROM students WHERE "SchoolId" = $1 AND "UserId" = $2 LIMIT 1',
        [schoolId, actor.userId],
      );
      studentId = ownStu?.Id ?? null;
    } else if (actor.role === 'parent') {
      const requestedId = String(req.body?.studentId ?? '').trim();
      if (requestedId) {
        assertUuid(requestedId, 'studentId');
        const link = await queryOne<{ StudentId: string }>(
          `SELECT sp."StudentId"
             FROM student_parents sp
             JOIN parents p ON p."Id" = sp."ParentId"
            WHERE p."SchoolId" = $1 AND p."UserId" = $2 AND sp."StudentId" = $3
            LIMIT 1`,
          [schoolId, actor.userId, requestedId],
        );
        if (!link) {
          throw new HttpError(403, 'You can only apply leave for your linked child.', 'FORBIDDEN');
        }
        studentId = link.StudentId;
      }
    } else if (
      ['admin', 'hr', 'teacher'].includes(actor.role) &&
      req.body?.studentId
    ) {
      const targetStudentId = String(req.body.studentId).trim();
      assertUuid(targetStudentId, 'studentId');
      const validStudent = await queryOne<{ Id: string }>(
        'SELECT "Id" FROM students WHERE "Id" = $1 AND "SchoolId" = $2 LIMIT 1',
        [targetStudentId, schoolId],
      );
      if (!validStudent) {
        throw new HttpError(404, 'Student not found in this school.', 'NOT_FOUND');
      }
      studentId = validStudent.Id;
    }

    const id = crypto.randomUUID();
    const now = new Date();
    const userRow = await queryOne<{ FullName: string }>(
      'SELECT "FullName" FROM app_users WHERE "Id" = $1 LIMIT 1',
      [actor.userId],
    );
    const requesterDisplay = userRow?.FullName || actor.username;

    await query(
      `INSERT INTO leave_requests (
        "Id", "SchoolId", "RequesterUserId", "RequesterName", "Scope", "StudentId",
        "LeaveType", "FromDate", "ToDate", "Reason", "Status", "CreatedAtUtc"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9::date,$10,'Pending',$11)`,
      [
        id,
        schoolId,
        actor.userId,
        requesterDisplay,
        scope,
        studentId,
        leaveType,
        fromDate,
        toDate,
        reason,
        now,
      ],
    );

    const created = await queryOne<LeaveJoinedRow>(
      `${LEAVE_JOINED_SELECT} WHERE l."Id" = $1 LIMIT 1`,
      [id],
    );

    res.json(
      created
        ? mapLeaveRow(created)
        : {
            id,
            requesterName: requesterDisplay,
            requesterRole: actor.role,
            scope,
            studentId,
            leaveType,
            fromDate,
            toDate,
            reason,
            status: 'Pending',
            createdAt: now.toISOString(),
          },
    );
  }),
);

hrRouter.patch(
  '/leaves/:leaveId/review',
  requireRoles('admin', 'hr', 'teacher'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const leaveId = assertUuid(req.params.leaveId, 'leaveId');
    const decision = String(req.body?.decision ?? '').trim();
    if (!['Approved', 'Rejected'].includes(decision)) {
      throw new HttpError(400, "Decision must be 'Approved' or 'Rejected'.", 'INVALID_DECISION');
    }
    const remarks = req.body?.remarks ? String(req.body.remarks).trim() : null;

    const existing = await queryOne<{ Id: string; Scope: string }>(
      'SELECT "Id", "Scope" FROM leave_requests WHERE "Id" = $1 AND "SchoolId" = $2 LIMIT 1',
      [leaveId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'Leave request not found.', 'NOT_FOUND');
    }
    if (actor.role === 'teacher' && existing.Scope !== 'Student') {
      throw new HttpError(
        403,
        'Teachers can only approve or reject student leave requests.',
        'FORBIDDEN',
      );
    }

    const now = new Date();
    await query(
      `UPDATE leave_requests
          SET "Status" = $1, "ReviewedByUserId" = $2, "ReviewRemarks" = $3,
              "ReviewedAtUtc" = $4, "UpdatedAtUtc" = $4
        WHERE "Id" = $5 AND "SchoolId" = $6`,
      [decision, actor.userId, remarks, now, leaveId, schoolId],
    );

    const updated = await queryOne<LeaveJoinedRow>(
      `${LEAVE_JOINED_SELECT} WHERE l."Id" = $1 LIMIT 1`,
      [leaveId],
    );

    res.json(updated ? mapLeaveRow(updated) : { id: leaveId, status: decision, reviewRemarks: remarks });
  }),
);

// ---------------------------------------------------------------------------
// HR Employee Attendance (daily batch)
// ---------------------------------------------------------------------------
const VALID_EMP_ATT_STATUS = new Set(['Present', 'Absent', 'Late', 'HalfDay', 'OnLeave']);
const VALID_DOC_TYPES = new Set([
  'Contract',
  'Identity',
  'Certificate',
  'AppointmentLetter',
  'Resume',
  'Other',
]);
const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
const MAX_DOC_BYTES = 3 * 1024 * 1024;
const VALID_PAYROLL_STATUS = new Set(['Draft', 'SubmittedToAccounts', 'Paid']);

function assertIsoDate(raw: unknown, label: string): string {
  const s = String(raw ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    throw new HttpError(400, `${label} must be in YYYY-MM-DD format.`, 'INVALID_DATE');
  }
  return s;
}

function assertYearMonth(raw: unknown, label = 'Month'): string {
  const s = String(raw ?? '').trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) {
    throw new HttpError(400, `${label} must be in YYYY-MM format.`, 'INVALID_MONTH');
  }
  return s;
}

function roundMoney(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

hrRouter.get(
  '/attendance',
  requireRoles('admin', 'hr'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const dateStr = assertIsoDate(req.query.date ?? new Date().toISOString().slice(0, 10), 'Date');

    const rows = await query<{
      EmployeeId: string;
      EmployeeCode: string;
      FullName: string;
      DepartmentName: string;
      Designation: string;
      PhotoUrl: string | null;
      Status: string | null;
      CheckInTime: string | null;
      CheckOutTime: string | null;
      Remarks: string | null;
      AttendanceId: string | null;
    }>(
      `SELECT e."Id" AS "EmployeeId", e."EmployeeCode", e."FullName",
              d."Name" AS "DepartmentName", e."Designation",
              COALESCE(NULLIF(e."PhotoUrl", ''), u."PhotoUrl") AS "PhotoUrl",
              a."Status", a."CheckInTime", a."CheckOutTime", a."Remarks",
              a."Id" AS "AttendanceId"
         FROM employees e
         JOIN departments d ON d."Id" = e."DepartmentId"
         LEFT JOIN app_users u ON u."Id" = e."UserId"
         LEFT JOIN employee_attendance a
                ON a."EmployeeId" = e."Id" AND a."AttendanceDate" = $2
        WHERE e."SchoolId" = $1 AND e."Status" IN ('Active', 'OnLeave')
        ORDER BY d."Name" ASC, e."FullName" ASC`,
      [schoolId, dateStr],
    );

    res.json(
      rows.map((r) => ({
        employeeId: r.EmployeeId,
        employeeCode: r.EmployeeCode,
        fullName: r.FullName,
        departmentName: r.DepartmentName,
        designation: r.Designation,
        photoUrl: r.PhotoUrl ?? null,
        attendanceDate: dateStr,
        status: r.Status ?? 'Present',
        checkInTime: r.CheckInTime ?? '',
        checkOutTime: r.CheckOutTime ?? '',
        remarks: r.Remarks ?? '',
        isMarked: Boolean(r.AttendanceId),
      })),
    );
  }),
);

hrRouter.post(
  '/attendance/batch',
  requireRoles('admin', 'hr'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const body = req.body ?? {};
    const attendanceDate = assertIsoDate(body.attendanceDate, 'Attendance date');
    const entries = Array.isArray(body.entries) ? body.entries : [];
    if (entries.length === 0) {
      throw new HttpError(400, 'No attendance entries provided.', 'EMPTY_ENTRIES');
    }

    const now = new Date();
    const savedCount = await withTransaction(async (client) => {
      let count = 0;
      for (const raw of entries) {
        const employeeId = String(raw?.employeeId ?? '').trim();
        assertUuid(employeeId, 'employeeId');
        const status = String(raw?.status ?? 'Present').trim();
        if (!VALID_EMP_ATT_STATUS.has(status)) {
          throw new HttpError(400, `Invalid attendance status '${status}'.`, 'INVALID_STATUS');
        }
        const checkInTime = String(raw?.checkInTime ?? '').trim().slice(0, 16);
        const checkOutTime = String(raw?.checkOutTime ?? '').trim().slice(0, 16);
        const remarks = String(raw?.remarks ?? '').trim().slice(0, 300);

        const owns = await queryOne<{ Id: string }>(
          'SELECT "Id" FROM employees WHERE "Id" = $1 AND "SchoolId" = $2 LIMIT 1',
          [employeeId, schoolId],
          client,
        );
        if (!owns) {
          throw new HttpError(404, 'Employee not found in this school.', 'NOT_FOUND');
        }

        await query(
          `INSERT INTO employee_attendance (
            "Id", "SchoolId", "EmployeeId", "AttendanceDate", "Status",
            "CheckInTime", "CheckOutTime", "Remarks", "MarkedByUserId",
            "CreatedAtUtc", "UpdatedAtUtc"
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)
          ON CONFLICT ("EmployeeId", "AttendanceDate") DO UPDATE
          SET "Status" = EXCLUDED."Status",
              "CheckInTime" = EXCLUDED."CheckInTime",
              "CheckOutTime" = EXCLUDED."CheckOutTime",
              "Remarks" = EXCLUDED."Remarks",
              "MarkedByUserId" = EXCLUDED."MarkedByUserId",
              "UpdatedAtUtc" = EXCLUDED."UpdatedAtUtc"`,
          [
            crypto.randomUUID(),
            schoolId,
            employeeId,
            attendanceDate,
            status,
            checkInTime,
            checkOutTime,
            remarks,
            actor.userId,
            now,
          ],
          client,
        );
        count += 1;
      }
      return count;
    });

    res.json({ savedCount });
  }),
);

// ---------------------------------------------------------------------------
// HR Employee Documents
// ---------------------------------------------------------------------------
const DOC_JOINED_SELECT = `
  SELECT doc."Id", doc."EmployeeId", e."EmployeeCode", e."FullName" AS "EmployeeName",
         d."Name" AS "DepartmentName", doc."Title", doc."DocumentType",
         doc."FileName", doc."MimeType", doc."FileSizeBytes",
         COALESCE(u."FullName", 'System') AS "UploadedByName",
         doc."UploadedAtUtc"
    FROM employee_documents doc
    JOIN employees e ON e."Id" = doc."EmployeeId"
    JOIN departments d ON d."Id" = e."DepartmentId"
    LEFT JOIN app_users u ON u."Id" = doc."UploadedByUserId"
`;

interface DocJoinedRow {
  Id: string;
  EmployeeId: string;
  EmployeeCode: string;
  EmployeeName: string;
  DepartmentName: string;
  Title: string;
  DocumentType: string;
  FileName: string;
  MimeType: string;
  FileSizeBytes: number;
  UploadedByName: string;
  UploadedAtUtc: Date | string;
}

function mapDocRow(r: DocJoinedRow) {
  return {
    id: r.Id,
    employeeId: r.EmployeeId,
    employeeCode: r.EmployeeCode,
    employeeName: r.EmployeeName,
    departmentName: r.DepartmentName,
    title: r.Title,
    documentType: r.DocumentType,
    fileName: r.FileName,
    mimeType: r.MimeType,
    fileSizeBytes: Number(r.FileSizeBytes),
    uploadedByName: r.UploadedByName,
    uploadedAt:
      r.UploadedAtUtc instanceof Date
        ? r.UploadedAtUtc.toISOString()
        : String(r.UploadedAtUtc),
  };
}

hrRouter.get(
  '/documents',
  requireRoles('admin', 'hr'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const employeeId = String(req.query.employeeId ?? '').trim();
    const params: unknown[] = [schoolId];
    let where = `WHERE doc."SchoolId" = $1`;
    if (employeeId) {
      assertUuid(employeeId, 'employeeId');
      params.push(employeeId);
      where += ` AND doc."EmployeeId" = $${params.length}`;
    }

    const rows = await query<DocJoinedRow>(
      `${DOC_JOINED_SELECT} ${where} ORDER BY doc."UploadedAtUtc" DESC`,
      params,
    );
    res.json(rows.map(mapDocRow));
  }),
);

hrRouter.get(
  '/documents/:documentId/download',
  requireRoles('admin', 'hr'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const documentId = String(req.params.documentId);
    assertUuid(documentId, 'documentId');

    const row = await queryOne<{
      FileName: string;
      MimeType: string;
      FileDataUrl: string;
    }>(
      `SELECT "FileName", "MimeType", "FileDataUrl"
         FROM employee_documents
        WHERE "Id" = $1 AND "SchoolId" = $2
        LIMIT 1`,
      [documentId, schoolId],
    );
    if (!row) {
      throw new HttpError(404, 'Document not found.', 'NOT_FOUND');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.json({
      fileName: sanitizeFileName(row.FileName),
      mimeType: row.MimeType,
      fileDataUrl: row.FileDataUrl,
    });
  }),
);

hrRouter.post(
  '/documents',
  requireRoles('admin', 'hr'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const body = req.body ?? {};
    const employeeId = String(body.employeeId ?? '').trim();
    assertUuid(employeeId, 'employeeId');
    const title = String(body.title ?? '').trim().slice(0, 160);
    const documentType = String(body.documentType ?? 'Other').trim();
    const fileName = sanitizeFileName(String(body.fileName ?? ''));
    const mimeType = String(body.mimeType ?? '').trim().toLowerCase();
    const fileDataUrl = String(body.fileDataUrl ?? '').trim();

    if (!title) {
      throw new HttpError(400, 'Document title is required.', 'VALIDATION_ERROR');
    }
    if (!VALID_DOC_TYPES.has(documentType)) {
      throw new HttpError(400, 'Invalid document type.', 'INVALID_TYPE');
    }
    if (!fileName) {
      throw new HttpError(400, 'File name is required.', 'VALIDATION_ERROR');
    }
    if (!ALLOWED_DOC_MIMES.has(mimeType)) {
      throw new HttpError(
        400,
        'Unsupported file type. Allowed: PDF, PNG, JPG, JPEG, WEBP, DOC, DOCX.',
        'INVALID_MIME',
      );
    }
    const expectedPrefix = `data:${mimeType};base64,`;
    if (!fileDataUrl.startsWith(expectedPrefix)) {
      throw new HttpError(
        400,
        'File content type does not match the declared MIME type.',
        'INVALID_FILE',
      );
    }
    const base64Part = fileDataUrl.slice(expectedPrefix.length);
    if (!base64Part || !/^[A-Za-z0-9+/=\r\n]+$/.test(base64Part)) {
      throw new HttpError(400, 'Malformed base64 file payload.', 'INVALID_FILE');
    }
    const actualBytes = Math.floor((base64Part.length * 3) / 4);
    if (actualBytes <= 0 || actualBytes > MAX_DOC_BYTES) {
      throw new HttpError(
        400,
        'File size must be between 1 byte and 3 MB.',
        'FILE_TOO_LARGE',
      );
    }

    const emp = await queryOne<{ Id: string }>(
      'SELECT "Id" FROM employees WHERE "Id" = $1 AND "SchoolId" = $2 LIMIT 1',
      [employeeId, schoolId],
    );
    if (!emp) {
      throw new HttpError(404, 'Employee not found in this school.', 'NOT_FOUND');
    }

    const id = crypto.randomUUID();
    const now = new Date();
    await query(
      `INSERT INTO employee_documents (
        "Id", "SchoolId", "EmployeeId", "Title", "DocumentType",
        "FileName", "MimeType", "FileSizeBytes", "FileDataUrl",
        "UploadedByUserId", "UploadedAtUtc"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        id,
        schoolId,
        employeeId,
        title,
        documentType,
        fileName,
        mimeType,
        actualBytes,
        fileDataUrl,
        actor.userId,
        now,
      ],
    );

    const created = await queryOne<DocJoinedRow>(
      `${DOC_JOINED_SELECT} WHERE doc."Id" = $1 LIMIT 1`,
      [id],
    );
    res.status(201).json(created ? mapDocRow(created) : { id });
  }),
);

hrRouter.delete(
  '/documents/:documentId',
  requireRoles('admin', 'hr'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const documentId = String(req.params.documentId);
    assertUuid(documentId, 'documentId');

    const deleted = await queryOne<{ Id: string }>(
      'DELETE FROM employee_documents WHERE "Id" = $1 AND "SchoolId" = $2 RETURNING "Id"',
      [documentId, schoolId],
    );
    if (!deleted) {
      throw new HttpError(404, 'Document not found.', 'NOT_FOUND');
    }
    res.json({ deleted: true, id: documentId });
  }),
);

// ---------------------------------------------------------------------------
// HR Payroll Management
// ---------------------------------------------------------------------------
const PAYROLL_JOINED_SELECT = `
  SELECT pr."Id", pr."EmployeeId", e."EmployeeCode", e."FullName",
         d."Name" AS "DepartmentName", e."Designation",
         COALESCE(NULLIF(e."PhotoUrl", ''), u."PhotoUrl") AS "PhotoUrl",
         pr."PayrollMonth", pr."WorkingDays", pr."PresentDays",
         pr."AbsentDays", pr."LeaveDays",
         pr."BaseSalary", pr."AllowanceAmount", pr."DeductionAmount", pr."NetSalary",
         pr."Status", pr."Remarks", pr."PaidAtUtc", pr."ExpenseRecordId"
    FROM payroll_records pr
    JOIN employees e ON e."Id" = pr."EmployeeId"
    JOIN departments d ON d."Id" = e."DepartmentId"
    LEFT JOIN app_users u ON u."Id" = e."UserId"
`;

interface PayrollJoinedRow {
  Id: string;
  EmployeeId: string;
  EmployeeCode: string;
  FullName: string;
  DepartmentName: string;
  Designation: string;
  PhotoUrl: string | null;
  PayrollMonth: string;
  WorkingDays: number;
  PresentDays: string;
  AbsentDays: string;
  LeaveDays: string;
  BaseSalary: string;
  AllowanceAmount: string;
  DeductionAmount: string;
  NetSalary: string;
  Status: string;
  Remarks: string;
  PaidAtUtc: Date | string | null;
  ExpenseRecordId: string | null;
}

function mapPayrollRow(r: PayrollJoinedRow) {
  return {
    id: r.Id,
    employeeId: r.EmployeeId,
    employeeCode: r.EmployeeCode,
    fullName: r.FullName,
    departmentName: r.DepartmentName,
    designation: r.Designation,
    photoUrl: r.PhotoUrl ?? null,
    payrollMonth: r.PayrollMonth,
    workingDays: Number(r.WorkingDays),
    presentDays: Number(r.PresentDays),
    absentDays: Number(r.AbsentDays),
    leaveDays: Number(r.LeaveDays),
    baseSalary: Number(r.BaseSalary),
    allowanceAmount: Number(r.AllowanceAmount),
    deductionAmount: Number(r.DeductionAmount),
    netSalary: Number(r.NetSalary),
    status: r.Status,
    remarks: r.Remarks ?? '',
    expenseRecordId: r.ExpenseRecordId ?? null,
    paidAt: r.PaidAtUtc
      ? r.PaidAtUtc instanceof Date
        ? r.PaidAtUtc.toISOString()
        : String(r.PaidAtUtc)
      : null,
  };
}

hrRouter.get(
  '/payroll',
  requireRoles('admin', 'hr', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const month = assertYearMonth(
      req.query.month ?? new Date().toISOString().slice(0, 7),
      'Payroll month',
    );
    const rows = await query<PayrollJoinedRow>(
      `${PAYROLL_JOINED_SELECT}
        WHERE pr."SchoolId" = $1 AND pr."PayrollMonth" = $2
        ORDER BY d."Name" ASC, e."FullName" ASC`,
      [schoolId, month],
    );
    res.json(rows.map(mapPayrollRow));
  }),
);

hrRouter.post(
  '/payroll/generate',
  requireRoles('admin', 'hr'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const body = req.body ?? {};
    const month = assertYearMonth(body.month ?? new Date().toISOString().slice(0, 7), 'Payroll month');
    const workingDays = Math.min(31, Math.max(1, Math.round(Number(body.workingDays) || 26)));

    const now = new Date();
    const generatedCount = await withTransaction(async (client) => {
      const employees = await query<{ Id: string; BaseSalary: string }>(
        `SELECT "Id", COALESCE("BaseSalary", 0)::text AS "BaseSalary"
           FROM employees
          WHERE "SchoolId" = $1 AND "Status" IN ('Active', 'OnLeave')`,
        [schoolId],
        client,
      );

      const attRows = await query<{
        EmployeeId: string;
        PresentCount: string;
        HalfDayCount: string;
        AbsentCount: string;
        LeaveCount: string;
      }>(
        `SELECT "EmployeeId",
                COUNT(*) FILTER (WHERE "Status" IN ('Present', 'Late'))::text AS "PresentCount",
                COUNT(*) FILTER (WHERE "Status" = 'HalfDay')::text AS "HalfDayCount",
                COUNT(*) FILTER (WHERE "Status" = 'Absent')::text AS "AbsentCount",
                COUNT(*) FILTER (WHERE "Status" = 'OnLeave')::text AS "LeaveCount"
           FROM employee_attendance
          WHERE "SchoolId" = $1 AND TO_CHAR("AttendanceDate", 'YYYY-MM') = $2
          GROUP BY "EmployeeId"`,
        [schoolId, month],
        client,
      );
      const attMap = new Map(attRows.map((a) => [a.EmployeeId, a]));

      let count = 0;
      for (const emp of employees) {
        const existing = await queryOne<{ Id: string; Status: string; AllowanceAmount: string }>(
          `SELECT "Id", "Status", "AllowanceAmount"::text AS "AllowanceAmount"
             FROM payroll_records
            WHERE "EmployeeId" = $1 AND "PayrollMonth" = $2
            LIMIT 1`,
          [emp.Id, month],
          client,
        );
        if (existing && existing.Status !== 'Draft') {
          continue;
        }

        const att = attMap.get(emp.Id);
        const presentDays = roundMoney(
          Number(att?.PresentCount ?? 0) + Number(att?.HalfDayCount ?? 0) * 0.5,
        );
        const absentDays = roundMoney(Number(att?.AbsentCount ?? 0));
        const leaveDays = roundMoney(Number(att?.LeaveCount ?? 0));
        const baseSalary = roundMoney(Number(emp.BaseSalary ?? 0));
        const allowance = roundMoney(existing ? Number(existing.AllowanceAmount ?? 0) : 0);
        const dailyRate = workingDays > 0 ? baseSalary / workingDays : 0;
        const deduction = roundMoney(absentDays * dailyRate);
        const netSalary = roundMoney(Math.max(0, baseSalary + allowance - deduction));

        if (!existing) {
          await query(
            `INSERT INTO payroll_records (
              "Id", "SchoolId", "EmployeeId", "PayrollMonth",
              "WorkingDays", "PresentDays", "AbsentDays", "LeaveDays",
              "BaseSalary", "AllowanceAmount", "DeductionAmount", "NetSalary",
              "Status", "Remarks", "PreparedByUserId", "CreatedAtUtc", "UpdatedAtUtc"
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'Draft','',$13,$14,$14)`,
            [
              crypto.randomUUID(),
              schoolId,
              emp.Id,
              month,
              workingDays,
              presentDays,
              absentDays,
              leaveDays,
              baseSalary,
              allowance,
              deduction,
              netSalary,
              actor.userId,
              now,
            ],
            client,
          );
        } else {
          await query(
            `UPDATE payroll_records
                SET "WorkingDays" = $1, "PresentDays" = $2, "AbsentDays" = $3, "LeaveDays" = $4,
                    "BaseSalary" = $5, "DeductionAmount" = $6, "NetSalary" = $7, "UpdatedAtUtc" = $8
              WHERE "Id" = $9`,
            [
              workingDays,
              presentDays,
              absentDays,
              leaveDays,
              baseSalary,
              deduction,
              netSalary,
              now,
              existing.Id,
            ],
            client,
          );
        }
        count += 1;
      }
      return count;
    });

    res.json({ generatedCount, month });
  }),
);

hrRouter.put(
  '/payroll/:payrollId',
  requireRoles('admin', 'hr', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const payrollId = String(req.params.payrollId);
    assertUuid(payrollId, 'payrollId');
    const body = req.body ?? {};

    const existing = await queryOne<{ Id: string; EmployeeId: string; Status: string }>(
      'SELECT "Id", "EmployeeId", "Status" FROM payroll_records WHERE "Id" = $1 AND "SchoolId" = $2 LIMIT 1',
      [payrollId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'Payroll record not found.', 'NOT_FOUND');
    }

    const workingDays = Math.min(31, Math.max(1, Math.round(Number(body.workingDays) || 26)));
    const baseSalary = Math.max(0, roundMoney(Number(body.baseSalary) || 0));
    const allowanceAmount = Math.max(0, roundMoney(Number(body.allowanceAmount) || 0));
    const deductionAmount = Math.max(0, roundMoney(Number(body.deductionAmount) || 0));
    const netSalary = Math.max(0, roundMoney(baseSalary + allowanceAmount - deductionAmount));
    const remarks = String(body.remarks ?? '').trim().slice(0, 400);
    const nextStatus =
      body.status && VALID_PAYROLL_STATUS.has(String(body.status))
        ? String(body.status)
        : existing.Status;
    const now = new Date();
    const paidAt = nextStatus === 'Paid' ? now : null;

    await withTransaction(async (client) => {
      await query(
        `UPDATE payroll_records
            SET "WorkingDays" = $1, "BaseSalary" = $2, "AllowanceAmount" = $3,
                "DeductionAmount" = $4, "NetSalary" = $5, "Remarks" = $6,
                "Status" = $7,
                "PaidAtUtc" = CASE WHEN $7 = 'Paid' THEN COALESCE("PaidAtUtc", $8) ELSE NULL END,
                "UpdatedAtUtc" = $9
          WHERE "Id" = $10 AND "SchoolId" = $11`,
        [
          workingDays,
          baseSalary,
          allowanceAmount,
          deductionAmount,
          netSalary,
          remarks,
          nextStatus,
          paidAt,
          now,
          payrollId,
          schoolId,
        ],
        client,
      );

      if (baseSalary > 0 && (req.currentUser?.role === 'admin' || req.currentUser?.role === 'hr')) {
        await query(
          `UPDATE employees SET "BaseSalary" = $1, "UpdatedAtUtc" = $2 WHERE "Id" = $3 AND "SchoolId" = $4`,
          [baseSalary, now, existing.EmployeeId, schoolId],
          client,
        );
      }
    });

    const updated = await queryOne<PayrollJoinedRow>(
      `${PAYROLL_JOINED_SELECT} WHERE pr."Id" = $1 LIMIT 1`,
      [payrollId],
    );
    res.json(updated ? mapPayrollRow(updated) : { id: payrollId });
  }),
);

hrRouter.patch(
  '/payroll/:payrollId/status',
  requireRoles('admin', 'hr', 'accountant'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const payrollId = String(req.params.payrollId);
    assertUuid(payrollId, 'payrollId');
    const status = String(req.body?.status ?? '').trim();
    if (!VALID_PAYROLL_STATUS.has(status)) {
      throw new HttpError(400, 'Invalid payroll status.', 'INVALID_STATUS');
    }

    const paymentMethod = String(req.body?.paymentMethod ?? 'Bank Transfer').trim() || 'Bank Transfer';
    const existing = await queryOne<{
      Id: string;
      FullName: string;
      PayrollMonth: string;
      NetSalary: string;
      ExpenseRecordId: string | null;
    }>(
      `SELECT pr."Id", e."FullName", pr."PayrollMonth", pr."NetSalary"::text, pr."ExpenseRecordId"
         FROM payroll_records pr
         JOIN employees e ON e."Id" = pr."EmployeeId"
        WHERE pr."Id" = $1 AND pr."SchoolId" = $2
        LIMIT 1`,
      [payrollId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'Payroll record not found.', 'NOT_FOUND');
    }

    const now = new Date();
    const actor = req.currentUser!;
    await withTransaction(async (client) => {
      let expenseRecordId = existing.ExpenseRecordId;
      const netSalary = Number(existing.NetSalary);
      if (status === 'Paid' && !expenseRecordId && netSalary > 0) {
        expenseRecordId = crypto.randomUUID();
        const expenseNo = `EXP-${yyyymmdd()}-${randomDigits()}`;
        await query(
          `INSERT INTO expense_records (
            "Id", "SchoolId", "ExpenseNo", "Category", "Title", "Amount",
            "ExpenseDate", "VendorName", "PaymentMethod", "RecordedByUserId", "CreatedAtUtc"
          ) VALUES ($1,$2,$3,'Salary',$4,$5,$6::date,$7,$8,$9,$10)`,
          [
            expenseRecordId,
            schoolId,
            expenseNo,
            `Staff Salary - ${existing.FullName} (${existing.PayrollMonth})`,
            netSalary,
            now.toISOString().slice(0, 10),
            existing.FullName,
            paymentMethod,
            actor.userId,
            now,
          ],
          client,
        );
      }

      await query(
        `UPDATE payroll_records
            SET "Status" = $1,
                "PaidAtUtc" = CASE WHEN $1 = 'Paid' THEN COALESCE("PaidAtUtc", $2) ELSE NULL END,
                "ExpenseRecordId" = $3,
                "UpdatedAtUtc" = $2
          WHERE "Id" = $4 AND "SchoolId" = $5`,
        [status, now, expenseRecordId, payrollId, schoolId],
        client,
      );
    });

    const updated = await queryOne<PayrollJoinedRow>(
      `${PAYROLL_JOINED_SELECT} WHERE pr."Id" = $1 LIMIT 1`,
      [payrollId],
    );
    res.json(updated ? mapPayrollRow(updated) : { id: payrollId, status });
  }),
);

hrRouter.delete(
  '/payroll/:payrollId',
  requireRoles('admin', 'hr'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const payrollId = String(req.params.payrollId);
    assertUuid(payrollId, 'payrollId');

    const deleted = await queryOne<{ Id: string }>(
      'DELETE FROM payroll_records WHERE "Id" = $1 AND "SchoolId" = $2 RETURNING "Id"',
      [payrollId, schoolId],
    );
    if (!deleted) {
      throw new HttpError(404, 'Payroll record not found.', 'NOT_FOUND');
    }
    res.json({ deleted: true, id: payrollId });
  }),
);

// ---------------------------------------------------------------------------
// HR Reports Summary (live DB aggregates)
// ---------------------------------------------------------------------------
hrRouter.get(
  '/reports/summary',
  requireRoles('admin', 'hr'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const month = assertYearMonth(
      req.query.month ?? new Date().toISOString().slice(0, 7),
      'Report month',
    );

    const [headcountRow, deptRows, attRow, leaveRow, payrollRow, docRow] = await Promise.all([
      queryOne<{
        total: string;
        active: string;
        onLeave: string;
        resigned: string;
        terminated: string;
        fullTime: string;
        partTime: string;
        contract: string;
      }>(
        `SELECT
           COUNT(*)::text AS total,
           COUNT(*) FILTER (WHERE "Status" = 'Active')::text AS active,
           COUNT(*) FILTER (WHERE "Status" = 'OnLeave')::text AS "onLeave",
           COUNT(*) FILTER (WHERE "Status" = 'Resigned')::text AS resigned,
           COUNT(*) FILTER (WHERE "Status" = 'Terminated')::text AS terminated,
           COUNT(*) FILTER (WHERE "EmploymentType" = 'FullTime')::text AS "fullTime",
           COUNT(*) FILTER (WHERE "EmploymentType" = 'PartTime')::text AS "partTime",
           COUNT(*) FILTER (WHERE "EmploymentType" = 'Contract')::text AS contract
         FROM employees WHERE "SchoolId" = $1`,
        [schoolId],
      ),
      query<{ DepartmentName: string; Total: string; Active: string }>(
        `SELECT d."Name" AS "DepartmentName",
                COUNT(e."Id")::text AS "Total",
                COUNT(e."Id") FILTER (WHERE e."Status" = 'Active')::text AS "Active"
           FROM departments d
           LEFT JOIN employees e ON e."DepartmentId" = d."Id"
          WHERE d."SchoolId" = $1
          GROUP BY d."Id", d."Name"
          ORDER BY COUNT(e."Id") DESC, d."Name" ASC`,
        [schoolId],
      ),
      queryOne<{
        totalLogs: string;
        presentCount: string;
        absentCount: string;
        lateCount: string;
        halfDayCount: string;
        onLeaveCount: string;
      }>(
        `SELECT
           COUNT(*)::text AS "totalLogs",
           COUNT(*) FILTER (WHERE "Status" = 'Present')::text AS "presentCount",
           COUNT(*) FILTER (WHERE "Status" = 'Absent')::text AS "absentCount",
           COUNT(*) FILTER (WHERE "Status" = 'Late')::text AS "lateCount",
           COUNT(*) FILTER (WHERE "Status" = 'HalfDay')::text AS "halfDayCount",
           COUNT(*) FILTER (WHERE "Status" = 'OnLeave')::text AS "onLeaveCount"
         FROM employee_attendance
        WHERE "SchoolId" = $1 AND TO_CHAR("AttendanceDate", 'YYYY-MM') = $2`,
        [schoolId, month],
      ),
      queryOne<{
        pending: string;
        approved: string;
        rejected: string;
        staffLeaves: string;
        studentLeaves: string;
      }>(
        `SELECT
           COUNT(*) FILTER (WHERE "Status" = 'Pending')::text AS pending,
           COUNT(*) FILTER (WHERE "Status" = 'Approved')::text AS approved,
           COUNT(*) FILTER (WHERE "Status" = 'Rejected')::text AS rejected,
           COUNT(*) FILTER (WHERE "Scope" = 'Staff')::text AS "staffLeaves",
           COUNT(*) FILTER (WHERE "Scope" = 'Student')::text AS "studentLeaves"
         FROM leave_requests WHERE "SchoolId" = $1`,
        [schoolId],
      ),
      queryOne<{
        recordCount: string;
        draftCount: string;
        submittedCount: string;
        paidCount: string;
        totalBase: string;
        totalAllowances: string;
        totalDeductions: string;
        totalNet: string;
      }>(
        `SELECT
           COUNT(*)::text AS "recordCount",
           COUNT(*) FILTER (WHERE "Status" = 'Draft')::text AS "draftCount",
           COUNT(*) FILTER (WHERE "Status" = 'SubmittedToAccounts')::text AS "submittedCount",
           COUNT(*) FILTER (WHERE "Status" = 'Paid')::text AS "paidCount",
           COALESCE(SUM("BaseSalary"), 0)::text AS "totalBase",
           COALESCE(SUM("AllowanceAmount"), 0)::text AS "totalAllowances",
           COALESCE(SUM("DeductionAmount"), 0)::text AS "totalDeductions",
           COALESCE(SUM("NetSalary"), 0)::text AS "totalNet"
         FROM payroll_records
        WHERE "SchoolId" = $1 AND "PayrollMonth" = $2`,
        [schoolId, month],
      ),
      queryOne<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM employee_documents WHERE "SchoolId" = $1',
        [schoolId],
      ),
    ]);

    const totalLogs = Number(attRow?.totalLogs ?? 0);
    const presentCount = Number(attRow?.presentCount ?? 0);
    const lateCount = Number(attRow?.lateCount ?? 0);
    const halfDayCount = Number(attRow?.halfDayCount ?? 0);
    const attendanceRate =
      totalLogs > 0
        ? Math.round(((presentCount + lateCount + halfDayCount * 0.5) / totalLogs) * 1000) / 10
        : 0;

    res.json({
      month,
      headcount: {
        total: Number(headcountRow?.total ?? 0),
        active: Number(headcountRow?.active ?? 0),
        onLeave: Number(headcountRow?.onLeave ?? 0),
        resigned: Number(headcountRow?.resigned ?? 0),
        terminated: Number(headcountRow?.terminated ?? 0),
        fullTime: Number(headcountRow?.fullTime ?? 0),
        partTime: Number(headcountRow?.partTime ?? 0),
        contract: Number(headcountRow?.contract ?? 0),
      },
      departments: deptRows.map((d) => ({
        departmentName: d.DepartmentName,
        total: Number(d.Total),
        active: Number(d.Active),
      })),
      attendance: {
        totalLogs,
        presentCount,
        absentCount: Number(attRow?.absentCount ?? 0),
        lateCount,
        halfDayCount,
        onLeaveCount: Number(attRow?.onLeaveCount ?? 0),
        attendanceRate,
      },
      leaves: {
        pending: Number(leaveRow?.pending ?? 0),
        approved: Number(leaveRow?.approved ?? 0),
        rejected: Number(leaveRow?.rejected ?? 0),
        staffLeaves: Number(leaveRow?.staffLeaves ?? 0),
        studentLeaves: Number(leaveRow?.studentLeaves ?? 0),
      },
      payroll: {
        recordCount: Number(payrollRow?.recordCount ?? 0),
        draftCount: Number(payrollRow?.draftCount ?? 0),
        submittedCount: Number(payrollRow?.submittedCount ?? 0),
        paidCount: Number(payrollRow?.paidCount ?? 0),
        totalBase: Number(payrollRow?.totalBase ?? 0),
        totalAllowances: Number(payrollRow?.totalAllowances ?? 0),
        totalDeductions: Number(payrollRow?.totalDeductions ?? 0),
        totalNet: Number(payrollRow?.totalNet ?? 0),
      },
      documentCount: Number(docRow?.count ?? 0),
    });
  }),
);

// School Notices
export const noticesRouter = Router();
noticesRouter.use(requireAuth);

noticesRouter.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const actor = req.currentUser!;
    const rows = await query<{
      Id: string;
      Title: string;
      Body: string;
      AudienceRole: string;
      PublishedAtUtc: Date;
      PublishedByName: string;
      IsRead: boolean;
    }>(
      `SELECT n."Id", n."Title", n."Body", n."AudienceRole", n."PublishedAtUtc",
              n."PublishedByName", (nr."Id" IS NOT NULL) AS "IsRead"
         FROM notices n
         LEFT JOIN notice_reads nr
           ON nr."NoticeId" = n."Id" AND nr."UserId" = $3
        WHERE (n."SchoolId" IS NULL OR n."SchoolId" = $1)
          AND (n."AudienceRole" = 'all' OR n."AudienceRole" = $2 OR $2 = 'admin' OR $2 = 'superadmin' OR $2 = 'exam_section')
        ORDER BY n."PublishedAtUtc" DESC`,
      [actor.schoolId, actor.role, actor.userId],
    );

    res.json(
      rows.map((n) => ({
        id: n.Id,
        title: n.Title,
        body: n.Body,
        audienceRole: n.AudienceRole,
        publishedAt: new Date(n.PublishedAtUtc).toISOString(),
        publishedByName: n.PublishedByName,
        isRead: Boolean(n.IsRead),
      })),
    );
  }),
);

noticesRouter.post(
  '/read-all',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const actor = req.currentUser!;
    const now = new Date();
    const visible = await query<{ Id: string; SchoolId: string | null }>(
      `SELECT "Id", "SchoolId"
         FROM notices
        WHERE ("SchoolId" IS NULL OR "SchoolId" = $1)
          AND ("AudienceRole" = 'all' OR "AudienceRole" = $2 OR $2 = 'admin' OR $2 = 'superadmin' OR $2 = 'exam_section')`,
      [actor.schoolId, actor.role],
    );

    for (const n of visible) {
      await query(
        `INSERT INTO notice_reads ("Id", "SchoolId", "NoticeId", "UserId", "ReadAtUtc")
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT ("NoticeId", "UserId") DO NOTHING`,
        [crypto.randomUUID(), n.SchoolId, n.Id, actor.userId, now],
      );
    }
    res.json({ markedCount: visible.length });
  }),
);

noticesRouter.post(
  '/:noticeId/read',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const actor = req.currentUser!;
    const noticeId = assertUuid(req.params.noticeId, 'noticeId');
    const notice = await queryOne<{ Id: string; SchoolId: string | null }>(
      `SELECT "Id", "SchoolId"
         FROM notices
        WHERE "Id" = $1 AND ("SchoolId" IS NULL OR "SchoolId" = $2)
        LIMIT 1`,
      [noticeId, actor.schoolId],
    );
    if (!notice) {
      throw new HttpError(404, 'Notice not found.', 'NOT_FOUND');
    }

    await query(
      `INSERT INTO notice_reads ("Id", "SchoolId", "NoticeId", "UserId", "ReadAtUtc")
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT ("NoticeId", "UserId") DO NOTHING`,
      [crypto.randomUUID(), notice.SchoolId, notice.Id, actor.userId, new Date()],
    );
    res.json({ id: noticeId, isRead: true });
  }),
);

const VALID_NOTICE_AUDIENCES = new Set([
  'all',
  'admin',
  'teacher',
  'student',
  'parent',
  'hr',
  'accountant',
  'exam_section',
]);

function normalizeNoticePayload(rawBody: Record<string, unknown>) {
  const title = String(rawBody?.title ?? '').trim().slice(0, 200);
  const body = String(rawBody?.body ?? '').trim().slice(0, 5000);
  const audienceRole = String(rawBody?.audienceRole ?? 'all').trim().toLowerCase();
  if (!title || !body) {
    throw new HttpError(400, 'Notice title and body are required.', 'VALIDATION_ERROR');
  }
  if (!VALID_NOTICE_AUDIENCES.has(audienceRole)) {
    throw new HttpError(400, 'Invalid notice audience role.', 'INVALID_AUDIENCE');
  }
  return { title, body, audienceRole };
}

noticesRouter.post(
  '/',
  requireRoles('admin', 'hr', 'teacher', 'exam_section'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const { title, body, audienceRole } = normalizeNoticePayload(req.body ?? {});
    const id = crypto.randomUUID();
    const now = new Date();

    await query(
      `INSERT INTO notices (
        "Id", "SchoolId", "Title", "Body", "AudienceRole", "PublishedAtUtc",
        "PublishedByUserId", "PublishedByName", "CreatedAtUtc"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$6)`,
      [id, schoolId, title, body, audienceRole, now, actor.userId, actor.username],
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

noticesRouter.put(
  '/:noticeId',
  requireRoles('admin', 'hr', 'teacher', 'exam_section'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const noticeId = assertUuid(req.params.noticeId, 'noticeId');
    const { title, body, audienceRole } = normalizeNoticePayload(req.body ?? {});

    const existing = await queryOne<{ Id: string; PublishedByUserId: string | null }>(
      'SELECT "Id", "PublishedByUserId" FROM notices WHERE "Id" = $1 AND "SchoolId" = $2',
      [noticeId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'Notice not found.', 'NOT_FOUND');
    }
    if (actor.role !== 'admin' && existing.PublishedByUserId !== actor.userId) {
      throw new HttpError(
        403,
        'You can only edit notices that you published.',
        'FORBIDDEN',
      );
    }

    const updated = await queryOne<{
      Id: string;
      PublishedAtUtc: Date;
      PublishedByName: string;
    }>(
      `UPDATE notices
          SET "Title" = $1, "Body" = $2, "AudienceRole" = $3, "UpdatedAtUtc" = $4
        WHERE "Id" = $5 AND "SchoolId" = $6
        RETURNING "Id", "PublishedAtUtc", "PublishedByName"`,
      [title, body, audienceRole, new Date(), noticeId, schoolId],
    );
    if (!updated) {
      throw new HttpError(404, 'Notice not found.', 'NOT_FOUND');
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

noticesRouter.delete(
  '/:noticeId',
  requireRoles('admin', 'hr', 'teacher', 'exam_section'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const noticeId = assertUuid(req.params.noticeId, 'noticeId');
    const existing = await queryOne<{ Id: string; PublishedByUserId: string | null }>(
      'SELECT "Id", "PublishedByUserId" FROM notices WHERE "Id" = $1 AND "SchoolId" = $2',
      [noticeId, schoolId],
    );
    if (!existing) {
      throw new HttpError(404, 'Notice not found.', 'NOT_FOUND');
    }
    if (actor.role !== 'admin' && existing.PublishedByUserId !== actor.userId) {
      throw new HttpError(
        403,
        'You can only delete notices that you published.',
        'FORBIDDEN',
      );
    }

    const deleted = await query<{ Id: string }>(
      'DELETE FROM notices WHERE "Id" = $1 AND "SchoolId" = $2 RETURNING "Id"',
      [noticeId, schoolId],
    );
    if (deleted.length === 0) {
      throw new HttpError(404, 'Notice not found.', 'NOT_FOUND');
    }
    res.status(204).send();
  }),
);
