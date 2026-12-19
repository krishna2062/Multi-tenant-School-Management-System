import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Banknote,
  Briefcase,
  Building2,
  CalendarOff,
  CheckCircle2,
  ClipboardCheck,
  FolderOpen,
  Pencil,
  Plus,
  Trash2,
  XCircle,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { StatCard } from '../../components/dashboard/StatCard';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { SearchBar } from '../../components/tables/SearchBar';
import { FormModal } from '../../components/common/FormModal';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { EmptyState } from '../../components/common/StateViews';
import { ToastContainer } from '../../components/common/ToastContainer';
import { Avatar } from '../../components/common/Avatar';
import {
  DatePickerField,
  FormField,
  SelectField,
  TextareaField,
} from '../../components/forms/FormFields';
import { ImageUploadField } from '../../components/forms/ImageUploadField';
import { useDebounce } from '../../hooks/useDebounce';
import { useToastState } from '../../hooks/useToast';
import { formatCount, formatDateShort } from '../../lib/formatters';
import { hrService } from '../../services/hrService';
import { noticesService } from '../../services/noticesService';
import { schoolService } from '../../services/schoolService';
import type {
  DashboardMetricsDto,
  DepartmentDto,
  EmployeeDto,
  LeaveRequestDto,
  NoticeDto,
} from '../../types/domain';

function normalizeEmploymentType(val: string): 'Full-Time' | 'Part-Time' | 'Contract' {
  if (val === 'PartTime' || val === 'Part-Time') return 'Part-Time';
  if (val === 'Contract') return 'Contract';
  return 'Full-Time';
}

const employeeSchema = z
  .object({
    employeeCode: z.string().trim().min(2, 'Employee code is required'),
    fullName: z.string().trim().min(2, 'Full name is required'),
    departmentName: z.string().trim().min(2, 'Department is required'),
    designation: z.string().trim().min(2, 'Designation is required'),
    phone: z.string().trim().min(7, 'Phone is required'),
    email: z.string().trim().email('Valid email is required'),
    joiningDate: z.string().min(1, 'Joining date is required'),
    employmentType: z.enum(['Full-Time', 'Part-Time', 'Contract']),
    portalRoleChoice: z.enum(['none', 'teacher', 'hr', 'accountant']),
    username: z.string().optional(),
    password: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.portalRoleChoice !== 'none') {
      if (!data.username || data.username.trim().length < 3) {
        ctx.addIssue({
          code: 'custom',
          path: ['username'],
          message: 'Username must be at least 3 characters',
        });
      }
      if (!data.password || data.password.length < 8) {
        ctx.addIssue({
          code: 'custom',
          path: ['password'],
          message: 'Password must be at least 8 characters',
        });
      }
    }
  });

const editEmployeeSchema = z.object({
  employeeCode: z.string().trim().min(2, 'Employee code is required'),
  fullName: z.string().trim().min(2, 'Full name is required'),
  departmentName: z.string().trim().min(2, 'Department is required'),
  designation: z.string().trim().min(2, 'Designation is required'),
  phone: z.string().trim().min(7, 'Phone is required'),
  email: z.string().trim().email('Valid email is required'),
  joiningDate: z.string().min(1, 'Joining date is required'),
  employmentType: z.enum(['Full-Time', 'Part-Time', 'Contract']),
  status: z.enum(['Active', 'OnLeave', 'Resigned', 'Terminated']),
});

const HR_ROLE_LABELS: Record<'teacher' | 'hr' | 'accountant', string> = {
  hr: 'HR Manager',
  accountant: 'Accountant',
  teacher: 'Teacher',
};

const noticeSchema = z.object({
  title: z.string().trim().min(3, 'Title is required'),
  audienceRole: z.enum(['all', 'teacher', 'student', 'parent', 'hr', 'accountant']),
  body: z.string().trim().min(5, 'Notice body is required'),
});

export function HrDashboardPage() {
  const [metrics, setMetrics] = useState<DashboardMetricsDto | null>(null);

  useEffect(() => {
    void schoolService
      .getDashboardMetrics('hr')
      .then(setMetrics)
      .catch(() => setMetrics(null));
  }, []);

  return (
    <DashboardLayout
      expectedRole="hr"
      title="HR & Staff Dashboard"
      subtitle="Employee directory, attendance, leave approvals, and payroll coordination"
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active Employees"
          value={formatCount(metrics?.totalEmployees)}
          helperText="Full-time, part-time & contract"
          icon={<Briefcase className="h-5 w-5" />}
        />
        <StatCard
          label="Teachers"
          value={formatCount(metrics?.totalTeachers)}
          helperText="Academic faculty count"
          icon={<Building2 className="h-5 w-5" />}
        />
        <StatCard
          label="Attendance Rate"
          value={metrics?.todayAttendancePercent !== null && metrics?.todayAttendancePercent !== undefined ? `${metrics.todayAttendancePercent}%` : '—'}
          helperText="School attendance snapshot"
          icon={<ClipboardCheck className="h-5 w-5" />}
        />
        <StatCard
          label="Pending Leave Approvals"
          value={formatCount(metrics?.pendingLeavesCount)}
          helperText="Awaiting HR review"
          icon={<CalendarOff className="h-5 w-5" />}
        />
      </div>
      <EmptyState
        icon={<Briefcase className="h-5 w-5" />}
        title="HR Operations Connected"
        description="Manage employee profiles, departments, leave approvals, and staff announcements from the sidebar."
      />
    </DashboardLayout>
  );
}

export function HrStaffDirectoryPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [modalOpen, setModalOpen] = useState(false);
  const [rows, setRows] = useState<EmployeeDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<EmployeeDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EmployeeDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [editPhotoUrl, setEditPhotoUrl] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof employeeSchema>>({
    resolver: zodResolver(employeeSchema),
    defaultValues: { employmentType: 'Full-Time', portalRoleChoice: 'none' },
  });

  const portalRoleChoice = watch('portalRoleChoice');

  const editForm = useForm<z.infer<typeof editEmployeeSchema>>({
    resolver: zodResolver(editEmployeeSchema),
  });

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await hrService.listEmployees({
        page: 1,
        pageSize: 50,
        search: debouncedSearch || undefined,
        role: roleFilter || undefined,
      });
      setRows(res.items);
    } catch (err) {
      setRows([]);
      setApiError((err as { message?: string })?.message || 'Failed to load employees.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, roleFilter]);

  useEffect(() => {
    void loadEmployees();
  }, [loadEmployees]);

  const onCreate = async (values: z.infer<typeof employeeSchema>) => {
    try {
      await hrService.createEmployee({
        employeeCode: values.employeeCode,
        fullName: values.fullName,
        departmentName: values.departmentName,
        designation: values.designation,
        phone: values.phone,
        email: values.email,
        joiningDate: values.joiningDate,
        employmentType: values.employmentType,
        photoUrl,
        portalLogin:
          values.portalRoleChoice !== 'none'
            ? {
                username: values.username!.trim(),
                password: values.password!,
                role: values.portalRoleChoice,
                mustChangePassword: true,
              }
            : undefined,
      });
      setModalOpen(false);
      setPhotoUrl(null);
      reset({ employmentType: 'Full-Time', portalRoleChoice: 'none' });
      pushToast({
        variant: 'success',
        title: values.portalRoleChoice !== 'none' ? 'Employee & Login Registered' : 'Employee Registered',
      });
      void loadEmployees();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Onboarding Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const openEdit = (e: EmployeeDto) => {
    setEditTarget(e);
    setEditPhotoUrl(e.photoUrl ?? null);
    editForm.reset({
      employeeCode: e.employeeCode,
      fullName: e.fullName,
      departmentName: e.departmentName,
      designation: e.designation,
      phone: e.phone,
      email: e.email,
      joiningDate: e.joiningDate,
      employmentType: normalizeEmploymentType(e.employmentType),
      status: e.status,
    });
  };

  const onUpdate = async (values: z.infer<typeof editEmployeeSchema>) => {
    if (!editTarget) return;
    try {
      await hrService.updateEmployee(editTarget.id, {
        ...values,
        photoUrl: editPhotoUrl,
      });
      setEditTarget(null);
      pushToast({ variant: 'success', title: 'Employee Updated' });
      void loadEmployees();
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
      await hrService.deleteEmployee(deleteTarget.id);
      setDeleteTarget(null);
      pushToast({ variant: 'success', title: 'Employee Deleted' });
      void loadEmployees();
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

  const cols: DataColumn<EmployeeDto>[] = [
    { key: 'code', header: 'Emp Code', render: (e) => <span className="font-mono text-xs">{e.employeeCode}</span> },
    {
      key: 'name',
      header: 'Full Name',
      render: (e) => (
        <div className="flex items-center gap-2.5">
          <Avatar src={e.photoUrl} name={e.fullName} size="sm" />
          <span className="font-medium text-slate-900">{e.fullName}</span>
        </div>
      ),
    },
    { key: 'dept', header: 'Department', render: (e) => e.departmentName },
    { key: 'desig', header: 'Designation', render: (e) => e.designation },
    {
      key: 'role',
      header: 'Portal Role & Login',
      render: (e) =>
        e.portalUsername && e.portalRole ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
            <span>{HR_ROLE_LABELS[e.portalRole]}</span>
            <span className="font-mono text-[#0a3b54]">@{e.portalUsername}</span>
          </span>
        ) : (
          <span className="text-xs text-slate-400">Staff Only</span>
        ),
    },
    { key: 'joined', header: 'Joined', render: (e) => formatDateShort(e.joiningDate) },
    { key: 'status', header: 'Status', render: (e) => e.status },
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
      expectedRole="hr"
      title="Staff Directory"
      subtitle="Onboard employees, assign staff roles, and track employment status"
      actions={
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
        >
          <Plus className="h-4 w-4" />
          Add Employee
        </button>
      }
    >
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
        <SearchBar value={search} onChange={setSearch} placeholder="Search employee code, name, department, or username..." />
        <select
          aria-label="Filter employees by role"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#3b82f6] focus:outline-none"
        >
          <option value="">All Roles</option>
          <option value="teacher">Teacher</option>
          <option value="hr">HR Manager</option>
          <option value="accountant">Accountant</option>
          <option value="none">General Staff (No Login)</option>
        </select>
      </div>
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadEmployees()}
        emptyTitle="No employees registered"
        emptyDescription="Register teaching and non-teaching employees through HR onboarding."
      />

      <FormModal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Register Employee" maxWidthClass="max-w-2xl">
        <form onSubmit={handleSubmit(onCreate)} className="space-y-4">
          <ImageUploadField
            label="Profile Photo"
            value={photoUrl}
            onChange={setPhotoUrl}
            shape="circle"
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="emp-code" label="Employee Code" required registration={register('employeeCode')} error={errors.employeeCode} />
            <FormField id="emp-name" label="Full Name" required registration={register('fullName')} error={errors.fullName} />
            <FormField id="emp-dept" label="Department" required registration={register('departmentName')} error={errors.departmentName} />
            <FormField id="emp-desig" label="Designation" required registration={register('designation')} error={errors.designation} />
            <FormField id="emp-phone" label="Phone" required registration={register('phone')} error={errors.phone} />
            <FormField id="emp-email" label="Email" type="email" required registration={register('email')} error={errors.email} />
            <DatePickerField id="emp-join" label="Joining Date" required registration={register('joiningDate')} error={errors.joiningDate} />
            <SelectField
              id="emp-type"
              label="Employment Type"
              required
              options={[
                { value: 'Full-Time', label: 'Full-Time' },
                { value: 'Part-Time', label: 'Part-Time' },
                { value: 'Contract', label: 'Contract' },
              ]}
              registration={register('employmentType')}
              error={errors.employmentType}
            />
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
            <SelectField
              id="emp-prole"
              label="Optional Portal Login Role"
              options={[
                { value: 'none', label: 'No Portal Login (Staff Record Only)' },
                { value: 'teacher', label: 'Teacher Portal Login' },
                { value: 'hr', label: 'HR Manager Portal Login' },
                { value: 'accountant', label: 'Accountant Portal Login' },
              ]}
              registration={register('portalRoleChoice')}
              error={errors.portalRoleChoice}
            />
            {portalRoleChoice !== 'none' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField id="emp-uname" label="Login Username" required registration={register('username')} error={errors.username} />
                <FormField id="emp-pass" label="Temporary Password" type="text" required registration={register('password')} error={errors.password} />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              Save Employee
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal isOpen={Boolean(editTarget)} onClose={() => setEditTarget(null)} title={`Edit Employee: ${editTarget?.fullName ?? ''}`} maxWidthClass="max-w-2xl">
        <form onSubmit={editForm.handleSubmit(onUpdate)} className="space-y-4">
          <ImageUploadField
            label="Profile Photo"
            value={editPhotoUrl}
            onChange={setEditPhotoUrl}
            shape="circle"
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="eemp-code" label="Employee Code" required registration={editForm.register('employeeCode')} error={editForm.formState.errors.employeeCode} />
            <FormField id="eemp-name" label="Full Name" required registration={editForm.register('fullName')} error={editForm.formState.errors.fullName} />
            <FormField id="eemp-dept" label="Department" required registration={editForm.register('departmentName')} error={editForm.formState.errors.departmentName} />
            <FormField id="eemp-desig" label="Designation" required registration={editForm.register('designation')} error={editForm.formState.errors.designation} />
            <FormField id="eemp-phone" label="Phone" required registration={editForm.register('phone')} error={editForm.formState.errors.phone} />
            <FormField id="eemp-email" label="Email" type="email" required registration={editForm.register('email')} error={editForm.formState.errors.email} />
            <DatePickerField id="eemp-join" label="Joining Date" required registration={editForm.register('joiningDate')} error={editForm.formState.errors.joiningDate} />
            <SelectField
              id="eemp-type"
              label="Employment Type"
              required
              options={[
                { value: 'Full-Time', label: 'Full-Time' },
                { value: 'Part-Time', label: 'Part-Time' },
                { value: 'Contract', label: 'Contract' },
              ]}
              registration={editForm.register('employmentType')}
              error={editForm.formState.errors.employmentType}
            />
            <SelectField
              id="eemp-status"
              label="Status"
              required
              options={[
                { value: 'Active', label: 'Active' },
                { value: 'OnLeave', label: 'On Leave' },
                { value: 'Resigned', label: 'Resigned' },
                { value: 'Terminated', label: 'Terminated' },
              ]}
              registration={editForm.register('status')}
              error={editForm.formState.errors.status}
            />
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
        title={`Delete employee "${deleteTarget?.fullName ?? ''}"?`}
        description="This permanently removes the employee record from HR."
        confirmLabel="Delete"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDelete()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function HrDepartmentsPage() {
  const [rows, setRows] = useState<DepartmentDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadDepartments = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setRows(await hrService.listDepartments());
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load departments.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDepartments();
  }, [loadDepartments]);

  const cols: DataColumn<DepartmentDto>[] = [
    { key: 'name', header: 'Department', render: (d) => d.name },
    { key: 'desc', header: 'Description', render: (d) => d.description },
    { key: 'count', header: 'Employees', align: 'right', render: (d) => d.employeeCount },
  ];
  return (
    <DashboardLayout
      expectedRole="hr"
      title="Departments"
      subtitle="School departments and organizational units"
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadDepartments()}
        emptyTitle="No departments configured"
        emptyDescription="Departments are created automatically when employees are onboarded."
      />
    </DashboardLayout>
  );
}

export function HrDocumentsPage() {
  return (
    <DashboardLayout
      expectedRole="hr"
      title="Employee Documents"
      subtitle="Verified contracts, identity files, and qualification records"
    >
      <EmptyState
        icon={<FolderOpen className="h-5 w-5" />}
        title="No employee documents uploaded"
        description="Uploaded HR documents with validated file types and size limits will appear here."
      />
    </DashboardLayout>
  );
}

export function HrAttendancePage() {
  return (
    <DashboardLayout
      expectedRole="hr"
      title="Employee Attendance"
      subtitle="Daily check-in/out and staff attendance registers"
    >
      <EmptyState
        icon={<ClipboardCheck className="h-5 w-5" />}
        title="No staff attendance entries"
        description="Daily staff attendance logs will appear here once employees are registered."
      />
    </DashboardLayout>
  );
}

export function HrLeavesPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [rows, setRows] = useState<LeaveRequestDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadLeaves = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setRows(await hrService.listLeaveRequests());
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load leave requests.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLeaves();
  }, [loadLeaves]);

  const handleReview = async (leave: LeaveRequestDto, decision: 'Approved' | 'Rejected') => {
    try {
      await hrService.reviewLeaveRequest(leave.id, decision);
      pushToast({ variant: 'success', title: `Leave ${decision}` });
      void loadLeaves();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Action Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const cols: DataColumn<LeaveRequestDto>[] = [
    { key: 'req', header: 'Requester', render: (l) => `${l.requesterName} (${l.scope})` },
    { key: 'type', header: 'Leave Type', render: (l) => l.leaveType },
    { key: 'dates', header: 'Duration', render: (l) => `${formatDateShort(l.fromDate)} – ${formatDateShort(l.toDate)}` },
    { key: 'reason', header: 'Reason', render: (l) => l.reason },
    { key: 'status', header: 'Status', render: (l) => l.status },
    {
      key: 'actions',
      header: 'Review',
      render: (l) =>
        l.status === 'Pending' ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleReview(l, 'Approved')}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-white px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
            >
              <CheckCircle2 className="h-3 w-3" />
              Approve
            </button>
            <button
              type="button"
              onClick={() => void handleReview(l, 'Rejected')}
              className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
            >
              <XCircle className="h-3 w-3" />
              Reject
            </button>
          </div>
        ) : (
          <span className="text-xs text-slate-400">Reviewed</span>
        ),
    },
  ];

  return (
    <DashboardLayout
      expectedRole="hr"
      title="Leave Management & Approvals"
      subtitle="Review and approve staff leave applications"
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadLeaves()}
        emptyTitle="No leave requests pending"
        emptyDescription="Staff leave requests awaiting HR approval will appear here."
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function HrPayrollPage() {
  return (
    <DashboardLayout
      expectedRole="hr"
      title="Payroll Coordination"
      subtitle="Prepare monthly attendance-adjusted payroll drafts for Accounting review"
    >
      <EmptyState
        icon={<Banknote className="h-5 w-5" />}
        title="No payroll runs drafted"
        description="Monthly payroll drafts coordinated between HR and Accounting will appear here."
      />
    </DashboardLayout>
  );
}

export function HrReportsPage() {
  return (
    <DashboardLayout
      expectedRole="hr"
      title="HR & Staff Reports"
      subtitle="Headcount, attendance, and leave utilization summaries (excludes financial ledgers)"
    >
      <EmptyState
        icon={<Briefcase className="h-5 w-5" />}
        title="No HR report data yet"
        description="Headcount and leave reports execute against PostgreSQL employee records once populated."
      />
    </DashboardLayout>
  );
}

export function HrNoticesPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [rows, setRows] = useState<NoticeDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<NoticeDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<NoticeDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const form = useForm<z.infer<typeof noticeSchema>>({
    resolver: zodResolver(noticeSchema),
    defaultValues: { audienceRole: 'teacher' },
  });

  const loadNotices = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setRows(await noticesService.listNotices());
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load notices.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotices();
  }, [loadNotices]);

  const openCreate = () => {
    setEditTarget(null);
    form.reset({ title: '', audienceRole: 'teacher', body: '' });
    setModalOpen(true);
  };

  const openEdit = (n: NoticeDto) => {
    setEditTarget(n);
    const validAud = (['all', 'teacher', 'student', 'parent', 'hr', 'accountant'].includes(n.audienceRole)
      ? n.audienceRole
      : 'all') as z.infer<typeof noticeSchema>['audienceRole'];
    form.reset({ title: n.title, audienceRole: validAud, body: n.body });
    setModalOpen(true);
  };

  const onSave = async (values: z.infer<typeof noticeSchema>) => {
    try {
      if (editTarget) {
        await noticesService.updateNotice(editTarget.id, values);
        pushToast({ variant: 'success', title: 'Announcement Updated' });
      } else {
        await noticesService.createNotice(values);
        pushToast({ variant: 'success', title: 'Announcement Published' });
      }
      setModalOpen(false);
      setEditTarget(null);
      void loadNotices();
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
      await noticesService.deleteNotice(deleteTarget.id);
      setDeleteTarget(null);
      pushToast({ variant: 'success', title: 'Announcement Deleted' });
      void loadNotices();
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

  const cols: DataColumn<NoticeDto>[] = [
    { key: 'title', header: 'Notice', render: (n) => n.title },
    { key: 'aud', header: 'Audience', render: (n) => n.audienceRole },
    { key: 'date', header: 'Published', render: (n) => formatDateShort(n.publishedAt) },
    {
      key: 'actions',
      header: 'Actions',
      render: (n) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEdit(n)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(n)}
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
      expectedRole="hr"
      title="HR Announcements"
      subtitle="Internal notices targeted to school staff and departments"
      actions={
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
        >
          <Plus className="h-4 w-4" />
          Post Announcement
        </button>
      }
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadNotices()}
        emptyTitle="No HR notices"
        emptyDescription="Staff announcements published by HR or Admin will appear here."
      />

      <FormModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditTarget(null);
        }}
        title={editTarget ? 'Edit HR Announcement' : 'Post HR Announcement'}
      >
        <form onSubmit={form.handleSubmit(onSave)} className="space-y-4">
          <FormField id="hrn-title" label="Title" required registration={form.register('title')} error={form.formState.errors.title} />
          <SelectField
            id="hrn-aud"
            label="Target Audience"
            required
            options={[
              { value: 'all', label: 'All Staff & School' },
              { value: 'teacher', label: 'Teachers' },
              { value: 'hr', label: 'HR' },
              { value: 'accountant', label: 'Accounting' },
            ]}
            registration={form.register('audienceRole')}
            error={form.formState.errors.audienceRole}
          />
          <TextareaField id="hrn-body" label="Message" rows={4} required registration={form.register('body')} error={form.formState.errors.body} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={form.formState.isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              {editTarget ? 'Save Changes' : 'Publish'}
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        variant="danger"
        title={`Delete notice "${deleteTarget?.title ?? ''}"?`}
        description="This permanently removes the announcement."
        confirmLabel="Delete"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDelete()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
