import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { KeyRound, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { SearchBar } from '../../components/tables/SearchBar';
import { FilterPanel } from '../../components/tables/FilterPanel';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { FormModal } from '../../components/common/FormModal';
import { ToastContainer } from '../../components/common/ToastContainer';
import { FormField, SelectField } from '../../components/forms/FormFields';
import { useDebounce } from '../../hooks/useDebounce';
import { usePagination } from '../../hooks/usePagination';
import { useToastState } from '../../hooks/useToast';
import { ROLE_PERMISSIONS, ROLE_PORTALS, SCHOOL_CREATABLE_ROLES } from '../../lib/rbac';
import { schoolService } from '../../services/schoolService';
import type { SchoolCreatableRoleCode, UserProfile } from '../../types/auth';

const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .regex(/^[a-zA-Z0-9._-]+$/, 'Use letters, numbers, dot, underscore, or hyphen'),
  email: z.string().trim().email('Valid email address is required'),
  fullName: z.string().trim().min(2, 'Full name is required'),
  phone: z.string().optional(),
  role: z.enum(['teacher', 'student', 'parent', 'hr', 'accountant', 'exam_section']),
  password: z.string().min(8, 'Initial password must be at least 8 characters'),
  mustChangePassword: z.boolean(),
});

const editUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .regex(/^[a-zA-Z0-9._-]+$/, 'Use letters, numbers, dot, underscore, or hyphen'),
  email: z.string().trim().email('Valid email address is required'),
  fullName: z.string().trim().min(2, 'Full name is required'),
  phone: z.string().optional(),
  role: z.enum(['teacher', 'student', 'parent', 'hr', 'accountant', 'exam_section']),
});

const resetPasswordSchema = z.object({
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
  mustChangePassword: z.boolean(),
});

type CreateUserValues = z.infer<typeof createUserSchema>;
type EditUserValues = z.infer<typeof editUserSchema>;
type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;

function generateStrongPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const bytes = new Uint32Array(10);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export function UsersRolesPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const { page, pageSize, setPage, setPageSize, resetPage } = usePagination(10);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [roleFilter, setRoleFilter] = useState('');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<UserProfile | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserProfile | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [resetTarget, setResetTarget] = useState<UserProfile | null>(null);

  const createForm = useForm<CreateUserValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { role: 'teacher', mustChangePassword: true },
  });

  const editForm = useForm<EditUserValues>({
    resolver: zodResolver(editUserSchema),
  });

  const resetForm = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { mustChangePassword: true },
  });

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await schoolService.listUsers({
        page,
        pageSize,
        search: debouncedSearch || undefined,
        role: roleFilter || undefined,
      });
      setUsers(res.items);
      setTotalCount(res.totalCount);
    } catch (err) {
      setUsers([]);
      setTotalCount(0);
      setApiError((err as { message?: string })?.message || 'Failed to load school users.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page, pageSize, roleFilter]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const onSubmit = async (values: CreateUserValues) => {
    try {
      const created = await schoolService.createUser(values);
      setModalOpen(false);
      createForm.reset({ role: 'teacher', mustChangePassword: true });
      pushToast({
        variant: 'success',
        title: 'User Credentials Issued',
        description: `${ROLE_PORTALS[created.role].label} login "${created.username}" created for this school.`,
      });
      void loadUsers();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Creation Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const onResetPassword = async (values: ResetPasswordValues) => {
    if (!resetTarget) return;
    try {
      await schoolService.resetUserPassword(resetTarget.id, values);
      setResetTarget(null);
      resetForm.reset({ mustChangePassword: true });
      pushToast({
        variant: 'success',
        title: 'Password Reset',
        description: `Updated password for "${resetTarget.username}".`,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Password Reset Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const openEditUser = (user: UserProfile) => {
    setEditTarget(user);
    const safeRole: SchoolCreatableRoleCode =
      user.role === 'teacher' ||
      user.role === 'student' ||
      user.role === 'parent' ||
      user.role === 'hr' ||
      user.role === 'accountant' ||
      user.role === 'exam_section'
        ? user.role
        : 'teacher';
    editForm.reset({
      username: user.username,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone ?? '',
      role: safeRole,
    });
  };

  const onUpdateUser = async (values: EditUserValues) => {
    if (!editTarget) return;
    try {
      const updated = await schoolService.updateUser(editTarget.id, values);
      setEditTarget(null);
      pushToast({
        variant: 'success',
        title: 'User Account Updated',
        description: `Saved updates for "${updated.username}".`,
      });
      void loadUsers();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Update Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const onDeleteUser = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await schoolService.deleteUser(deleteTarget.id);
      pushToast({
        variant: 'success',
        title: 'User Account Deleted',
        description: `Removed "${deleteTarget.username}" from this school.`,
      });
      setDeleteTarget(null);
      void loadUsers();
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

  const onToggleStatus = async (user: UserProfile) => {
    try {
      await schoolService.toggleUserStatus(user.id, !user.isActive);
      pushToast({
        variant: 'success',
        title: user.isActive ? 'User Suspended' : 'User Activated',
        description: `${user.username} status updated.`,
      });
      void loadUsers();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Status Update Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const columns: DataColumn<UserProfile>[] = [
    {
      key: 'username',
      header: 'Username',
      render: (u) => <span className="font-mono text-xs font-medium text-[#0a3b54]">{u.username}</span>,
    },
    { key: 'fullName', header: 'Full Name', render: (u) => u.fullName },
    { key: 'email', header: 'Email', render: (u) => u.email },
    { key: 'role', header: 'Assigned Role', render: (u) => ROLE_PORTALS[u.role].label },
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
      render: (u) => {
        const isManagedBySuperAdmin = u.role === 'admin' || u.role === 'superadmin';
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            {!isManagedBySuperAdmin && (
              <button
                type="button"
                onClick={() => openEditUser(u)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Pencil className="h-3 w-3" />
                Edit
              </button>
            )}
            <button
              type="button"
              onClick={() => setResetTarget(u)}
              disabled={isManagedBySuperAdmin}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <KeyRound className="h-3 w-3" />
              Reset Password
            </button>
            <button
              type="button"
              onClick={() => void onToggleStatus(u)}
              disabled={isManagedBySuperAdmin}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {u.isActive ? 'Suspend' : 'Activate'}
            </button>
            {!isManagedBySuperAdmin && (
              <button
                type="button"
                onClick={() => setDeleteTarget(u)}
                className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-3 w-3" />
                Delete
              </button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <DashboardLayout
      expectedRole="admin"
      title="School Users & Credential Desk"
      subtitle="Issue and manage usernames & passwords for Teachers, Students, Parents, HR, Accountants, and Exam Section in your school"
      actions={
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Issue User Login
        </button>
      }
    >
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
        <SearchBar
          value={search}
          onChange={(val) => {
            setSearch(val);
            resetPage();
          }}
          placeholder="Search username, full name, or email..."
        />
        <FilterPanel
          filters={[
            {
              id: 'role-filter',
              label: 'Role',
              value: roleFilter,
              onChange: (val) => {
                setRoleFilter(val);
                resetPage();
              },
              options: SCHOOL_CREATABLE_ROLES.map((item) => ({
                value: item.role,
                label: item.label,
              })),
            },
          ]}
          onReset={() => {
            setRoleFilter('');
            setSearch('');
            resetPage();
          }}
        />
      </div>

      <DataTable
        columns={columns}
        rows={users}
        rowKey={(u) => u.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadUsers()}
        emptyTitle="No school user accounts fetched"
        emptyDescription="Teachers, Students, Parents, HR, Accountant, and Exam Section logins issued for your school will appear here once PostgreSQL is connected."
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">
          School-Issued Roles &amp; Permission Matrix
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          School Admin issues logins for Teacher, Student, Parent, HR, Accountant, and Exam Section portals. School Admin logins themselves are provisioned by the Super Admin.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {SCHOOL_CREATABLE_ROLES.map((item) => {
            const roleKey: SchoolCreatableRoleCode = item.role;
            return (
              <div key={roleKey} className="rounded-lg border border-slate-200 p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900">
                    {ROLE_PORTALS[roleKey].label}
                  </h3>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {ROLE_PERMISSIONS[roleKey].length} perms
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">{ROLE_PORTALS[roleKey].accentNote}</p>
              </div>
            );
          })}
        </div>
      </section>

      <FormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Issue School User Credentials"
        subtitle="Create a Teacher, Student, Parent, HR, Accountant, or Exam Section login for your school"
      >
        <form onSubmit={createForm.handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="u-username"
              label="Username"
              required
              registration={createForm.register('username')}
              error={createForm.formState.errors.username}
            />
            <FormField
              id="u-fullName"
              label="Full Name"
              required
              registration={createForm.register('fullName')}
              error={createForm.formState.errors.fullName}
            />
            <FormField
              id="u-email"
              label="Email Address"
              type="email"
              required
              registration={createForm.register('email')}
              error={createForm.formState.errors.email}
            />
            <SelectField
              id="u-role"
              label="Role"
              required
              options={SCHOOL_CREATABLE_ROLES.map((r) => ({
                value: r.role,
                label: r.label,
              }))}
              registration={createForm.register('role')}
              error={createForm.formState.errors.role}
            />
          </div>
          <FormField
            id="u-phone"
            label="Phone Number"
            registration={createForm.register('phone')}
            error={createForm.formState.errors.phone}
          />
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-700">Initial Password</span>
            <button
              type="button"
              onClick={() =>
                createForm.setValue('password', generateStrongPassword(), {
                  shouldValidate: true,
                })
              }
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3 w-3" />
              Generate Password
            </button>
          </div>
          <FormField
            id="u-password"
            label="Temporary Password"
            type="text"
            required
            hint="Minimum 8 characters. Share with the Teacher, Student, Parent, or Staff member."
            registration={createForm.register('password')}
            error={createForm.formState.errors.password}
          />
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              {...createForm.register('mustChangePassword')}
              className="h-4 w-4 rounded border-slate-300 accent-[#3b82f6]"
            />
            <span>Require password change on first login</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createForm.formState.isSubmitting}
              className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
            >
              Create Account
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal
        isOpen={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Reset Password · ${resetTarget?.username ?? ''}`}
        subtitle={resetTarget ? `Role: ${ROLE_PORTALS[resetTarget.role].label}` : undefined}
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
            id="u-reset-pwd"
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
            <span>Require password change on next login</span>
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
              className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
            >
              Update Password
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal
        isOpen={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit User · ${editTarget?.username ?? ''}`}
        subtitle="Update account details and assigned school role"
      >
        <form onSubmit={editForm.handleSubmit(onUpdateUser)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="edit-u-username"
              label="Username"
              required
              registration={editForm.register('username')}
              error={editForm.formState.errors.username}
            />
            <FormField
              id="edit-u-fullName"
              label="Full Name"
              required
              registration={editForm.register('fullName')}
              error={editForm.formState.errors.fullName}
            />
            <FormField
              id="edit-u-email"
              label="Email Address"
              type="email"
              required
              registration={editForm.register('email')}
              error={editForm.formState.errors.email}
            />
            <SelectField
              id="edit-u-role"
              label="Role"
              required
              options={SCHOOL_CREATABLE_ROLES.map((r) => ({
                value: r.role,
                label: r.label,
              }))}
              registration={editForm.register('role')}
              error={editForm.formState.errors.role}
            />
          </div>
          <FormField
            id="edit-u-phone"
            label="Phone Number"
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
              className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
            >
              Save Changes
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete User Account"
        description={`Delete user "${deleteTarget?.username}" (${deleteTarget?.fullName})? They will no longer be able to sign in.`}
        confirmLabel="Delete Account"
        variant="danger"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDeleteUser()}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
