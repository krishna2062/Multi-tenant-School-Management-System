import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  BarChart,
  Bar,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  CreditCard,
  Download,
  Layers,
  Pencil,
  Percent,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Trash2,
  TrendingDown,
  Wallet,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { StatCard } from '../../components/dashboard/StatCard';
import { AnalyticsChartCard } from '../../components/dashboard/AnalyticsChartCard';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { SearchBar } from '../../components/tables/SearchBar';
import { FormModal } from '../../components/common/FormModal';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { EmptyState } from '../../components/common/StateViews';
import { ToastContainer } from '../../components/common/ToastContainer';
import { StudentProfileModal } from '../../components/common/StudentProfileModal';
import { PrintableBillModal, type PrintableBillData } from '../../components/print/PrintableBillModal';
import { BulkInvoiceModal } from '../../components/finance/BulkInvoiceModal';
import { DatePickerField, FormField, SelectField } from '../../components/forms/FormFields';
import { useDebounce } from '../../hooks/useDebounce';
import { useToastState } from '../../hooks/useToast';
import { formatCurrency, formatDateByMode, formatDateShort } from '../../lib/formatters';
import { downloadCsv } from '../../lib/csvExport';
import { financeService } from '../../services/financeService';
import { schoolService } from '../../services/schoolService';
import { studentsService } from '../../services/studentsService';
import type {
  DashboardMetricsDto,
  ExpenseRecordDto,
  FeeStructureDto,
  FinanceSummaryDto,
  PaymentRecordDto,
  StudentDto,
  StudentFeeInvoiceDto,
  StudentFeeLedgerDto,
} from '../../types/domain';
import { useAuth } from '../auth/AuthContext';

const feeStructureSchema = z.object({
  className: z.string().trim().min(1, 'Class is required'),
  feeName: z.string().trim().min(2, 'Fee name is required'),
  category: z.string().trim().min(2, 'Category is required'),
  amount: z.number({ message: 'Enter a valid amount' }).positive('Amount must be positive'),
  frequency: z.enum(['OneTime', 'Monthly', 'Quarterly', 'Annual']),
});

const createInvoiceSchema = z.object({
  studentId: z.string().min(1, 'Select a student'),
  title: z.string().trim().min(2, 'Invoice title is required'),
  dueDate: z.string().min(1, 'Due date is required'),
  grossAmount: z.number({ message: 'Enter a valid amount' }).positive('Amount must be positive'),
  discountAmount: z.number({ message: 'Enter discount' }).min(0),
});

const editInvoiceSchema = z.object({
  title: z.string().trim().min(2, 'Invoice title is required'),
  dueDate: z.string().min(1, 'Due date is required'),
  grossAmount: z.number({ message: 'Enter a valid amount' }).positive('Amount must be positive'),
  discountAmount: z.number({ message: 'Enter discount' }).min(0),
  status: z.enum(['Unpaid', 'Partial', 'Paid', 'Void']),
});

const collectPaymentSchema = z.object({
  invoiceId: z.string().trim().min(1, 'Select an invoice'),
  amount: z.number({ message: 'Enter a valid amount' }).positive('Payment amount must be greater than zero'),
  paymentMethod: z.enum(['Cash', 'Bank Transfer', 'Cheque', 'Online']),
  referenceNo: z.string().optional(),
});

const expenseSchema = z.object({
  category: z.string().trim().min(2, 'Category is required'),
  title: z.string().trim().min(2, 'Expense title is required'),
  amount: z.number({ message: 'Enter a valid amount' }).positive('Amount must be positive'),
  expenseDate: z.string().min(1, 'Expense date is required'),
  vendorName: z.string().trim().min(2, 'Vendor name is required'),
  paymentMethod: z.enum(['Cash', 'Bank Transfer', 'Cheque']),
});

export function AccountantDashboardPage() {
  const { schoolSettings } = useAuth();
  const [metrics, setMetrics] = useState<DashboardMetricsDto | null>(null);
  const [summary, setSummary] = useState<FinanceSummaryDto | null>(null);
  const [todayCollection, setTodayCollection] = useState<number | null>(null);

  useEffect(() => {
    void schoolService
      .getDashboardMetrics('accountant')
      .then(setMetrics)
      .catch(() => setMetrics(null));

    void financeService
      .getSummary()
      .then(setSummary)
      .catch(() => setSummary(null));

    const todayStr = new Date().toISOString().slice(0, 10);
    void financeService
      .listPayments()
      .then((payments) => {
        const totalToday = payments
          .filter((p) => !p.isReversed && p.paidAt.slice(0, 10) === todayStr)
          .reduce((acc, p) => acc + p.amount, 0);
        setTodayCollection(totalToday);
      })
      .catch(() => setTodayCollection(null));
  }, []);

  const totals = summary?.totals;
  const hasChartData = Boolean(
    totals && (totals.totalBilled > 0 || totals.totalCollected > 0 || totals.totalExpenses > 0),
  );
  const chartSeries = hasChartData && totals
    ? [
        { label: 'Total Billed', amount: totals.totalBilled },
        { label: 'Collected', amount: totals.totalCollected },
        { label: 'Pending Dues', amount: totals.totalPending },
        { label: 'Expenses', amount: totals.totalExpenses },
      ]
    : [];

  return (
    <DashboardLayout
      expectedRole="accountant"
      title="Financial Overview"
      subtitle="School-wide fee calculations, student payments, expense breakdowns, and audited receipts"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/accountant/expenses"
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Record Expense
          </Link>
          <Link
            to="/accountant/reports"
            className="rounded-lg bg-[#3b82f6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] whitespace-nowrap shrink-0"
          >
            Student Calculation Ledger
          </Link>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Total Billed"
          value={formatCurrency(totals?.totalBilled, schoolSettings.currencyCode)}
          helperText={`${totals?.totalInvoices ?? 0} active invoices`}
          icon={<CreditCard className="h-5 w-5" />}
        />
        <StatCard
          label="Total Collected"
          value={formatCurrency(
            totals?.totalCollected ?? metrics?.monthlyFeeCollection,
            schoolSettings.currencyCode,
          )}
          helperText={`Today: ${formatCurrency(todayCollection, schoolSettings.currencyCode)}`}
          icon={<Wallet className="h-5 w-5" />}
        />
        <StatCard
          label="Pending Fee Dues"
          value={formatCurrency(
            totals?.totalPending ?? metrics?.outstandingFeesTotal,
            schoolSettings.currencyCode,
          )}
          helperText="Across unpaid & partial invoices"
          icon={<AlertCircle className="h-5 w-5" />}
        />
        <StatCard
          label="Total Expenses"
          value={formatCurrency(
            totals?.totalExpenses ?? metrics?.monthlyExpensesTotal,
            schoolSettings.currencyCode,
          )}
          helperText="Recorded operational expenses"
          icon={<TrendingDown className="h-5 w-5" />}
        />
        <StatCard
          label="Net School Balance"
          value={formatCurrency(totals?.netBalance, schoolSettings.currencyCode)}
          helperText="Collected minus expenses"
          icon={<BarChart3 className="h-5 w-5" />}
        />
      </div>

      <AnalyticsChartCard
        title="Collection, Pending Dues & Expense Overview"
        subtitle="Computed directly from audited Invoices, Payments, and Expense vouchers"
        hasData={chartSeries.length > 0}
        emptyDescription="Collection and expense totals update dynamically as invoices, payments, and vouchers are recorded."
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartSeries}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="label" tick={{ fontSize: 12 }} />
            <YAxis tick={{ fontSize: 12 }} />
            <Tooltip />
            <Bar dataKey="amount" fill="#0a3b54" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </AnalyticsChartCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Where School Expenses Occurred
              </h3>
              <p className="text-xs text-slate-500">
                Expense breakdown by category across all recorded vouchers
              </p>
            </div>
            <Link
              to="/accountant/expenses"
              className="text-xs font-semibold text-[#3b82f6] hover:underline"
            >
              Manage Expenses →
            </Link>
          </div>
          {!summary || summary.expensesByCategory.length === 0 ? (
            <p className="py-6 text-xs text-slate-500">
              No expense vouchers recorded yet. Add expenses in Expense Records to track spending by category.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
              {summary.expensesByCategory.map((cat) => (
                <div key={cat.category} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-medium text-slate-900">{cat.category}</p>
                    <p className="text-[11px] text-slate-500">{cat.count} voucher(s)</p>
                  </div>
                  <span className="font-semibold text-rose-700">
                    {formatCurrency(cat.totalAmount, schoolSettings.currencyCode)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Student Payment &amp; Due Calculation
              </h3>
              <p className="text-xs text-slate-500">
                Per-student billed, paid, and remaining balance overview
              </p>
            </div>
            <Link
              to="/accountant/reports"
              className="text-xs font-semibold text-[#3b82f6] hover:underline"
            >
              Full Ledger →
            </Link>
          </div>
          {!summary || summary.studentLedgers.length === 0 ? (
            <p className="py-6 text-xs text-slate-500">
              No student records found yet. Student billing calculations will appear here automatically.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3">Student</th>
                    <th className="py-2 pr-3 text-right">Paid</th>
                    <th className="py-2 pr-3 text-right">Due</th>
                    <th className="py-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.studentLedgers.slice(0, 6).map((st) => (
                    <tr key={st.studentId}>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-slate-900">{st.studentName}</p>
                        <p className="text-[11px] text-slate-500">
                          {st.admissionNo} · {st.className}
                        </p>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-medium text-emerald-700">
                        {formatCurrency(st.totalPaid, schoolSettings.currencyCode)}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-semibold text-rose-700">
                        {formatCurrency(st.totalDue, schoolSettings.currencyCode)}
                      </td>
                      <td className="py-2.5 text-right">
                        <span
                          className={`inline-flex rounded px-2 py-0.5 text-[11px] font-semibold ${
                            st.status === 'Paid'
                              ? 'bg-emerald-50 text-emerald-700'
                              : st.status === 'Partial'
                                ? 'bg-amber-50 text-amber-700'
                                : st.status === 'Unpaid'
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {st.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
}

export function AccountantFeeStructuresPage() {
  const { schoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const [modalOpen, setModalOpen] = useState(false);
  const [rows, setRows] = useState<FeeStructureDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<FeeStructureDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FeeStructureDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof feeStructureSchema>>({
    resolver: zodResolver(feeStructureSchema),
    defaultValues: { frequency: 'Monthly' },
  });

  const loadStructures = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setRows(await financeService.listFeeStructures());
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load fee structures.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStructures();
  }, [loadStructures]);

  const openCreate = () => {
    setEditTarget(null);
    reset({ className: '', feeName: '', category: '', amount: 0, frequency: 'Monthly' });
    setModalOpen(true);
  };

  const openEdit = (fs: FeeStructureDto) => {
    setEditTarget(fs);
    reset({
      className: fs.className,
      feeName: fs.feeName,
      category: fs.category,
      amount: fs.amount,
      frequency: fs.frequency,
    });
    setModalOpen(true);
  };

  const onSave = async (values: z.infer<typeof feeStructureSchema>) => {
    try {
      if (editTarget) {
        await financeService.updateFeeStructure(editTarget.id, values);
        pushToast({ variant: 'success', title: 'Fee Structure Updated' });
      } else {
        await financeService.createFeeStructure(values);
        pushToast({ variant: 'success', title: 'Fee Structure Saved' });
      }
      setModalOpen(false);
      setEditTarget(null);
      reset();
      void loadStructures();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Save Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const onDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await financeService.deleteFeeStructure(deleteTarget.id);
      setDeleteTarget(null);
      pushToast({ variant: 'success', title: 'Fee Structure Deleted' });
      void loadStructures();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Delete Failed',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setDeleting(false);
    }
  };

  const cols: DataColumn<FeeStructureDto>[] = [
    { key: 'class', header: 'Class', render: (f) => f.className },
    { key: 'name', header: 'Fee Head', render: (f) => f.feeName },
    { key: 'cat', header: 'Category', render: (f) => f.category },
    { key: 'freq', header: 'Frequency', render: (f) => f.frequency },
    { key: 'amt', header: 'Amount', align: 'right', render: (f) => formatCurrency(f.amount, schoolSettings.currencyCode) },
    {
      key: 'actions',
      header: 'Actions',
      render: (f) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEdit(f)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(f)}
            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
          >
            <Trash2 className="h-3 w-3" />
            Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <DashboardLayout
      expectedRole="accountant"
      title="Fee Structures"
      subtitle="Define class-wise fee heads with NUMERIC(12,2) precision"
      actions={
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
        >
          <Plus className="h-4 w-4" />
          Add Fee Structure
        </button>
      }
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadStructures()}
        emptyTitle="No fee structures configured"
        emptyDescription="Create tuition, admission, lab, or transport fee heads per class."
      />
      <FormModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditTarget(null);
        }}
        title={editTarget ? 'Edit Fee Structure' : 'New Fee Structure'}
      >
        <form onSubmit={handleSubmit(onSave)} className="space-y-4">
          <FormField id="fs-class" label="Class" required registration={register('className')} error={errors.className} />
          <FormField id="fs-name" label="Fee Name" required registration={register('feeName')} error={errors.feeName} />
          <FormField id="fs-cat" label="Category" required registration={register('category')} error={errors.category} />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="fs-amt" label="Amount" type="number" step="0.01" required registration={register('amount', { valueAsNumber: true })} error={errors.amount} />
            <SelectField
              id="fs-freq"
              label="Billing Frequency"
              required
              options={[
                { value: 'Monthly', label: 'Monthly' },
                { value: 'Quarterly', label: 'Quarterly' },
                { value: 'Annual', label: 'Annual' },
                { value: 'OneTime', label: 'One-Time' },
              ]}
              registration={register('frequency')}
              error={errors.frequency}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              {editTarget ? 'Save Changes' : 'Save Fee Structure'}
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        variant="danger"
        title={`Delete fee structure "${deleteTarget?.feeName ?? ''}"?`}
        description="This removes the fee head from the class billing catalog."
        confirmLabel="Delete"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDelete()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function AccountantStudentFeesPage() {
  const { schoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [rows, setRows] = useState<StudentFeeInvoiceDto[]>([]);
  const [students, setStudents] = useState<StudentDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<StudentFeeInvoiceDto | null>(null);
  const [payTarget, setPayTarget] = useState<StudentFeeInvoiceDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudentFeeInvoiceDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [printBill, setPrintBill] = useState<PrintableBillData | null>(null);
  const [profileStudentId, setProfileStudentId] = useState<string | null>(null);

  const createForm = useForm<z.infer<typeof createInvoiceSchema>>({
    resolver: zodResolver(createInvoiceSchema),
    defaultValues: { discountAmount: 0 },
  });

  const editForm = useForm<z.infer<typeof editInvoiceSchema>>({
    resolver: zodResolver(editInvoiceSchema),
  });

  const payForm = useForm<{
    amount: number;
    paymentMethod: 'Cash' | 'Bank Transfer' | 'Cheque' | 'Online';
    referenceNo?: string;
  }>({
    defaultValues: { paymentMethod: 'Cash' },
  });

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [invRes, stuRes] = await Promise.all([
        financeService.listInvoices({
          page: 1,
          pageSize: 100,
          search: debouncedSearch || undefined,
          status: statusFilter || undefined,
        }),
        studentsService.listStudents({ page: 1, pageSize: 100 }),
      ]);
      setRows(invRes.items);
      setStudents(stuRes.items);
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load student invoices.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter]);

  useEffect(() => {
    void loadInvoices();
  }, [loadInvoices]);

  const onCreate = async (values: z.infer<typeof createInvoiceSchema>) => {
    try {
      await financeService.createInvoice(values);
      setCreateOpen(false);
      createForm.reset({ discountAmount: 0 });
      pushToast({ variant: 'success', title: 'Invoice Created' });
      void loadInvoices();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Create Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const openEdit = (inv: StudentFeeInvoiceDto) => {
    setEditTarget(inv);
    editForm.reset({
      title: inv.title,
      dueDate: inv.dueDate,
      grossAmount: inv.grossAmount,
      discountAmount: inv.discountAmount,
      status: inv.status,
    });
  };

  const onUpdate = async (values: z.infer<typeof editInvoiceSchema>) => {
    if (!editTarget) return;
    try {
      await financeService.updateInvoice(editTarget.id, values);
      setEditTarget(null);
      pushToast({ variant: 'success', title: 'Invoice Updated' });
      void loadInvoices();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Update Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const onQuickStatusChange = async (
    inv: StudentFeeInvoiceDto,
    nextStatus: StudentFeeInvoiceDto['status'],
  ) => {
    if (nextStatus === inv.status) return;
    try {
      await financeService.updateInvoiceStatus(inv.id, nextStatus, {
        recordPayment: nextStatus === 'Paid',
        paymentMethod: 'Cash',
      });
      pushToast({
        variant: 'success',
        title: 'Status Updated',
        description: `${inv.invoiceNo} marked ${nextStatus}.`,
      });
      void loadInvoices();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Status Update Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const openCollect = (inv: StudentFeeInvoiceDto) => {
    setPayTarget(inv);
    payForm.reset({
      amount: inv.balanceAmount,
      paymentMethod: 'Cash',
      referenceNo: '',
    });
  };

  const onCollectPayment = async (values: {
    amount: number;
    paymentMethod: 'Cash' | 'Bank Transfer' | 'Cheque' | 'Online';
    referenceNo?: string;
  }) => {
    if (!payTarget) return;
    try {
      const receipt = await financeService.collectPayment({
        invoiceId: payTarget.id,
        amount: values.amount,
        paymentMethod: values.paymentMethod,
        referenceNo: values.referenceNo,
      });
      setPayTarget(null);
      pushToast({
        variant: 'success',
        title: 'Payment Recorded',
        description: `Receipt ${receipt.receiptNo} issued.`,
      });
      void loadInvoices();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Payment Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const onDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await financeService.deleteInvoice(deleteTarget.id);
      setDeleteTarget(null);
      pushToast({ variant: 'success', title: 'Invoice Deleted' });
      void loadInvoices();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Delete Failed',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setDeleting(false);
    }
  };

  const cols: DataColumn<StudentFeeInvoiceDto>[] = [
    { key: 'inv', header: 'Invoice No', render: (i) => <span className="font-mono text-xs">{i.invoiceNo}</span> },
    {
      key: 'student',
      header: 'Student',
      render: (i) => (
        <button
          type="button"
          onClick={() => setProfileStudentId(i.studentId)}
          className="text-left font-medium text-[#0a3b54] hover:underline"
        >
          {i.studentName} <span className="font-mono text-xs text-slate-500">({i.admissionNo})</span>
        </button>
      ),
    },
    { key: 'title', header: 'Title', render: (i) => i.title },
    { key: 'net', header: 'Net Amount', align: 'right', render: (i) => formatCurrency(i.netAmount, schoolSettings.currencyCode) },
    { key: 'paid', header: 'Paid', align: 'right', render: (i) => formatCurrency(i.paidAmount, schoolSettings.currencyCode) },
    { key: 'bal', header: 'Balance', align: 'right', render: (i) => formatCurrency(i.balanceAmount, schoolSettings.currencyCode) },
    {
      key: 'status',
      header: 'Status',
      render: (i) => (
        <select
          aria-label={`Invoice status for ${i.invoiceNo}`}
          value={i.status}
          onChange={(e) => void onQuickStatusChange(i, e.target.value as StudentFeeInvoiceDto['status'])}
          className={`rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium ${
            i.status === 'Paid'
              ? 'text-emerald-700'
              : i.status === 'Partial'
                ? 'text-amber-700'
                : i.status === 'Void'
                  ? 'text-slate-400'
                  : 'text-rose-700'
          }`}
        >
          <option value="Unpaid">Unpaid</option>
          <option value="Partial">Partial</option>
          <option value="Paid">Paid</option>
          <option value="Void">Void</option>
        </select>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (i) => (
        <div className="flex flex-wrap items-center gap-1.5">
          {i.balanceAmount > 0 && i.status !== 'Void' && (
            <button
              type="button"
              onClick={() => openCollect(i)}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-white px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
            >
              <CreditCard className="h-3 w-3" />
              Collect
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              setPrintBill({
                documentType: 'INVOICE',
                documentNo: i.invoiceNo,
                date: new Date().toISOString().slice(0, 10),
                dueDate: i.dueDate,
                studentName: i.studentName,
                admissionNo: i.admissionNo,
                className: i.className,
                title: i.title,
                grossAmount: i.grossAmount,
                discountAmount: i.discountAmount,
                netAmount: i.netAmount,
                paidAmount: i.paidAmount,
                balanceAmount: i.balanceAmount,
                status: i.status,
              })
            }
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3 w-3" />
            Print Bill
          </button>
          <button
            type="button"
            onClick={() => openEdit(i)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(i)}
            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
          >
            <Trash2 className="h-3 w-3" />
            Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <DashboardLayout
      expectedRole="accountant"
      title="Student Fee Records"
      subtitle="Search student invoices, collect fees, and update payment statuses"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setBulkOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Layers className="h-3.5 w-3.5" />
            Bulk Generate Bills
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
          >
            <Plus className="h-4 w-4" />
            Generate Invoice
          </button>
        </div>
      }
    >
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
        <SearchBar value={search} onChange={setSearch} placeholder="Search invoice no, student name, or admission no..." />
        <select
          aria-label="Filter invoices by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#3b82f6] focus:outline-none"
        >
          <option value="">All Statuses</option>
          <option value="Unpaid">Unpaid</option>
          <option value="Partial">Partial</option>
          <option value="Paid">Paid</option>
          <option value="Void">Void</option>
        </select>
      </div>
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadInvoices()}
        emptyTitle="No student invoices found"
        emptyDescription="Invoices generated from fee structures will appear here."
      />

      <FormModal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Generate Student Fee Invoice">
        <form onSubmit={createForm.handleSubmit(onCreate)} className="space-y-4">
          <SelectField
            id="acc-inv-stu"
            label="Student"
            required
            options={students.map((s) => ({ value: s.id, label: `${s.firstName} ${s.lastName} (${s.admissionNo})` }))}
            registration={createForm.register('studentId')}
            error={createForm.formState.errors.studentId}
          />
          <FormField id="acc-inv-title" label="Invoice Title" required registration={createForm.register('title')} error={createForm.formState.errors.title} />
          <div className="grid gap-4 sm:grid-cols-3">
            <DatePickerField id="acc-inv-due" label="Due Date" required registration={createForm.register('dueDate')} error={createForm.formState.errors.dueDate} />
            <FormField id="acc-inv-gross" label="Gross Amount" type="number" step="0.01" required registration={createForm.register('grossAmount', { valueAsNumber: true })} error={createForm.formState.errors.grossAmount} />
            <FormField id="acc-inv-disc" label="Discount" type="number" step="0.01" required registration={createForm.register('discountAmount', { valueAsNumber: true })} error={createForm.formState.errors.discountAmount} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={createForm.formState.isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              Create Invoice
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal isOpen={Boolean(editTarget)} onClose={() => setEditTarget(null)} title={`Edit Invoice ${editTarget?.invoiceNo ?? ''}`}>
        <form onSubmit={editForm.handleSubmit(onUpdate)} className="space-y-4">
          <FormField id="aei-title" label="Invoice Title" required registration={editForm.register('title')} error={editForm.formState.errors.title} />
          <div className="grid gap-4 sm:grid-cols-2">
            <DatePickerField id="aei-due" label="Due Date" required registration={editForm.register('dueDate')} error={editForm.formState.errors.dueDate} />
            <SelectField
              id="aei-status"
              label="Status"
              required
              options={[
                { value: 'Unpaid', label: 'Unpaid' },
                { value: 'Partial', label: 'Partial' },
                { value: 'Paid', label: 'Paid' },
                { value: 'Void', label: 'Void' },
              ]}
              registration={editForm.register('status')}
              error={editForm.formState.errors.status}
            />
            <FormField id="aei-gross" label="Gross Amount" type="number" step="0.01" required registration={editForm.register('grossAmount', { valueAsNumber: true })} error={editForm.formState.errors.grossAmount} />
            <FormField id="aei-disc" label="Discount" type="number" step="0.01" required registration={editForm.register('discountAmount', { valueAsNumber: true })} error={editForm.formState.errors.discountAmount} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditTarget(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={editForm.formState.isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              Save Changes
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal isOpen={Boolean(payTarget)} onClose={() => setPayTarget(null)} title={`Collect Payment: ${payTarget?.invoiceNo ?? ''}`}>
        <form onSubmit={payForm.handleSubmit(onCollectPayment)} className="space-y-4">
          <FormField id="acc-pay-amt" label="Amount Collected" type="number" step="0.01" required registration={payForm.register('amount', { valueAsNumber: true })} error={payForm.formState.errors.amount} />
          <SelectField
            id="acc-pay-method"
            label="Payment Method"
            required
            options={[
              { value: 'Cash', label: 'Cash' },
              { value: 'Bank Transfer', label: 'Bank Transfer' },
              { value: 'Cheque', label: 'Cheque' },
              { value: 'Online', label: 'Online' },
            ]}
            registration={payForm.register('paymentMethod')}
            error={payForm.formState.errors.paymentMethod}
          />
          <FormField id="acc-pay-ref" label="Reference No (Optional)" registration={payForm.register('referenceNo')} error={payForm.formState.errors.referenceNo} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayTarget(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={payForm.formState.isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              Record Payment
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        variant="danger"
        title={`Delete invoice "${deleteTarget?.invoiceNo ?? ''}"?`}
        description="This removes the invoice and any associated payment records."
        confirmLabel="Delete"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDelete()}
      />
      <PrintableBillModal
        open={Boolean(printBill)}
        onClose={() => setPrintBill(null)}
        bill={printBill}
        school={schoolSettings}
      />
      <StudentProfileModal
        studentId={profileStudentId}
        open={Boolean(profileStudentId)}
        onClose={() => setProfileStudentId(null)}
      />
      <BulkInvoiceModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        currencyCode={schoolSettings.currencyCode}
        onSuccess={(res) => {
          pushToast({
            variant: 'success',
            title: 'Bulk Bills Generated',
            description: `Created ${res.createdCount} bill(s) totaling ${formatCurrency(res.totalNetAmount, schoolSettings.currencyCode)}${res.skippedCount > 0 ? ` (${res.skippedCount} duplicate skipped)` : ''}.`,
          });
          void loadInvoices();
        }}
        onError={(message) =>
          pushToast({ variant: 'error', title: 'Bulk Generation Failed', description: message })
        }
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function AccountantCollectionPage() {
  const { schoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const [openInvoices, setOpenInvoices] = useState<StudentFeeInvoiceDto[]>([]);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof collectPaymentSchema>>({
    resolver: zodResolver(collectPaymentSchema),
    defaultValues: { paymentMethod: 'Cash' },
  });

  const loadOpenInvoices = useCallback(async () => {
    try {
      const res = await financeService.listInvoices({ page: 1, pageSize: 100 });
      setOpenInvoices(res.items.filter((i) => i.balanceAmount > 0 && i.status !== 'Void'));
    } catch {
      setOpenInvoices([]);
    }
  }, []);

  useEffect(() => {
    void loadOpenInvoices();
  }, [loadOpenInvoices]);

  const onCollect = async (values: z.infer<typeof collectPaymentSchema>) => {
    try {
      const receipt = await financeService.collectPayment(values);
      reset({ paymentMethod: 'Cash' });
      pushToast({
        variant: 'success',
        title: 'Payment Recorded',
        description: `Receipt ${receipt.receiptNo} issued.`,
      });
      void loadOpenInvoices();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Collection Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  return (
    <DashboardLayout
      expectedRole="accountant"
      title="Collect Payment"
      subtitle="Atomic transactional fee collection with sequential receipt numbering and audit trail"
    >
      <form
        onSubmit={handleSubmit(onCollect)}
        className="max-w-xl space-y-4 rounded-xl border border-slate-200 bg-white p-6"
      >
        <SelectField
          id="pay-inv"
          label="Select Open Student Invoice"
          required
          options={openInvoices.map((inv) => ({
            value: inv.id,
            label: `${inv.invoiceNo} · ${inv.studentName} (Due ${formatCurrency(inv.balanceAmount, schoolSettings.currencyCode)})`,
          }))}
          registration={register('invoiceId', {
            onChange: (e) => {
              const found = openInvoices.find((x) => x.id === e.target.value);
              if (found) setValue('amount', found.balanceAmount);
            },
          })}
          error={errors.invoiceId}
        />
        <FormField id="pay-amt" label="Amount Collected" type="number" step="0.01" required registration={register('amount', { valueAsNumber: true })} error={errors.amount} />
        <SelectField
          id="pay-method"
          label="Payment Method"
          required
          options={[
            { value: 'Cash', label: 'Cash' },
            { value: 'Bank Transfer', label: 'Bank Transfer' },
            { value: 'Cheque', label: 'Cheque' },
            { value: 'Online', label: 'Online' },
          ]}
          registration={register('paymentMethod')}
          error={errors.paymentMethod}
        />
        <FormField id="pay-ref" label="Bank / Cheque Reference (Optional)" registration={register('referenceNo')} error={errors.referenceNo} />
        <div className="pt-2">
          <button type="submit" disabled={isSubmitting} className="rounded-lg bg-[#3b82f6] px-5 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
            Record Payment &amp; Issue Receipt
          </button>
        </div>
      </form>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function AccountantPaymentsPage() {
  const { schoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const [rows, setRows] = useState<PaymentRecordDto[]>([]);
  const [printBill, setPrintBill] = useState<PrintableBillData | null>(null);
  const [reverseTarget, setReverseTarget] = useState<PaymentRecordDto | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reversing, setReversing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadPayments = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setRows(await financeService.listPayments());
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load payment receipts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  const handleConfirmReverse = async () => {
    if (!reverseTarget) return;
    const trimmed = reverseReason.trim();
    if (trimmed.length < 3) {
      pushToast({
        variant: 'error',
        title: 'Reason Required',
        description: 'Please enter a reversal reason (at least 3 characters).',
      });
      return;
    }
    setReversing(true);
    try {
      await financeService.reversePayment(reverseTarget.id, trimmed);
      pushToast({
        variant: 'success',
        title: 'Payment Reversed',
        description: `Receipt ${reverseTarget.receiptNo} reversed and invoice balance recalculated.`,
      });
      setReverseTarget(null);
      setReverseReason('');
      void loadPayments();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Reversal Failed',
        description: (err as { message?: string })?.message || 'Could not reverse payment.',
      });
    } finally {
      setReversing(false);
    }
  };

  const cols: DataColumn<PaymentRecordDto>[] = [
    { key: 'receipt', header: 'Receipt No', render: (p) => <span className="font-mono text-xs">{p.receiptNo}</span> },
    { key: 'inv', header: 'Invoice No', render: (p) => p.invoiceNo },
    { key: 'student', header: 'Student', render: (p) => p.studentName },
    {
      key: 'amt',
      header: 'Amount',
      align: 'right',
      render: (p) => (
        <span className={p.isReversed ? 'line-through text-slate-400' : 'font-semibold text-slate-900'}>
          {formatCurrency(p.amount, schoolSettings.currencyCode)}
        </span>
      ),
    },
    { key: 'method', header: 'Method', render: (p) => p.paymentMethod },
    {
      key: 'status',
      header: 'Status',
      render: (p) =>
        p.isReversed ? (
          <div>
            <span className="inline-flex rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
              Reversed
            </span>
            {p.reversalReason && (
              <p className="mt-0.5 max-w-[180px] truncate text-[10px] text-rose-600" title={p.reversalReason}>
                {p.reversalReason}
              </p>
            )}
          </div>
        ) : (
          <span className="inline-flex rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
            Valid
          </span>
        ),
    },
    {
      key: 'date',
      header: 'Date',
      render: (p) => formatDateByMode(p.paidAt, schoolSettings.dateCalendarMode),
    },
    {
      key: 'print',
      header: 'Actions',
      render: (p) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              setPrintBill({
                documentType: 'RECEIPT',
                documentNo: p.receiptNo,
                secondaryNo: p.invoiceNo,
                date: p.paidAt,
                studentName: p.studentName,
                admissionNo: p.admissionNo,
                className: p.className,
                title: p.invoiceTitle || 'School Fee Payment',
                grossAmount: p.amount,
                paidAmount: p.amount,
                paymentMethod: p.paymentMethod,
                collectedByName: p.collectedByName,
                status: p.isReversed ? 'Reversed' : 'Paid',
              })
            }
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
          {!p.isReversed && (
            <button
              type="button"
              onClick={() => {
                setReverseTarget(p);
                setReverseReason('');
              }}
              className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
            >
              <RotateCcw className="h-3 w-3" />
              Reverse
            </button>
          )}
        </div>
      ),
    },
  ];
  return (
    <DashboardLayout
      expectedRole="accountant"
      title="Payments & Receipts"
      subtitle="Immutable payment history, audited reversal / refund trail, and printable school receipts"
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadPayments()}
        emptyTitle="No payment receipts recorded"
        emptyDescription="Every collected payment generates a sequential printable receipt entry here."
      />

      <FormModal
        isOpen={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title={`Reverse Payment · ${reverseTarget?.receiptNo ?? ''}`}
        subtitle={
          reverseTarget
            ? `${reverseTarget.studentName} · ${formatCurrency(reverseTarget.amount, schoolSettings.currencyCode)}`
            : undefined
        }
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            Reversing this receipt will keep it in the audit trail marked <strong>Reversed</strong> and
            automatically recalculate the linked invoice balance.
          </div>
          <div>
            <label htmlFor="reverse-reason" className="mb-1 block text-xs font-medium text-slate-700">
              Reversal / Refund Reason <span className="text-red-500">*</span>
            </label>
            <textarea
              id="reverse-reason"
              rows={3}
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="e.g., Duplicate payment entry / cheque bounced / parent refund issued"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setReverseTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={reversing}
              onClick={() => void handleConfirmReverse()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {reversing ? 'Reversing...' : 'Confirm Reversal'}
            </button>
          </div>
        </div>
      </FormModal>

      <PrintableBillModal
        open={Boolean(printBill)}
        onClose={() => setPrintBill(null)}
        bill={printBill}
        school={schoolSettings}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function AccountantDuesPage() {
  const { schoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const [rows, setRows] = useState<StudentFeeInvoiceDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [payTarget, setPayTarget] = useState<StudentFeeInvoiceDto | null>(null);

  const payForm = useForm<{
    amount: number;
    paymentMethod: 'Cash' | 'Bank Transfer' | 'Cheque' | 'Online';
    referenceNo?: string;
  }>({
    defaultValues: { paymentMethod: 'Cash' },
  });

  const loadDues = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await financeService.listInvoices({ page: 1, pageSize: 100 });
      setRows(res.items.filter((i) => i.balanceAmount > 0 && i.status !== 'Void'));
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load pending dues.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDues();
  }, [loadDues]);

  const markPaid = async (inv: StudentFeeInvoiceDto) => {
    try {
      await financeService.updateInvoiceStatus(inv.id, 'Paid', {
        recordPayment: true,
        paymentMethod: 'Cash',
      });
      pushToast({
        variant: 'success',
        title: 'Invoice Marked Paid',
        description: `${inv.invoiceNo} settled in full.`,
      });
      void loadDues();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Update Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const openCollect = (inv: StudentFeeInvoiceDto) => {
    setPayTarget(inv);
    payForm.reset({
      amount: inv.balanceAmount,
      paymentMethod: 'Cash',
      referenceNo: '',
    });
  };

  const onCollectPayment = async (values: {
    amount: number;
    paymentMethod: 'Cash' | 'Bank Transfer' | 'Cheque' | 'Online';
    referenceNo?: string;
  }) => {
    if (!payTarget) return;
    try {
      const receipt = await financeService.collectPayment({
        invoiceId: payTarget.id,
        amount: values.amount,
        paymentMethod: values.paymentMethod,
        referenceNo: values.referenceNo,
      });
      setPayTarget(null);
      pushToast({
        variant: 'success',
        title: 'Payment Collected',
        description: `Receipt ${receipt.receiptNo} issued.`,
      });
      void loadDues();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Collection Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const cols: DataColumn<StudentFeeInvoiceDto>[] = [
    { key: 'inv', header: 'Invoice No', render: (i) => <span className="font-mono text-xs">{i.invoiceNo}</span> },
    { key: 'student', header: 'Student', render: (i) => `${i.studentName} (${i.admissionNo})` },
    { key: 'due', header: 'Due Date', render: (i) => formatDateShort(i.dueDate) },
    { key: 'bal', header: 'Balance Due', align: 'right', render: (i) => formatCurrency(i.balanceAmount, schoolSettings.currencyCode) },
    { key: 'status', header: 'Status', render: (i) => i.status },
    {
      key: 'actions',
      header: 'Actions',
      render: (i) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => openCollect(i)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <CreditCard className="h-3 w-3" />
            Collect
          </button>
          <button
            type="button"
            onClick={() => void markPaid(i)}
            className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-white px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
          >
            <CheckCircle2 className="h-3 w-3" />
            Mark Paid
          </button>
        </div>
      ),
    },
  ];

  return (
    <DashboardLayout
      expectedRole="accountant"
      title="Pending Dues"
      subtitle="Overdue and partially settled student fee balances"
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadDues()}
        emptyTitle="No outstanding dues"
        emptyDescription="Unpaid and partial student invoices with due balances will appear here."
      />
      <FormModal isOpen={Boolean(payTarget)} onClose={() => setPayTarget(null)} title={`Collect Due: ${payTarget?.invoiceNo ?? ''}`}>
        <form onSubmit={payForm.handleSubmit(onCollectPayment)} className="space-y-4">
          <FormField id="due-pay-amt" label="Amount Collected" type="number" step="0.01" required registration={payForm.register('amount', { valueAsNumber: true })} error={payForm.formState.errors.amount} />
          <SelectField
            id="due-pay-method"
            label="Payment Method"
            required
            options={[
              { value: 'Cash', label: 'Cash' },
              { value: 'Bank Transfer', label: 'Bank Transfer' },
              { value: 'Cheque', label: 'Cheque' },
              { value: 'Online', label: 'Online' },
            ]}
            registration={payForm.register('paymentMethod')}
            error={payForm.formState.errors.paymentMethod}
          />
          <FormField id="due-pay-ref" label="Reference No (Optional)" registration={payForm.register('referenceNo')} error={payForm.formState.errors.referenceNo} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayTarget(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={payForm.formState.isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              Record Payment
            </button>
          </div>
        </form>
      </FormModal>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function AccountantDiscountsPage() {
  const { schoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const [activeTab, setActiveTab] = useState<'rules' | 'applied'>('rules');
  const [rules, setRules] = useState<Array<{
    id: string;
    name: string;
    category: string;
    discountType: 'Percentage' | 'Fixed';
    value: number;
    description: string;
    isActive: boolean;
    createdAt: string;
  }>>([]);
  const [applied, setApplied] = useState<Array<{
    id: string;
    invoiceNo: string;
    studentName: string;
    admissionNo: string;
    className: string;
    title: string;
    grossAmount: number;
    discountAmount: number;
    netAmount: number;
    status: string;
    dueDate: string;
  }>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<(typeof rules)[number] | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<(typeof rules)[number] | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('Scholarship');
  const [discountType, setDiscountType] = useState<'Percentage' | 'Fixed'>('Percentage');
  const [value, setValue] = useState('10');
  const [description, setDescription] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rulesData, appliedData] = await Promise.all([
        financeService.listDiscountRules(),
        financeService.listAppliedDiscounts(),
      ]);
      setRules(rulesData);
      setApplied(appliedData);
    } catch (err) {
      setError((err as { message?: string })?.message || 'Failed to load discount rules.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditTarget(null);
    setName('');
    setCategory('Scholarship');
    setDiscountType('Percentage');
    setValue('10');
    setDescription('');
    setModalOpen(true);
  };

  const openEdit = (rule: (typeof rules)[number]) => {
    setEditTarget(rule);
    setName(rule.name);
    setCategory(rule.category);
    setDiscountType(rule.discountType);
    setValue(String(rule.value));
    setDescription(rule.description || '');
    setModalOpen(true);
  };

  const handleSaveRule = async () => {
    const numVal = Number(value);
    if (!name.trim() || !Number.isFinite(numVal) || numVal < 0) {
      pushToast({ variant: 'error', title: 'Invalid Input', description: 'Enter a valid rule name and non-negative value.' });
      return;
    }
    if (discountType === 'Percentage' && numVal > 100) {
      pushToast({ variant: 'error', title: 'Invalid Percentage', description: 'Percentage cannot exceed 100%.' });
      return;
    }
    setSaving(true);
    try {
      if (editTarget) {
        await financeService.updateDiscountRule(editTarget.id, {
          name: name.trim(),
          category: category.trim() || 'Scholarship',
          discountType,
          value: numVal,
          description: description.trim(),
          isActive: editTarget.isActive,
        });
        pushToast({ variant: 'success', title: 'Discount Rule Updated' });
      } else {
        await financeService.createDiscountRule({
          name: name.trim(),
          category: category.trim() || 'Scholarship',
          discountType,
          value: numVal,
          description: description.trim(),
        });
        pushToast({ variant: 'success', title: 'Discount Rule Created' });
      }
      setModalOpen(false);
      void loadData();
    } catch (err) {
      pushToast({ variant: 'error', title: 'Save Failed', description: (err as { message?: string })?.message });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRule = async (rule: (typeof rules)[number]) => {
    try {
      await financeService.updateDiscountRule(rule.id, {
        name: rule.name,
        category: rule.category,
        discountType: rule.discountType,
        value: rule.value,
        description: rule.description,
        isActive: !rule.isActive,
      });
      pushToast({
        variant: 'success',
        title: rule.isActive ? 'Rule Disabled' : 'Rule Enabled',
      });
      void loadData();
    } catch (err) {
      pushToast({ variant: 'error', title: 'Update Failed', description: (err as { message?: string })?.message });
    }
  };

  const handleDeleteRule = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await financeService.deleteDiscountRule(deleteTarget.id);
      pushToast({ variant: 'success', title: 'Discount Rule Deleted' });
      setDeleteTarget(null);
      void loadData();
    } catch (err) {
      pushToast({ variant: 'error', title: 'Delete Failed', description: (err as { message?: string })?.message });
    } finally {
      setDeleting(false);
    }
  };

  const totalWaived = applied.reduce((s, a) => s + Number(a.discountAmount || 0), 0);
  const activeRuleCount = rules.filter((r) => r.isActive).length;

  const handleExportCsv = () => {
    if (activeTab === 'rules') {
      downloadCsv(
        'discount_rules',
        ['Name', 'Category', 'Type', 'Value', 'Active', 'Description'],
        rules.map((r) => [r.name, r.category, r.discountType, r.value, r.isActive ? 'Yes' : 'No', r.description]),
      );
    } else {
      downloadCsv(
        'applied_discounts_ledger',
        ['Invoice No', 'Admission No', 'Student', 'Class', 'Title', 'Gross', 'Discount', 'Net', 'Status', 'Due Date'],
        applied.map((a) => [a.invoiceNo, a.admissionNo, a.studentName, a.className, a.title, a.grossAmount, a.discountAmount, a.netAmount, a.status, a.dueDate]),
      );
    }
  };

  return (
    <DashboardLayout
      expectedRole="accountant"
      title="Discounts & Scholarships"
      subtitle="Manage reusable scholarship/discount policies and audit all waived invoice adjustments"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
          >
            <Plus className="h-4 w-4" />
            Add Discount Rule
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard
            label="Active Rules"
            value={String(activeRuleCount)}
            helperText={`${rules.length} total policies`}
            icon={<Percent className="h-5 w-5" />}
          />
          <StatCard
            label="Discounted Invoices"
            value={String(applied.length)}
            helperText="Invoices with waiver applied"
            icon={<Receipt className="h-5 w-5" />}
          />
          <StatCard
            label="Total Waived Amount"
            value={formatCurrency(totalWaived, schoolSettings.currencyCode)}
            helperText="Across all discounted bills"
            icon={<Wallet className="h-5 w-5" />}
          />
        </div>

        <div className="flex gap-2 border-b border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('rules')}
            className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
              activeTab === 'rules'
                ? 'border-[#0a3b54] text-[#0a3b54]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Discount Rules ({rules.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('applied')}
            className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
              activeTab === 'applied'
                ? 'border-[#0a3b54] text-[#0a3b54]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Applied Discounts Ledger ({applied.length})
          </button>
        </div>

        {activeTab === 'rules' ? (
          <DataTable
            columns={[
              {
                key: 'name',
                header: 'Rule Name',
                render: (r) => (
                  <div>
                    <div className="font-semibold text-slate-900">{r.name}</div>
                    {r.description && <div className="text-[11px] text-slate-500">{r.description}</div>}
                  </div>
                ),
              },
              { key: 'cat', header: 'Category', render: (r) => r.category },
              {
                key: 'val',
                header: 'Benefit',
                render: (r) => (
                  <span className="font-mono text-xs font-semibold text-[#0a3b54]">
                    {r.discountType === 'Percentage'
                      ? `${r.value}%`
                      : formatCurrency(r.value, schoolSettings.currencyCode)}
                  </span>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                render: (r) => (
                  <button
                    type="button"
                    onClick={() => void handleToggleRule(r)}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                      r.isActive
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-slate-200 bg-slate-100 text-slate-500'
                    }`}
                  >
                    {r.isActive ? 'Active' : 'Disabled'}
                  </button>
                ),
              },
              {
                key: 'actions',
                header: 'Actions',
                render: (r) => (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(r)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil className="h-3 w-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(r)}
                      className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete
                    </button>
                  </div>
                ),
              },
            ]}
            rows={rules}
            rowKey={(r) => r.id}
            isLoading={loading}
            error={error}
            onRetry={() => void loadData()}
            emptyTitle="No discount rules configured"
            emptyDescription="Create scholarship, sibling, staff-ward, or merit discount rules for your school."
          />
        ) : (
          <DataTable
            columns={[
              { key: 'inv', header: 'Invoice No', render: (a) => <span className="font-mono text-xs">{a.invoiceNo}</span> },
              { key: 'student', header: 'Student', render: (a) => `${a.studentName} (${a.className})` },
              { key: 'title', header: 'Bill Title', render: (a) => a.title },
              { key: 'gross', header: 'Gross', align: 'right', render: (a) => formatCurrency(a.grossAmount, schoolSettings.currencyCode) },
              {
                key: 'disc',
                header: 'Waived',
                align: 'right',
                render: (a) => (
                  <span className="font-semibold text-emerald-700">
                    -{formatCurrency(a.discountAmount, schoolSettings.currencyCode)}
                  </span>
                ),
              },
              { key: 'net', header: 'Net', align: 'right', render: (a) => formatCurrency(a.netAmount, schoolSettings.currencyCode) },
              { key: 'status', header: 'Status', render: (a) => a.status },
            ]}
            rows={applied}
            rowKey={(a) => a.id}
            isLoading={loading}
            error={error}
            onRetry={() => void loadData()}
            emptyTitle="No discounted invoices yet"
            emptyDescription="Whenever an invoice includes a discount amount, it appears in this audited ledger."
          />
        )}
      </div>

      <FormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editTarget ? `Edit Rule · ${editTarget.name}` : 'Create Discount / Scholarship Rule'}
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="disc-name" className="mb-1 block text-xs font-medium text-slate-700">
              Rule Name <span className="text-red-500">*</span>
            </label>
            <input
              id="disc-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Merit Scholarship 25%"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="disc-cat" className="mb-1 block text-xs font-medium text-slate-700">
                Category
              </label>
              <select
                id="disc-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
              >
                <option value="Scholarship">Scholarship</option>
                <option value="Sibling">Sibling Discount</option>
                <option value="Staff Ward">Staff Ward</option>
                <option value="Merit">Merit Award</option>
                <option value="Need Based">Need Based</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label htmlFor="disc-type" className="mb-1 block text-xs font-medium text-slate-700">
                Type
              </label>
              <select
                id="disc-type"
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as 'Percentage' | 'Fixed')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
              >
                <option value="Percentage">Percentage (%)</option>
                <option value="Fixed">Fixed Amount ({schoolSettings.currencyCode})</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="disc-val" className="mb-1 block text-xs font-medium text-slate-700">
              Value ({discountType === 'Percentage' ? '%' : schoolSettings.currencyCode})
            </label>
            <input
              id="disc-val"
              type="number"
              min="0"
              step="0.01"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="disc-desc" className="mb-1 block text-xs font-medium text-slate-700">
              Eligibility Notes (Optional)
            </label>
            <textarea
              id="disc-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Awarded to top 3 rank holders each terminal exam"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveRule()}
              className="rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#082f44] disabled:opacity-60"
            >
              {saving ? 'Saving...' : editTarget ? 'Save Changes' : 'Create Rule'}
            </button>
          </div>
        </div>
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Discount Rule"
        description={`Delete "${deleteTarget?.name ?? ''}"? Existing invoices keep their recorded discount amounts.`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteRule()}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function AccountantExpensesPage() {
  const { schoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const [modalOpen, setModalOpen] = useState(false);
  const [rows, setRows] = useState<ExpenseRecordDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<ExpenseRecordDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExpenseRecordDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof expenseSchema>>({
    resolver: zodResolver(expenseSchema),
    defaultValues: { paymentMethod: 'Cash' },
  });

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setRows(await financeService.listExpenses());
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load expenses.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadExpenses();
  }, [loadExpenses]);

  const openCreate = () => {
    setEditTarget(null);
    reset({
      title: '',
      category: '',
      vendorName: '',
      amount: 0,
      expenseDate: new Date().toISOString().slice(0, 10),
      paymentMethod: 'Cash',
    });
    setModalOpen(true);
  };

  const openEdit = (e: ExpenseRecordDto) => {
    setEditTarget(e);
    const method = (['Cash', 'Bank Transfer', 'Cheque'].includes(e.paymentMethod)
      ? e.paymentMethod
      : 'Cash') as z.infer<typeof expenseSchema>['paymentMethod'];
    reset({
      title: e.title,
      category: e.category,
      vendorName: e.vendorName,
      amount: e.amount,
      expenseDate: e.expenseDate,
      paymentMethod: method,
    });
    setModalOpen(true);
  };

  const onSave = async (values: z.infer<typeof expenseSchema>) => {
    try {
      if (editTarget) {
        await financeService.updateExpense(editTarget.id, values);
        pushToast({ variant: 'success', title: 'Expense Updated' });
      } else {
        await financeService.createExpense(values);
        pushToast({ variant: 'success', title: 'Expense Recorded' });
      }
      setModalOpen(false);
      setEditTarget(null);
      reset();
      void loadExpenses();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Save Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const onDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await financeService.deleteExpense(deleteTarget.id);
      setDeleteTarget(null);
      pushToast({ variant: 'success', title: 'Expense Deleted' });
      void loadExpenses();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Delete Failed',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setDeleting(false);
    }
  };

  const cols: DataColumn<ExpenseRecordDto>[] = [
    { key: 'no', header: 'Expense No', render: (e) => <span className="font-mono text-xs">{e.expenseNo}</span> },
    { key: 'title', header: 'Title', render: (e) => e.title },
    { key: 'cat', header: 'Category', render: (e) => e.category },
    { key: 'vendor', header: 'Vendor', render: (e) => e.vendorName },
    { key: 'amt', header: 'Amount', align: 'right', render: (e) => formatCurrency(e.amount, schoolSettings.currencyCode) },
    { key: 'date', header: 'Date', render: (e) => formatDateShort(e.expenseDate) },
    {
      key: 'actions',
      header: 'Actions',
      render: (e) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEdit(e)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(e)}
            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
          >
            <Trash2 className="h-3 w-3" />
            Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <DashboardLayout
      expectedRole="accountant"
      title="Expense Records"
      subtitle="Track operational vouchers and school disbursements"
      actions={
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
        >
          <Plus className="h-4 w-4" />
          Record Expense
        </button>
      }
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadExpenses()}
        emptyTitle="No expense vouchers recorded"
        emptyDescription="Operational school expenses recorded by Accounting will appear here."
      />
      <FormModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditTarget(null);
        }}
        title={editTarget ? `Edit Expense ${editTarget.expenseNo}` : 'Record Expense Voucher'}
      >
        <form onSubmit={handleSubmit(onSave)} className="space-y-4">
          <FormField id="exp-title" label="Expense Title" required registration={register('title')} error={errors.title} />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="exp-cat" label="Category" required registration={register('category')} error={errors.category} />
            <FormField id="exp-vendor" label="Vendor / Payee" required registration={register('vendorName')} error={errors.vendorName} />
            <FormField id="exp-amt" label="Amount" type="number" step="0.01" required registration={register('amount', { valueAsNumber: true })} error={errors.amount} />
            <DatePickerField id="exp-date" label="Expense Date" required registration={register('expenseDate')} error={errors.expenseDate} />
          </div>
          <SelectField
            id="exp-method"
            label="Payment Method"
            required
            options={[
              { value: 'Cash', label: 'Cash' },
              { value: 'Bank Transfer', label: 'Bank Transfer' },
              { value: 'Cheque', label: 'Cheque' },
            ]}
            registration={register('paymentMethod')}
            error={errors.paymentMethod}
          />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              {editTarget ? 'Save Changes' : 'Save Expense'}
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        variant="danger"
        title={`Delete expense "${deleteTarget?.title ?? ''}"?`}
        description="This permanently removes the expense voucher from the ledger."
        confirmLabel="Delete"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDelete()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function AccountantReportsPage() {
  const { schoolSettings } = useAuth();
  const [summary, setSummary] = useState<FinanceSummaryDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setSummary(await financeService.getSummary());
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load financial calculation ledger.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const filteredStudents = useMemo(() => {
    const list = summary?.studentLedgers ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((s) => {
      if (statusFilter && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.studentName.toLowerCase().includes(q) ||
        s.admissionNo.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q)
      );
    });
  }, [search, statusFilter, summary]);

  const ledgerCols: DataColumn<StudentFeeLedgerDto>[] = [
    { key: 'adm', header: 'Admission No', render: (s) => <span className="font-mono text-xs">{s.admissionNo}</span> },
    { key: 'name', header: 'Student Name', render: (s) => <span className="font-medium text-slate-900">{s.studentName}</span> },
    { key: 'class', header: 'Class / Section', render: (s) => `${s.className} · ${s.sectionName}` },
    { key: 'count', header: 'Invoices', align: 'right', render: (s) => s.invoiceCount },
    { key: 'gross', header: 'Gross Billed', align: 'right', render: (s) => formatCurrency(s.totalGross, schoolSettings.currencyCode) },
    { key: 'disc', header: 'Discount', align: 'right', render: (s) => formatCurrency(s.totalDiscount, schoolSettings.currencyCode) },
    { key: 'net', header: 'Net Payable', align: 'right', render: (s) => formatCurrency(s.totalNet, schoolSettings.currencyCode) },
    { key: 'paid', header: 'Amount Paid', align: 'right', render: (s) => <span className="font-semibold text-emerald-700">{formatCurrency(s.totalPaid, schoolSettings.currencyCode)}</span> },
    { key: 'due', header: 'Balance Due', align: 'right', render: (s) => <span className={s.totalDue > 0 ? 'font-semibold text-rose-700' : 'text-slate-600'}>{formatCurrency(s.totalDue, schoolSettings.currencyCode)}</span> },
    { key: 'last', header: 'Last Payment', render: (s) => (s.lastPaymentDate ? formatDateShort(s.lastPaymentDate) : '—') },
    {
      key: 'status',
      header: 'Status',
      render: (s) => (
        <span
          className={`inline-flex rounded px-2 py-0.5 text-xs font-semibold ${
            s.status === 'Paid'
              ? 'bg-emerald-50 text-emerald-700'
              : s.status === 'Partial'
                ? 'bg-amber-50 text-amber-700'
                : s.status === 'Unpaid'
                  ? 'bg-rose-50 text-rose-700'
                  : 'bg-slate-100 text-slate-500'
          }`}
        >
          {s.status}
        </span>
      ),
    },
  ];

  const totals = summary?.totals;
  const totalExpenses = totals?.totalExpenses ?? 0;

  return (
    <DashboardLayout
      expectedRole="accountant"
      title="Financial Calculation & Ledger Reports"
      subtitle="Complete per-student fee calculations, expense category breakdown, and net school cashflow"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Total Billed (Net)"
          value={formatCurrency(totals?.totalBilled, schoolSettings.currencyCode)}
          helperText={`Discounts: ${formatCurrency(totals?.totalDiscounts, schoolSettings.currencyCode)}`}
          icon={<CreditCard className="h-5 w-5" />}
        />
        <StatCard
          label="Total Collected"
          value={formatCurrency(totals?.totalCollected, schoolSettings.currencyCode)}
          helperText={`${totals?.paidInvoicesCount ?? 0} settled invoices`}
          icon={<Wallet className="h-5 w-5" />}
        />
        <StatCard
          label="Pending Dues"
          value={formatCurrency(totals?.totalPending, schoolSettings.currencyCode)}
          helperText={`${(totals?.unpaidInvoicesCount ?? 0) + (totals?.partialInvoicesCount ?? 0)} open invoices`}
          icon={<AlertCircle className="h-5 w-5" />}
        />
        <StatCard
          label="Total Expenses"
          value={formatCurrency(totalExpenses, schoolSettings.currencyCode)}
          helperText={`${summary?.expensesByCategory.length ?? 0} categories`}
          icon={<TrendingDown className="h-5 w-5" />}
        />
        <StatCard
          label="Net Balance"
          value={formatCurrency(totals?.netBalance, schoolSettings.currencyCode)}
          helperText="Collected minus expenses"
          icon={<BarChart3 className="h-5 w-5" />}
        />
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-semibold text-slate-900">
          Expense Breakdown (Where School Funds Were Spent)
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">
          Exact spending per expense category calculated from recorded expense vouchers
        </p>
        {!summary || summary.expensesByCategory.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">No expense records found yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-3">Expense Category</th>
                  <th className="py-2 pr-3 text-right">Vouchers</th>
                  <th className="py-2 pr-3 text-right">Total Spent</th>
                  <th className="py-2 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.expensesByCategory.map((cat) => {
                  const pct = totalExpenses > 0 ? ((cat.totalAmount / totalExpenses) * 100).toFixed(1) : '0.0';
                  return (
                    <tr key={cat.category}>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">{cat.category}</td>
                      <td className="py-2.5 pr-3 text-right text-slate-600">{cat.count}</td>
                      <td className="py-2.5 pr-3 text-right font-semibold text-rose-700">
                        {formatCurrency(cat.totalAmount, schoolSettings.currencyCode)}
                      </td>
                      <td className="py-2.5 text-right text-slate-500">{pct}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="space-y-3">
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search student name, admission no, or class..."
          />
          <select
            aria-label="Filter student ledger by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#3b82f6] focus:outline-none"
          >
            <option value="">All Payment Statuses</option>
            <option value="Paid">Paid</option>
            <option value="Partial">Partial</option>
            <option value="Unpaid">Unpaid</option>
            <option value="No Invoices">No Invoices</option>
          </select>
        </div>

        <DataTable
          columns={ledgerCols}
          rows={filteredStudents}
          rowKey={(r) => r.studentId}
          isLoading={loading}
          error={apiError}
          onRetry={() => void loadSummary()}
          emptyTitle="No student calculation records"
          emptyDescription="Once students are admitted and billed, their paid and due totals appear here."
        />
      </div>
    </DashboardLayout>
  );
}

export { Receipt as _unusedReceiptIcon };
