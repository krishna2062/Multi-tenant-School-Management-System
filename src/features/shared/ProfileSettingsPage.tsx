import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ShieldCheck } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { Avatar } from '../../components/common/Avatar';
import { ImageUploadField } from '../../components/forms/ImageUploadField';
import { FormField } from '../../components/forms/FormFields';
import { ToastContainer } from '../../components/common/ToastContainer';
import { useToastState } from '../../hooks/useToast';
import { ROLE_PORTALS } from '../../lib/rbac';
import { setAccessToken } from '../../lib/axiosClient';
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
  const { user, schoolSettings, updateUser } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const [photoDraft, setPhotoDraft] = useState<string | null>(user?.avatarUrl ?? null);
  const [savingPhoto, setSavingPhoto] = useState(false);

  useEffect(() => {
    setPhotoDraft(user?.avatarUrl ?? null);
  }, [user?.avatarUrl]);

  useEffect(() => {
    let active = true;
    authService
      .getMe()
      .then((fresh) => {
        if (!active) return;
        updateUser(fresh);
        setPhotoDraft(fresh.avatarUrl ?? null);
      })
      .catch(() => {
        // Keep current cached user profile
      });
    return () => {
      active = false;
    };
  }, [updateUser]);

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

  const handleSavePhoto = async () => {
    setSavingPhoto(true);
    try {
      const updated = await authService.updateMyPhoto(photoDraft);
      updateUser(updated);
      pushToast({
        variant: 'success',
        title: 'Profile Photo Updated',
        description: 'Your profile picture has been saved.',
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Photo Update Failed',
        description: (err as { message?: string })?.message || 'Unable to save profile photo.',
      });
    } finally {
      setSavingPhoto(false);
    }
  };

  const onChangePassword = async (values: PasswordFormValues) => {
    try {
      const res = await authService.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      if (res && res.accessToken && res.user) {
        setAccessToken(res.accessToken);
        updateUser(res.user);
      }
      reset();
      pushToast({
        variant: 'success',
        title: 'Password Updated',
        description: 'Your account password has been updated and your session refreshed.',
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
          <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 pb-4">
            <Avatar
              src={
                user.avatarUrl ||
                (user.role === 'admin' ? schoolSettings.logoUrl : undefined)
              }
              name={user.fullName}
              size="xl"
              fit={user.avatarUrl ? 'cover' : 'contain'}
            />
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold text-slate-900">
                {user.fullName}
              </h2>
              <p className="text-xs text-slate-500">
                {portal.label} · @{user.username}
              </p>
              {user.role === 'admin' && !user.avatarUrl && schoolSettings.logoUrl && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Showing school logo until you upload a personal profile photo.
                </p>
              )}
            </div>
          </div>

          <div className="mt-4 space-y-3 border-b border-slate-100 pb-5">
            <ImageUploadField
              label="Profile Photo"
              value={photoDraft}
              onChange={setPhotoDraft}
              shape="circle"
              helperText="Update your profile picture (JPG, PNG, or WebP)."
            />
            {photoDraft !== (user.avatarUrl ?? null) && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingPhoto}
                  onClick={() => void handleSavePhoto()}
                  className="rounded-lg bg-[#0a3b54] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#082f44] disabled:opacity-60"
                >
                  {savingPhoto ? 'Saving...' : 'Save Photo'}
                </button>
                <button
                  type="button"
                  onClick={() => setPhotoDraft(user.avatarUrl ?? null)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            )}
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
              <dd className="mt-1 flex items-center gap-2.5 font-medium text-slate-900">
                {user.role !== 'superadmin' && schoolSettings.logoUrl && (
                  <img
                    src={schoolSettings.logoUrl}
                    alt={schoolSettings.schoolName || user.schoolName || 'School logo'}
                    className="h-8 w-8 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-0.5"
                  />
                )}
                <div className="min-w-0">
                  <div className="truncate">
                    {user.role === 'superadmin'
                      ? 'Platform-Wide (All Schools)'
                      : schoolSettings.schoolName || user.schoolName || 'Assigned School'}
                  </div>
                  {user.role === 'admin' && (
                    <Link
                      to="/admin/settings"
                      className="text-[11px] font-medium text-[#3b82f6] hover:underline"
                    >
                      Manage School Logo & Settings
                    </Link>
                  )}
                </div>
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
