import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { FormField, SelectField, TextareaField } from '../../components/forms/FormFields';
import { ImageUploadField } from '../../components/forms/ImageUploadField';
import { ToastContainer } from '../../components/common/ToastContainer';
import { useToastState } from '../../hooks/useToast';
import { schoolService } from '../../services/schoolService';
import { useAuth } from '../auth/AuthContext';

const settingsSchema = z.object({
  schoolName: z.string().trim().min(2, 'School name is required'),
  portalTitle: z.string().trim().min(2, 'Portal title is required'),
  tagline: z.string().trim().optional(),
  panNo: z.string().trim().optional(),
  billPrefix: z.string().trim().max(12).optional(),
  billFormat: z.enum(['standard', 'modern', 'compact']),
  resultFormat: z.enum(['standard', 'detailed', 'compact']),
  resultHeaderNote: z.string().trim().optional(),
  principalName: z.string().trim().optional(),
  address: z.string().trim().min(2, 'Address is required'),
  phone: z.string().trim().min(1, 'Phone is required'),
  email: z.string().trim().min(1, 'Email is required'),
  currencyCode: z.string().trim().min(2, 'Currency code is required'),
  dateCalendarMode: z.enum(['AD', 'BS']),
  activeSessionName: z.string().trim().min(2, 'Active session label is required'),
  finalGrade: z.string().trim().optional(),
});

type SettingsValues = z.infer<typeof settingsSchema>;

export function SchoolSettingsPage() {
  const { schoolSettings, updateLocalSchoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const [logoUrl, setLogoUrl] = useState<string | null>(schoolSettings.logoUrl ?? null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<SettingsValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      schoolName: schoolSettings.schoolName,
      portalTitle: schoolSettings.portalTitle,
      tagline: schoolSettings.tagline,
      panNo: schoolSettings.panNo ?? '',
      billPrefix: schoolSettings.billPrefix ?? 'BILL',
      billFormat: schoolSettings.billFormat ?? 'standard',
      resultFormat: schoolSettings.resultFormat ?? 'standard',
      resultHeaderNote: schoolSettings.resultHeaderNote ?? '',
      principalName: schoolSettings.principalName ?? '',
      address: schoolSettings.address,
      phone: schoolSettings.phone,
      email: schoolSettings.email,
      currencyCode: schoolSettings.currencyCode,
      dateCalendarMode: schoolSettings.dateCalendarMode,
      activeSessionName: schoolSettings.activeSessionName,
      finalGrade: schoolSettings.finalGrade ? String(schoolSettings.finalGrade) : '',
    },
  });

  const lastSyncedRef = useRef<string>('');

  useEffect(() => {
    const sig = JSON.stringify({
      id: schoolSettings.id,
      schoolName: schoolSettings.schoolName,
      portalTitle: schoolSettings.portalTitle,
      tagline: schoolSettings.tagline,
      panNo: schoolSettings.panNo ?? '',
      billPrefix: schoolSettings.billPrefix ?? 'BILL',
      billFormat: schoolSettings.billFormat ?? 'standard',
      resultFormat: schoolSettings.resultFormat ?? 'standard',
      resultHeaderNote: schoolSettings.resultHeaderNote ?? '',
      principalName: schoolSettings.principalName ?? '',
      address: schoolSettings.address,
      phone: schoolSettings.phone,
      email: schoolSettings.email,
      currencyCode: schoolSettings.currencyCode,
      dateCalendarMode: schoolSettings.dateCalendarMode,
      activeSessionName: schoolSettings.activeSessionName,
      logoUrl: schoolSettings.logoUrl ?? null,
      finalGrade: schoolSettings.finalGrade ?? null,
    });
    if (sig === lastSyncedRef.current) return;
    lastSyncedRef.current = sig;
    setLogoUrl(schoolSettings.logoUrl ?? null);
    reset({
      schoolName: schoolSettings.schoolName,
      portalTitle: schoolSettings.portalTitle,
      tagline: schoolSettings.tagline,
      panNo: schoolSettings.panNo ?? '',
      billPrefix: schoolSettings.billPrefix ?? 'BILL',
      billFormat: schoolSettings.billFormat ?? 'standard',
      resultFormat: schoolSettings.resultFormat ?? 'standard',
      resultHeaderNote: schoolSettings.resultHeaderNote ?? '',
      principalName: schoolSettings.principalName ?? '',
      address: schoolSettings.address,
      phone: schoolSettings.phone,
      email: schoolSettings.email,
      currencyCode: schoolSettings.currencyCode,
      dateCalendarMode: schoolSettings.dateCalendarMode,
      activeSessionName: schoolSettings.activeSessionName,
      finalGrade: schoolSettings.finalGrade ? String(schoolSettings.finalGrade) : '',
    });
  }, [schoolSettings, reset]);

  const onSave = async (values: SettingsValues) => {
    try {
      const parsedFinalGrade =
        values.finalGrade && values.finalGrade.trim() !== '' ? Number(values.finalGrade.trim()) : null;
      const updated = await schoolService.updateSchoolSettings({
        ...values,
        finalGrade: parsedFinalGrade,
        logoUrl,
      });
      setLogoUrl(updated.logoUrl ?? null);
      reset({
        schoolName: updated.schoolName,
        portalTitle: updated.portalTitle,
        tagline: updated.tagline,
        panNo: updated.panNo ?? '',
        billPrefix: updated.billPrefix ?? 'BILL',
        billFormat: updated.billFormat ?? 'standard',
        resultFormat: updated.resultFormat ?? 'standard',
        resultHeaderNote: updated.resultHeaderNote ?? '',
        principalName: updated.principalName ?? '',
        address: updated.address,
        phone: updated.phone,
        email: updated.email,
        currencyCode: updated.currencyCode,
        dateCalendarMode: updated.dateCalendarMode,
        activeSessionName: updated.activeSessionName,
        finalGrade: updated.finalGrade ? String(updated.finalGrade) : '',
      });
      updateLocalSchoolSettings(updated);
      pushToast({
        variant: 'success',
        title: 'School Settings Saved',
        description: 'Logo, identity, billing, and result print formats saved.',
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
      title="School Settings & Print Formats"
      subtitle="Manage school logo, identity, PAN number, bill receipt format, and result card layout"
    >
      <form
        onSubmit={handleSubmit(onSave)}
        className="space-y-6 rounded-xl border border-slate-200 bg-white p-6"
      >
        <div className="border-b border-slate-100 pb-4">
          <h2 className="text-sm font-semibold text-slate-900">
            School Branding & Identity
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Your school logo and official name appear automatically on dashboards, bills, and published report cards.
          </p>
        </div>

        <ImageUploadField
          label="School Logo"
          value={logoUrl}
          onChange={setLogoUrl}
          shape="square"
          fit="contain"
          helperText="Displayed in the sidebar, header/profile, login screen, printable bills, and report cards."
        />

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
            label="Dashboard / Portal Label"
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
            label="Active Academic Session"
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
            id="principalName"
            label="Principal Name (for Result Cards)"
            placeholder="e.g. Dr. Ramesh Sharma"
            registration={register('principalName')}
            error={errors.principalName}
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
          <FormField
            id="finalGrade"
            label="Final Graduation Grade (Optional)"
            placeholder="e.g. 10 or 12 (leave blank for highest class)"
            registration={register('finalGrade')}
            error={errors.finalGrade}
          />
        </div>

        <div className="border-t border-slate-100 pt-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Billing, PAN & Report Card Print Formats
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Choose the layout used when printing fee bills, payment receipts, and published student results.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <FormField
              id="panNo"
              label="PAN / Registration No"
              placeholder="e.g. 609876543"
              registration={register('panNo')}
              error={errors.panNo}
            />
            <FormField
              id="billPrefix"
              label="Bill / Invoice Number Prefix"
              placeholder="e.g. BILL or INV"
              registration={register('billPrefix')}
              error={errors.billPrefix}
            />
            <SelectField
              id="billFormat"
              label="Fee Bill / Receipt Format"
              required
              options={[
                { value: 'standard', label: 'Standard Formal Bill' },
                { value: 'modern', label: 'Modern Header Bill' },
                { value: 'compact', label: 'Compact Thermal/Half-Page Slip' },
              ]}
              registration={register('billFormat')}
              error={errors.billFormat}
            />
            <SelectField
              id="resultFormat"
              label="Result / Report Card Format"
              required
              options={[
                { value: 'standard', label: 'Standard Grade Sheet' },
                { value: 'detailed', label: 'Detailed (with Status, Remarks & Scale)' },
                { value: 'compact', label: 'Compact Summary Card' },
              ]}
              registration={register('resultFormat')}
              error={errors.resultFormat}
            />
          </div>
          <div className="mt-4">
            <TextareaField
              id="resultHeaderNote"
              label="Result Card Header Note / Motto"
              placeholder="e.g. Affiliated to National Examinations Board (NEB)"
              registration={register('resultHeaderNote')}
              error={errors.resultHeaderNote}
            />
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-lg bg-[#3b82f6] px-5 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] disabled:opacity-60"
          >
            {isSubmitting ? 'Saving...' : 'Save School Settings'}
          </button>
        </div>
      </form>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
