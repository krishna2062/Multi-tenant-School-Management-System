import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { KeyRound, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { SearchBar } from '../../components/tables/SearchBar';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { FormModal } from '../../components/common/FormModal';
import { ToastContainer } from '../../components/common/ToastContainer';
import { FormField, SelectField } from '../../components/forms/FormFields';
import { useDebounce } from '../../hooks/useDebounce';
import { usePagination } from '../../hooks/usePagination';
import { useToastState } from '../../hooks/useToast';
import { superAdminService } from '../../services/superAdminService';
import type { UserProfile } from '../../types/auth';
import type { SchoolTenantDto } from '../../types/domain';

const createSchoolAdminSchema = z.object({
  schoolId: z.string().trim().min(1, 'Select a school tenant'),
  fullName: z.string().trim().min(2, 'Full name is required'),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .regex(/^[a-zA-Z0-9._-]+$/, 'Invalid username characters'),
  email: z.string().trim().email('Valid email is required'),
  phone: z.string().optional(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  mustChangePassword: z.boolean(),
});

const editSchoolAdminSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required'),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .regex(/^[a-zA-Z0-9._-]+$/, 'Invalid username characters'),
  email: z.string().trim().email('Valid email is required'),
  phone: z.string().optional(),
});

const resetPasswordSchema = z.object({
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
  mustChangePassword: z.boolean(),
});

type CreateAdminValues = z.infer<typeof createSchoolAdminSchema>;
type EditAdminValues = z.infer<typeof editSchoolAdminSchema>;
type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;

function generateStrongPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const bytes = new Uint32Array(12);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export function SuperAdminSchoolAdminsPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const { page, pageSize, setPage, setPageSize, resetPage } = usePagination(10);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [rows, setRows] = useState<UserProfile[]>([]);
  const [schools, setSchools] = useState<SchoolTenantDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<UserProfile | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserProfile | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [resetTarget, setResetTarget] = useState<UserProfile | null>(null);

  const createForm = useForm<CreateAdminValues>({
    resolver: zodResolver(createSchoolAdminSchema),
    defaultValues: { mustChangePassword: true },
  });

  const editForm = useForm<EditAdminValues>({
    resolver: zodResolver(editSchoolAdminSchema),
  });

  const resetForm = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { mustChangePassword: true },
  });

  const loadAdmins = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [adminsRes, schoolsRes] = await Promise.all([
        superAdminService.listSchoolAdmins({
          page,
          pageSize,
          search: debouncedSearch || undefined,
        }),
        superAdminService.listSchools({ page: 1, pageSize: 100 }),
      ]);
      setRows(adminsRes.items);
      setTotalCount(adminsRes.totalCount);
      setSchools(schoolsRes.items);
    } catch (err) {
      setRows([]);
      setTotalCount(0);
      setApiError(
        (err as { message?: string })?.message || 'Failed to load School Admin accounts.',
      );
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page, pageSize]);

  useEffect(() => {
    void loadAdmins();
  }, [loadAdmins]);

  const onCreateAdmin = async (values: CreateAdminValues) => {
    try {
      const created = await superAdminService.createSchoolAdmin(values);
      setCreateOpen(false);
      createForm.reset({ mustChangePassword: true });
      pushToast({
        variant: 'success',
        title: 'School Admin Credentials Issued',
        description: `Username "${created.username}" created for ${created.schoolName ?? 'selected school'}.`,
      });
      void loadAdmins();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Provisioning Failed',
        description:
          (err as { message?: string })?.message || 'Could not issue School Admin login.',
      });
    }
  };

  const onResetPassword = async (values: ResetPasswordValues) => {
    if (!resetTarget) return;
    try {
      await superAdminService.resetSchoolAdminPassword(resetTarget.id, values);
      setResetTarget(null);
      resetForm.reset({ mustChangePassword: true });
      pushToast({
        variant: 'success',
        title: 'School Admin Password Reset',
        description: `Updated password for "${resetTarget.username}".`,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Password Reset Failed',
        description: (err as { message?: string })?.message || 'Could not reset password.',
      });
    }
  };

  const openEditAdmin = (admin: UserProfile) => {
    setEditTarget(admin);
    editForm.reset({
      fullName: admin.fullName,
      username: admin.username,
      email: admin.email,
      phone: admin.phone ?? '',
    });
  };

  const onUpdateAdmin = async (values: EditAdminValues) => {
    if (!editTarget) return;
    try {
      const updated = await superAdminService.updateSchoolAdmin(editTarget.id, values);
      setEditTarget(null);
      pushToast({
        variant: 'success',
        title: 'School Admin Updated',
        description: `Updated "${updated.username}" profile.`,
      });
      void loadAdmins();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Update Failed',
        description: (err as { message?: string })?.message || 'Could not update School Admin.',
      });
    }
  };

  const onDeleteAdmin = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await superAdminService.deleteSchoolAdmin(deleteTarget.id);
      pushToast({
        variant: 'success',
        title: 'School Admin Deleted',
        description: `Account "${deleteTarget.username}" removed.`,
      });
      setDeleteTarget(null);
      void loadAdmins();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Delete Failed',
        description: (err as { message?: string })?.message || 'Could not delete School Admin.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const onToggleStatus = async (admin: UserProfile) => {
    try {
      await superAdminService.toggleSchoolAdminStatus(admin.id, !admin.isActive);
      pushToast({
        variant: 'success',
        title: admin.isActive ? 'School Admin Suspended' : 'School Admin Activated',
        description: `${admin.username} status updated.`,
      });
      void loadAdmins();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Status Update Failed',
        description: (err as { message?: string })?.message || 'Could not update status.',
      });
    }
  };

  const columns: DataColumn<UserProfile>[] = [
    {
      key: 'username',
      header: 'Username',
      render: (u) => <span className="font-mono text-xs font-medium text-[#0a3b54]">{u.username}</span>,
    },
    { key: 'fullName', header: 'School Admin Name', render: (u) => u.fullName },
    {
      key: 'school',
      header: 'Assigned School',
      render: (u) => u.schoolName || u.schoolCode || '—',
    },
    { key: 'email', header: 'Email', render: (u) => u.email },
    {
      key: 'status',
      header: 'Status',
      render: (u) => (
        <span className={`text-xs font-semibold ${u.isActive ? 'text-emerald-700' : 'text-red-700'}`}>
          {u.isActive ? 'Active' : 'Suspended'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Credential Actions',
      render: (u) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEditAdmin(u)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setResetTarget(u)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <KeyRound className="h-3 w-3" />
            Reset Password
          </button>
          <button
            type="button"
            onClick={() => void onToggleStatus(u)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {u.isActive ? 'Suspend' : 'Activate'}
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(u)}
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
      title="School Admin Credentials"
      subtitle="Issue, suspend, and reset School Admin usernames & passwords for registered schools"
      actions={
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Issue School Admin Login
        </button>
      }
    >
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <SearchBar
          value={search}
          onChange={(val) => {
            setSearch(val);
            resetPage();
          }}
          placeholder="Search School Admin username, name, or school..."
        />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadAdmins()}
        emptyTitle="No School Admin accounts loaded"
        emptyDescription="School Admin credentials issued by Super Admin will appear here once PostgreSQL is connected."
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />

      <FormModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Issue Additional School Admin Login"
        subtitle="Only Super Admin can create School Admin credentials for a school"
      >
        <form onSubmit={createForm.handleSubmit(onCreateAdmin)} className="space-y-4">
          <SelectField
            id="sa-schoolId"
            label="Target School"
            required
            options={schools.map((s) => ({
              value: s.id,
              label: `${s.schoolName} (${s.schoolCode})`,
            }))}
            registration={createForm.register('schoolId')}
            error={createForm.formState.errors.schoolId}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="sa-fullName"
              label="Admin Full Name"
              required
              registration={createForm.register('fullName')}
              error={createForm.formState.errors.fullName}
            />
            <FormField
              id="sa-username"
              label="Username"
              required
              registration={createForm.register('username')}
              error={createForm.formState.errors.username}
            />
            <FormField
              id="sa-email"
              label="Email"
              type="email"
              required
              registration={createForm.register('email')}
              error={createForm.formState.errors.email}
            />
            <FormField
              id="sa-phone"
              label="Phone"
              registration={createForm.register('phone')}
              error={createForm.formState.errors.phone}
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-700">Initial Password</span>
            <button
              type="button"
              onClick={() =>
                createForm.setValue('password', generateStrongPassword(), {
                  shouldValidate: true,
                })
              }
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3 w-3" />
              Generate
            </button>
          </div>
          <FormField
            id="sa-password"
            label="Temporary Password"
            type="text"
            required
            registration={createForm.register('password')}
            error={createForm.formState.errors.password}
          />
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              {...createForm.register('mustChangePassword')}
              className="h-4 w-4 rounded border-slate-300 accent-[#3b82f6]"
            />
            <span>Require password change on first sign-in</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createForm.formState.isSubmitting}
              className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] disabled:opacity-60"
            >
              Issue Login
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal
        isOpen={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Reset Password · ${resetTarget?.username ?? ''}`}
        subtitle={`School: ${resetTarget?.schoolName ?? 'Assigned School'}`}
      >
        <form onSubmit={resetForm.handleSubmit(onResetPassword)} className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                resetForm.setValue('newPassword', generateStrongPassword(), {
                  shouldValidate: true,
                })
              }
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3 w-3" />
              Generate Password
            </button>
          </div>
          <FormField
            id="sa-reset-pwd"
            label="New Temporary Password"
            type="text"
            required
            registration={resetForm.register('newPassword')}
            error={resetForm.formState.errors.newPassword}
          />
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              {...resetForm.register('mustChangePassword')}
              className="h-4 w-4 rounded border-slate-300 accent-[#3b82f6]"
            />
            <span>Force password change on next login</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={resetForm.formState.isSubmitting}
              className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] disabled:opacity-60"
            >
              Reset Password
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal
        isOpen={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit School Admin · ${editTarget?.username ?? ''}`}
        subtitle={editTarget?.schoolName ?? 'Assigned School'}
      >
        <form onSubmit={editForm.handleSubmit(onUpdateAdmin)} className="space-y-4">
          <FormField
            id="edit-sa-fullName"
            label="Admin Full Name"
            required
            registration={editForm.register('fullName')}
            error={editForm.formState.errors.fullName}
          />
          <FormField
            id="edit-sa-username"
            label="Username"
            required
            registration={editForm.register('username')}
            error={editForm.formState.errors.username}
          />
          <FormField
            id="edit-sa-email"
            label="Email"
            type="email"
            required
            registration={editForm.register('email')}
            error={editForm.formState.errors.email}
          />
          <FormField
            id="edit-sa-phone"
            label="Phone"
            registration={editForm.register('phone')}
            error={editForm.formState.errors.phone}
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={editForm.formState.isSubmitting}
              className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] disabled:opacity-60"
            >
              Save Changes
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete School Admin Account"
        description={`Delete login "${deleteTarget?.username}" (${deleteTarget?.fullName})? They will immediately lose access to their school admin portal.`}
        confirmLabel="Delete Account"
        variant="danger"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDeleteAdmin()}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
