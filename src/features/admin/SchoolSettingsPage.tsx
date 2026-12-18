import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { FormField, SelectField } from '../../components/forms/FormFields';
import { ToastContainer } from '../../components/common/ToastContainer';
import { useToastState } from '../../hooks/useToast';
import { schoolService } from '../../services/schoolService';
import { useAuth } from '../auth/AuthContext';

const settingsSchema = z.object({
  schoolName: z.string().trim().min(2, 'School name is required'),
  portalTitle: z.string().trim().min(2, 'Portal title is required'),
  tagline: z.string().trim().optional(),
  address: z.string().trim().min(2, 'Address is required'),
  phone: z.string().trim().min(1, 'Phone is required'),
  email: z.string().trim().min(1, 'Email is required'),
  currencyCode: z.string().trim().min(2, 'Currency code is required'),
  dateCalendarMode: z.enum(['AD', 'BS']),
  activeSessionName: z.string().trim().min(2, 'Active session label is required'),
});

type SettingsValues = z.infer<typeof settingsSchema>;

export function SchoolSettingsPage() {
  const { schoolSettings, updateLocalSchoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SettingsValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      schoolName: schoolSettings.schoolName,
      portalTitle: schoolSettings.portalTitle,
      tagline: schoolSettings.tagline,
      address: schoolSettings.address,
      phone: schoolSettings.phone,
      email: schoolSettings.email,
      currencyCode: schoolSettings.currencyCode,
      dateCalendarMode: schoolSettings.dateCalendarMode,
      activeSessionName: schoolSettings.activeSessionName,
    },
  });

  const onSave = async (values: SettingsValues) => {
    try {
      const updated = await schoolService.updateSchoolSettings(values);
      updateLocalSchoolSettings(updated);
      pushToast({
        variant: 'success',
        title: 'School Settings Saved',
        description: 'Configuration persisted to PostgreSQL.',
      });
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
      expectedRole="admin"
      title="School Settings"
      subtitle="Configure verified school identity, calendar mode, currency, and portal branding"
    >
      <form
        onSubmit={handleSubmit(onSave)}
        className="rounded-xl border border-slate-200 bg-white p-6"
      >
        <div className="mb-5 border-b border-slate-100 pb-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Institutional Identity & Regional Defaults
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            School name remains configurable here without merging conflicting reference identities.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="schoolName"
            label="Official School Name"
            required
            registration={register('schoolName')}
            error={errors.schoolName}
          />
          <FormField
            id="portalTitle"
            label="Portal Title"
            required
            registration={register('portalTitle')}
            error={errors.portalTitle}
          />
          <FormField
            id="address"
            label="Campus Address"
            required
            registration={register('address')}
            error={errors.address}
          />
          <FormField
            id="activeSessionName"
            label="Active Academic Session Label"
            required
            registration={register('activeSessionName')}
            error={errors.activeSessionName}
          />
          <FormField
            id="phone"
            label="Official Phone"
            required
            registration={register('phone')}
            error={errors.phone}
          />
          <FormField
            id="email"
            label="Official Email"
            required
            registration={register('email')}
            error={errors.email}
          />
          <FormField
            id="currencyCode"
            label="Currency Code"
            required
            registration={register('currencyCode')}
            error={errors.currencyCode}
          />
          <SelectField
            id="dateCalendarMode"
            label="Calendar Mode"
            required
            options={[
              { value: 'AD', label: 'Gregorian (AD)' },
              { value: 'BS', label: 'Bikram Sambat (BS)' },
            ]}
            registration={register('dateCalendarMode')}
            error={errors.dateCalendarMode}
          />
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-lg bg-[#3b82f6] px-5 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
          >
            {isSubmitting ? 'Saving...' : 'Save School Settings'}
          </button>
        </div>
      </form>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
