import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ShieldCheck } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { FormField } from '../../components/forms/FormFields';
import { ToastContainer } from '../../components/common/ToastContainer';
import { useToastState } from '../../hooks/useToast';
import { ROLE_PORTALS } from '../../lib/rbac';
import { authService } from '../../services/authService';
import { useAuth } from '../auth/AuthContext';

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z
      .string()
      .min(8, 'New password must be at least 8 characters'),
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type PasswordFormValues = z.infer<typeof passwordSchema>;

export function ProfileSettingsPage() {
  const { user } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordSchema),
  });

  if (!user) return null;

  const portal = ROLE_PORTALS[user.role];

  const onChangePassword = async (values: PasswordFormValues) => {
    try {
      await authService.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      reset();
      pushToast({
        variant: 'success',
        title: 'Password Updated',
        description: 'Your account password has been updated.',
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Password Update Failed',
        description:
          (err as { message?: string })?.message ||
          'Unable to update password.',
      });
    }
  };

  return (
    <DashboardLayout
      title="Profile & Account Settings"
      subtitle={`${portal.label} account details and security controls`}
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#0a3b54] text-sm font-bold text-white">
              {user.fullName
                .split(' ')
                .map((p) => p[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()}
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {user.fullName}
              </h2>
              <p className="text-xs text-slate-500">
                {portal.label} · @{user.username}
              </p>
            </div>
          </div>

          <dl className="mt-5 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-slate-500">Email</dt>
              <dd className="mt-1 font-medium text-slate-900">{user.email}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Role Scope</dt>
              <dd className="mt-1 font-medium text-slate-900">{portal.portalName}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">School Tenant</dt>
              <dd className="mt-1 font-medium text-slate-900">
                {user.role === 'superadmin'
                  ? 'Platform-Wide (All Schools)'
                  : user.schoolName || 'Assigned School'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Account Status</dt>
              <dd className="mt-1 font-medium text-emerald-700">
                {user.isActive ? 'Active' : 'Inactive'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Permissions Granted</dt>
              <dd className="mt-1 font-mono text-sm font-medium text-slate-900 tabular-nums">
                {user.permissions.length}
              </dd>
            </div>
          </dl>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-4 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#0a3b54]" />
            <h2 className="text-base font-semibold text-slate-900">
              Change Password
            </h2>
          </div>

          <form onSubmit={handleSubmit(onChangePassword)} className="space-y-4">
            <FormField
              id="currentPassword"
              label="Current Password"
              type="password"
              required
              registration={register('currentPassword')}
              error={errors.currentPassword}
            />
            <FormField
              id="newPassword"
              label="New Password"
              type="password"
              required
              hint="Minimum 8 characters"
              registration={register('newPassword')}
              error={errors.newPassword}
            />
            <FormField
              id="confirmPassword"
              label="Confirm New Password"
              type="password"
              required
              registration={register('confirmPassword')}
              error={errors.confirmPassword}
            />
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2563eb] disabled:opacity-60"
            >
              {isSubmitting ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </section>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
