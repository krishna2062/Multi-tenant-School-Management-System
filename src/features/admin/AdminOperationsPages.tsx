import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  FileSpreadsheet,
  NotebookPen,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { SearchBar } from '../../components/tables/SearchBar';
import { EmptyState } from '../../components/common/StateViews';
import { FormModal } from '../../components/common/FormModal';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { ToastContainer } from '../../components/common/ToastContainer';
import {
  DatePickerField,
  FormField,
  SelectField,
  TextareaField,
} from '../../components/forms/FormFields';
import { useDebounce } from '../../hooks/useDebounce';
import { useToastState } from '../../hooks/useToast';
import { academicsService } from '../../services/academicsService';
import { attendanceService } from '../../services/attendanceService';
import { examsService } from '../../services/examsService';
import { financeService } from '../../services/financeService';
import { hrService } from '../../services/hrService';
import { noticesService } from '../../services/noticesService';
import { studentsService } from '../../services/studentsService';
import type {
  AttendanceRecordDto,
  ClassRoomDto,
  EmployeeDto,
  ExaminationDto,
  HomeworkDto,
  NoticeDto,
  ParentDto,
  SectionDto,
  StudentDto,
  StudentFeeInvoiceDto,
  SubjectDto,
  TimetableSlotDto,
} from '../../types/domain';
import { useAuth } from '../auth/AuthContext';
import { formatCurrency, formatDateShort } from '../../lib/formatters';

function generateTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const bytes = new Uint32Array(10);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

function normalizeEmploymentType(val: string): 'Full-Time' | 'Part-Time' | 'Contract' {
  if (val === 'PartTime' || val === 'Part-Time') return 'Part-Time';
  if (val === 'Contract') return 'Contract';
  return 'Full-Time';
}

const parentRegisterSchema = z.object({
  fullName: z.string().trim().min(2, 'Parent full name is required'),
  phone: z.string().trim().min(7, 'Valid phone number is required'),
  email: z.string().trim().email('Valid email is required'),
  occupation: z.string().optional(),
  username: z.string().trim().min(3, 'Username must be at least 3 characters'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

const parentEditSchema = z.object({
  fullName: z.string().trim().min(2, 'Parent full name is required'),
  phone: z.string().trim().min(7, 'Valid phone number is required'),
  email: z.string().trim().email('Valid email is required'),
  occupation: z.string().optional(),
});

const teacherRegisterSchema = z.object({
  employeeCode: z.string().trim().min(2, 'Teacher code is required'),
  fullName: z.string().trim().min(2, 'Teacher full name is required'),
  departmentName: z.string().trim().min(2, 'Department is required'),
  designation: z.string().trim().min(2, 'Designation is required'),
  phone: z.string().trim().min(7, 'Phone is required'),
  email: z.string().trim().email('Valid email is required'),
  joiningDate: z.string().min(1, 'Joining date is required'),
  employmentType: z.enum(['Full-Time', 'Part-Time', 'Contract']),
  username: z.string().trim().min(3, 'Teacher username must be at least 3 characters'),
  password: z.string().min(8, 'Teacher password must be at least 8 characters'),
});

const employeeEditSchema = z.object({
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

const timetableSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().trim().min(4, 'Start time required (e.g. 09:00)'),
  endTime: z.string().trim().min(4, 'End time required (e.g. 09:45)'),
  classId: z.string().min(1, 'Class is required'),
  sectionId: z.string().min(1, 'Section is required'),
  subjectId: z.string().min(1, 'Subject is required'),
  teacherEmployeeId: z.string().min(1, 'Teacher is required'),
  roomNo: z.string().trim().min(1, 'Room is required'),
});

const examSchema = z.object({
  name: z.string().trim().min(2, 'Examination name is required'),
  examType: z.string().trim().min(2, 'Exam type is required'),
  startDate: z.string().min(1, 'Start date is required'),
  endDate: z.string().min(1, 'End date is required'),
});

const homeworkSchema = z.object({
  classId: z.string().min(1, 'Class is required'),
  sectionId: z.string().min(1, 'Section is required'),
  subjectId: z.string().min(1, 'Subject is required'),
  title: z.string().trim().min(2, 'Title is required'),
  dueDate: z.string().min(1, 'Due date is required'),
  instructions: z.string().trim().min(3, 'Instructions are required'),
});

const createInvoiceSchema = z.object({
  studentId: z.string().min(1, 'Select a student'),
  title: z.string().trim().min(2, 'Invoice title is required'),
  dueDate: z.string().min(1, 'Due date is required'),
  grossAmount: z.number({ message: 'Enter valid amount' }).positive('Amount must be positive'),
  discountAmount: z.number({ message: 'Enter discount' }).min(0),
});

const editInvoiceSchema = z.object({
  title: z.string().trim().min(2, 'Invoice title is required'),
  dueDate: z.string().min(1, 'Due date is required'),
  grossAmount: z.number({ message: 'Enter valid amount' }).positive('Amount must be positive'),
  discountAmount: z.number({ message: 'Enter discount' }).min(0),
  status: z.enum(['Unpaid', 'Partial', 'Paid', 'Void']),
});

const collectPaymentSchema = z.object({
  amount: z.number({ message: 'Enter valid amount' }).positive('Amount must be positive'),
  paymentMethod: z.enum(['Cash', 'Bank Transfer', 'Cheque', 'Online']),
  referenceNo: z.string().optional(),
});

const noticeSchema = z.object({
  title: z.string().trim().min(3, 'Notice title is required'),
  audienceRole: z.enum(['all', 'teacher', 'student', 'parent', 'hr', 'accountant']),
  body: z.string().trim().min(5, 'Notice body is required'),
});

export function AdminParentsPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [rows, setRows] = useState<ParentDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<ParentDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ParentDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof parentRegisterSchema>>({
    resolver: zodResolver(parentRegisterSchema),
  });

  const editForm = useForm<z.infer<typeof parentEditSchema>>({
    resolver: zodResolver(parentEditSchema),
  });

  const loadParents = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await studentsService.listParents({
        page: 1,
        pageSize: 50,
        search: debouncedSearch || undefined,
      });
      setRows(res.items);
    } catch (err) {
      setRows([]);
      setApiError((err as { message?: string })?.message || 'Failed to load parents.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch]);

  useEffect(() => {
    void loadParents();
  }, [loadParents]);

  const onRegisterParent = async (values: z.infer<typeof parentRegisterSchema>) => {
    try {
      await studentsService.createParent({
        fullName: values.fullName,
        phone: values.phone,
        email: values.email,
        occupation: values.occupation,
        portalLogin: {
          username: values.username,
          password: values.password,
        },
      });
      setModalOpen(false);
      reset();
      pushToast({
        variant: 'success',
        title: 'Parent & Portal Login Created',
        description: `Parent username "${values.username}" issued for ${values.fullName}.`,
      });
      void loadParents();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Registration Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const openEdit = (p: ParentDto) => {
    setEditTarget(p);
    editForm.reset({
      fullName: p.fullName,
      phone: p.phone,
      email: p.email,
      occupation: p.occupation ?? '',
    });
  };

  const onUpdateParent = async (values: z.infer<typeof parentEditSchema>) => {
    if (!editTarget) return;
    try {
      await studentsService.updateParent(editTarget.id, values);
      setEditTarget(null);
      pushToast({ variant: 'success', title: 'Parent Profile Updated' });
      void loadParents();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Update Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const onDeleteParent = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await studentsService.deleteParent(deleteTarget.id);
      setDeleteTarget(null);
      pushToast({ variant: 'success', title: 'Parent Removed' });
      void loadParents();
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

  const cols: DataColumn<ParentDto>[] = [
    { key: 'fullName', header: 'Parent / Guardian', render: (p) => p.fullName },
    { key: 'phone', header: 'Phone', render: (p) => p.phone },
    { key: 'email', header: 'Email', render: (p) => p.email },
    { key: 'children', header: 'Linked Children', align: 'right', render: (p) => p.linkedStudentCount },
    {
      key: 'actions',
      header: 'Actions',
      render: (p) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEdit(p)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(p)}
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
      expectedRole="admin"
      title="Parent Management"
      subtitle="Guardian accounts, multi-child relationships, and Parent Portal username/password issuance"
      actions={
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Register Parent &amp; Login
        </button>
      }
    >
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <SearchBar value={search} onChange={setSearch} placeholder="Search parent name or phone..." />
      </div>
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadParents()}
        emptyTitle="No parent accounts recorded"
        emptyDescription="Guardian accounts and Parent Portal credentials issued by the School Admin will appear here."
      />

      <FormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Register Parent & Issue Portal Login"
        subtitle="School Admin creates the guardian profile and Parent Portal username & password"
      >
        <form onSubmit={handleSubmit(onRegisterParent)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="pr-name" label="Guardian Full Name" required registration={register('fullName')} error={errors.fullName} />
            <FormField id="pr-phone" label="Phone Number" required registration={register('phone')} error={errors.phone} />
            <FormField id="pr-email" label="Email" type="email" required registration={register('email')} error={errors.email} />
            <FormField id="pr-occ" label="Occupation" registration={register('occupation')} error={errors.occupation} />
          </div>
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Parent Portal Credentials</span>
              <button
                type="button"
                onClick={() => setValue('password', generateTempPassword(), { shouldValidate: true })}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3 w-3" />
                Generate Password
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField id="pr-username" label="Parent Username" required registration={register('username')} error={errors.username} />
              <FormField id="pr-password" label="Temporary Password" type="text" required registration={register('password')} error={errors.password} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              Create Parent &amp; Login
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal
        isOpen={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Parent: ${editTarget?.fullName ?? ''}`}
      >
        <form onSubmit={editForm.handleSubmit(onUpdateParent)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="ep-name" label="Guardian Full Name" required registration={editForm.register('fullName')} error={editForm.formState.errors.fullName} />
            <FormField id="ep-phone" label="Phone Number" required registration={editForm.register('phone')} error={editForm.formState.errors.phone} />
            <FormField id="ep-email" label="Email" type="email" required registration={editForm.register('email')} error={editForm.formState.errors.email} />
            <FormField id="ep-occ" label="Occupation" registration={editForm.register('occupation')} error={editForm.formState.errors.occupation} />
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
        title={`Delete parent "${deleteTarget?.fullName ?? ''}"?`}
        description="This removes the guardian record and student-parent links."
        confirmLabel="Delete"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDeleteParent()}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function AdminTeachersPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [rows, setRows] = useState<EmployeeDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<EmployeeDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EmployeeDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof teacherRegisterSchema>>({
    resolver: zodResolver(teacherRegisterSchema),
    defaultValues: {
      departmentName: 'Academics',
      designation: 'Teacher',
      employmentType: 'Full-Time',
    },
  });

  const editForm = useForm<z.infer<typeof employeeEditSchema>>({
    resolver: zodResolver(employeeEditSchema),
  });

  const loadTeachers = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await hrService.listEmployees({
        page: 1,
        pageSize: 50,
        search: debouncedSearch || undefined,
      });
      setRows(res.items);
    } catch (err) {
      setRows([]);
      setApiError((err as { message?: string })?.message || 'Failed to load teachers.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch]);

  useEffect(() => {
    void loadTeachers();
  }, [loadTeachers]);

  const onRegisterTeacher = async (values: z.infer<typeof teacherRegisterSchema>) => {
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
        portalLogin: {
          username: values.username,
          password: values.password,
          role: 'teacher',
        },
      });
      setModalOpen(false);
      reset({
        departmentName: 'Academics',
        designation: 'Teacher',
        employmentType: 'Full-Time',
      });
      pushToast({
        variant: 'success',
        title: 'Teacher & Login Provisioned',
        description: `Teacher username "${values.username}" issued for ${values.fullName}.`,
      });
      void loadTeachers();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Teacher Registration Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const openEdit = (e: EmployeeDto) => {
    setEditTarget(e);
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

  const onUpdateTeacher = async (values: z.infer<typeof employeeEditSchema>) => {
    if (!editTarget) return;
    try {
      await hrService.updateEmployee(editTarget.id, values);
      setEditTarget(null);
      pushToast({ variant: 'success', title: 'Teacher Updated' });
      void loadTeachers();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Update Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const onDeleteTeacher = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await hrService.deleteEmployee(deleteTarget.id);
      setDeleteTarget(null);
      pushToast({ variant: 'success', title: 'Teacher Deleted' });
      void loadTeachers();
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
    { key: 'code', header: 'Code', render: (e) => <span className="font-mono text-xs">{e.employeeCode}</span> },
    { key: 'name', header: 'Teacher Name', render: (e) => e.fullName },
    { key: 'dept', header: 'Department', render: (e) => e.departmentName },
    { key: 'designation', header: 'Designation', render: (e) => e.designation },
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
      expectedRole="admin"
      title="Teacher Management"
      subtitle="Faculty directory and School Admin credential issuance for Teacher Portal logins"
      actions={
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Register Teacher &amp; Login
        </button>
      }
    >
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <SearchBar value={search} onChange={setSearch} placeholder="Search faculty..." />
      </div>
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadTeachers()}
        emptyTitle="No teacher profiles recorded"
        emptyDescription="Teachers registered by the School Admin with their portal usernames & passwords will appear here."
      />

      <FormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Register Teacher & Issue Portal Login"
        subtitle="School Admin creates the teacher profile and Teacher Portal username & password"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit(onRegisterTeacher)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="t-code" label="Teacher / Employee Code" required registration={register('employeeCode')} error={errors.employeeCode} />
            <FormField id="t-name" label="Full Name" required registration={register('fullName')} error={errors.fullName} />
            <FormField id="t-dept" label="Department" required registration={register('departmentName')} error={errors.departmentName} />
            <FormField id="t-desig" label="Designation" required registration={register('designation')} error={errors.designation} />
            <FormField id="t-phone" label="Phone" required registration={register('phone')} error={errors.phone} />
            <FormField id="t-email" label="Email" type="email" required registration={register('email')} error={errors.email} />
            <DatePickerField id="t-join" label="Joining Date" required registration={register('joiningDate')} error={errors.joiningDate} />
            <SelectField
              id="t-type"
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
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Teacher Portal Credentials</span>
              <button
                type="button"
                onClick={() => setValue('password', generateTempPassword(), { shouldValidate: true })}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3 w-3" />
                Generate Password
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField id="t-username" label="Teacher Username" required registration={register('username')} error={errors.username} />
              <FormField id="t-password" label="Temporary Password" type="text" required registration={register('password')} error={errors.password} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              Register Teacher &amp; Login
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal
        isOpen={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Teacher: ${editTarget?.fullName ?? ''}`}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={editForm.handleSubmit(onUpdateTeacher)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="et-code" label="Teacher / Employee Code" required registration={editForm.register('employeeCode')} error={editForm.formState.errors.employeeCode} />
            <FormField id="et-name" label="Full Name" required registration={editForm.register('fullName')} error={editForm.formState.errors.fullName} />
            <FormField id="et-dept" label="Department" required registration={editForm.register('departmentName')} error={editForm.formState.errors.departmentName} />
            <FormField id="et-desig" label="Designation" required registration={editForm.register('designation')} error={editForm.formState.errors.designation} />
            <FormField id="et-phone" label="Phone" required registration={editForm.register('phone')} error={editForm.formState.errors.phone} />
            <FormField id="et-email" label="Email" type="email" required registration={editForm.register('email')} error={editForm.formState.errors.email} />
            <DatePickerField id="et-join" label="Joining Date" required registration={editForm.register('joiningDate')} error={editForm.formState.errors.joiningDate} />
            <SelectField
              id="et-type"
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
              id="et-status"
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
        title={`Delete teacher "${deleteTarget?.fullName ?? ''}"?`}
        description="This removes the employee profile and cleans up assigned timetable slots."
        confirmLabel="Delete"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDeleteTeacher()}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function AdminAttendancePage() {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [rows, setRows] = useState<AttendanceRecordDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const data = await attendanceService.listStudentAttendance({ date });
      setRows(data);
    } catch (err) {
      setRows([]);
      setApiError((err as { message?: string })?.message || 'Failed to load attendance.');
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  const cols: DataColumn<AttendanceRecordDto>[] = [
    { key: 'adm', header: 'Admission No', render: (a) => a.admissionNo },
    { key: 'student', header: 'Student', render: (a) => a.studentName },
    { key: 'class', header: 'Class', render: (a) => `${a.className} · ${a.sectionName}` },
    { key: 'status', header: 'Status', render: (a) => a.status },
    { key: 'remarks', header: 'Remarks', render: (a) => a.remarks || '—' },
  ];

  return (
    <DashboardLayout
      expectedRole="admin"
      title="Attendance Overview"
      subtitle="Daily student attendance logs and duplicate-prevention enforcement"
    >
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="text-xs font-medium text-slate-600">
          Attendance Date
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="ml-2 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
          />
        </label>
      </div>
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadAttendance()}
        emptyTitle="No attendance entries for selected date"
        emptyDescription="Attendance records marked by class teachers or administrators will appear here."
      />
    </DashboardLayout>
  );
}

const DAY_OPTIONS = [
  { value: '0', label: 'Sunday' },
  { value: '1', label: 'Monday' },
  { value: '2', label: 'Tuesday' },
  { value: '3', label: 'Wednesday' },
  { value: '4', label: 'Thursday' },
  { value: '5', label: 'Friday' },
  { value: '6', label: 'Saturday' },
];

export function AdminTimetablePage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [rows, setRows] = useState<TimetableSlotDto[]>([]);
  const [classes, setClasses] = useState<ClassRoomDto[]>([]);
  const [sections, setSections] = useState<SectionDto[]>([]);
  const [subjects, setSubjects] = useState<SubjectDto[]>([]);
  const [teachers, setTeachers] = useState<EmployeeDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<TimetableSlotDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TimetableSlotDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const form = useForm<z.infer<typeof timetableSchema>>({
    resolver: zodResolver(timetableSchema),
    defaultValues: { dayOfWeek: 0, startTime: '09:00', endTime: '09:45', roomNo: '101' },
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [slots, cls, secs, subs, emps] = await Promise.all([
        academicsService.listTimetable(),
        academicsService.listClasses(),
        academicsService.listSections(),
        academicsService.listSubjects(),
        hrService.listEmployees({ page: 1, pageSize: 100 }),
      ]);
      setRows(slots);
      setClasses(cls);
      setSections(secs);
      setSubjects(subs);
      setTeachers(emps.items);
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load timetable.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditTarget(null);
    form.reset({
      dayOfWeek: 0,
      startTime: '09:00',
      endTime: '09:45',
      classId: classes[0]?.id ?? '',
      sectionId: sections[0]?.id ?? '',
      subjectId: subjects[0]?.id ?? '',
      teacherEmployeeId: teachers[0]?.id ?? '',
      roomNo: '101',
    });
    setModalOpen(true);
  };

  const openEdit = (slot: TimetableSlotDto) => {
    const matchedClass = classes.find((c) => c.name === slot.className);
    const matchedSection = sections.find(
      (s) => s.name === slot.sectionName && (!matchedClass || s.classId === matchedClass.id),
    );
    const matchedSubject = subjects.find((s) => s.name === slot.subjectName);
    const matchedTeacher = teachers.find((t) => t.fullName === slot.teacherName);

    setEditTarget(slot);
    form.reset({
      dayOfWeek: slot.dayOfWeek,
      startTime: slot.startTime,
      endTime: slot.endTime,
      classId: matchedClass?.id ?? classes[0]?.id ?? '',
      sectionId: matchedSection?.id ?? sections[0]?.id ?? '',
      subjectId: matchedSubject?.id ?? subjects[0]?.id ?? '',
      teacherEmployeeId: matchedTeacher?.id ?? teachers[0]?.id ?? '',
      roomNo: slot.roomNo,
    });
    setModalOpen(true);
  };

  const onSave = async (values: z.infer<typeof timetableSchema>) => {
    try {
      if (editTarget) {
        await academicsService.updateTimetableSlot(editTarget.id, values);
        pushToast({ variant: 'success', title: 'Timetable Slot Updated' });
      } else {
        await academicsService.createTimetableSlot(values);
        pushToast({ variant: 'success', title: 'Timetable Slot Created' });
      }
      setModalOpen(false);
      setEditTarget(null);
      void loadData();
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
      await academicsService.deleteTimetableSlot(deleteTarget.id);
      setDeleteTarget(null);
      pushToast({ variant: 'success', title: 'Timetable Slot Deleted' });
      void loadData();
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

  const selectedClassId = form.watch('classId');
  const filteredSections = selectedClassId
    ? sections.filter((s) => s.classId === selectedClassId)
    : sections;

  const cols: DataColumn<TimetableSlotDto>[] = [
    { key: 'day', header: 'Day', render: (t) => t.dayLabel },
    { key: 'time', header: 'Time', render: (t) => `${t.startTime} - ${t.endTime}` },
    { key: 'class', header: 'Class / Section', render: (t) => `${t.className} · ${t.sectionName}` },
    { key: 'subject', header: 'Subject', render: (t) => t.subjectName },
    { key: 'teacher', header: 'Teacher', render: (t) => t.teacherName },
    { key: 'room', header: 'Room', render: (t) => t.roomNo },
    {
      key: 'actions',
      header: 'Actions',
      render: (t) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEdit(t)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(t)}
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
      expectedRole="admin"
      title="Class Routine & Timetable"
      subtitle="Weekly teaching periods across classes, sections, and assigned teachers"
      actions={
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add Period Slot
        </button>
      }
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadData()}
        emptyTitle="No timetable slots configured"
        emptyDescription="Assign weekly schedule periods once classes, subjects, and teachers exist."
      />

      <FormModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditTarget(null);
        }}
        title={editTarget ? 'Edit Timetable Slot' : 'Add Timetable Slot'}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={form.handleSubmit(onSave)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <SelectField
              id="tt-day"
              label="Day of Week"
              required
              options={DAY_OPTIONS}
              registration={form.register('dayOfWeek', { valueAsNumber: true })}
              error={form.formState.errors.dayOfWeek}
            />
            <FormField id="tt-start" label="Start Time" required placeholder="09:00" registration={form.register('startTime')} error={form.formState.errors.startTime} />
            <FormField id="tt-end" label="End Time" required placeholder="09:45" registration={form.register('endTime')} error={form.formState.errors.endTime} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              id="tt-class"
              label="Class"
              required
              options={classes.map((c) => ({ value: c.id, label: c.name }))}
              registration={form.register('classId')}
              error={form.formState.errors.classId}
            />
            <SelectField
              id="tt-section"
              label="Section"
              required
              options={filteredSections.map((s) => ({ value: s.id, label: `${s.className} · ${s.name}` }))}
              registration={form.register('sectionId')}
              error={form.formState.errors.sectionId}
            />
            <SelectField
              id="tt-subject"
              label="Subject"
              required
              options={subjects.map((s) => ({ value: s.id, label: `${s.code} - ${s.name}` }))}
              registration={form.register('subjectId')}
              error={form.formState.errors.subjectId}
            />
            <SelectField
              id="tt-teacher"
              label="Teacher"
              required
              options={teachers.map((t) => ({ value: t.id, label: `${t.fullName} (${t.employeeCode})` }))}
              registration={form.register('teacherEmployeeId')}
              error={form.formState.errors.teacherEmployeeId}
            />
          </div>
          <FormField id="tt-room" label="Room Number" required registration={form.register('roomNo')} error={form.formState.errors.roomNo} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={form.formState.isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              {editTarget ? 'Save Changes' : 'Create Slot'}
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        variant="danger"
        title="Delete timetable slot?"
        description={`Remove ${deleteTarget?.dayLabel ?? ''} (${deleteTarget?.startTime ?? ''}) ${deleteTarget?.subjectName ?? ''}?`}
        confirmLabel="Delete"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDelete()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function AdminExamsPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [rows, setRows] = useState<ExaminationDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<ExaminationDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExaminationDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const form = useForm<z.infer<typeof examSchema>>({
    resolver: zodResolver(examSchema),
    defaultValues: { examType: 'Terminal' },
  });

  const loadExams = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const data = await examsService.listExaminations();
      setRows(data);
    } catch (err) {
      setRows([]);
      setApiError((err as { message?: string })?.message || 'Failed to load examinations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  const openCreate = () => {
    setEditTarget(null);
    form.reset({ name: '', examType: 'Terminal', startDate: '', endDate: '' });
    setModalOpen(true);
  };

  const openEdit = (e: ExaminationDto) => {
    setEditTarget(e);
    form.reset({
      name: e.name,
      examType: e.examType,
      startDate: e.startDate,
      endDate: e.endDate,
    });
    setModalOpen(true);
  };

  const onSave = async (values: z.infer<typeof examSchema>) => {
    try {
      if (editTarget) {
        await examsService.updateExamination(editTarget.id, values);
        pushToast({ variant: 'success', title: 'Examination Updated' });
      } else {
        await examsService.createExamination(values);
        pushToast({ variant: 'success', title: 'Examination Created' });
      }
      setModalOpen(false);
      setEditTarget(null);
      void loadExams();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Save Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const onPublish = async (exam: ExaminationDto) => {
    try {
      await examsService.publishResults(exam.id);
      pushToast({ variant: 'success', title: 'Results Published', description: `${exam.name} is now visible to students & parents.` });
      void loadExams();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Publish Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const onDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await examsService.deleteExamination(deleteTarget.id);
      setDeleteTarget(null);
      pushToast({ variant: 'success', title: 'Examination Deleted' });
      void loadExams();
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

  const cols: DataColumn<ExaminationDto>[] = [
    { key: 'name', header: 'Examination', render: (e) => e.name },
    { key: 'type', header: 'Type', render: (e) => e.examType },
    { key: 'dates', header: 'Schedule', render: (e) => `${formatDateShort(e.startDate)} – ${formatDateShort(e.endDate)}` },
    { key: 'status', header: 'Workflow State', render: (e) => e.status },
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
          {e.status !== 'Published' && (
            <button
              type="button"
              onClick={() => void onPublish(e)}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-white px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
            >
              <CheckCircle2 className="h-3 w-3" />
              Publish
            </button>
          )}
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
      expectedRole="admin"
      title="Examinations & Results"
      subtitle="Configure exam schedules, review marks, and publish official student results"
      actions={
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Schedule Examination
        </button>
      }
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadExams()}
        emptyTitle="No examinations scheduled"
        emptyDescription="Create an examination schedule to enable teacher marks entry and result publishing."
      />

      <FormModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditTarget(null);
        }}
        title={editTarget ? 'Edit Examination' : 'Schedule Examination'}
      >
        <form onSubmit={form.handleSubmit(onSave)} className="space-y-4">
          <FormField id="ex-name" label="Examination Name" required placeholder="e.g. First Terminal Exam 2082" registration={form.register('name')} error={form.formState.errors.name} />
          <SelectField
            id="ex-type"
            label="Exam Type"
            required
            options={[
              { value: 'Terminal', label: 'Terminal' },
              { value: 'Unit Test', label: 'Unit Test' },
              { value: 'Final', label: 'Final / Annual' },
              { value: 'Practical', label: 'Practical' },
            ]}
            registration={form.register('examType')}
            error={form.formState.errors.examType}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <DatePickerField id="ex-start" label="Start Date" required registration={form.register('startDate')} error={form.formState.errors.startDate} />
            <DatePickerField id="ex-end" label="End Date" required registration={form.register('endDate')} error={form.formState.errors.endDate} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={form.formState.isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              {editTarget ? 'Save Changes' : 'Create Examination'}
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        variant="danger"
        title={`Delete examination "${deleteTarget?.name ?? ''}"?`}
        description="This removes the examination schedule and all linked marks."
        confirmLabel="Delete"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDelete()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function AdminHomeworkPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [rows, setRows] = useState<HomeworkDto[]>([]);
  const [classes, setClasses] = useState<ClassRoomDto[]>([]);
  const [sections, setSections] = useState<SectionDto[]>([]);
  const [subjects, setSubjects] = useState<SubjectDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<HomeworkDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<HomeworkDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const form = useForm<z.infer<typeof homeworkSchema>>({
    resolver: zodResolver(homeworkSchema),
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [hws, cls, secs, subs] = await Promise.all([
        academicsService.listHomework(),
        academicsService.listClasses(),
        academicsService.listSections(),
        academicsService.listSubjects(),
      ]);
      setRows(hws);
      setClasses(cls);
      setSections(secs);
      setSubjects(subs);
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load homework.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditTarget(null);
    form.reset({
      classId: classes[0]?.id ?? '',
      sectionId: sections[0]?.id ?? '',
      subjectId: subjects[0]?.id ?? '',
      title: '',
      dueDate: '',
      instructions: '',
    });
    setModalOpen(true);
  };

  const openEdit = (hw: HomeworkDto) => {
    const matchedClass = classes.find((c) => c.name === hw.className);
    const matchedSection = sections.find(
      (s) => s.name === hw.sectionName && (!matchedClass || s.classId === matchedClass.id),
    );
    const matchedSubject = subjects.find((s) => s.name === hw.subjectName);

    setEditTarget(hw);
    form.reset({
      classId: matchedClass?.id ?? classes[0]?.id ?? '',
      sectionId: matchedSection?.id ?? sections[0]?.id ?? '',
      subjectId: matchedSubject?.id ?? subjects[0]?.id ?? '',
      title: hw.title,
      dueDate: hw.dueDate,
      instructions: hw.instructions,
    });
    setModalOpen(true);
  };

  const onSave = async (values: z.infer<typeof homeworkSchema>) => {
    try {
      if (editTarget) {
        await academicsService.updateHomework(editTarget.id, values);
        pushToast({ variant: 'success', title: 'Homework Updated' });
      } else {
        await academicsService.createHomework(values);
        pushToast({ variant: 'success', title: 'Homework Posted' });
      }
      setModalOpen(false);
      setEditTarget(null);
      void loadData();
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
      await academicsService.deleteHomework(deleteTarget.id);
      setDeleteTarget(null);
      pushToast({ variant: 'success', title: 'Homework Deleted' });
      void loadData();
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

  const selectedClassId = form.watch('classId');
  const filteredSections = selectedClassId
    ? sections.filter((s) => s.classId === selectedClassId)
    : sections;

  const cols: DataColumn<HomeworkDto>[] = [
    { key: 'title', header: 'Title', render: (h) => h.title },
    { key: 'class', header: 'Class', render: (h) => `${h.className} · ${h.sectionName}` },
    { key: 'subject', header: 'Subject', render: (h) => h.subjectName },
    { key: 'due', header: 'Due Date', render: (h) => formatDateShort(h.dueDate) },
    {
      key: 'actions',
      header: 'Actions',
      render: (h) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEdit(h)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(h)}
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
      expectedRole="admin"
      title="Homework & Assignments"
      subtitle="School-wide oversight of teacher homework and assignment deadlines"
      actions={
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Post Homework
        </button>
      }
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadData()}
        emptyTitle="No homework posted"
        emptyDescription="Homework created by teachers or administrators for classes will appear here."
      />

      <FormModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditTarget(null);
        }}
        title={editTarget ? 'Edit Homework' : 'Post Homework'}
      >
        <form onSubmit={form.handleSubmit(onSave)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <SelectField id="ahw-class" label="Class" required options={classes.map((c) => ({ value: c.id, label: c.name }))} registration={form.register('classId')} error={form.formState.errors.classId} />
            <SelectField id="ahw-sec" label="Section" required options={filteredSections.map((s) => ({ value: s.id, label: `${s.className} · ${s.name}` }))} registration={form.register('sectionId')} error={form.formState.errors.sectionId} />
            <SelectField id="ahw-sub" label="Subject" required options={subjects.map((s) => ({ value: s.id, label: s.name }))} registration={form.register('subjectId')} error={form.formState.errors.subjectId} />
          </div>
          <FormField id="ahw-title" label="Homework Title" required registration={form.register('title')} error={form.formState.errors.title} />
          <DatePickerField id="ahw-due" label="Due Date" required registration={form.register('dueDate')} error={form.formState.errors.dueDate} />
          <TextareaField id="ahw-inst" label="Instructions" rows={3} required registration={form.register('instructions')} error={form.formState.errors.instructions} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={form.formState.isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              {editTarget ? 'Save Changes' : 'Publish Homework'}
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        variant="danger"
        title={`Delete homework "${deleteTarget?.title ?? ''}"?`}
        description="This permanently removes the assignment."
        confirmLabel="Delete"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDelete()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function AdminFinancePage() {
  const { schoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const [rows, setRows] = useState<StudentFeeInvoiceDto[]>([]);
  const [students, setStudents] = useState<StudentDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<StudentFeeInvoiceDto | null>(null);
  const [payTarget, setPayTarget] = useState<StudentFeeInvoiceDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudentFeeInvoiceDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const createForm = useForm<z.infer<typeof createInvoiceSchema>>({
    resolver: zodResolver(createInvoiceSchema),
    defaultValues: { discountAmount: 0 },
  });
  const editForm = useForm<z.infer<typeof editInvoiceSchema>>({
    resolver: zodResolver(editInvoiceSchema),
  });
  const payForm = useForm<z.infer<typeof collectPaymentSchema>>({
    resolver: zodResolver(collectPaymentSchema),
    defaultValues: { paymentMethod: 'Cash' },
  });

  const loadFinance = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [invRes, stuRes] = await Promise.all([
        financeService.listInvoices({ page: 1, pageSize: 50 }),
        studentsService.listStudents({ page: 1, pageSize: 100 }),
      ]);
      setRows(invRes.items);
      setStudents(stuRes.items);
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load invoices.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFinance();
  }, [loadFinance]);

  const onCreateInvoice = async (values: z.infer<typeof createInvoiceSchema>) => {
    try {
      await financeService.createInvoice(values);
      setCreateOpen(false);
      createForm.reset({ discountAmount: 0 });
      pushToast({ variant: 'success', title: 'Invoice Created' });
      void loadFinance();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Create Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const openEdit = (inv: StudentFeeInvoiceDto) => {
    setEditTarget(inv);
    editForm.reset({
      title: inv.title,
      dueDate: inv.dueDate,
      grossAmount: inv.grossAmount,
      discountAmount: inv.discountAmount,
      status: inv.status,
    });
  };

  const onUpdateInvoice = async (values: z.infer<typeof editInvoiceSchema>) => {
    if (!editTarget) return;
    try {
      await financeService.updateInvoice(editTarget.id, values);
      setEditTarget(null);
      pushToast({ variant: 'success', title: 'Invoice Updated' });
      void loadFinance();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Update Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const openCollect = (inv: StudentFeeInvoiceDto) => {
    setPayTarget(inv);
    payForm.reset({
      amount: inv.balanceAmount,
      paymentMethod: 'Cash',
      referenceNo: '',
    });
  };

  const onCollectPayment = async (values: z.infer<typeof collectPaymentSchema>) => {
    if (!payTarget) return;
    try {
      const receipt = await financeService.collectPayment({
        invoiceId: payTarget.id,
        amount: values.amount,
        paymentMethod: values.paymentMethod,
        referenceNo: values.referenceNo,
      });
      setPayTarget(null);
      pushToast({
        variant: 'success',
        title: 'Payment Recorded',
        description: `Receipt ${receipt.receiptNo} issued.`,
      });
      void loadFinance();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Payment Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const onDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await financeService.deleteInvoice(deleteTarget.id);
      setDeleteTarget(null);
      pushToast({ variant: 'success', title: 'Invoice Deleted' });
      void loadFinance();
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

  const cols: DataColumn<StudentFeeInvoiceDto>[] = [
    { key: 'inv', header: 'Invoice No', render: (i) => <span className="font-mono text-xs">{i.invoiceNo}</span> },
    { key: 'student', header: 'Student', render: (i) => `${i.studentName} (${i.admissionNo})` },
    { key: 'title', header: 'Title', render: (i) => i.title },
    { key: 'net', header: 'Net Amount', align: 'right', render: (i) => formatCurrency(i.netAmount, schoolSettings.currencyCode) },
    { key: 'balance', header: 'Balance', align: 'right', render: (i) => formatCurrency(i.balanceAmount, schoolSettings.currencyCode) },
    { key: 'status', header: 'Status', render: (i) => i.status },
    {
      key: 'actions',
      header: 'Actions',
      render: (i) => (
        <div className="flex items-center gap-1.5">
          {i.balanceAmount > 0 && i.status !== 'Void' && (
            <button
              type="button"
              onClick={() => openCollect(i)}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-white px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
            >
              <CreditCard className="h-3 w-3" />
              Collect
            </button>
          )}
          <button
            type="button"
            onClick={() => openEdit(i)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(i)}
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
      expectedRole="admin"
      title="Fees & Financial Oversight"
      subtitle="Monitor fee invoices, payment receipts, pending dues, and expense ledgers"
      actions={
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Generate Invoice
        </button>
      }
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadFinance()}
        emptyTitle="No fee invoices generated"
        emptyDescription="Invoices generated from fee structures and collected receipts will appear here."
      />

      <FormModal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Generate Student Fee Invoice">
        <form onSubmit={createForm.handleSubmit(onCreateInvoice)} className="space-y-4">
          <SelectField
            id="inv-stu"
            label="Student"
            required
            options={students.map((s) => ({ value: s.id, label: `${s.firstName} ${s.lastName} (${s.admissionNo})` }))}
            registration={createForm.register('studentId')}
            error={createForm.formState.errors.studentId}
          />
          <FormField id="inv-title" label="Invoice Title" required placeholder="e.g. Monthly Tuition - Baishakh" registration={createForm.register('title')} error={createForm.formState.errors.title} />
          <div className="grid gap-4 sm:grid-cols-3">
            <DatePickerField id="inv-due" label="Due Date" required registration={createForm.register('dueDate')} error={createForm.formState.errors.dueDate} />
            <FormField id="inv-gross" label="Gross Amount" type="number" step="0.01" required registration={createForm.register('grossAmount', { valueAsNumber: true })} error={createForm.formState.errors.grossAmount} />
            <FormField id="inv-disc" label="Discount" type="number" step="0.01" required registration={createForm.register('discountAmount', { valueAsNumber: true })} error={createForm.formState.errors.discountAmount} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={createForm.formState.isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              Create Invoice
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal isOpen={Boolean(editTarget)} onClose={() => setEditTarget(null)} title={`Edit Invoice ${editTarget?.invoiceNo ?? ''}`}>
        <form onSubmit={editForm.handleSubmit(onUpdateInvoice)} className="space-y-4">
          <FormField id="einv-title" label="Invoice Title" required registration={editForm.register('title')} error={editForm.formState.errors.title} />
          <div className="grid gap-4 sm:grid-cols-2">
            <DatePickerField id="einv-due" label="Due Date" required registration={editForm.register('dueDate')} error={editForm.formState.errors.dueDate} />
            <SelectField
              id="einv-status"
              label="Status"
              required
              options={[
                { value: 'Unpaid', label: 'Unpaid' },
                { value: 'Partial', label: 'Partial' },
                { value: 'Paid', label: 'Paid' },
                { value: 'Void', label: 'Void' },
              ]}
              registration={editForm.register('status')}
              error={editForm.formState.errors.status}
            />
            <FormField id="einv-gross" label="Gross Amount" type="number" step="0.01" required registration={editForm.register('grossAmount', { valueAsNumber: true })} error={editForm.formState.errors.grossAmount} />
            <FormField id="einv-disc" label="Discount" type="number" step="0.01" required registration={editForm.register('discountAmount', { valueAsNumber: true })} error={editForm.formState.errors.discountAmount} />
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

      <FormModal isOpen={Boolean(payTarget)} onClose={() => setPayTarget(null)} title={`Collect Payment: ${payTarget?.invoiceNo ?? ''}`}>
        <form onSubmit={payForm.handleSubmit(onCollectPayment)} className="space-y-4">
          <FormField id="apay-amt" label="Amount Collected" type="number" step="0.01" required registration={payForm.register('amount', { valueAsNumber: true })} error={payForm.formState.errors.amount} />
          <SelectField
            id="apay-method"
            label="Payment Method"
            required
            options={[
              { value: 'Cash', label: 'Cash' },
              { value: 'Bank Transfer', label: 'Bank Transfer' },
              { value: 'Cheque', label: 'Cheque' },
              { value: 'Online', label: 'Online' },
            ]}
            registration={payForm.register('paymentMethod')}
            error={payForm.formState.errors.paymentMethod}
          />
          <FormField id="apay-ref" label="Reference No (Optional)" registration={payForm.register('referenceNo')} error={payForm.formState.errors.referenceNo} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayTarget(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={payForm.formState.isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              Record Payment
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        variant="danger"
        title={`Delete invoice "${deleteTarget?.invoiceNo ?? ''}"?`}
        description="This deletes the fee invoice and its linked payment records."
        confirmLabel="Delete"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDelete()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function AdminNoticesPage() {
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
    defaultValues: { audienceRole: 'all' },
  });

  const loadNotices = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const data = await noticesService.listNotices();
      setRows(data);
    } catch (err) {
      setRows([]);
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
    form.reset({ title: '', audienceRole: 'all', body: '' });
    setModalOpen(true);
  };

  const openEdit = (n: NoticeDto) => {
    setEditTarget(n);
    const validAudience = (['all', 'teacher', 'student', 'parent', 'hr', 'accountant'].includes(n.audienceRole)
      ? n.audienceRole
      : 'all') as z.infer<typeof noticeSchema>['audienceRole'];
    form.reset({ title: n.title, audienceRole: validAudience, body: n.body });
    setModalOpen(true);
  };

  const onSave = async (values: z.infer<typeof noticeSchema>) => {
    try {
      if (editTarget) {
        await noticesService.updateNotice(editTarget.id, values);
        pushToast({ variant: 'success', title: 'Notice Updated' });
      } else {
        await noticesService.createNotice(values);
        pushToast({ variant: 'success', title: 'Notice Published' });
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
      pushToast({ variant: 'success', title: 'Notice Deleted' });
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
    { key: 'title', header: 'Title', render: (n) => n.title },
    { key: 'audience', header: 'Audience', render: (n) => n.audienceRole },
    { key: 'by', header: 'Published By', render: (n) => n.publishedByName },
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
      expectedRole="admin"
      title="Notices & School Events"
      subtitle="Publish announcements across roles and manage school calendar holidays"
      actions={
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Publish Notice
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
        emptyTitle="No notices published"
        emptyDescription="Announcements published for students, parents, teachers, or staff will appear here."
      />

      <FormModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditTarget(null);
        }}
        title={editTarget ? 'Edit Notice' : 'Publish School Notice'}
      >
        <form onSubmit={form.handleSubmit(onSave)} className="space-y-4">
          <FormField id="an-title" label="Notice Title" required registration={form.register('title')} error={form.formState.errors.title} />
          <SelectField
            id="an-aud"
            label="Target Audience"
            required
            options={[
              { value: 'all', label: 'All School Users' },
              { value: 'teacher', label: 'Teachers Only' },
              { value: 'student', label: 'Students Only' },
              { value: 'parent', label: 'Parents Only' },
              { value: 'hr', label: 'HR Only' },
              { value: 'accountant', label: 'Accountant Only' },
            ]}
            registration={form.register('audienceRole')}
            error={form.formState.errors.audienceRole}
          />
          <TextareaField id="an-body" label="Announcement Body" rows={4} required registration={form.register('body')} error={form.formState.errors.body} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={form.formState.isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              {editTarget ? 'Save Changes' : 'Publish Notice'}
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        variant="danger"
        title={`Delete notice "${deleteTarget?.title ?? ''}"?`}
        description="This removes the notice from all school dashboards."
        confirmLabel="Delete"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDelete()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function AdminReportsPage() {
  const reports = [
    { title: 'Student Enrollment Report', desc: 'Class/section enrollment breakdown by academic year', icon: Users },
    { title: 'Monthly Attendance Report', desc: 'Student and staff attendance percentage summaries', icon: ClipboardCheck },
    { title: 'Examination Performance Report', desc: 'Pass rates, subject averages, and grade distributions', icon: FileSpreadsheet },
    { title: 'Fee Collection & Dues Report', desc: 'Daily collection totals, pending balances, and expense summary', icon: Wallet },
    { title: 'Homework Completion Report', desc: 'Assignment submission coverage across classes', icon: NotebookPen },
    { title: 'Academic Curriculum Report', desc: 'Subjects and teacher workload assignments', icon: BookOpen },
    { title: 'Timetable Utilization Report', desc: 'Room and faculty period allocation matrix', icon: CalendarClock },
    { title: 'Notice Delivery Audit', desc: 'Published announcements by role audience', icon: Bell },
  ];
  return (
    <DashboardLayout
      expectedRole="admin"
      title="Reports & Analytics"
      subtitle="Database-backed school reports with date, session, and class filters"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {reports.map((rep) => {
          const Icon = rep.icon;
          return (
            <div key={rep.title} className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0a3b54]/10 text-[#0a3b54]">
                  <Icon className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900">{rep.title}</h3>
              </div>
              <p className="mt-2.5 text-xs text-slate-600">{rep.desc}</p>
            </div>
          );
        })}
      </div>
      <EmptyState
        icon={<BarChart3 className="h-5 w-5" />}
        title="Live PostgreSQL Reporting Ready"
        description="School metrics, attendance registers, fee ledgers, and exam mark sheets aggregate directly from your connected Supabase database."
      />
    </DashboardLayout>
  );
}

export function AdminHrPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [rows, setRows] = useState<EmployeeDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<EmployeeDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EmployeeDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const editForm = useForm<z.infer<typeof employeeEditSchema>>({
    resolver: zodResolver(employeeEditSchema),
  });

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await hrService.listEmployees({
        page: 1,
        pageSize: 50,
        search: debouncedSearch || undefined,
      });
      setRows(res.items);
    } catch (err) {
      setRows([]);
      setApiError((err as { message?: string })?.message || 'Failed to load staff directory.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch]);

  useEffect(() => {
    void loadEmployees();
  }, [loadEmployees]);

  const openEdit = (e: EmployeeDto) => {
    setEditTarget(e);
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

  const onUpdate = async (values: z.infer<typeof employeeEditSchema>) => {
    if (!editTarget) return;
    try {
      await hrService.updateEmployee(editTarget.id, values);
      setEditTarget(null);
      pushToast({ variant: 'success', title: 'Staff Profile Updated' });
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
      pushToast({ variant: 'success', title: 'Staff Record Deleted' });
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
    { key: 'name', header: 'Staff Name', render: (e) => e.fullName },
    { key: 'dept', header: 'Department', render: (e) => e.departmentName },
    { key: 'desig', header: 'Designation', render: (e) => e.designation },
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
      expectedRole="admin"
      title="Staff & HR Oversight"
      subtitle="School-wide employee directory, departments, and leave approvals"
    >
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <SearchBar value={search} onChange={setSearch} placeholder="Search employee code, name, or department..." />
      </div>
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadEmployees()}
        emptyTitle="No staff profiles recorded"
        emptyDescription="Employees onboarded via HR Management will appear here."
      />

      <FormModal isOpen={Boolean(editTarget)} onClose={() => setEditTarget(null)} title={`Edit Staff: ${editTarget?.fullName ?? ''}`} maxWidthClass="max-w-2xl">
        <form onSubmit={editForm.handleSubmit(onUpdate)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="ahr-code" label="Employee Code" required registration={editForm.register('employeeCode')} error={editForm.formState.errors.employeeCode} />
            <FormField id="ahr-name" label="Full Name" required registration={editForm.register('fullName')} error={editForm.formState.errors.fullName} />
            <FormField id="ahr-dept" label="Department" required registration={editForm.register('departmentName')} error={editForm.formState.errors.departmentName} />
            <FormField id="ahr-desig" label="Designation" required registration={editForm.register('designation')} error={editForm.formState.errors.designation} />
            <FormField id="ahr-phone" label="Phone" required registration={editForm.register('phone')} error={editForm.formState.errors.phone} />
            <FormField id="ahr-email" label="Email" type="email" required registration={editForm.register('email')} error={editForm.formState.errors.email} />
            <DatePickerField id="ahr-join" label="Joining Date" required registration={editForm.register('joiningDate')} error={editForm.formState.errors.joiningDate} />
            <SelectField
              id="ahr-type"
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
              id="ahr-status"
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
        title={`Delete staff "${deleteTarget?.fullName ?? ''}"?`}
        description="This removes the employee profile from the school directory."
        confirmLabel="Delete"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDelete()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
