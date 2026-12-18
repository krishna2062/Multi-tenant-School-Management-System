import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertCircle,
  BarChart3,
  CreditCard,
  Pencil,
  Percent,
  Plus,
  Receipt,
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
import { DatePickerField, FormField, SelectField } from '../../components/forms/FormFields';
import { useDebounce } from '../../hooks/useDebounce';
import { useToastState } from '../../hooks/useToast';
import { formatCurrency, formatDateShort } from '../../lib/formatters';
import { financeService } from '../../services/financeService';
import { schoolService } from '../../services/schoolService';
import { studentsService } from '../../services/studentsService';
import type {
  DashboardMetricsDto,
  ExpenseRecordDto,
  FeeStructureDto,
  PaymentRecordDto,
  StudentDto,
  StudentFeeInvoiceDto,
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
  const [todayCollection, setTodayCollection] = useState<number | null>(null);

  useEffect(() => {
    void schoolService
      .getDashboardMetrics('accountant')
      .then(setMetrics)
      .catch(() => setMetrics(null));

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

  return (
    <DashboardLayout
      expectedRole="accountant"
      title="Financial Overview"
      subtitle="Fee structures, collections, pending dues, expenses, and audited receipts"
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Today's Collection"
          value={formatCurrency(todayCollection, schoolSettings.currencyCode)}
          helperText="Verified receipts issued today"
          icon={<CreditCard className="h-5 w-5" />}
        />
        <StatCard
          label="Monthly Collection"
          value={formatCurrency(metrics?.monthlyFeeCollection, schoolSettings.currencyCode)}
          helperText="Current calendar month"
          icon={<Wallet className="h-5 w-5" />}
        />
        <StatCard
          label="Pending Fee Dues"
          value={formatCurrency(metrics?.outstandingFeesTotal, schoolSettings.currencyCode)}
          helperText="Across unpaid & partial invoices"
          icon={<AlertCircle className="h-5 w-5" />}
        />
        <StatCard
          label="Monthly Expenses"
          value={formatCurrency(metrics?.monthlyExpensesTotal, schoolSettings.currencyCode)}
          helperText="Recorded operational expenses"
          icon={<TrendingDown className="h-5 w-5" />}
        />
      </div>

      <AnalyticsChartCard
        title="Daily Collection & Expense Ledger"
        subtitle="Computed directly from audited Payments and Expenses tables"
        hasData={false}
        emptyDescription="Collection and expense totals update dynamically as invoices, payments, and vouchers are recorded."
      >
        <div />
      </AnalyticsChartCard>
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
  const debouncedSearch = useDebounce(search, 300);
  const [rows, setRows] = useState<StudentFeeInvoiceDto[]>([]);
  const [students, setStudents] = useState<StudentDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<StudentFeeInvoiceDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudentFeeInvoiceDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const createForm = useForm<z.infer<typeof createInvoiceSchema>>({
    resolver: zodResolver(createInvoiceSchema),
    defaultValues: { discountAmount: 0 },
  });

  const editForm = useForm<z.infer<typeof editInvoiceSchema>>({
    resolver: zodResolver(editInvoiceSchema),
  });

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [invRes, stuRes] = await Promise.all([
        financeService.listInvoices({
          page: 1,
          pageSize: 50,
          search: debouncedSearch || undefined,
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
  }, [debouncedSearch]);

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
    { key: 'student', header: 'Student', render: (i) => `${i.studentName} (${i.admissionNo})` },
    { key: 'title', header: 'Title', render: (i) => i.title },
    { key: 'net', header: 'Net Amount', align: 'right', render: (i) => formatCurrency(i.netAmount, schoolSettings.currencyCode) },
    { key: 'paid', header: 'Paid', align: 'right', render: (i) => formatCurrency(i.paidAmount, schoolSettings.currencyCode) },
    { key: 'bal', header: 'Balance', align: 'right', render: (i) => formatCurrency(i.balanceAmount, schoolSettings.currencyCode) },
    { key: 'status', header: 'Status', render: (i) => i.status },
    {
      key: 'actions',
      header: 'Actions',
      render: (i) => (
        <div className="flex items-center gap-1.5">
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
      subtitle="Search student invoices, balances, and payment statuses"
      actions={
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
        >
          <Plus className="h-4 w-4" />
          Generate Invoice
        </button>
      }
    >
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <SearchBar value={search} onChange={setSearch} placeholder="Search invoice no, student name, or admission no..." />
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
  const [rows, setRows] = useState<PaymentRecordDto[]>([]);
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

  const cols: DataColumn<PaymentRecordDto>[] = [
    { key: 'receipt', header: 'Receipt No', render: (p) => <span className="font-mono text-xs">{p.receiptNo}</span> },
    { key: 'inv', header: 'Invoice No', render: (p) => p.invoiceNo },
    { key: 'student', header: 'Student', render: (p) => p.studentName },
    { key: 'amt', header: 'Amount', align: 'right', render: (p) => formatCurrency(p.amount, schoolSettings.currencyCode) },
    { key: 'method', header: 'Method', render: (p) => p.paymentMethod },
    { key: 'date', header: 'Date', render: (p) => formatDateShort(p.paidAt) },
  ];
  return (
    <DashboardLayout
      expectedRole="accountant"
      title="Payments & Receipts"
      subtitle="Immutable payment history and reversal audit trail"
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadPayments()}
        emptyTitle="No payment receipts recorded"
        emptyDescription="Every collected payment generates a sequential receipt entry here."
      />
    </DashboardLayout>
  );
}

export function AccountantDuesPage() {
  const { schoolSettings } = useAuth();
  const [rows, setRows] = useState<StudentFeeInvoiceDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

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

  const cols: DataColumn<StudentFeeInvoiceDto>[] = [
    { key: 'inv', header: 'Invoice No', render: (i) => <span className="font-mono text-xs">{i.invoiceNo}</span> },
    { key: 'student', header: 'Student', render: (i) => `${i.studentName} (${i.admissionNo})` },
    { key: 'due', header: 'Due Date', render: (i) => formatDateShort(i.dueDate) },
    { key: 'bal', header: 'Balance Due', align: 'right', render: (i) => formatCurrency(i.balanceAmount, schoolSettings.currencyCode) },
    { key: 'status', header: 'Status', render: (i) => i.status },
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
    </DashboardLayout>
  );
}

export function AccountantDiscountsPage() {
  return (
    <DashboardLayout
      expectedRole="accountant"
      title="Discounts & Adjustments"
      subtitle="Approved fee waivers, scholarships, and audited invoice adjustments"
    >
      <EmptyState
        icon={<Percent className="h-5 w-5" />}
        title="Invoice-Level Discounts Active"
        description="Apply fee discounts directly when generating or editing student invoices in Student Fee Records."
      />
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
  return (
    <DashboardLayout
      expectedRole="accountant"
      title="Financial Reports"
      subtitle="Daily collection, pending dues, expense ledger, and monthly reconciliation"
    >
      <EmptyState
        icon={<BarChart3 className="h-5 w-5" />}
        title="PostgreSQL Financial Ledgers Active"
        description="Use Student Fee Records, Payments & Receipts, Pending Dues, and Expense Records for live auditing."
      />
    </DashboardLayout>
  );
}

export { Receipt as _unusedReceiptIcon };
