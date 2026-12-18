import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { SearchBar } from '../../components/tables/SearchBar';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { FormModal } from '../../components/common/FormModal';
import { ToastContainer } from '../../components/common/ToastContainer';
import { FormField, SelectField, TextareaField } from '../../components/forms/FormFields';
import { useDebounce } from '../../hooks/useDebounce';
import { usePagination } from '../../hooks/usePagination';
import { useToastState } from '../../hooks/useToast';
import { formatCurrency, formatDateShort } from '../../lib/formatters';
import { superAdminService } from '../../services/superAdminService';
import type {
  NoticeDto,
  PlatformAuditLogDto,
  SubscriptionPlanDto,
} from '../../types/domain';

const planSchema = z.object({
  code: z.string().trim().min(2, 'Plan code is required'),
  name: z.string().trim().min(2, 'Plan name is required'),
  monthlyPrice: z.number({ message: 'Enter a valid price' }).min(0),
  currencyCode: z.string().trim().min(2, 'Currency code is required'),
  maxStudents: z.number({ message: 'Enter max students' }).int().min(10),
  maxStaff: z.number({ message: 'Enter max staff' }).int().min(5),
});

const noticeSchema = z.object({
  title: z.string().trim().min(3, 'Notice title is required'),
  audienceRole: z.string().trim().min(1, 'Select audience'),
  body: z.string().trim().min(5, 'Notice body is required'),
});

const platformSettingsSchema = z.object({
  platformName: z.string().trim().min(2, 'Platform name is required'),
  supportEmail: z.string().trim().email('Valid email required'),
  defaultPortalTitle: z.string().trim().min(2, 'Default portal title required'),
  minPasswordLength: z.number({ message: 'Enter min length' }).int().min(8).max(32),
  requirePasswordChangeOnFirstLogin: z.boolean(),
  maintenanceMode: z.boolean(),
});

export function SuperAdminPlansPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [rows, setRows] = useState<SubscriptionPlanDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [editingPlan, setEditingPlan] = useState<SubscriptionPlanDto | null>(null);
  const [deletePlanTarget, setDeletePlanTarget] = useState<SubscriptionPlanDto | null>(null);
  const [deletingPlan, setDeletingPlan] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof planSchema>>({
    resolver: zodResolver(planSchema),
    defaultValues: { currencyCode: 'NPR', maxStudents: 1000, maxStaff: 120 },
  });

  const loadPlans = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const data = await superAdminService.listPlans();
      setRows(data);
    } catch (err) {
      setRows([]);
      setApiError((err as { message?: string })?.message || 'Failed to load plans.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  const openCreatePlan = () => {
    setEditingPlan(null);
    reset({ code: '', name: '', monthlyPrice: 0, currencyCode: 'NPR', maxStudents: 1000, maxStaff: 120 });
    setModalOpen(true);
  };

  const openEditPlan = (plan: SubscriptionPlanDto) => {
    setEditingPlan(plan);
    reset({
      code: plan.code,
      name: plan.name,
      monthlyPrice: plan.monthlyPrice,
      currencyCode: plan.currencyCode,
      maxStudents: plan.maxStudents,
      maxStaff: plan.maxStaff,
    });
    setModalOpen(true);
  };

  const onSavePlan = async (values: z.infer<typeof planSchema>) => {
    try {
      if (editingPlan) {
        await superAdminService.updatePlan(editingPlan.id, values);
        pushToast({ variant: 'success', title: 'Subscription Plan Updated' });
      } else {
        await superAdminService.createPlan(values);
        pushToast({ variant: 'success', title: 'Subscription Plan Created' });
      }
      setModalOpen(false);
      setEditingPlan(null);
      reset();
      void loadPlans();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: editingPlan ? 'Plan Update Failed' : 'Plan Creation Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const onDeletePlan = async () => {
    if (!deletePlanTarget) return;
    setDeletingPlan(true);
    try {
      await superAdminService.deletePlan(deletePlanTarget.id);
      pushToast({ variant: 'success', title: 'Subscription Plan Deleted' });
      setDeletePlanTarget(null);
      void loadPlans();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Delete Failed',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setDeletingPlan(false);
    }
  };

  const cols: DataColumn<SubscriptionPlanDto>[] = [
    { key: 'code', header: 'Code', render: (p) => <span className="font-mono text-xs">{p.code}</span> },
    { key: 'name', header: 'Plan Name', render: (p) => p.name },
    {
      key: 'price',
      header: 'Monthly Fee',
      align: 'right',
      render: (p) => formatCurrency(p.monthlyPrice, p.currencyCode),
    },
    { key: 'students', header: 'Max Students', align: 'right', render: (p) => p.maxStudents },
    { key: 'staff', header: 'Max Staff', align: 'right', render: (p) => p.maxStaff },
    { key: 'schools', header: 'Subscribed Schools', align: 'right', render: (p) => p.activeSchoolCount },
    {
      key: 'actions',
      header: 'Actions',
      render: (p) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEditPlan(p)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeletePlanTarget(p)}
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
      expectedRole="superadmin"
      title="Subscription Plans & Quotas"
      subtitle="Define student/staff capacity tiers for registered schools"
      actions={
        <button
          type="button"
          onClick={openCreatePlan}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
        >
          <Plus className="h-4 w-4" />
          New Plan
        </button>
      }
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(p) => p.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadPlans()}
        emptyTitle="No subscription plans configured"
        emptyDescription="Subscription tiers stored in PostgreSQL will appear here."
      />

      <FormModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingPlan(null);
        }}
        title={editingPlan ? `Edit Plan · ${editingPlan.code}` : 'Create Subscription Plan'}
      >
        <form onSubmit={handleSubmit(onSavePlan)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="pl-code" label="Plan Code" required registration={register('code')} error={errors.code} />
            <FormField id="pl-name" label="Plan Name" required registration={register('name')} error={errors.name} />
            <FormField
              id="pl-price"
              label="Monthly Price"
              type="number"
              required
              registration={register('monthlyPrice', { valueAsNumber: true })}
              error={errors.monthlyPrice}
            />
            <FormField
              id="pl-curr"
              label="Currency"
              required
              registration={register('currencyCode')}
              error={errors.currencyCode}
            />
            <FormField
              id="pl-maxSt"
              label="Max Students"
              type="number"
              required
              registration={register('maxStudents', { valueAsNumber: true })}
              error={errors.maxStudents}
            />
            <FormField
              id="pl-maxSf"
              label="Max Staff"
              type="number"
              required
              registration={register('maxStaff', { valueAsNumber: true })}
              error={errors.maxStaff}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditingPlan(null);
              }}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
            >
              {editingPlan ? 'Update Plan' : 'Save Plan'}
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deletePlanTarget)}
        title="Delete Subscription Plan"
        description={`Delete plan "${deletePlanTarget?.name}" (${deletePlanTarget?.code})? Existing schools retain their plan label unless updated.`}
        confirmLabel="Delete Plan"
        variant="danger"
        isLoading={deletingPlan}
        onCancel={() => setDeletePlanTarget(null)}
        onConfirm={() => void onDeletePlan()}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function SuperAdminNoticesPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [rows, setRows] = useState<NoticeDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [editingNotice, setEditingNotice] = useState<NoticeDto | null>(null);
  const [deleteNoticeTarget, setDeleteNoticeTarget] = useState<NoticeDto | null>(null);
  const [deletingNotice, setDeletingNotice] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof noticeSchema>>({
    resolver: zodResolver(noticeSchema),
    defaultValues: { audienceRole: 'admin' },
  });

  const loadNotices = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const data = await superAdminService.listGlobalNotices();
      setRows(data);
    } catch (err) {
      setRows([]);
      setApiError((err as { message?: string })?.message || 'Failed to load global notices.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotices();
  }, [loadNotices]);

  const openCreateNotice = () => {
    setEditingNotice(null);
    reset({ title: '', audienceRole: 'admin', body: '' });
    setModalOpen(true);
  };

  const openEditNotice = (notice: NoticeDto) => {
    setEditingNotice(notice);
    reset({
      title: notice.title,
      audienceRole: notice.audienceRole,
      body: notice.body,
    });
    setModalOpen(true);
  };

  const onSaveNotice = async (values: z.infer<typeof noticeSchema>) => {
    try {
      if (editingNotice) {
        await superAdminService.updateGlobalNotice(editingNotice.id, values);
        pushToast({ variant: 'success', title: 'Global Notice Updated' });
      } else {
        await superAdminService.createGlobalNotice(values);
        pushToast({ variant: 'success', title: 'Global Notice Published' });
      }
      setModalOpen(false);
      setEditingNotice(null);
      reset();
      void loadNotices();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: editingNotice ? 'Update Failed' : 'Publish Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const onDeleteNotice = async () => {
    if (!deleteNoticeTarget) return;
    setDeletingNotice(true);
    try {
      await superAdminService.deleteGlobalNotice(deleteNoticeTarget.id);
      pushToast({ variant: 'success', title: 'Global Notice Deleted' });
      setDeleteNoticeTarget(null);
      void loadNotices();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Delete Failed',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setDeletingNotice(false);
    }
  };

  const cols: DataColumn<NoticeDto>[] = [
    { key: 'title', header: 'Announcement Title', render: (n) => n.title },
    { key: 'audience', header: 'Target Audience', render: (n) => n.audienceRole },
    { key: 'date', header: 'Published At', render: (n) => formatDateShort(n.publishedAt) },
    {
      key: 'actions',
      header: 'Actions',
      render: (n) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEditNotice(n)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeleteNoticeTarget(n)}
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
      expectedRole="superadmin"
      title="Global Platform Notices"
      subtitle="Broadcast platform maintenance alerts and updates to School Admins or all schools"
      actions={
        <button
          type="button"
          onClick={openCreateNotice}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
        >
          <Plus className="h-4 w-4" />
          Publish Global Notice
        </button>
      }
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(n) => n.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadNotices()}
        emptyTitle="No platform notices published"
        emptyDescription="Global announcements sent across registered schools will appear here."
      />

      <FormModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingNotice(null);
        }}
        title={editingNotice ? 'Edit Global Notice' : 'Publish Global Notice'}
      >
        <form onSubmit={handleSubmit(onSaveNotice)} className="space-y-4">
          <FormField id="gn-title" label="Notice Title" required registration={register('title')} error={errors.title} />
          <SelectField
            id="gn-audience"
            label="Audience"
            required
            options={[
              { value: 'admin', label: 'School Admins Only' },
              { value: 'all', label: 'All Schools & Roles' },
            ]}
            registration={register('audienceRole')}
            error={errors.audienceRole}
          />
          <TextareaField
            id="gn-body"
            label="Message"
            rows={4}
            required
            registration={register('body')}
            error={errors.body}
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditingNotice(null);
              }}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
            >
              {editingNotice ? 'Save Notice' : 'Publish Notice'}
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deleteNoticeTarget)}
        title="Delete Global Notice"
        description={`Delete global announcement "${deleteNoticeTarget?.title}"?`}
        confirmLabel="Delete Notice"
        variant="danger"
        isLoading={deletingNotice}
        onCancel={() => setDeleteNoticeTarget(null)}
        onConfirm={() => void onDeleteNotice()}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function SuperAdminAuditLogsPage() {
  const { page, pageSize, setPage, setPageSize, resetPage } = usePagination(15);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [rows, setRows] = useState<PlatformAuditLogDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await superAdminService.listAuditLogs({
        page,
        pageSize,
        search: debouncedSearch || undefined,
      });
      setRows(res.items);
      setTotalCount(res.totalCount);
    } catch (err) {
      setRows([]);
      setTotalCount(0);
      setApiError((err as { message?: string })?.message || 'Failed to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page, pageSize]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const cols: DataColumn<PlatformAuditLogDto>[] = [
    { key: 'time', header: 'Timestamp', render: (l) => formatDateShort(l.occurredAt) },
    { key: 'actor', header: 'Actor', render: (l) => <span className="font-mono text-xs">{l.actorUsername} ({l.actorRole})</span> },
    { key: 'action', header: 'Action', render: (l) => l.action },
    { key: 'target', header: 'Target', render: (l) => `${l.targetType}: ${l.targetLabel}` },
    { key: 'school', header: 'School', render: (l) => l.schoolName || 'Platform' },
  ];

  return (
    <DashboardLayout
      expectedRole="superadmin"
      title="Security & Credential Audit Logs"
      subtitle="Immutable trail of school onboarding, credential issuance, password resets, and suspensions"
    >
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <SearchBar
          value={search}
          onChange={(val) => {
            setSearch(val);
            resetPage();
          }}
          placeholder="Search actor, action, or school..."
        />
      </div>
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(l) => l.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadLogs()}
        emptyTitle="No audit events recorded"
        emptyDescription="Platform security and credential audit entries from PostgreSQL will appear here."
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />
    </DashboardLayout>
  );
}

export function SuperAdminSettingsPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof platformSettingsSchema>>({
    resolver: zodResolver(platformSettingsSchema),
    defaultValues: {
      platformName: 'Digital Administration Desk',
      supportEmail: '',
      defaultPortalTitle: 'Digital Administration Desk',
      minPasswordLength: 8,
      requirePasswordChangeOnFirstLogin: true,
      maintenanceMode: false,
    },
  });

  useEffect(() => {
    superAdminService
      .getPlatformSettings()
      .then((settings) => reset(settings))
      .catch(() => {
        // Keep defaults until backend responds.
      });
  }, [reset]);

  const onSave = async (values: z.infer<typeof platformSettingsSchema>) => {
    try {
      const updated = await superAdminService.updatePlatformSettings(values);
      reset(updated);
      pushToast({ variant: 'success', title: 'Platform Settings Saved' });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Save Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  return (
    <DashboardLayout
      expectedRole="superadmin"
      title="Global Platform Settings"
      subtitle="Platform security defaults, password policies, and maintenance controls"
    >
      <form
        onSubmit={handleSubmit(onSave)}
        className="space-y-6 rounded-xl border border-slate-200 bg-white p-6"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="ps-name"
            label="Platform Name"
            required
            registration={register('platformName')}
            error={errors.platformName}
          />
          <FormField
            id="ps-email"
            label="Platform Support Email"
            type="email"
            required
            registration={register('supportEmail')}
            error={errors.supportEmail}
          />
          <FormField
            id="ps-portal"
            label="Default Portal Title"
            required
            registration={register('defaultPortalTitle')}
            error={errors.defaultPortalTitle}
          />
          <FormField
            id="ps-pwdlen"
            label="Minimum Password Length"
            type="number"
            required
            registration={register('minPasswordLength', { valueAsNumber: true })}
            error={errors.minPasswordLength}
          />
        </div>
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              {...register('requirePasswordChangeOnFirstLogin')}
              className="h-4 w-4 rounded border-slate-300 accent-[#3b82f6]"
            />
            <span>Require new accounts to change password on first login by default</span>
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              {...register('maintenanceMode')}
              className="h-4 w-4 rounded border-slate-300 accent-[#3b82f6]"
            />
            <span>Enable platform-wide maintenance mode (blocks non-Super Admin logins)</span>
          </label>
        </div>
        <div className="flex justify-end border-t border-slate-200 pt-4">
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-lg bg-[#3b82f6] px-5 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] disabled:opacity-60"
          >
            {isSubmitting ? 'Saving...' : 'Save Platform Settings'}
          </button>
        </div>
      </form>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
