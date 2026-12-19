import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { RefreshCw } from 'lucide-react';
import { FormModal } from '../../components/common/FormModal';
import { DatePickerField, FormField, SelectField } from '../../components/forms/FormFields';
import { ImageUploadField } from '../../components/forms/ImageUploadField';
import { studentsService } from '../../services/studentsService';
import type { StudentDto } from '../../types/domain';

const admissionSchema = z
  .object({
    admissionNo: z.string().trim().min(2, 'Admission number is required'),
    firstName: z.string().trim().min(1, 'First name is required'),
    lastName: z.string().trim().min(1, 'Last name is required'),
    gender: z.enum(['Male', 'Female', 'Other'], {
      message: 'Select a valid gender',
    }),
    dateOfBirth: z.string().min(1, 'Date of birth is required'),
    className: z.string().trim().min(1, 'Class is required'),
    sectionName: z.string().trim().min(1, 'Section is required'),
    rollNo: z.string().trim().min(1, 'Roll number is required'),
    guardianName: z.string().trim().min(2, 'Guardian name is required'),
    guardianPhone: z.string().trim().min(7, 'Valid phone number is required'),
    issueStudentLogin: z.boolean(),
    studentUsername: z.string().optional(),
    studentEmail: z.string().optional(),
    studentPassword: z.string().optional(),
    issueParentLogin: z.boolean(),
    parentUsername: z.string().optional(),
    parentEmail: z.string().optional(),
    parentPassword: z.string().optional(),
    createInitialInvoice: z.boolean(),
    invoiceTitle: z.string().optional(),
    invoiceDueDate: z.string().optional(),
    invoiceGrossAmount: z.string().optional(),
    invoiceDiscountAmount: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.issueStudentLogin) {
      if (!data.studentUsername || data.studentUsername.trim().length < 3) {
        ctx.addIssue({
          code: 'custom',
          path: ['studentUsername'],
          message: 'Student username must be at least 3 characters',
        });
      }
      if (!data.studentEmail || !data.studentEmail.includes('@')) {
        ctx.addIssue({
          code: 'custom',
          path: ['studentEmail'],
          message: 'Valid student email is required',
        });
      }
      if (!data.studentPassword || data.studentPassword.length < 8) {
        ctx.addIssue({
          code: 'custom',
          path: ['studentPassword'],
          message: 'Student password must be at least 8 characters',
        });
      }
    }
    if (data.issueParentLogin) {
      if (!data.parentUsername || data.parentUsername.trim().length < 3) {
        ctx.addIssue({
          code: 'custom',
          path: ['parentUsername'],
          message: 'Parent username must be at least 3 characters',
        });
      }
      if (!data.parentEmail || !data.parentEmail.includes('@')) {
        ctx.addIssue({
          code: 'custom',
          path: ['parentEmail'],
          message: 'Valid parent email is required',
        });
      }
      if (!data.parentPassword || data.parentPassword.length < 8) {
        ctx.addIssue({
          code: 'custom',
          path: ['parentPassword'],
          message: 'Parent password must be at least 8 characters',
        });
      }
    }
    if (data.createInitialInvoice) {
      if (!data.invoiceTitle || data.invoiceTitle.trim().length < 2) {
        ctx.addIssue({
          code: 'custom',
          path: ['invoiceTitle'],
          message: 'Invoice title is required',
        });
      }
      if (!data.invoiceDueDate) {
        ctx.addIssue({
          code: 'custom',
          path: ['invoiceDueDate'],
          message: 'Due date is required',
        });
      }
      const gross = Number(data.invoiceGrossAmount);
      if (!Number.isFinite(gross) || gross <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['invoiceGrossAmount'],
          message: 'Enter a valid fee amount greater than 0',
        });
      }
      const discount = Number(data.invoiceDiscountAmount || 0);
      if (!Number.isFinite(discount) || discount < 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['invoiceDiscountAmount'],
          message: 'Discount cannot be negative',
        });
      }
    }
  });

type AdmissionFormValues = z.infer<typeof admissionSchema>;

function generateTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const bytes = new Uint32Array(10);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

function defaultDueDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  return d.toISOString().slice(0, 10);
}

interface StudentAdmissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (student: StudentDto) => void;
  onError: (message: string) => void;
}

export function StudentAdmissionModal({
  isOpen,
  onClose,
  onSuccess,
  onError,
}: StudentAdmissionModalProps) {
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<AdmissionFormValues>({
    resolver: zodResolver(admissionSchema),
    defaultValues: {
      gender: 'Male',
      issueStudentLogin: true,
      issueParentLogin: false,
      createInitialInvoice: false,
      invoiceTitle: 'Admission & Tuition Fee',
      invoiceDueDate: defaultDueDate(),
      invoiceDiscountAmount: '0',
    },
  });

  useEffect(() => {
    if (isOpen) {
      setPhotoUrl(null);
      reset({
        gender: 'Male',
        issueStudentLogin: true,
        issueParentLogin: false,
        createInitialInvoice: false,
        invoiceTitle: 'Admission & Tuition Fee',
        invoiceDueDate: defaultDueDate(),
        invoiceDiscountAmount: '0',
      });
    }
  }, [isOpen, reset]);

  const issueStudentLogin = watch('issueStudentLogin');
  const issueParentLogin = watch('issueParentLogin');
  const createInitialInvoice = watch('createInitialInvoice');

  const onSubmit = async (values: AdmissionFormValues) => {
    try {
      const created = await studentsService.createStudent({
        admissionNo: values.admissionNo,
        firstName: values.firstName,
        lastName: values.lastName,
        gender: values.gender,
        dateOfBirth: values.dateOfBirth,
        className: values.className,
        sectionName: values.sectionName,
        rollNo: values.rollNo,
        guardianName: values.guardianName,
        guardianPhone: values.guardianPhone,
        photoUrl,
        studentPortalLogin: values.issueStudentLogin
          ? {
              username: values.studentUsername!.trim(),
              email: values.studentEmail!.trim(),
              password: values.studentPassword!,
            }
          : undefined,
        parentPortalLogin: values.issueParentLogin
          ? {
              username: values.parentUsername!.trim(),
              email: values.parentEmail!.trim(),
              password: values.parentPassword!,
            }
          : undefined,
        initialInvoice: values.createInitialInvoice
          ? {
              title: values.invoiceTitle!.trim(),
              dueDate: values.invoiceDueDate!,
              grossAmount: Number(values.invoiceGrossAmount),
              discountAmount: Number(values.invoiceDiscountAmount || 0),
            }
          : undefined,
      });
      onClose();
      onSuccess(created);
    } catch (err) {
      onError((err as { message?: string })?.message || 'Could not save student admission.');
    }
  };

  return (
    <FormModal
      isOpen={isOpen}
      onClose={onClose}
      title="New Student Admission & Account Setup"
      subtitle="Admit student, issue Student/Parent portal credentials, and optionally generate admission fee invoice"
      maxWidthClass="max-w-3xl"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <ImageUploadField
          label="Student Profile Photo"
          value={photoUrl}
          onChange={setPhotoUrl}
          shape="circle"
          helperText="Optional passport-style photo shown in directory and published report cards."
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="adm-admissionNo"
            label="Admission Number"
            required
            placeholder="e.g. ADM-2082-001"
            registration={register('admissionNo')}
            error={errors.admissionNo}
          />
          <DatePickerField
            id="adm-dateOfBirth"
            label="Date of Birth"
            required
            registration={register('dateOfBirth')}
            error={errors.dateOfBirth}
          />
          <FormField
            id="adm-firstName"
            label="First Name"
            required
            registration={register('firstName')}
            error={errors.firstName}
          />
          <FormField
            id="adm-lastName"
            label="Last Name"
            required
            registration={register('lastName')}
            error={errors.lastName}
          />
          <SelectField
            id="adm-gender"
            label="Gender"
            required
            options={[
              { value: 'Male', label: 'Male' },
              { value: 'Female', label: 'Female' },
              { value: 'Other', label: 'Other' },
            ]}
            registration={register('gender')}
            error={errors.gender}
          />
          <FormField
            id="adm-rollNo"
            label="Roll Number"
            required
            registration={register('rollNo')}
            error={errors.rollNo}
          />
          <FormField
            id="adm-className"
            label="Class / Grade"
            required
            placeholder="e.g. Grade 10"
            registration={register('className')}
            error={errors.className}
          />
          <FormField
            id="adm-sectionName"
            label="Section"
            required
            placeholder="e.g. A"
            registration={register('sectionName')}
            error={errors.sectionName}
          />
          <FormField
            id="adm-guardianName"
            label="Primary Guardian Name"
            required
            registration={register('guardianName')}
            error={errors.guardianName}
          />
          <FormField
            id="adm-guardianPhone"
            label="Guardian Contact Phone"
            required
            registration={register('guardianPhone')}
            error={errors.guardianPhone}
          />
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                {...register('issueStudentLogin')}
                className="h-4 w-4 rounded border-slate-300 accent-[#3b82f6]"
              />
              <span>Create Student Portal Account (Username &amp; Password)</span>
            </label>
            {issueStudentLogin && (
              <button
                type="button"
                onClick={() =>
                  setValue('studentPassword', generateTempPassword(), { shouldValidate: true })
                }
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                <RefreshCw className="h-3 w-3" />
                Generate
              </button>
            )}
          </div>
          {issueStudentLogin && (
            <div className="grid gap-3 sm:grid-cols-3">
              <FormField
                id="adm-st-username"
                label="Student Username"
                required
                registration={register('studentUsername')}
                error={errors.studentUsername}
              />
              <FormField
                id="adm-st-email"
                label="Student Email"
                type="email"
                required
                registration={register('studentEmail')}
                error={errors.studentEmail}
              />
              <FormField
                id="adm-st-password"
                label="Student Password"
                type="text"
                required
                registration={register('studentPassword')}
                error={errors.studentPassword}
              />
            </div>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                {...register('issueParentLogin')}
                className="h-4 w-4 rounded border-slate-300 accent-[#3b82f6]"
              />
              <span>Create Parent / Guardian Portal Account</span>
            </label>
            {issueParentLogin && (
              <button
                type="button"
                onClick={() =>
                  setValue('parentPassword', generateTempPassword(), { shouldValidate: true })
                }
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                <RefreshCw className="h-3 w-3" />
                Generate
              </button>
            )}
          </div>
          {issueParentLogin && (
            <div className="grid gap-3 sm:grid-cols-3">
              <FormField
                id="adm-pa-username"
                label="Parent Username"
                required
                registration={register('parentUsername')}
                error={errors.parentUsername}
              />
              <FormField
                id="adm-pa-email"
                label="Parent Email"
                type="email"
                required
                registration={register('parentEmail')}
                error={errors.parentEmail}
              />
              <FormField
                id="adm-pa-password"
                label="Parent Password"
                type="text"
                required
                registration={register('parentPassword')}
                error={errors.parentPassword}
              />
            </div>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <input
              type="checkbox"
              {...register('createInitialInvoice')}
              className="h-4 w-4 rounded border-slate-300 accent-[#3b82f6]"
            />
            <span>Generate Initial Admission / Tuition Fee Invoice</span>
          </label>
          {createInitialInvoice && (
            <div className="grid gap-3 sm:grid-cols-4">
              <FormField
                id="adm-inv-title"
                label="Fee Title"
                required
                registration={register('invoiceTitle')}
                error={errors.invoiceTitle}
              />
              <DatePickerField
                id="adm-inv-due"
                label="Due Date"
                required
                registration={register('invoiceDueDate')}
                error={errors.invoiceDueDate}
              />
              <FormField
                id="adm-inv-gross"
                label="Fee Amount"
                type="number"
                step="0.01"
                required
                placeholder="e.g. 5000"
                registration={register('invoiceGrossAmount')}
                error={errors.invoiceGrossAmount}
              />
              <FormField
                id="adm-inv-disc"
                label="Discount"
                type="number"
                step="0.01"
                placeholder="0"
                registration={register('invoiceDiscountAmount')}
                error={errors.invoiceDiscountAmount}
              />
            </div>
          )}
        </div>

        <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] disabled:opacity-60"
          >
            {isSubmitting ? 'Admitting...' : 'Admit Student & Save Accounts'}
          </button>
        </div>
      </form>
    </FormModal>
  );
}
