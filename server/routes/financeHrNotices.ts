import crypto from 'node:crypto';
import { Router } from 'express';
import { query, queryOne, withTransaction } from '../db.ts';
import {
  assertUuid,
  asyncHandler,
  type AuthenticatedRequest,
  hashPassword,
  HttpError,
  parseRoleKey,
  requireAuth,
  requireRoles,
  requireSchoolId,
  toRoleKey,
  validateImageDataUrl,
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
    const amount = Number(req.body?.amount) || 0;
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
    const amount = Number(req.body?.amount) || 0;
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
    const grossAmount = Number(req.body?.grossAmount) || 0;
    const discountAmount = Number(req.body?.discountAmount) || 0;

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

    await query(
      `INSERT INTO student_fee_invoices (
        "Id", "SchoolId", "InvoiceNo", "StudentId", "Title", "DueDate",
        "GrossAmount", "DiscountAmount", "NetAmount", "PaidAmount", "BalanceAmount",
        "Status", "CreatedAtUtc"
      ) VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,0,$9,$10,$11)`,
      [id, schoolId, invoiceNo, student.Id, title, dueDate, grossAmount, discountAmount, netAmount, status, new Date()],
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
    const grossAmount = Number(req.body?.grossAmount) || 0;
    const discountAmount = Number(req.body?.discountAmount) || 0;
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
    }>(
      `SELECT p."Id", p."ReceiptNo", i."InvoiceNo", i."Title" AS "InvoiceTitle",
              st."AdmissionNo", c."Name" AS "ClassName", st."FirstName", st."LastName",
              p."Amount"::text, p."PaymentMethod", p."PaidAtUtc", p."CollectedByName", p."IsReversed"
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
    const amount = Number(req.body?.amount) || 0;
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
          WHERE "Id" = $5`,
        [newPaid, newBalance, nextStatus, now, inv.Id],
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
    const amount = Number(req.body?.amount) || 0;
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
    const amount = Number(req.body?.amount) || 0;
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
        const username = String(body.portalLogin.username).trim();
        const rawPassword = String(body.portalLogin.password ?? '');
        if (rawPassword.length < 8) {
          throw new HttpError(400, 'Login password must be at least 8 characters.', 'WEAK_PASSWORD');
        }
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

    if (!emp.UserId && password.length < 8) {
      throw new HttpError(400, 'Initial password must be at least 8 characters.', 'WEAK_PASSWORD');
    }
    if (password && password.length < 8) {
      throw new HttpError(400, 'Password must be at least 8 characters.', 'WEAK_PASSWORD');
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
    }

    if (scope && ['Student', 'Staff'].includes(scope)) {
      params.push(scope);
      conditions.push(`l."Scope" = $${params.length}`);
    }
    if (status && ['Pending', 'Approved', 'Rejected', 'Cancelled'].includes(status)) {
      params.push(status);
      conditions.push(`l."Status" = $${params.length}`);
    }
    if (studentIdFilter && /^[0-9a-f-]{36}$/i.test(studentIdFilter)) {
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
    const leaveType = String(req.body?.leaveType ?? '').trim();
    const fromDate = String(req.body?.fromDate ?? '').trim();
    const toDate = String(req.body?.toDate ?? '').trim();
    const reason = String(req.body?.reason ?? '').trim();

    if (!leaveType || !fromDate || !toDate || !reason) {
      throw new HttpError(400, 'Leave type, dates, and reason are required.', 'VALIDATION_ERROR');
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
      if (requestedId && /^[0-9a-f-]{36}$/i.test(requestedId)) {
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
    } else if (req.body?.studentId && /^[0-9a-f-]{36}$/i.test(String(req.body.studentId))) {
      studentId = String(req.body.studentId);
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
    }>(
      `SELECT "Id", "Title", "Body", "AudienceRole", "PublishedAtUtc", "PublishedByName"
         FROM notices
        WHERE ("SchoolId" IS NULL OR "SchoolId" = $1)
          AND ("AudienceRole" = 'all' OR "AudienceRole" = $2 OR $2 = 'admin' OR $2 = 'superadmin' OR $2 = 'exam_section')
        ORDER BY "PublishedAtUtc" DESC`,
      [actor.schoolId, actor.role],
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

noticesRouter.post(
  '/',
  requireRoles('admin', 'hr', 'teacher', 'exam_section'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schoolId = requireSchoolId(req);
    const actor = req.currentUser!;
    const title = String(req.body?.title ?? '').trim();
    const body = String(req.body?.body ?? '').trim();
    const audienceRole = String(req.body?.audienceRole ?? 'all').trim().toLowerCase();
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
    const noticeId = assertUuid(req.params.noticeId, 'noticeId');
    const title = String(req.body?.title ?? '').trim();
    const body = String(req.body?.body ?? '').trim();
    const audienceRole = String(req.body?.audienceRole ?? 'all').trim().toLowerCase();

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
    const noticeId = assertUuid(req.params.noticeId, 'noticeId');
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
