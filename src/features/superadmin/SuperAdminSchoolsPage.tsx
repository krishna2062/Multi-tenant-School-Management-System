import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { KeyRound, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { SearchBar } from '../../components/tables/SearchBar';
import { FilterPanel } from '../../components/tables/FilterPanel';
import { FormModal } from '../../components/common/FormModal';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { ToastContainer } from '../../components/common/ToastContainer';
import { FormField, SelectField } from '../../components/forms/FormFields';
import { ImageUploadField } from '../../components/forms/ImageUploadField';
import { Avatar } from '../../components/common/Avatar';
import { useDebounce } from '../../hooks/useDebounce';
import { usePagination } from '../../hooks/usePagination';
import { useToastState } from '../../hooks/useToast';
import { superAdminService } from '../../services/superAdminService';
import type { SchoolTenantDto } from '../../types/domain';

const createSchoolSchema = z.object({
  schoolCode: z.string().trim().min(2, 'School code is required (e.g. SCH-001)'),
  schoolName: z.string().trim().min(3, 'School name is required'),
  portalTitle: z.string().trim().optional(),
  panNo: z.string().trim().optional(),
  billPrefix: z.string().trim().max(12).optional(),
  billFormat: z.enum(['standard', 'modern', 'compact']),
  resultFormat: z.enum(['standard', 'detailed', 'compact']),
  resultHeaderNote: z.string().trim().optional(),
  principalName: z.string().trim().optional(),
  address: z.string().trim().min(2, 'School address is required'),
  phone: z.string().trim().min(7, 'Valid school phone is required'),
  email: z.string().trim().email('Valid school email is required'),
  subscriptionPlan: z.string().trim().min(1, 'Select a subscription plan'),
  maxStudents: z.number({ message: 'Enter max student quota' }).int().min(10).max(50000),
  dateCalendarMode: z.enum(['AD', 'BS']),
  activeSessionName: z.string().trim().min(2, 'Active session label is required'),
  adminFullName: z.string().trim().min(2, 'School Admin full name is required'),
  adminUsername: z
    .string()
    .trim()
    .min(3, 'School Admin username must be at least 3 characters')
    .regex(/^[a-zA-Z0-9._-]+$/, 'Username may contain letters, numbers, dot, underscore, or hyphen'),
  adminEmail: z.string().trim().email('Valid School Admin email is required'),
  adminPhone: z.string().optional(),
  adminPassword: z.string().min(8, 'Initial password must be at least 8 characters'),
  mustChangePassword: z.boolean(),
});

const editSchoolSchema = z.object({
  schoolName: z.string().trim().min(3, 'School name is required'),
  portalTitle: z.string().trim().optional(),
  panNo: z.string().trim().optional(),
  billPrefix: z.string().trim().max(12).optional(),
  billFormat: z.enum(['standard', 'modern', 'compact']),
  resultFormat: z.enum(['standard', 'detailed', 'compact']),
  resultHeaderNote: z.string().trim().optional(),
  principalName: z.string().trim().optional(),
  address: z.string().trim().min(2, 'School address is required'),
  phone: z.string().trim().min(7, 'Valid school phone is required'),
  email: z.string().trim().email('Valid school email is required'),
  subscriptionPlan: z.string().trim().min(1, 'Select a subscription plan'),
  maxStudents: z.number({ message: 'Enter max student quota' }).int().min(10).max(50000),
  dateCalendarMode: z.enum(['AD', 'BS']),
  activeSessionName: z.string().trim().min(2, 'Active session label is required'),
});

type CreateSchoolValues = z.infer<typeof createSchoolSchema>;
type EditSchoolValues = z.infer<typeof editSchoolSchema>;

function generateStrongPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const bytes = new Uint32Array(12);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export function SuperAdminSchoolsPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const { page, pageSize, setPage, setPageSize, resetPage } = usePagination(10);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [statusFilter, setStatusFilter] = useState('');
  const [rows, setRows] = useState<SchoolTenantDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<SchoolTenantDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SchoolTenantDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [statusTarget, setStatusTarget] = useState<SchoolTenantDto | null>(null);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [createLogoUrl, setCreateLogoUrl] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [editLogoUrl, setEditLogoUrl] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CreateSchoolValues>({
    resolver: zodResolver(createSchoolSchema),
    defaultValues: {
      portalTitle: '',
      panNo: '',
      billPrefix: 'BILL',
      billFormat: 'standard',
      resultFormat: 'standard',
      resultHeaderNote: '',
      principalName: '',
      subscriptionPlan: 'Standard',
      maxStudents: 1000,
      dateCalendarMode: 'BS',
      activeSessionName: '2082/2083',
      mustChangePassword: true,
    },
  });

  const editForm = useForm<EditSchoolValues>({
    resolver: zodResolver(editSchoolSchema),
  });

  const loadSchools = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await superAdminService.listSchools({
        page,
        pageSize,
        search: debouncedSearch || undefined,
        status: statusFilter || undefined,
      });
      setRows(res.items);
      setTotalCount(res.totalCount);
    } catch (err) {
      setRows([]);
      setTotalCount(0);
      setApiError((err as { message?: string })?.message || 'Failed to load schools.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page, pageSize, statusFilter]);

  useEffect(() => {
    void loadSchools();
  }, [loadSchools]);

  const onCreateSchool = async (values: CreateSchoolValues) => {
    if (!createLogoUrl) {
      setLogoError('School Logo is required before registering a school.');
      return;
    }
    setLogoError(null);
    try {
      const created = await superAdminService.createSchoolWithAdmin({
        ...values,
        portalTitle: values.portalTitle?.trim() || values.schoolName,
        logoUrl: createLogoUrl,
      });
      setModalOpen(false);
      setCreateLogoUrl(null);
      reset();
      pushToast({
        variant: 'success',
        title: 'School & School Admin Created',
        description: `${created.schoolName} registered with School Admin username "${created.primaryAdminUsername}".`,
      });
      void loadSchools();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'School Registration Failed',
        description:
          (err as { message?: string })?.message ||
          'Could not register school and School Admin credentials.',
      });
    }
  };

  const openEditSchool = (school: SchoolTenantDto) => {
    setEditTarget(school);
    setEditLogoUrl(school.logoUrl ?? null);
    editForm.reset({
      schoolName: school.schoolName,
      portalTitle: school.portalTitle || school.schoolName,
      panNo: school.panNo ?? '',
      billPrefix: school.billPrefix ?? 'BILL',
      billFormat: school.billFormat ?? 'standard',
      resultFormat: school.resultFormat ?? 'standard',
      resultHeaderNote: school.resultHeaderNote ?? '',
      principalName: school.principalName ?? '',
      address: school.address,
      phone: school.phone,
      email: school.email,
      subscriptionPlan: school.subscriptionPlan,
      maxStudents: school.maxStudents,
      dateCalendarMode: school.dateCalendarMode,
      activeSessionName: school.activeSessionName,
    });
  };

  const onUpdateSchool = async (values: EditSchoolValues) => {
    if (!editTarget) return;
    try {
      const updated = await superAdminService.updateSchool(editTarget.id, {
        ...values,
        portalTitle: values.portalTitle?.trim() || values.schoolName,
        logoUrl: editLogoUrl,
      });
      setEditTarget(null);
      pushToast({
        variant: 'success',
        title: 'School Updated',
        description: `${updated.schoolName} details saved.`,
      });
      void loadSchools();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Update Failed',
        description: (err as { message?: string })?.message || 'Unable to update school.',
      });
    }
  };

  const onDeleteSchool = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await superAdminService.deleteSchool(deleteTarget.id);
      pushToast({
        variant: 'success',
        title: 'School Deleted',
        description: `${deleteTarget.schoolName} and its tenant data were removed.`,
      });
      setDeleteTarget(null);
      void loadSchools();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Delete Failed',
        description: (err as { message?: string })?.message || 'Unable to delete school.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const onToggleSchoolStatus = async () => {
    if (!statusTarget) return;
    setStatusUpdating(true);
    const nextStatus = statusTarget.status === 'Suspended' ? 'Active' : 'Suspended';
    try {
      await superAdminService.updateSchoolStatus(statusTarget.id, nextStatus);
      pushToast({
        variant: 'success',
        title: `School ${nextStatus}`,
        description: `${statusTarget.schoolName} is now ${nextStatus}.`,
      });
      setStatusTarget(null);
      void loadSchools();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Status Update Failed',
        description: (err as { message?: string })?.message || 'Unable to update school status.',
      });
    } finally {
      setStatusUpdating(false);
    }
  };

  const columns: DataColumn<SchoolTenantDto>[] = [
    {
      key: 'code',
      header: 'School Code',
      render: (s) => <span className="font-mono text-xs font-medium">{s.schoolCode}</span>,
    },
    {
      key: 'name',
      header: 'School Name',
      render: (s) => (
        <div className="flex items-center gap-2.5">
          <Avatar src={s.logoUrl} name={s.schoolName} size="sm" shape="rounded" />
          <div>
            <p className="font-medium text-slate-900">{s.schoolName}</p>
            <p className="text-[11px] text-slate-500">
              {s.address}
              {s.panNo ? ` · PAN: ${s.panNo}` : ''}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'admin',
      header: 'School Admin Login',
      render: (s) => (
        <div>
          <p className="font-mono text-xs font-medium text-[#0a3b54]">{s.primaryAdminUsername}</p>
          <p className="text-[11px] text-slate-500">{s.primaryAdminName}</p>
        </div>
      ),
    },
    {
      key: 'plan',
      header: 'Plan / Quota',
      render: (s) => (
        <span className="text-xs text-slate-700 tabular-nums">
          {s.subscriptionPlan} ({s.studentCount}/{s.maxStudents})
        </span>
      ),
    },
    {
      key: 'counts',
      header: 'Users',
      render: (s) => (
        <span className="text-xs text-slate-600 tabular-nums">
          {s.teacherCount}T · {s.parentCount}P
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (s) => (
        <span
          className={`text-xs font-semibold ${
            s.status === 'Active'
              ? 'text-emerald-700'
              : s.status === 'Trial'
                ? 'text-blue-700'
                : 'text-red-700'
          }`}
        >
          {s.status}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (s) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEditSchool(s)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setStatusTarget(s)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {s.status === 'Suspended' ? 'Activate' : 'Suspend'}
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(s)}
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
      title="Schools & School Admin Onboarding"
      subtitle="Register schools and issue the initial School Admin username & password for each school"
      actions={
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2563eb] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Register School &amp; Admin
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
          placeholder="Search school code, name, or admin username..."
        />
        <FilterPanel
          filters={[
            {
              id: 'school-status',
              label: 'Status',
              value: statusFilter,
              onChange: (val) => {
                setStatusFilter(val);
                resetPage();
              },
              options: [
                { value: 'Active', label: 'Active' },
                { value: 'Trial', label: 'Trial' },
                { value: 'Suspended', label: 'Suspended' },
              ],
            },
          ]}
          onReset={() => {
            setStatusFilter('');
            setSearch('');
            resetPage();
          }}
        />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadSchools()}
        emptyTitle="No registered schools found"
        emptyDescription="Register a school and issue its School Admin username & password once the ASP.NET Core 8 backend is connected."
        emptyAction={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0f4b6b]"
          >
            Register First School
          </button>
        }
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />

      <FormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Register School & Issue School Admin Login"
        subtitle="Creates the school tenant and provisions the School Admin username & password"
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSubmit(onCreateSchool)} className="space-y-6">
          <div>
            <h3 className="mb-3 text-xs font-semibold tracking-wide text-slate-500 uppercase">
              1. School Tenant Profile &amp; Branding
            </h3>
            <div className="mb-4 space-y-1.5">
              <ImageUploadField
                label="School Logo (Required)"
                value={createLogoUrl}
                onChange={(val) => {
                  setCreateLogoUrl(val);
                  if (val) setLogoError(null);
                }}
                required
                shape="square"
                helperText="Used in the school's dashboard, login screen, bills, and published report cards."
              />
              {logoError && <p className="text-xs font-medium text-rose-600">{logoError}</p>}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                id="sch-code"
                label="School Code"
                required
                placeholder="e.g. SCH-BORDWAR-01"
                registration={register('schoolCode')}
                error={errors.schoolCode}
              />
              <FormField
                id="sch-name"
                label="School Name"
                required
                placeholder="e.g. Shree Bordwar Secondary School"
                registration={register('schoolName')}
                error={errors.schoolName}
              />
              <FormField
                id="sch-portalTitle"
                label="Dashboard Display Name (optional)"
                placeholder="Defaults to School Name"
                registration={register('portalTitle')}
                error={errors.portalTitle}
              />
              <FormField
                id="sch-address"
                label="Address"
                required
                registration={register('address')}
                error={errors.address}
              />
              <FormField
                id="sch-phone"
                label="Official Phone"
                required
                registration={register('phone')}
                error={errors.phone}
              />
              <FormField
                id="sch-email"
                label="Official Email"
                type="email"
                required
                registration={register('email')}
                error={errors.email}
              />
              <FormField
                id="sch-pan"
                label="PAN No / Reg. No"
                placeholder="e.g. 609876543"
                registration={register('panNo')}
                error={errors.panNo}
              />
              <FormField
                id="sch-billPrefix"
                label="Bill Number Prefix"
                placeholder="e.g. BILL or SBS"
                registration={register('billPrefix')}
                error={errors.billPrefix}
              />
              <SelectField
                id="sch-billFormat"
                label="Bill / Receipt Format"
                required
                options={[
                  { value: 'standard', label: 'Standard Formal Bill' },
                  { value: 'modern', label: 'Modern Header Bill' },
                  { value: 'compact', label: 'Compact Slip' },
                ]}
                registration={register('billFormat')}
                error={errors.billFormat}
              />
              <SelectField
                id="sch-resultFormat"
                label="Result Card Format"
                required
                options={[
                  { value: 'standard', label: 'Standard Grade Sheet' },
                  { value: 'detailed', label: 'Detailed Grade Sheet' },
                  { value: 'compact', label: 'Compact Card' },
                ]}
                registration={register('resultFormat')}
                error={errors.resultFormat}
              />
              <FormField
                id="sch-principal"
                label="Principal Name"
                placeholder="Shown on report cards"
                registration={register('principalName')}
                error={errors.principalName}
              />
              <FormField
                id="sch-resultNote"
                label="Result Header Note"
                placeholder="e.g. Affiliated to NEB"
                registration={register('resultHeaderNote')}
                error={errors.resultHeaderNote}
              />
              <SelectField
                id="sch-plan"
                label="Subscription Plan"
                required
                options={[
                  { value: 'Basic', label: 'Basic (Up to 500 Students)' },
                  { value: 'Standard', label: 'Standard (Up to 1,500 Students)' },
                  { value: 'Enterprise', label: 'Enterprise (Unlimited / Custom)' },
                ]}
                registration={register('subscriptionPlan')}
                error={errors.subscriptionPlan}
              />
              <FormField
                id="sch-maxStudents"
                label="Max Student Quota"
                type="number"
                required
                registration={register('maxStudents', { valueAsNumber: true })}
                error={errors.maxStudents}
              />
              <SelectField
                id="sch-cal"
                label="Calendar Mode"
                required
                options={[
                  { value: 'BS', label: 'Bikram Sambat (BS)' },
                  { value: 'AD', label: 'Gregorian (AD)' },
                ]}
                registration={register('dateCalendarMode')}
                error={errors.dateCalendarMode}
              />
              <FormField
                id="sch-session"
                label="Active Academic Session"
                required
                registration={register('activeSessionName')}
                error={errors.activeSessionName}
              />
            </div>
          </div>

          <div className="border-t border-slate-200 pt-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#0a3b54]" />
                <h3 className="text-xs font-semibold tracking-wide text-slate-700 uppercase">
                  2. School Admin Credentials (Issued by Super Admin)
                </h3>
              </div>
              <button
                type="button"
                onClick={() =>
                  setValue('adminPassword', generateStrongPassword(), { shouldValidate: true })
                }
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3 w-3" />
                Generate Strong Password
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                id="adm-fullName"
                label="School Admin Full Name"
                required
                registration={register('adminFullName')}
                error={errors.adminFullName}
              />
              <FormField
                id="adm-username"
                label="School Admin Username"
                required
                placeholder="e.g. bordwar.admin"
                registration={register('adminUsername')}
                error={errors.adminUsername}
              />
              <FormField
                id="adm-email"
                label="School Admin Email"
                type="email"
                required
                registration={register('adminEmail')}
                error={errors.adminEmail}
              />
              <FormField
                id="adm-phone"
                label="School Admin Phone"
                registration={register('adminPhone')}
                error={errors.adminPhone}
              />
            </div>
            <div className="mt-4 space-y-3">
              <FormField
                id="adm-password"
                label="Initial School Admin Password"
                type="text"
                required
                hint="Minimum 8 characters. Share securely with the School Administrator; hashed on server."
                registration={register('adminPassword')}
                error={errors.adminPassword}
              />
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  {...register('mustChangePassword')}
                  className="h-4 w-4 rounded border-slate-300 accent-[#3b82f6]"
                />
                <span>Require School Admin to change password on first login</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] disabled:opacity-60"
            >
              {isSubmitting ? 'Creating School & Admin...' : 'Create School & Issue Login'}
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal
        isOpen={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit School · ${editTarget?.schoolCode ?? ''}`}
        subtitle="Update school profile, subscription tier, student quota, or active session"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={editForm.handleSubmit(onUpdateSchool)} className="space-y-4">
          <ImageUploadField
            label="School Logo"
            value={editLogoUrl}
            onChange={setEditLogoUrl}
            shape="square"
            helperText="Displayed across dashboards, bills, and report cards."
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="edit-sch-name"
              label="School Name"
              required
              registration={editForm.register('schoolName')}
              error={editForm.formState.errors.schoolName}
            />
            <FormField
              id="edit-sch-portal"
              label="Dashboard Display Name"
              placeholder="Defaults to School Name"
              registration={editForm.register('portalTitle')}
              error={editForm.formState.errors.portalTitle}
            />
            <FormField
              id="edit-sch-address"
              label="Address"
              required
              registration={editForm.register('address')}
              error={editForm.formState.errors.address}
            />
            <FormField
              id="edit-sch-phone"
              label="Phone"
              required
              registration={editForm.register('phone')}
              error={editForm.formState.errors.phone}
            />
            <FormField
              id="edit-sch-email"
              label="Email"
              type="email"
              required
              registration={editForm.register('email')}
              error={editForm.formState.errors.email}
            />
            <FormField
              id="edit-sch-pan"
              label="PAN No / Reg. No"
              registration={editForm.register('panNo')}
              error={editForm.formState.errors.panNo}
            />
            <FormField
              id="edit-sch-billPrefix"
              label="Bill Number Prefix"
              registration={editForm.register('billPrefix')}
              error={editForm.formState.errors.billPrefix}
            />
            <SelectField
              id="edit-sch-billFormat"
              label="Bill / Receipt Format"
              required
              options={[
                { value: 'standard', label: 'Standard Formal Bill' },
                { value: 'modern', label: 'Modern Header Bill' },
                { value: 'compact', label: 'Compact Slip' },
              ]}
              registration={editForm.register('billFormat')}
              error={editForm.formState.errors.billFormat}
            />
            <SelectField
              id="edit-sch-resultFormat"
              label="Result Card Format"
              required
              options={[
                { value: 'standard', label: 'Standard Grade Sheet' },
                { value: 'detailed', label: 'Detailed Grade Sheet' },
                { value: 'compact', label: 'Compact Card' },
              ]}
              registration={editForm.register('resultFormat')}
              error={editForm.formState.errors.resultFormat}
            />
            <FormField
              id="edit-sch-principal"
              label="Principal Name"
              registration={editForm.register('principalName')}
              error={editForm.formState.errors.principalName}
            />
            <FormField
              id="edit-sch-resultNote"
              label="Result Header Note"
              registration={editForm.register('resultHeaderNote')}
              error={editForm.formState.errors.resultHeaderNote}
            />
            <SelectField
              id="edit-sch-plan"
              label="Subscription Plan"
              required
              options={[
                { value: 'Basic', label: 'Basic' },
                { value: 'Standard', label: 'Standard' },
                { value: 'Enterprise', label: 'Enterprise' },
              ]}
              registration={editForm.register('subscriptionPlan')}
              error={editForm.formState.errors.subscriptionPlan}
            />
            <FormField
              id="edit-sch-maxStudents"
              label="Max Student Quota"
              type="number"
              required
              registration={editForm.register('maxStudents', { valueAsNumber: true })}
              error={editForm.formState.errors.maxStudents}
            />
            <SelectField
              id="edit-sch-cal"
              label="Calendar Mode"
              required
              options={[
                { value: 'BS', label: 'Bikram Sambat (BS)' },
                { value: 'AD', label: 'Gregorian (AD)' },
              ]}
              registration={editForm.register('dateCalendarMode')}
              error={editForm.formState.errors.dateCalendarMode}
            />
            <FormField
              id="edit-sch-session"
              label="Active Academic Session"
              required
              registration={editForm.register('activeSessionName')}
              error={editForm.formState.errors.activeSessionName}
            />
          </div>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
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
              {editForm.formState.isSubmitting ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete School Tenant"
        description={`Permanently delete ${deleteTarget?.schoolName} (${deleteTarget?.schoolCode}) and all associated users, students, and records? This action cannot be undone.`}
        confirmLabel="Delete School"
        variant="danger"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDeleteSchool()}
      />

      <ConfirmationDialog
        isOpen={Boolean(statusTarget)}
        title={
          statusTarget?.status === 'Suspended' ? 'Activate School Tenant' : 'Suspend School Tenant'
        }
        description={
          statusTarget?.status === 'Suspended'
            ? `Re-enable portal access for ${statusTarget?.schoolName} and its users?`
            : `Suspending ${statusTarget?.schoolName} immediately blocks logins for its School Admin, teachers, students, and parents.`
        }
        confirmLabel={statusTarget?.status === 'Suspended' ? 'Activate School' : 'Suspend School'}
        variant={statusTarget?.status === 'Suspended' ? 'primary' : 'danger'}
        isLoading={statusUpdating}
        onCancel={() => setStatusTarget(null)}
        onConfirm={() => void onToggleSchoolStatus()}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
