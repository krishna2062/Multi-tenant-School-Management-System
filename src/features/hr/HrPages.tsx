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
  Download,
  FolderOpen,
  Pencil,
  Plus,
  Printer,
  Save,
  Send,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { StatCard } from '../../components/dashboard/StatCard';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { SearchBar } from '../../components/tables/SearchBar';
import { FormModal } from '../../components/common/FormModal';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { EmptyState, ErrorState } from '../../components/common/StateViews';
import { ToastContainer } from '../../components/common/ToastContainer';
import { Avatar } from '../../components/common/Avatar';
import { LeaveMessageCard } from '../../components/common/LeaveMessageCard';
import { StudentProfileModal } from '../../components/common/StudentProfileModal';
import {
  DatePickerField,
  FormField,
  SelectField,
  TextareaField,
} from '../../components/forms/FormFields';
import { ImageUploadField } from '../../components/forms/ImageUploadField';
import { useAuth } from '../auth/AuthContext';
import { useDebounce } from '../../hooks/useDebounce';
import { useToastState } from '../../hooks/useToast';
import { formatCount, formatCurrency, formatDateShort, formatPercent } from '../../lib/formatters';
import { hrService } from '../../services/hrService';
import { noticesService } from '../../services/noticesService';
import { schoolService } from '../../services/schoolService';
import type {
  DashboardMetricsDto,
  DepartmentDto,
  EmployeeAttendanceEntryDto,
  EmployeeAttendanceStatus,
  EmployeeDocumentDto,
  EmployeeDto,
  HrReportSummaryDto,
  LeaveRequestDto,
  NoticeDto,
  PayrollRecordDto,
  PayrollStatus,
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
    portalRoleChoice: z.enum(['none', 'teacher', 'hr', 'accountant', 'exam_section']),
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

const HR_ROLE_LABELS: Record<'teacher' | 'hr' | 'accountant' | 'exam_section', string> = {
  hr: 'HR Manager',
  accountant: 'Accountant',
  exam_section: 'Exam Section',
  teacher: 'Teacher',
};

const noticeSchema = z.object({
  title: z.string().trim().min(3, 'Title is required'),
  audienceRole: z.enum(['all', 'teacher', 'student', 'parent', 'hr', 'accountant', 'exam_section']),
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
          <option value="exam_section">Exam Section</option>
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
                { value: 'exam_section', label: 'Exam Section Portal Login' },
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

const DOC_TYPE_OPTIONS: Array<{ value: EmployeeDocumentDto['documentType']; label: string }> = [
  { value: 'Contract', label: 'Employment Contract' },
  { value: 'AppointmentLetter', label: 'Appointment Letter' },
  { value: 'Identity', label: 'Identity / Citizenship' },
  { value: 'Certificate', label: 'Academic Certificate' },
  { value: 'Resume', label: 'Resume / CV' },
  { value: 'Other', label: 'Other Document' },
];

const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const ALLOWED_UPLOAD_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function HrDocumentsPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [docs, setDocs] = useState<EmployeeDocumentDto[]>([]);
  const [employees, setEmployees] = useState<EmployeeDto[]>([]);
  const [employeeFilter, setEmployeeFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EmployeeDocumentDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [empId, setEmpId] = useState('');
  const [title, setTitle] = useState('');
  const [docType, setDocType] = useState<EmployeeDocumentDto['documentType']>('Contract');
  const [selectedFile, setSelectedFile] = useState<{
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    fileDataUrl: string;
  } | null>(null);

  useEffect(() => {
    void hrService
      .listEmployees({ page: 1, pageSize: 100 })
      .then((res) => {
        setEmployees(res.items);
        if (res.items[0]) setEmpId(res.items[0].id);
      })
      .catch(() => {});
  }, []);

  const loadDocs = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setDocs(await hrService.listDocuments(employeeFilter ? { employeeId: employeeFilter } : undefined));
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load documents.');
    } finally {
      setLoading(false);
    }
  }, [employeeFilter]);

  useEffect(() => {
    void loadDocs();
  }, [loadDocs]);

  const handleFileChange = (file: File | undefined) => {
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const mime = file.type.toLowerCase();
    if (!ALLOWED_UPLOAD_MIMES.has(mime)) {
      pushToast({
        variant: 'error',
        title: 'Unsupported File Type',
        description: 'Allowed formats: PDF, PNG, JPG, JPEG, WEBP, DOC, DOCX.',
      });
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      pushToast({
        variant: 'error',
        title: 'File Too Large',
        description: 'Maximum document size is 3 MB.',
      });
      setSelectedFile(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSelectedFile({
          fileName: file.name,
          mimeType: mime,
          fileSizeBytes: file.size,
          fileDataUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUpload = async () => {
    if (!empId || !title.trim() || !selectedFile) {
      pushToast({
        variant: 'warning',
        title: 'Missing Information',
        description: 'Please select an employee, enter a title, and attach a valid file.',
      });
      return;
    }
    setUploading(true);
    try {
      await hrService.uploadDocument({
        employeeId: empId,
        title: title.trim(),
        documentType: docType,
        ...selectedFile,
      });
      pushToast({ variant: 'success', title: 'Document Uploaded' });
      setUploadOpen(false);
      setTitle('');
      setSelectedFile(null);
      void loadDocs();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Upload Failed',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (doc: EmployeeDocumentDto) => {
    try {
      const file = await hrService.downloadDocument(doc.id);
      const link = document.createElement('a');
      link.href = file.fileDataUrl;
      link.download = file.fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Download Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await hrService.deleteDocument(deleteTarget.id);
      pushToast({ variant: 'success', title: 'Document Deleted' });
      setDeleteTarget(null);
      void loadDocs();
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

  const cols: DataColumn<EmployeeDocumentDto>[] = [
    {
      key: 'title',
      header: 'Document',
      render: (d) => (
        <div>
          <div className="font-semibold text-slate-900">{d.title}</div>
          <div className="text-[11px] text-slate-500">
            {d.fileName} · {formatBytes(d.fileSizeBytes)}
          </div>
        </div>
      ),
    },
    {
      key: 'employee',
      header: 'Employee',
      render: (d) => (
        <div>
          <div className="font-medium text-slate-900">{d.employeeName}</div>
          <div className="text-[11px] text-slate-500">
            {d.employeeCode} · {d.departmentName}
          </div>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Category',
      render: (d) => (
        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
          {d.documentType}
        </span>
      ),
    },
    {
      key: 'uploaded',
      header: 'Uploaded',
      render: (d) => (
        <div className="text-xs text-slate-600">
          <div>{formatDateShort(d.uploadedAt)}</div>
          <div className="text-[10px] text-slate-400">by {d.uploadedByName}</div>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (d) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleDownload(d)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3 w-3" />
            Download
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(d)}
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
      title="Employee Documents"
      subtitle="Upload, organize, download, and manage contracts, identity files, and qualification certificates"
      actions={
        <button
          type="button"
          onClick={() => {
            if (!empId && employees[0]) setEmpId(employees[0].id);
            setUploadOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] whitespace-nowrap shrink-0"
        >
          <Upload className="h-3.5 w-3.5" />
          Upload Document
        </button>
      }
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="text-xs text-slate-600">
          Total stored files: <span className="font-semibold text-slate-900">{docs.length}</span> (Max 3 MB per file)
        </div>
        <select
          aria-label="Filter by employee"
          value={employeeFilter}
          onChange={(e) => setEmployeeFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
        >
          <option value="">All Employees</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.fullName} ({e.employeeCode})
            </option>
          ))}
        </select>
      </div>

      <DataTable
        columns={cols}
        rows={docs}
        rowKey={(d) => d.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadDocs()}
        emptyTitle="No employee documents uploaded"
        emptyDescription="Click Upload Document to store contracts, IDs, certificates, or appointment letters."
      />

      <FormModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload Employee Document"
      >
        <div className="space-y-4">
          <label className="block text-xs font-medium text-slate-700">
            Employee *
            <select
              value={empId}
              onChange={(e) => setEmpId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            >
              <option value="">Select employee...</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.fullName} ({e.employeeCode}) — {e.departmentName}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Document Title *
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Citizenship Certificate / Signed Contract"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Document Category *
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value as EmployeeDocumentDto['documentType'])}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            >
              {DOC_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-700">
            File (PDF, PNG, JPG, WEBP, DOC, DOCX — max 3 MB) *
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"
              onChange={(e) => handleFileChange(e.target.files?.[0])}
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-xs text-slate-700"
            />
          </label>
          {selectedFile && (
            <div className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              Selected: <span className="font-semibold">{selectedFile.fileName}</span> ({formatBytes(selectedFile.fileSizeBytes)})
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setUploadOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => void handleUpload()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] disabled:opacity-50"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              {uploading ? 'Uploading...' : 'Save Document'}
            </button>
          </div>
        </div>
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Document"
        description={`Permanently delete "${deleteTarget?.title}" for ${deleteTarget?.employeeName}?`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

const ATT_STATUS_OPTIONS: Array<{ value: EmployeeAttendanceStatus; label: string }> = [
  { value: 'Present', label: 'Present' },
  { value: 'Absent', label: 'Absent' },
  { value: 'Late', label: 'Late' },
  { value: 'HalfDay', label: 'Half Day' },
  { value: 'OnLeave', label: 'On Leave' },
];

export function HrAttendancePage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [entries, setEntries] = useState<EmployeeAttendanceEntryDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setEntries(await hrService.listEmployeeAttendance(date));
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load staff attendance.');
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  const updateRow = (
    employeeId: string,
    patch: Partial<Pick<EmployeeAttendanceEntryDto, 'status' | 'checkInTime' | 'checkOutTime' | 'remarks'>>,
  ) => {
    setEntries((prev) =>
      prev.map((row) => (row.employeeId === employeeId ? { ...row, ...patch } : row)),
    );
  };

  const markAllPresent = () => {
    setEntries((prev) => prev.map((r) => ({ ...r, status: 'Present' })));
  };

  const handleSave = async () => {
    if (entries.length === 0) return;
    setSaving(true);
    try {
      const res = await hrService.saveEmployeeAttendanceBatch({
        attendanceDate: date,
        entries: entries.map((e) => ({
          employeeId: e.employeeId,
          status: e.status,
          checkInTime: e.checkInTime,
          checkOutTime: e.checkOutTime,
          remarks: e.remarks,
        })),
      });
      pushToast({
        variant: 'success',
        title: 'Attendance Saved',
        description: `Recorded attendance for ${res.savedCount} staff members on ${formatDateShort(date)}.`,
      });
      void loadAttendance();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Save Failed',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setSaving(false);
    }
  };

  const counts = entries.reduce(
    (acc, r) => {
      acc[r.status] = (acc[r.status] ?? 0) + 1;
      return acc;
    },
    {} as Record<string, number>,
  );

  return (
    <DashboardLayout
      expectedRole="hr"
      title="Employee Attendance"
      subtitle="Daily check-in/out register saved directly to PostgreSQL and linked with monthly payroll"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={entries.length === 0}
            onClick={markAllPresent}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            Mark All Present
          </button>
          <button
            type="button"
            disabled={saving || entries.length === 0}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Attendance'}
          </button>
        </div>
      }
    >
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-3 sm:col-span-2">
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Attendance Date
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-900"
            />
          </label>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center">
          <div className="text-[10px] font-semibold uppercase text-emerald-700">Present</div>
          <div className="text-lg font-bold text-emerald-900">{counts.Present ?? 0}</div>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-center">
          <div className="text-[10px] font-semibold uppercase text-rose-700">Absent</div>
          <div className="text-lg font-bold text-rose-900">{counts.Absent ?? 0}</div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-center">
          <div className="text-[10px] font-semibold uppercase text-amber-700">Late / Half</div>
          <div className="text-lg font-bold text-amber-900">
            {(counts.Late ?? 0) + (counts.HalfDay ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-center">
          <div className="text-[10px] font-semibold uppercase text-blue-700">On Leave</div>
          <div className="text-lg font-bold text-blue-900">{counts.OnLeave ?? 0}</div>
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white py-12 text-center text-xs text-slate-500">
          Loading staff roster...
        </div>
      ) : apiError ? (
        <ErrorState message={apiError} onRetry={() => void loadAttendance()} />
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="h-5 w-5" />}
          title="No active employees found"
          description="Register employees first to record daily staff attendance."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                <th className="px-4 py-3">Employee</th>
                <th className="px-3 py-3">Department</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Check-In</th>
                <th className="px-3 py-3">Check-Out</th>
                <th className="px-3 py-3">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((row) => (
                <tr key={row.employeeId} className="hover:bg-slate-50/60">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <Avatar src={row.photoUrl} name={row.fullName} size="sm" />
                      <div>
                        <div className="font-semibold text-slate-900">{row.fullName}</div>
                        <div className="text-[11px] text-slate-500">
                          {row.employeeCode} · {row.designation}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">{row.departmentName}</td>
                  <td className="px-3 py-2.5">
                    <select
                      value={row.status}
                      onChange={(e) =>
                        updateRow(row.employeeId, {
                          status: e.target.value as EmployeeAttendanceStatus,
                        })
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                    >
                      {ATT_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2.5">
                    <input
                      type="time"
                      value={row.checkInTime}
                      onChange={(e) => updateRow(row.employeeId, { checkInTime: e.target.value })}
                      className="rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-800"
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <input
                      type="time"
                      value={row.checkOutTime}
                      onChange={(e) => updateRow(row.employeeId, { checkOutTime: e.target.value })}
                      className="rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-800"
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <input
                      type="text"
                      value={row.remarks}
                      onChange={(e) => updateRow(row.employeeId, { remarks: e.target.value })}
                      placeholder="Optional note..."
                      className="w-full min-w-[140px] rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-800"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function HrLeavesPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [rows, setRows] = useState<LeaveRequestDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [profileStudentId, setProfileStudentId] = useState<string | null>(null);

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

  const handleReview = async (
    leave: LeaveRequestDto,
    decision: 'Approved' | 'Rejected',
    remarks: string,
  ) => {
    try {
      await hrService.reviewLeaveRequest(leave.id, decision, remarks || undefined);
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

  return (
    <DashboardLayout
      expectedRole="hr"
      title="Leave Management & Approvals"
      subtitle="Read staff and student leave messages and send approval or rejection replies"
    >
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white py-12 text-center text-sm text-slate-500">
          Loading leave messages...
        </div>
      ) : apiError ? (
        <ErrorState message={apiError} onRetry={() => void loadLeaves()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<CalendarOff className="h-5 w-5" />}
          title="No leave requests pending"
          description="Staff and student leave messages awaiting review will appear here."
        />
      ) : (
        <div className="space-y-3">
          {rows.map((leave) => (
            <LeaveMessageCard
              key={leave.id}
              leave={leave}
              canReview
              onReview={handleReview}
              onStudentClick={(id) => setProfileStudentId(id)}
            />
          ))}
        </div>
      )}
      <StudentProfileModal
        studentId={profileStudentId}
        open={Boolean(profileStudentId)}
        onClose={() => setProfileStudentId(null)}
        onLeaveUpdated={() => void loadLeaves()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

function payrollBadgeClass(status: PayrollStatus): string {
  if (status === 'Paid') return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
  if (status === 'SubmittedToAccounts') return 'bg-blue-50 text-blue-700 border border-blue-200';
  return 'bg-amber-50 text-amber-700 border border-amber-200';
}

export function HrPayrollPage() {
  const { schoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [workingDaysInput, setWorkingDaysInput] = useState(26);
  const [rows, setRows] = useState<PayrollRecordDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<PayrollRecordDto | null>(null);
  const [editWorkingDays, setEditWorkingDays] = useState(26);
  const [editBase, setEditBase] = useState(0);
  const [editAllowance, setEditAllowance] = useState(0);
  const [editDeduction, setEditDeduction] = useState(0);
  const [editRemarks, setEditRemarks] = useState('');
  const [editStatus, setEditStatus] = useState<PayrollStatus>('Draft');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PayrollRecordDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [payslipTarget, setPayslipTarget] = useState<PayrollRecordDto | null>(null);

  const loadPayroll = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setRows(await hrService.listPayroll(month));
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load payroll records.');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void loadPayroll();
  }, [loadPayroll]);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await hrService.generatePayroll({
        month,
        workingDays: workingDaysInput,
      });
      pushToast({
        variant: 'success',
        title: 'Payroll Generated',
        description: `Calculated attendance-adjusted payroll for ${res.generatedCount} employee(s) for ${month}.`,
      });
      void loadPayroll();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Generation Failed',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setGenerating(false);
    }
  };

  const openEdit = (p: PayrollRecordDto) => {
    setEditTarget(p);
    setEditWorkingDays(p.workingDays);
    setEditBase(p.baseSalary);
    setEditAllowance(p.allowanceAmount);
    setEditDeduction(p.deductionAmount);
    setEditRemarks(p.remarks);
    setEditStatus(p.status);
  };

  const handleSaveEdit = async () => {
    if (!editTarget) return;
    setSaving(true);
    try {
      await hrService.updatePayroll(editTarget.id, {
        workingDays: editWorkingDays,
        baseSalary: editBase,
        allowanceAmount: editAllowance,
        deductionAmount: editDeduction,
        remarks: editRemarks,
        status: editStatus,
      });
      pushToast({ variant: 'success', title: 'Payroll Updated' });
      setEditTarget(null);
      void loadPayroll();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Update Failed',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (p: PayrollRecordDto, status: PayrollStatus) => {
    try {
      await hrService.updatePayrollStatus(p.id, status);
      pushToast({
        variant: 'success',
        title:
          status === 'Paid'
            ? 'Marked Paid & Synced to Finance Expenses'
            : `Status Updated to ${status}`,
      });
      void loadPayroll();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Status Update Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await hrService.deletePayroll(deleteTarget.id);
      pushToast({ variant: 'success', title: 'Payroll Record Deleted' });
      setDeleteTarget(null);
      void loadPayroll();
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

  const totalBase = rows.reduce((s, r) => s + r.baseSalary, 0);
  const totalDed = rows.reduce((s, r) => s + r.deductionAmount, 0);
  const totalNet = rows.reduce((s, r) => s + r.netSalary, 0);

  const cols: DataColumn<PayrollRecordDto>[] = [
    {
      key: 'emp',
      header: 'Employee',
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <Avatar src={r.photoUrl} name={r.fullName} size="sm" />
          <div>
            <div className="font-semibold text-slate-900">{r.fullName}</div>
            <div className="text-[11px] text-slate-500">
              {r.employeeCode} · {r.departmentName}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'att',
      header: 'Attendance',
      render: (r) => (
        <div className="text-xs text-slate-700">
          P: <span className="font-semibold text-emerald-700">{r.presentDays}</span> · A:{' '}
          <span className="font-semibold text-rose-700">{r.absentDays}</span> · L: {r.leaveDays}
          <div className="text-[10px] text-slate-400">of {r.workingDays} working days</div>
        </div>
      ),
    },
    { key: 'base', header: 'Base', align: 'right', render: (r) => formatCurrency(r.baseSalary) },
    { key: 'allow', header: 'Allowance', align: 'right', render: (r) => formatCurrency(r.allowanceAmount) },
    { key: 'ded', header: 'Deduction', align: 'right', render: (r) => formatCurrency(r.deductionAmount) },
    {
      key: 'net',
      header: 'Net Salary',
      align: 'right',
      render: (r) => <span className="font-bold text-slate-900">{formatCurrency(r.netSalary)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <div className="flex flex-col items-start gap-0.5">
          <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${payrollBadgeClass(r.status)}`}>
            {r.status === 'SubmittedToAccounts' ? 'Submitted' : r.status}
          </span>
          {r.status === 'Paid' && r.expenseRecordId && (
            <span className="text-[10px] font-medium text-emerald-700">
              Synced to Expense
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => openEdit(r)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          {r.status === 'Draft' && (
            <button
              type="button"
              onClick={() => void handleStatusChange(r, 'SubmittedToAccounts')}
              className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-blue-700"
            >
              <Send className="h-3 w-3" />
              Submit
            </button>
          )}
          {r.status === 'SubmittedToAccounts' && (
            <button
              type="button"
              onClick={() => void handleStatusChange(r, 'Paid')}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-3 w-3" />
              Mark Paid
            </button>
          )}
          <button
            type="button"
            onClick={() => setPayslipTarget(r)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3 w-3" />
            Slip
          </button>
          {r.status === 'Draft' && (
            <button
              type="button"
              onClick={() => setDeleteTarget(r)}
              className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const liveNetPreview = Math.max(0, editBase + editAllowance - editDeduction);

  return (
    <DashboardLayout
      expectedRole="hr"
      title="Payroll & Salary Management"
      subtitle="Auto-generate attendance-adjusted monthly payroll, submit to Accounts, mark paid, and print payslips"
    >
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="block text-xs font-medium text-slate-700">
            Payroll Month
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="mt-1 block rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Working Days
            <input
              type="number"
              min={1}
              max={31}
              value={workingDaysInput}
              onChange={(e) => setWorkingDaysInput(Math.max(1, Math.min(31, Number(e.target.value) || 26)))}
              className="mt-1 block w-24 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
            />
          </label>
        </div>
        <button
          type="button"
          disabled={generating}
          onClick={() => void handleGenerate()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] disabled:opacity-50"
        >
          <Banknote className="h-4 w-4" />
          {generating ? 'Generating...' : 'Generate Monthly Payroll'}
        </button>
      </div>

      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Payroll Entries" value={formatCount(rows.length)} icon={<Banknote className="h-5 w-5" />} />
        <StatCard label="Total Base Salary" value={formatCurrency(totalBase)} icon={<Briefcase className="h-5 w-5" />} />
        <StatCard label="Total Deductions" value={formatCurrency(totalDed)} icon={<XCircle className="h-5 w-5" />} />
        <StatCard label="Net Payroll" value={formatCurrency(totalNet)} icon={<CheckCircle2 className="h-5 w-5" />} />
      </div>

      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadPayroll()}
        emptyTitle={`No payroll records for ${month}`}
        emptyDescription="Click Generate Monthly Payroll to compute draft salaries using base salary and monthly staff attendance."
      />

      <FormModal
        isOpen={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Payroll — ${editTarget?.fullName ?? ''}`}
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-700">
              Working Days
              <input
                type="number"
                min={1}
                max={31}
                value={editWorkingDays}
                onChange={(e) => setEditWorkingDays(Number(e.target.value) || 26)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Status
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as PayrollStatus)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="Draft">Draft</option>
                <option value="SubmittedToAccounts">Submitted to Accounts</option>
                <option value="Paid">Paid</option>
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Base Salary (NPR)
              <input
                type="number"
                min={0}
                step="0.01"
                value={editBase}
                onChange={(e) => setEditBase(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Allowance (NPR)
              <input
                type="number"
                min={0}
                step="0.01"
                value={editAllowance}
                onChange={(e) => setEditAllowance(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Deduction (NPR)
              <input
                type="number"
                min={0}
                step="0.01"
                value={editDeduction}
                onChange={(e) => setEditDeduction(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </label>
            <div className="flex flex-col justify-end rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
              <div className="text-[10px] font-semibold uppercase text-emerald-700">Net Salary Preview</div>
              <div className="text-sm font-bold text-emerald-900">{formatCurrency(liveNetPreview)}</div>
            </div>
          </div>
          <label className="block text-xs font-medium text-slate-700">
            Remarks
            <textarea
              rows={2}
              value={editRemarks}
              onChange={(e) => setEditRemarks(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveEdit()}
              className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Payroll'}
            </button>
          </div>
        </div>
      </FormModal>

      {payslipTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 print:static print:bg-white print:p-0">
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl print:max-h-none print:max-w-none print:rounded-none print:shadow-none">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3 print:hidden">
              <h3 className="text-sm font-semibold text-slate-900">Employee Payslip — {payslipTarget.payrollMonth}</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Payslip
                </button>
                <button
                  type="button"
                  onClick={() => setPayslipTarget(null)}
                  className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="overflow-y-auto p-6 print:overflow-visible print:p-2">
              <div className="print-area border-2 border-slate-800 bg-white p-6 text-xs text-slate-900">
                <div className="flex items-center gap-4 border-b-2 border-slate-800 pb-4">
                  {schoolSettings?.logoUrl && (
                    <img
                      src={schoolSettings.logoUrl}
                      alt={schoolSettings.schoolName}
                      className="h-14 w-14 rounded-lg border border-slate-200 object-contain p-1"
                    />
                  )}
                  <div className="flex-1 text-center">
                    <h2 className="text-lg font-extrabold uppercase">{schoolSettings?.schoolName || 'School'}</h2>
                    {schoolSettings?.address && <p className="text-[11px] text-slate-600">{schoolSettings.address}</p>}
                    {schoolSettings?.panNo && <p className="text-[11px] font-semibold">PAN No: {schoolSettings.panNo}</p>}
                    <div className="mt-1 inline-block bg-slate-900 px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                      Salary Payslip — {payslipTarget.payrollMonth}
                    </div>
                  </div>
                </div>
                <div className="my-4 grid grid-cols-2 gap-2 rounded-lg border border-slate-300 bg-slate-50 p-3">
                  <div><span className="text-slate-500">Employee:</span> <span className="font-bold">{payslipTarget.fullName}</span></div>
                  <div><span className="text-slate-500">Code:</span> <span className="font-mono font-semibold">{payslipTarget.employeeCode}</span></div>
                  <div><span className="text-slate-500">Department:</span> {payslipTarget.departmentName}</div>
                  <div><span className="text-slate-500">Designation:</span> {payslipTarget.designation}</div>
                  <div><span className="text-slate-500">Attendance:</span> P {payslipTarget.presentDays} / A {payslipTarget.absentDays} / L {payslipTarget.leaveDays} (of {payslipTarget.workingDays})</div>
                  <div><span className="text-slate-500">Status:</span> <span className="font-bold uppercase">{payslipTarget.status}</span></div>
                </div>
                <table className="w-full border-collapse border border-slate-400">
                  <thead>
                    <tr className="bg-slate-100 font-bold uppercase">
                      <th className="border border-slate-400 px-3 py-2 text-left">Description</th>
                      <th className="border border-slate-400 px-3 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-slate-400 px-3 py-2">Base Salary</td>
                      <td className="border border-slate-400 px-3 py-2 text-right">{formatCurrency(payslipTarget.baseSalary)}</td>
                    </tr>
                    <tr>
                      <td className="border border-slate-400 px-3 py-2">Allowances</td>
                      <td className="border border-slate-400 px-3 py-2 text-right">{formatCurrency(payslipTarget.allowanceAmount)}</td>
                    </tr>
                    <tr>
                      <td className="border border-slate-400 px-3 py-2">Deductions</td>
                      <td className="border border-slate-400 px-3 py-2 text-right text-rose-700">- {formatCurrency(payslipTarget.deductionAmount)}</td>
                    </tr>
                    <tr className="bg-slate-50 font-bold">
                      <td className="border border-slate-400 px-3 py-2">Net Payable Salary</td>
                      <td className="border border-slate-400 px-3 py-2 text-right">{formatCurrency(payslipTarget.netSalary)}</td>
                    </tr>
                  </tbody>
                </table>
                {payslipTarget.remarks && (
                  <p className="mt-3 text-[11px] text-slate-600"><span className="font-semibold">Remarks:</span> {payslipTarget.remarks}</p>
                )}
                <div className="mt-10 grid grid-cols-3 gap-6 text-center">
                  <div><div className="mx-auto mb-1 h-7 w-28 border-b border-slate-500" /><div>Employee Signature</div></div>
                  <div><div className="mx-auto mb-1 h-7 w-28 border-b border-slate-500" /><div>HR / Accountant</div></div>
                  <div><div className="mx-auto mb-1 h-7 w-28 border-b border-slate-500" /><div>Principal</div></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Payroll Record"
        description={`Delete draft payroll record for ${deleteTarget?.fullName} (${deleteTarget?.payrollMonth})?`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function HrReportsPage() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [report, setReport] = useState<HrReportSummaryDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setReport(await hrService.getHrReportSummary(month));
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load HR reports.');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  return (
    <DashboardLayout
      expectedRole="hr"
      title="HR & Staff Reports"
      subtitle="Live PostgreSQL aggregates for headcount, department breakdown, monthly attendance, leaves, and payroll"
      actions={
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900"
          />
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Report
          </button>
        </div>
      }
    >
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white py-12 text-center text-xs text-slate-500">
          Generating live HR report for {month}...
        </div>
      ) : apiError ? (
        <ErrorState message={apiError} onRetry={() => void loadReport()} />
      ) : !report ? (
        <EmptyState
          icon={<Briefcase className="h-5 w-5" />}
          title="No HR report data yet"
          description="Populate employees, attendance, and payroll to see monthly analytics."
        />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Total Staff"
              value={formatCount(report.headcount.total)}
              helperText={`${report.headcount.active} active · ${report.headcount.onLeave} on leave`}
              icon={<Briefcase className="h-5 w-5" />}
            />
            <StatCard
              label="Attendance Rate"
              value={formatPercent(report.attendance.attendanceRate)}
              helperText={`${report.attendance.totalLogs} log entries in ${report.month}`}
              icon={<ClipboardCheck className="h-5 w-5" />}
            />
            <StatCard
              label="Pending Leaves"
              value={formatCount(report.leaves.pending)}
              helperText={`${report.leaves.approved} approved · ${report.leaves.rejected} rejected`}
              icon={<CalendarOff className="h-5 w-5" />}
            />
            <StatCard
              label="Monthly Net Payroll"
              value={formatCurrency(report.payroll.totalNet)}
              helperText={`${report.payroll.paidCount}/${report.payroll.recordCount} paid · ${report.documentCount} docs`}
              icon={<Banknote className="h-5 w-5" />}
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="mb-3 text-sm font-semibold text-slate-900">Department Headcount</h3>
              {report.departments.length === 0 ? (
                <p className="text-xs text-slate-500">No departments created yet.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                      <th className="py-2">Department</th>
                      <th className="py-2 text-right">Active</th>
                      <th className="py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.departments.map((d) => (
                      <tr key={d.departmentName}>
                        <td className="py-2 font-medium text-slate-900">{d.departmentName}</td>
                        <td className="py-2 text-right text-emerald-700">{d.active}</td>
                        <td className="py-2 text-right font-semibold text-slate-900">{d.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <div className="mt-4 flex flex-wrap gap-3 border-t border-slate-100 pt-3 text-[11px] text-slate-600">
                <span>Full-Time: <strong>{report.headcount.fullTime}</strong></span>
                <span>Part-Time: <strong>{report.headcount.partTime}</strong></span>
                <span>Contract: <strong>{report.headcount.contract}</strong></span>
                <span>Resigned: <strong>{report.headcount.resigned}</strong></span>
                <span>Terminated: <strong>{report.headcount.terminated}</strong></span>
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="mb-3 text-sm font-semibold text-slate-900">Attendance &amp; Payroll Breakdown ({report.month})</h3>
              <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                <div className="rounded-lg bg-emerald-50 p-3">
                  <div className="text-[10px] uppercase text-emerald-700">Present</div>
                  <div className="text-base font-bold text-emerald-900">{report.attendance.presentCount}</div>
                </div>
                <div className="rounded-lg bg-rose-50 p-3">
                  <div className="text-[10px] uppercase text-rose-700">Absent</div>
                  <div className="text-base font-bold text-rose-900">{report.attendance.absentCount}</div>
                </div>
                <div className="rounded-lg bg-amber-50 p-3">
                  <div className="text-[10px] uppercase text-amber-700">Late / Half Day</div>
                  <div className="text-base font-bold text-amber-900">
                    {report.attendance.lateCount + report.attendance.halfDayCount}
                  </div>
                </div>
              </div>
              <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600">Total Base Salary</span>
                  <span className="font-semibold text-slate-900">{formatCurrency(report.payroll.totalBase)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Total Allowances</span>
                  <span className="font-semibold text-emerald-700">+ {formatCurrency(report.payroll.totalAllowances)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Total Deductions</span>
                  <span className="font-semibold text-rose-700">- {formatCurrency(report.payroll.totalDeductions)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold">
                  <span className="text-slate-900">Net Payroll</span>
                  <span className="text-slate-900">{formatCurrency(report.payroll.totalNet)}</span>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-slate-600">
                <span>Draft: <strong>{report.payroll.draftCount}</strong></span>
                <span>Submitted: <strong>{report.payroll.submittedCount}</strong></span>
                <span>Paid: <strong>{report.payroll.paidCount}</strong></span>
                <span>Stored Documents: <strong>{report.documentCount}</strong></span>
              </div>
            </section>
          </div>
        </div>
      )}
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
    const validAud = (['all', 'teacher', 'student', 'parent', 'hr', 'accountant', 'exam_section'].includes(n.audienceRole)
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
              { value: 'exam_section', label: 'Exam Section' },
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
