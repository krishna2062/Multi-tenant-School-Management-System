import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  BarChart3,
  Bell,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Download,
  FileSpreadsheet,
  KeyRound,
  Layers,
  LayoutGrid,
  List,
  NotebookPen,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  TrendingDown,
  Users,
  Wallet,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { StatCard } from '../../components/dashboard/StatCard';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { SearchBar } from '../../components/tables/SearchBar';
import { EmptyState } from '../../components/common/StateViews';
import { FormModal } from '../../components/common/FormModal';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { ToastContainer } from '../../components/common/ToastContainer';
import { Avatar } from '../../components/common/Avatar';
import { WeeklyTimetableTable } from '../../components/common/WeeklyTimetableTable';
import { PrintableBillModal, type PrintableBillData } from '../../components/print/PrintableBillModal';
import { PrintableResultModal } from '../../components/print/PrintableResultModal';
import { BulkInvoiceModal } from '../../components/finance/BulkInvoiceModal';
import {
  DatePickerField,
  FormField,
  SelectField,
  TextareaField,
} from '../../components/forms/FormFields';
import { ImageUploadField } from '../../components/forms/ImageUploadField';
import { MarksEntryPanel } from '../shared/MarksEntryPanel';
import { useDebounce } from '../../hooks/useDebounce';
import { useToastState } from '../../hooks/useToast';
import { downloadCsv } from '../../lib/csvExport';
import { academicsService } from '../../services/academicsService';
import { attendanceService } from '../../services/attendanceService';
import { examsService } from '../../services/examsService';
import { financeService } from '../../services/financeService';
import { hrService } from '../../services/hrService';
import { noticesService } from '../../services/noticesService';
import { schoolService } from '../../services/schoolService';
import { studentsService } from '../../services/studentsService';
import type {
  AttendanceRecordDto,
  ClassRoomDto,
  EmployeeDto,
  ExaminationDto,
  ExamResultDto,
  ExpenseRecordDto,
  FinanceSummaryDto,
  HomeworkDto,
  NoticeDto,
  ParentDto,
  SectionDto,
  StudentDto,
  StudentFeeInvoiceDto,
  StudentFeeLedgerDto,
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
  portalRole: z.enum(['teacher', 'hr', 'accountant', 'exam_section', '']).optional(),
});

const staffRegisterSchema = z
  .object({
    employeeCode: z.string().trim().min(2, 'Employee code is required'),
    fullName: z.string().trim().min(2, 'Full name is required'),
    departmentName: z.string().trim().min(2, 'Department is required'),
    designation: z.string().trim().min(2, 'Designation / Role title is required'),
    phone: z.string().trim().min(7, 'Phone is required'),
    email: z.string().trim().email('Valid email is required'),
    joiningDate: z.string().min(1, 'Joining date is required'),
    employmentType: z.enum(['Full-Time', 'Part-Time', 'Contract']),
    portalRoleChoice: z.enum(['hr', 'accountant', 'exam_section', 'teacher', 'none']),
    username: z.string().optional(),
    password: z.string().optional(),
    mustChangePassword: z.boolean(),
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

const staffPortalLoginSchema = z
  .object({
    role: z.enum(['hr', 'accountant', 'exam_section', 'teacher']),
    username: z.string().trim().min(3, 'Username must be at least 3 characters'),
    password: z.string().optional(),
    hasExistingLogin: z.boolean().optional(),
    mustChangePassword: z.boolean(),
  })
  .superRefine((data, ctx) => {
    if ((!data.hasExistingLogin || (data.password && data.password.length > 0)) && (!data.password || data.password.length < 8)) {
      ctx.addIssue({
        code: 'custom',
        path: ['password'],
        message: 'Password must be at least 8 characters',
      });
    }
  });

const adminExpenseSchema = z.object({
  category: z.string().trim().min(2, 'Category is required'),
  title: z.string().trim().min(2, 'Expense title is required'),
  amount: z.number({ message: 'Enter valid amount' }).positive('Amount must be positive'),
  expenseDate: z.string().min(1, 'Expense date is required'),
  vendorName: z.string().trim().min(2, 'Vendor / Payee is required'),
  paymentMethod: z.enum(['Cash', 'Bank Transfer', 'Cheque']),
});

const STAFF_ROLE_LABELS: Record<'teacher' | 'hr' | 'accountant' | 'exam_section', string> = {
  hr: 'HR Manager',
  accountant: 'Accountant',
  exam_section: 'Exam Section',
  teacher: 'Teacher',
};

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
  audienceRole: z.enum(['all', 'teacher', 'student', 'parent', 'hr', 'accountant', 'exam_section']),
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
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [editPhotoUrl, setEditPhotoUrl] = useState<string | null>(null);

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
        photoUrl,
        portalLogin: {
          username: values.username,
          password: values.password,
        },
      });
      setModalOpen(false);
      setPhotoUrl(null);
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
    setEditPhotoUrl(p.photoUrl ?? null);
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
      await studentsService.updateParent(editTarget.id, {
        ...values,
        photoUrl: editPhotoUrl,
      });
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
    {
      key: 'fullName',
      header: 'Parent / Guardian',
      render: (p) => (
        <div className="flex items-center gap-2.5">
          <Avatar src={p.photoUrl} name={p.fullName} size="sm" />
          <span className="font-medium text-slate-900">{p.fullName}</span>
        </div>
      ),
    },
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
          <ImageUploadField label="Parent Profile Photo" value={photoUrl} onChange={setPhotoUrl} shape="circle" />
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
          <ImageUploadField label="Parent Profile Photo" value={editPhotoUrl} onChange={setEditPhotoUrl} shape="circle" />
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
  const [loginTarget, setLoginTarget] = useState<EmployeeDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EmployeeDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [editPhotoUrl, setEditPhotoUrl] = useState<string | null>(null);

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

  const loginForm = useForm<z.infer<typeof staffPortalLoginSchema>>({
    resolver: zodResolver(staffPortalLoginSchema),
    defaultValues: { role: 'teacher', mustChangePassword: true },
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
        photoUrl,
        portalLogin: {
          username: values.username,
          password: values.password,
          role: 'teacher',
        },
      });
      setModalOpen(false);
      setPhotoUrl(null);
      reset({
        departmentName: 'Academics',
        designation: 'Teacher',
        employmentType: 'Full-Time',
      });
      pushToast({
        variant: 'success',
        title: 'Teacher & Login Provisioned',
        description: `Teacher username "@${values.username}" issued for ${values.fullName}.`,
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
      portalRole: e.portalRole ?? '',
    });
  };

  const openLoginModal = (e: EmployeeDto) => {
    setLoginTarget(e);
    loginForm.reset({
      role: e.portalRole ?? 'teacher',
      username: e.portalUsername ?? e.employeeCode.toLowerCase().replace(/[^a-z0-9._-]/g, ''),
      password: '',
      hasExistingLogin: Boolean(e.userId),
      mustChangePassword: true,
    });
  };

  const onSaveLogin = async (values: z.infer<typeof staffPortalLoginSchema>) => {
    if (!loginTarget) return;
    try {
      const res = await hrService.issueEmployeePortalLogin(loginTarget.id, {
        username: values.username.trim(),
        password: values.password ? values.password : undefined,
        role: values.role,
        mustChangePassword: values.mustChangePassword,
      });
      setLoginTarget(null);
      pushToast({
        variant: 'success',
        title: loginTarget.userId ? 'Staff Login Updated' : 'Staff Login Issued',
        description: `${STAFF_ROLE_LABELS[res.portalRole]} account "@${res.portalUsername}" saved.`,
      });
      void loadTeachers();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Credential Update Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const onUpdateTeacher = async (values: z.infer<typeof employeeEditSchema>) => {
    if (!editTarget) return;
    try {
      await hrService.updateEmployee(editTarget.id, {
        ...values,
        photoUrl: editPhotoUrl,
        portalRole: values.portalRole ? values.portalRole : undefined,
      });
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
    {
      key: 'name',
      header: 'Name',
      render: (e) => (
        <div className="flex items-center gap-2.5">
          <Avatar src={e.photoUrl} name={e.fullName} size="sm" />
          <span className="font-medium text-slate-900">{e.fullName}</span>
        </div>
      ),
    },
    { key: 'dept', header: 'Department', render: (e) => e.departmentName },
    { key: 'designation', header: 'Designation', render: (e) => e.designation },
    {
      key: 'login',
      header: 'Role & Login',
      render: (e) =>
        e.portalUsername && e.portalRole ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
            <span>{STAFF_ROLE_LABELS[e.portalRole]}</span>
            <span className="font-mono text-[#0a3b54]">@{e.portalUsername}</span>
          </span>
        ) : (
          <span className="text-xs text-slate-400">No Login</span>
        ),
    },
    { key: 'status', header: 'Status', render: (e) => e.status },
    {
      key: 'actions',
      header: 'Actions',
      render: (e) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => openLoginModal(e)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <KeyRound className="h-3 w-3" />
            {e.userId ? 'Login' : 'Issue Login'}
          </button>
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
        <SearchBar value={search} onChange={setSearch} placeholder="Search faculty by code, name, or username..." />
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
          <ImageUploadField label="Teacher Profile Photo" value={photoUrl} onChange={setPhotoUrl} shape="circle" />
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
          <ImageUploadField label="Teacher Profile Photo" value={editPhotoUrl} onChange={setEditPhotoUrl} shape="circle" />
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

      <FormModal
        isOpen={Boolean(loginTarget)}
        onClose={() => setLoginTarget(null)}
        title={loginTarget?.userId ? `Manage Portal Login: ${loginTarget.fullName}` : `Issue Portal Login: ${loginTarget?.fullName ?? ''}`}
      >
        <form onSubmit={loginForm.handleSubmit(onSaveLogin)} className="space-y-4">
          <SelectField
            id="tl-role"
            label="Portal Role"
            required
            options={[
              { value: 'teacher', label: 'Teacher' },
              { value: 'hr', label: 'HR Manager' },
              { value: 'accountant', label: 'Accountant' },
              { value: 'exam_section', label: 'Exam Section' },
            ]}
            registration={loginForm.register('role')}
            error={loginForm.formState.errors.role}
          />
          <FormField id="tl-user" label="Username" required registration={loginForm.register('username')} error={loginForm.formState.errors.username} />
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-500">
              {loginTarget?.userId ? 'Leave blank to keep existing password, or enter a new one.' : 'Minimum 8 characters required.'}
            </span>
            <button
              type="button"
              onClick={() => loginForm.setValue('password', generateTempPassword(), { shouldValidate: true })}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3 w-3" />
              Generate
            </button>
          </div>
          <FormField
            id="tl-pass"
            label={loginTarget?.userId ? 'New Password (Optional)' : 'Temporary Password'}
            type="text"
            required={!loginTarget?.userId}
            registration={loginForm.register('password')}
            error={loginForm.formState.errors.password}
          />
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" {...loginForm.register('mustChangePassword')} className="h-4 w-4 rounded border-slate-300 accent-[#3b82f6]" />
            <span>Require password change on next login</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setLoginTarget(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={loginForm.formState.isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              Save Portal Login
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
  const [viewMode, setViewMode] = useState<'list' | 'table'>('list');
  const [filterClassId, setFilterClassId] = useState('');
  const [filterTeacherId, setFilterTeacherId] = useState('');
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<TimetableSlotDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TimetableSlotDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const form = useForm<z.infer<typeof timetableSchema>>({
    resolver: zodResolver(timetableSchema),
    defaultValues: { dayOfWeek: 0, startTime: '09:00', endTime: '10:00', roomNo: '101' },
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [slots, cls, secs, subs, emps] = await Promise.all([
        academicsService.listTimetable({ scope: 'all' }),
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

  const filteredRows = useMemo(
    () =>
      rows.filter((r) => {
        if (filterClassId && r.classId !== filterClassId) return false;
        if (filterTeacherId && r.teacherEmployeeId !== filterTeacherId) return false;
        return true;
      }),
    [filterClassId, filterTeacherId, rows],
  );

  const openCreate = () => {
    setEditTarget(null);
    const defaultClass = filterClassId || classes[0]?.id || '';
    const defaultSec =
      sections.find((s) => !defaultClass || s.classId === defaultClass)?.id ?? sections[0]?.id ?? '';
    form.reset({
      dayOfWeek: 0,
      startTime: '09:00',
      endTime: '10:00',
      classId: defaultClass,
      sectionId: defaultSec,
      subjectId: subjects[0]?.id ?? '',
      teacherEmployeeId: filterTeacherId || teachers[0]?.id || '',
      roomNo: '101',
    });
    setModalOpen(true);
  };

  const openEdit = (slot: TimetableSlotDto) => {
    const matchedClass = classes.find((c) => c.id === slot.classId || c.name === slot.className);
    const matchedSection = sections.find(
      (s) =>
        s.id === slot.sectionId ||
        (s.name === slot.sectionName && (!matchedClass || s.classId === matchedClass.id)),
    );
    const matchedSubject = subjects.find((s) => s.id === slot.subjectId || s.name === slot.subjectName);
    const matchedTeacher = teachers.find(
      (t) => t.id === slot.teacherEmployeeId || t.fullName === slot.teacherName,
    );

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
    const [sh, sm] = values.startTime.split(':').map(Number);
    const [eh, em] = values.endTime.split(':').map(Number);
    if (
      Number.isNaN(sh) ||
      Number.isNaN(sm) ||
      Number.isNaN(eh) ||
      Number.isNaN(em) ||
      eh * 60 + em - (sh * 60 + sm) < 60
    ) {
      pushToast({
        variant: 'error',
        title: 'Minimum 1 Hour Required',
        description: 'Each class period must be at least 60 minutes long (e.g. 09:00 to 10:00).',
      });
      return;
    }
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
    {
      key: 'time',
      header: 'Time (Duration)',
      render: (t) => (
        <span className="tabular-nums">
          {t.startTime} - {t.endTime}
          {t.durationMinutes ? (
            <span className="ml-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
              {t.durationMinutes} min
            </span>
          ) : null}
        </span>
      ),
    },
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
      subtitle="Assign multiple classes & subjects per teacher with minimum 1-hour periods and automatic overlap protection"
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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterClassId}
            onChange={(e) => setFilterClassId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="">All Classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={filterTeacherId}
            onChange={(e) => setFilterTeacherId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="">All Teachers</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.fullName}
              </option>
            ))}
          </select>
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-medium ${
              viewMode === 'list' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            List
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-medium ${
              viewMode === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Weekly Table
          </button>
        </div>
      </div>

      {viewMode === 'table' ? (
        <WeeklyTimetableTable
          slots={filteredRows}
          mode={filterTeacherId && !filterClassId ? 'teacher' : filterClassId && !filterTeacherId ? 'student' : 'admin'}
          emptyMessage="No timetable slots match the selected filter."
        />
      ) : (
        <DataTable
          columns={cols}
          rows={filteredRows}
          rowKey={(r) => r.id}
          isLoading={loading}
          error={apiError}
          onRetry={() => void loadData()}
          emptyTitle="No timetable slots configured"
          emptyDescription="Assign weekly schedule periods (minimum 1 hour each) once classes, subjects, and teachers exist."
        />
      )}

      <FormModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditTarget(null);
        }}
        title={editTarget ? 'Edit Timetable Slot' : 'Add Timetable Slot'}
        subtitle="Minimum 1 hour (60 min) per class period. Teachers can teach multiple classes and subjects."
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
            <FormField id="tt-start" label="Start Time" type="time" required registration={form.register('startTime')} error={form.formState.errors.startTime} />
            <FormField id="tt-end" label="End Time" type="time" required registration={form.register('endTime')} error={form.formState.errors.endTime} />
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
  const { schoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const [activeTab, setActiveTab] = useState<'exams' | 'marks' | 'results'>('exams');
  const [rows, setRows] = useState<ExaminationDto[]>([]);
  const [results, setResults] = useState<ExamResultDto[]>([]);
  const [printResult, setPrintResult] = useState<ExamResultDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [resultsLoading, setResultsLoading] = useState(false);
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

  const loadResults = useCallback(async () => {
    setResultsLoading(true);
    try {
      setResults(await examsService.listResults({}));
    } catch {
      setResults([]);
    } finally {
      setResultsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadExams();
    void loadResults();
  }, [loadExams, loadResults]);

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
      void loadResults();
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
      void loadResults();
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

  const resultCols: DataColumn<ExamResultDto>[] = [
    {
      key: 'student',
      header: 'Student',
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <Avatar src={r.studentPhotoUrl} name={r.studentName} size="sm" />
          <div>
            <div className="font-medium text-slate-900">{r.studentName}</div>
            <div className="text-[11px] text-slate-500">
              {r.className}{r.sectionName ? ` · ${r.sectionName}` : ''} · {r.admissionNo}
            </div>
          </div>
        </div>
      ),
    },
    { key: 'exam', header: 'Examination', render: (r) => r.examinationName },
    { key: 'marks', header: 'Total Marks', align: 'right', render: (r) => `${r.totalMarks} / ${r.maxTotalMarks}` },
    { key: 'pct', header: 'Percentage / Grade', align: 'right', render: (r) => `${r.percentage.toFixed(1)}% (${r.grade})` },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${r.isPublished ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
          {r.isPublished ? 'Published' : 'Draft'} · {r.passStatus}
        </span>
      ),
    },
    {
      key: 'print',
      header: 'Report Card',
      render: (r) => (
        <button
          type="button"
          onClick={() => setPrintResult(r)}
          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Printer className="h-3.5 w-3.5" />
          View / Print
        </button>
      ),
    },
  ];

  return (
    <DashboardLayout
      expectedRole="admin"
      title="Examinations & Results"
      subtitle="Configure exams, manually enter marks per class, publish results, and print official report cards"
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
      <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1">
        {(
          [
            { id: 'exams', label: `Examinations (${rows.length})` },
            { id: 'marks', label: 'Marks Entry & Publish' },
            { id: 'results', label: `Results & Print (${results.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === tab.id ? 'bg-[#0a3b54] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'exams' && (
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
      )}

      {activeTab === 'marks' && (
        <MarksEntryPanel
          role="admin"
          onToast={(toast) => pushToast(toast)}
          onPublished={() => {
            void loadExams();
            void loadResults();
          }}
        />
      )}

      {activeTab === 'results' && (
        <DataTable
          columns={resultCols}
          rows={results}
          rowKey={(r) => r.id}
          isLoading={resultsLoading}
          emptyTitle="No results entered yet"
          emptyDescription="Enter marks under the Marks Entry & Publish tab to generate report cards."
        />
      )}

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

      <PrintableResultModal
        open={Boolean(printResult)}
        onClose={() => setPrintResult(null)}
        result={printResult}
        school={schoolSettings}
      />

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
  const [activeTab, setActiveTab] = useState<'invoices' | 'ledger' | 'expenses'>('invoices');
  const [rows, setRows] = useState<StudentFeeInvoiceDto[]>([]);
  const [students, setStudents] = useState<StudentDto[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecordDto[]>([]);
  const [summary, setSummary] = useState<FinanceSummaryDto | null>(null);
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<StudentFeeInvoiceDto | null>(null);
  const [payTarget, setPayTarget] = useState<StudentFeeInvoiceDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudentFeeInvoiceDto | null>(null);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editExpenseTarget, setEditExpenseTarget] = useState<ExpenseRecordDto | null>(null);
  const [deleteExpenseTarget, setDeleteExpenseTarget] = useState<ExpenseRecordDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [printBill, setPrintBill] = useState<PrintableBillData | null>(null);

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
  const expenseForm = useForm<z.infer<typeof adminExpenseSchema>>({
    resolver: zodResolver(adminExpenseSchema),
    defaultValues: { paymentMethod: 'Cash' },
  });

  const loadFinance = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [invRes, stuRes, expRes, sumRes] = await Promise.all([
        financeService.listInvoices({ page: 1, pageSize: 100 }),
        studentsService.listStudents({ page: 1, pageSize: 100 }),
        financeService.listExpenses(),
        financeService.getSummary(),
      ]);
      setRows(invRes.items);
      setStudents(stuRes.items);
      setExpenses(expRes);
      setSummary(sumRes);
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load financial data.');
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

  const onQuickStatusChange = async (
    inv: StudentFeeInvoiceDto,
    nextStatus: StudentFeeInvoiceDto['status'],
  ) => {
    if (nextStatus === inv.status) return;
    try {
      await financeService.updateInvoiceStatus(inv.id, nextStatus, {
        recordPayment: nextStatus === 'Paid',
        paymentMethod: 'Cash',
      });
      pushToast({
        variant: 'success',
        title: 'Invoice Status Updated',
        description: `${inv.invoiceNo} marked ${nextStatus}.`,
      });
      void loadFinance();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Status Update Failed',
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

  const openCreateExpense = () => {
    setEditExpenseTarget(null);
    expenseForm.reset({
      title: '',
      category: '',
      vendorName: '',
      amount: 0,
      expenseDate: new Date().toISOString().slice(0, 10),
      paymentMethod: 'Cash',
    });
    setExpenseModalOpen(true);
  };

  const openEditExpense = (exp: ExpenseRecordDto) => {
    setEditExpenseTarget(exp);
    const method = (['Cash', 'Bank Transfer', 'Cheque'].includes(exp.paymentMethod)
      ? exp.paymentMethod
      : 'Cash') as z.infer<typeof adminExpenseSchema>['paymentMethod'];
    expenseForm.reset({
      title: exp.title,
      category: exp.category,
      vendorName: exp.vendorName,
      amount: exp.amount,
      expenseDate: exp.expenseDate,
      paymentMethod: method,
    });
    setExpenseModalOpen(true);
  };

  const onSaveExpense = async (values: z.infer<typeof adminExpenseSchema>) => {
    try {
      if (editExpenseTarget) {
        await financeService.updateExpense(editExpenseTarget.id, values);
        pushToast({ variant: 'success', title: 'Expense Updated' });
      } else {
        await financeService.createExpense(values);
        pushToast({ variant: 'success', title: 'Expense Recorded' });
      }
      setExpenseModalOpen(false);
      setEditExpenseTarget(null);
      void loadFinance();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Expense Save Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const onDeleteExpense = async () => {
    if (!deleteExpenseTarget) return;
    setDeleting(true);
    try {
      await financeService.deleteExpense(deleteExpenseTarget.id);
      setDeleteExpenseTarget(null);
      pushToast({ variant: 'success', title: 'Expense Deleted' });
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

  const filteredLedgers = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    const list = summary?.studentLedgers ?? [];
    if (!q) return list;
    return list.filter(
      (s) =>
        s.studentName.toLowerCase().includes(q) ||
        s.admissionNo.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q),
    );
  }, [ledgerSearch, summary]);

  const cols: DataColumn<StudentFeeInvoiceDto>[] = [
    { key: 'inv', header: 'Invoice No', render: (i) => <span className="font-mono text-xs">{i.invoiceNo}</span> },
    { key: 'student', header: 'Student', render: (i) => `${i.studentName} (${i.admissionNo})` },
    { key: 'title', header: 'Title', render: (i) => i.title },
    { key: 'net', header: 'Net Amount', align: 'right', render: (i) => formatCurrency(i.netAmount, schoolSettings.currencyCode) },
    { key: 'paid', header: 'Paid', align: 'right', render: (i) => formatCurrency(i.paidAmount, schoolSettings.currencyCode) },
    { key: 'balance', header: 'Balance', align: 'right', render: (i) => formatCurrency(i.balanceAmount, schoolSettings.currencyCode) },
    {
      key: 'status',
      header: 'Status',
      render: (i) => (
        <select
          aria-label={`Invoice status for ${i.invoiceNo}`}
          value={i.status}
          onChange={(e) => void onQuickStatusChange(i, e.target.value as StudentFeeInvoiceDto['status'])}
          className={`rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium ${
            i.status === 'Paid'
              ? 'text-emerald-700'
              : i.status === 'Partial'
                ? 'text-amber-700'
                : i.status === 'Void'
                  ? 'text-slate-400'
                  : 'text-rose-700'
          }`}
        >
          <option value="Unpaid">Unpaid</option>
          <option value="Partial">Partial</option>
          <option value="Paid">Paid</option>
          <option value="Void">Void</option>
        </select>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (i) => (
        <div className="flex flex-wrap items-center gap-1.5">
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
            onClick={() =>
              setPrintBill({
                documentType: 'INVOICE',
                documentNo: i.invoiceNo,
                date: new Date().toISOString().slice(0, 10),
                dueDate: i.dueDate,
                studentName: i.studentName,
                admissionNo: i.admissionNo,
                className: i.className,
                title: i.title,
                grossAmount: i.grossAmount,
                discountAmount: i.discountAmount,
                netAmount: i.netAmount,
                paidAmount: i.paidAmount,
                balanceAmount: i.balanceAmount,
                status: i.status,
              })
            }
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3 w-3" />
            Print Bill
          </button>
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

  const ledgerCols: DataColumn<StudentFeeLedgerDto>[] = [
    { key: 'adm', header: 'Adm No', render: (s) => <span className="font-mono text-xs">{s.admissionNo}</span> },
    { key: 'name', header: 'Student', render: (s) => <span className="font-medium text-slate-900">{s.studentName}</span> },
    { key: 'class', header: 'Class', render: (s) => `${s.className} · ${s.sectionName}` },
    { key: 'net', header: 'Total Billed', align: 'right', render: (s) => formatCurrency(s.totalNet, schoolSettings.currencyCode) },
    { key: 'paid', header: 'Paid', align: 'right', render: (s) => <span className="font-medium text-emerald-700">{formatCurrency(s.totalPaid, schoolSettings.currencyCode)}</span> },
    { key: 'due', header: 'Balance Due', align: 'right', render: (s) => <span className={s.totalDue > 0 ? 'font-semibold text-rose-700' : 'text-slate-600'}>{formatCurrency(s.totalDue, schoolSettings.currencyCode)}</span> },
    { key: 'last', header: 'Last Payment', render: (s) => (s.lastPaymentDate ? formatDateShort(s.lastPaymentDate) : '—') },
    {
      key: 'status',
      header: 'Status',
      render: (s) => (
        <span
          className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${
            s.status === 'Paid'
              ? 'bg-emerald-50 text-emerald-700'
              : s.status === 'Partial'
                ? 'bg-amber-50 text-amber-700'
                : s.status === 'Unpaid'
                  ? 'bg-rose-50 text-rose-700'
                  : 'bg-slate-100 text-slate-500'
          }`}
        >
          {s.status}
        </span>
      ),
    },
  ];

  const expenseCols: DataColumn<ExpenseRecordDto>[] = [
    { key: 'no', header: 'Expense No', render: (e) => <span className="font-mono text-xs">{e.expenseNo}</span> },
    { key: 'title', header: 'Title', render: (e) => e.title },
    { key: 'cat', header: 'Category', render: (e) => e.category },
    { key: 'vendor', header: 'Vendor / Payee', render: (e) => e.vendorName },
    { key: 'amt', header: 'Amount', align: 'right', render: (e) => formatCurrency(e.amount, schoolSettings.currencyCode) },
    { key: 'date', header: 'Date', render: (e) => formatDateShort(e.expenseDate) },
    {
      key: 'actions',
      header: 'Actions',
      render: (e) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEditExpense(e)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeleteExpenseTarget(e)}
            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
          >
            <Trash2 className="h-3 w-3" />
            Delete
          </button>
        </div>
      ),
    },
  ];

  const totals = summary?.totals;

  return (
    <DashboardLayout
      expectedRole="admin"
      title="Fees & Financial Oversight"
      subtitle="School-wide fee calculations, student payment ledgers, expense tracking, and status updates"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreateExpense}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Record Expense
          </button>
          <button
            type="button"
            onClick={() => setBulkOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Layers className="h-3.5 w-3.5" />
            Bulk Generate Bills
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
          >
            <Plus className="h-4 w-4" />
            Generate Invoice
          </button>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Total Billed"
          value={formatCurrency(totals?.totalBilled, schoolSettings.currencyCode)}
          helperText={`${totals?.totalInvoices ?? 0} active invoices`}
          icon={<CreditCard className="h-5 w-5" />}
        />
        <StatCard
          label="Total Collected"
          value={formatCurrency(totals?.totalCollected, schoolSettings.currencyCode)}
          helperText={`${totals?.paidInvoicesCount ?? 0} paid invoices`}
          icon={<Wallet className="h-5 w-5" />}
        />
        <StatCard
          label="Pending Dues"
          value={formatCurrency(totals?.totalPending, schoolSettings.currencyCode)}
          helperText={`${(totals?.unpaidInvoicesCount ?? 0) + (totals?.partialInvoicesCount ?? 0)} open invoices`}
          icon={<AlertCircle className="h-5 w-5" />}
        />
        <StatCard
          label="Total Expenses"
          value={formatCurrency(totals?.totalExpenses, schoolSettings.currencyCode)}
          helperText={`${expenses.length} vouchers`}
          icon={<TrendingDown className="h-5 w-5" />}
        />
        <StatCard
          label="Net Balance"
          value={formatCurrency(totals?.netBalance, schoolSettings.currencyCode)}
          helperText="Collected minus expenses"
          icon={<BarChart3 className="h-5 w-5" />}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {[
          { key: 'invoices', label: `Fee Invoices (${rows.length})` },
          { key: 'ledger', label: `Student Fee Calculation (${summary?.studentLedgers.length ?? 0})` },
          { key: 'expenses', label: `Expenses & Breakdown (${expenses.length})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key as typeof activeTab)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === tab.key
                ? 'bg-[#0a3b54] text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'invoices' && (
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
      )}

      {activeTab === 'ledger' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <SearchBar
              value={ledgerSearch}
              onChange={setLedgerSearch}
              placeholder="Search student name, admission no, or class..."
            />
          </div>
          <DataTable
            columns={ledgerCols}
            rows={filteredLedgers}
            rowKey={(r) => r.studentId}
            isLoading={loading}
            error={apiError}
            onRetry={() => void loadFinance()}
            emptyTitle="No student fee calculations found"
            emptyDescription="Admit students and generate fee invoices to view per-student payment calculations."
          />
        </div>
      )}

      {activeTab === 'expenses' && (
        <div className="space-y-4">
          {summary && summary.expensesByCategory.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Where School Expenses Occurred (Category Breakdown)
              </h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {summary.expensesByCategory.map((cat) => (
                  <div key={cat.category} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <p className="text-xs font-semibold text-slate-800">{cat.category}</p>
                    <p className="mt-1 text-base font-bold text-[#0a3b54]">
                      {formatCurrency(cat.totalAmount, schoolSettings.currencyCode)}
                    </p>
                    <p className="text-[11px] text-slate-500">{cat.count} expense voucher(s)</p>
                  </div>
                ))}
              </div>
            </div>
          )}
          <DataTable
            columns={expenseCols}
            rows={expenses}
            rowKey={(r) => r.id}
            isLoading={loading}
            error={apiError}
            onRetry={() => void loadFinance()}
            emptyTitle="No expense vouchers recorded"
            emptyDescription="Record school expenses to track where money was spent."
          />
        </div>
      )}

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

      <FormModal
        isOpen={expenseModalOpen}
        onClose={() => {
          setExpenseModalOpen(false);
          setEditExpenseTarget(null);
        }}
        title={editExpenseTarget ? `Edit Expense ${editExpenseTarget.expenseNo}` : 'Record School Expense'}
      >
        <form onSubmit={expenseForm.handleSubmit(onSaveExpense)} className="space-y-4">
          <FormField id="aexp-title" label="Expense Title" required placeholder="e.g. Monthly Staff Salary / Bus Fuel / Lab Supplies" registration={expenseForm.register('title')} error={expenseForm.formState.errors.title} />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="aexp-cat" label="Category" required placeholder="e.g. Salary, Utilities, Maintenance, Supplies" registration={expenseForm.register('category')} error={expenseForm.formState.errors.category} />
            <FormField id="aexp-vendor" label="Vendor / Payee" required registration={expenseForm.register('vendorName')} error={expenseForm.formState.errors.vendorName} />
            <FormField id="aexp-amt" label="Amount" type="number" step="0.01" required registration={expenseForm.register('amount', { valueAsNumber: true })} error={expenseForm.formState.errors.amount} />
            <DatePickerField id="aexp-date" label="Expense Date" required registration={expenseForm.register('expenseDate')} error={expenseForm.formState.errors.expenseDate} />
          </div>
          <SelectField
            id="aexp-method"
            label="Payment Method"
            required
            options={[
              { value: 'Cash', label: 'Cash' },
              { value: 'Bank Transfer', label: 'Bank Transfer' },
              { value: 'Cheque', label: 'Cheque' },
            ]}
            registration={expenseForm.register('paymentMethod')}
            error={expenseForm.formState.errors.paymentMethod}
          />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setExpenseModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={expenseForm.formState.isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              {editExpenseTarget ? 'Save Changes' : 'Save Expense'}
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
      <ConfirmationDialog
        isOpen={Boolean(deleteExpenseTarget)}
        variant="danger"
        title={`Delete expense "${deleteExpenseTarget?.title ?? ''}"?`}
        description="This permanently removes the expense voucher from the financial ledger."
        confirmLabel="Delete"
        isLoading={deleting}
        onCancel={() => setDeleteExpenseTarget(null)}
        onConfirm={() => void onDeleteExpense()}
      />
      <PrintableBillModal
        open={Boolean(printBill)}
        onClose={() => setPrintBill(null)}
        bill={printBill}
        school={schoolSettings}
      />
      <BulkInvoiceModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        currencyCode={schoolSettings.currencyCode}
        onSuccess={(res) => {
          pushToast({
            variant: 'success',
            title: 'Bulk Bills Generated',
            description: `Created ${res.createdCount} bill(s) totaling ${formatCurrency(res.totalNetAmount, schoolSettings.currencyCode)}${res.skippedCount > 0 ? ` (${res.skippedCount} duplicate skipped)` : ''}.`,
          });
          void loadFinance();
        }}
        onError={(message) =>
          pushToast({ variant: 'error', title: 'Bulk Generation Failed', description: message })
        }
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
    const validAudience = (['all', 'teacher', 'student', 'parent', 'hr', 'accountant', 'exam_section'].includes(n.audienceRole)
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
              { value: 'exam_section', label: 'Exam Section Only' },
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
  const { schoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof schoolService.getReportsSummary>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSummary(await schoolService.getReportsSummary());
    } catch (err) {
      setError((err as { message?: string })?.message || 'Failed to load live reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const exportEnrollment = () => {
    if (!summary) return;
    downloadCsv(
      'enrollment_by_class',
      ['Class', 'Total Students', 'Male', 'Female'],
      summary.enrollmentByClass.map((c) => [c.className, c.studentCount, c.maleCount, c.femaleCount]),
    );
  };

  const exportFinanceMonthly = () => {
    if (!summary) return;
    downloadCsv(
      'finance_monthly_summary',
      ['Month', 'Collected', 'Expenses', 'Net Cashflow'],
      summary.financeMonthly.map((m) => [m.month, m.collected, m.expenses, m.collected - m.expenses]),
    );
  };

  const exportInvoicesCsv = async () => {
    setExporting('invoices');
    try {
      const res = await financeService.listInvoices({ page: 1, pageSize: 500 });
      downloadCsv(
        'invoices_ledger',
        ['Invoice No', 'Admission No', 'Student', 'Class', 'Title', 'Due Date', 'Gross', 'Discount', 'Net', 'Paid', 'Balance', 'Status'],
        res.items.map((i) => [i.invoiceNo, i.admissionNo, i.studentName, i.className, i.title, i.dueDate, i.grossAmount, i.discountAmount, i.netAmount, i.paidAmount, i.balanceAmount, i.status]),
      );
    } catch (err) {
      pushToast({ variant: 'error', title: 'Export Failed', description: (err as { message?: string })?.message });
    } finally {
      setExporting(null);
    }
  };

  const exportStudentsCsv = async () => {
    setExporting('students');
    try {
      const res = await studentsService.listStudents({ page: 1, pageSize: 500 });
      downloadCsv(
        'students_directory',
        ['Admission No', 'First Name', 'Last Name', 'Gender', 'DOB', 'Class', 'Section', 'Roll No', 'Guardian', 'Phone', 'Status'],
        res.items.map((s) => [s.admissionNo, s.firstName, s.lastName, s.gender, s.dateOfBirth, s.className, s.sectionName, s.rollNo, s.guardianName, s.guardianPhone, s.status]),
      );
    } catch (err) {
      pushToast({ variant: 'error', title: 'Export Failed', description: (err as { message?: string })?.message });
    } finally {
      setExporting(null);
    }
  };

  const exportExamSummary = () => {
    if (!summary) return;
    downloadCsv(
      'exam_summary',
      ['Metric', 'Value'],
      [
        ['Total Mark Entries', summary.examSummary.totalEntries],
        ['Published Entries', summary.examSummary.publishedEntries],
        ['Average %', summary.examSummary.averagePercent],
        ['Passed Count', summary.examSummary.passedCount],
        ['Failed Count', summary.examSummary.failedCount],
        ['Pass Rate %', summary.examSummary.passRatePercent],
      ],
    );
  };

  return (
    <DashboardLayout
      expectedRole="admin"
      title="Reports & Analytics"
      subtitle="Live PostgreSQL school analytics with downloadable CSV reports"
      actions={
        <button
          type="button"
          onClick={() => void loadReports()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Data
        </button>
      }
    >
      {error ? (
        <EmptyState
          icon={<AlertCircle className="h-5 w-5" />}
          title="Could not load reports"
          description={error}
        />
      ) : loading || !summary ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Aggregating live school reports...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <StatCard
              label="30d Attendance"
              value={`${summary.attendance30d.ratePercent.toFixed(1)}%`}
              helperText={`${summary.attendance30d.total} logs`}
              icon={<ClipboardCheck className="h-4 w-4" />}
            />
            <StatCard
              label="Exam Average"
              value={`${summary.examSummary.averagePercent.toFixed(1)}%`}
              helperText={`${summary.examSummary.publishedEntries} published`}
              icon={<FileSpreadsheet className="h-4 w-4" />}
            />
            <StatCard
              label="Pass Rate"
              value={`${summary.examSummary.passRatePercent.toFixed(1)}%`}
              helperText={`${summary.examSummary.passedCount} pass / ${summary.examSummary.failedCount} fail`}
              icon={<BarChart3 className="h-4 w-4" />}
            />
            <StatCard
              label="Collected"
              value={formatCurrency(summary.totals.totalCollected, schoolSettings.currencyCode)}
              helperText={`of ${formatCurrency(summary.totals.totalBilled, schoolSettings.currencyCode)}`}
              icon={<Wallet className="h-4 w-4" />}
            />
            <StatCard
              label="Expenses"
              value={formatCurrency(summary.totals.totalExpenses, schoolSettings.currencyCode)}
              helperText="Total recorded spend"
              icon={<TrendingDown className="h-4 w-4" />}
            />
            <StatCard
              label="Discounts"
              value={formatCurrency(summary.totals.totalDiscounts, schoolSettings.currencyCode)}
              helperText="Fee waivers granted"
              icon={<CreditCard className="h-4 w-4" />}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Enrollment by Class</h3>
                  <p className="text-xs text-slate-500">Male &amp; female active student distribution</p>
                </div>
                <button
                  type="button"
                  onClick={exportEnrollment}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3 w-3" />
                  CSV
                </button>
              </div>
              {summary.enrollmentByClass.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-500">No classes found yet.</p>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={summary.enrollmentByClass} margin={{ top: 8, right: 12, left: -12, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="className" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="maleCount" name="Male" stackId="a" fill="#0a3b54" />
                      <Bar dataKey="femaleCount" name="Female" stackId="a" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    6-Month Collection vs Expenses
                  </h3>
                  <p className="text-xs text-slate-500">Cash inflow compared to recorded school spend</p>
                </div>
                <button
                  type="button"
                  onClick={exportFinanceMonthly}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3 w-3" />
                  CSV
                </button>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.financeMonthly} margin={{ top: 8, right: 12, left: -6, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(value) => formatCurrency(Number(value), schoolSettings.currencyCode)} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="collected" name="Collected" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="expenses" name="Expenses" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2 text-slate-500">
                <NotebookPen className="h-4 w-4 text-[#0a3b54]" />
                <span className="text-xs font-medium">Homework Posted</span>
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{summary.totals.homeworkCount}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2 text-slate-500">
                <BookOpen className="h-4 w-4 text-[#0a3b54]" />
                <span className="text-xs font-medium">Active Subjects</span>
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{summary.totals.subjectCount}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2 text-slate-500">
                <CalendarClock className="h-4 w-4 text-[#0a3b54]" />
                <span className="text-xs font-medium">Timetable Slots</span>
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{summary.totals.timetableCount}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2 text-slate-500">
                <Bell className="h-4 w-4 text-[#0a3b54]" />
                <span className="text-xs font-medium">Notices &amp; Leaves</span>
              </div>
              <p className="mt-2 text-sm font-semibold text-slate-900 tabular-nums">
                {summary.totals.noticeCount} notices · {summary.totals.pendingLeaves} pending leaves
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900">Downloadable CSV Reports</h3>
            <p className="mt-0.5 mb-4 text-xs text-slate-500">
              Export live database records cleanly into Excel / Google Sheets compatible CSV files.
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { key: 'enrollment', label: 'Enrollment Summary', desc: 'Class-wise male/female student counts', icon: Users, onClick: exportEnrollment },
                { key: 'students', label: 'Students Directory', desc: 'Complete roster with DOB, guardian & status', icon: Users, onClick: () => void exportStudentsCsv() },
                { key: 'finance', label: 'Monthly Finance Summary', desc: '6-month fee collection vs expenses', icon: Wallet, onClick: exportFinanceMonthly },
                { key: 'invoices', label: 'Invoices Ledger', desc: 'All bills with discounts, paid & due balance', icon: CreditCard, onClick: () => void exportInvoicesCsv() },
                { key: 'exam', label: 'Exam Performance Summary', desc: 'Pass rate, averages, and published counts', icon: FileSpreadsheet, onClick: exportExamSummary },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={exporting === item.key}
                    onClick={item.onClick}
                    className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-left transition-colors hover:border-[#0a3b54] hover:bg-white disabled:opacity-60"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0a3b54]/10 text-[#0a3b54]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">{item.label}</span>
                        <Download className="h-3.5 w-3.5 shrink-0 text-[#0a3b54]" />
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {exporting === item.key ? 'Preparing CSV...' : item.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function AdminHrPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [rows, setRows] = useState<EmployeeDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<EmployeeDto | null>(null);
  const [loginTarget, setLoginTarget] = useState<EmployeeDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EmployeeDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [editPhotoUrl, setEditPhotoUrl] = useState<string | null>(null);

  const createForm = useForm<z.infer<typeof staffRegisterSchema>>({
    resolver: zodResolver(staffRegisterSchema),
    defaultValues: {
      departmentName: 'Human Resources',
      designation: 'HR Manager',
      employmentType: 'Full-Time',
      portalRoleChoice: 'hr',
      mustChangePassword: true,
    },
  });

  const editForm = useForm<z.infer<typeof employeeEditSchema>>({
    resolver: zodResolver(employeeEditSchema),
  });

  const loginForm = useForm<z.infer<typeof staffPortalLoginSchema>>({
    resolver: zodResolver(staffPortalLoginSchema),
    defaultValues: { role: 'hr', mustChangePassword: true },
  });

  const portalRoleChoice = createForm.watch('portalRoleChoice');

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
      setApiError((err as { message?: string })?.message || 'Failed to load staff directory.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, roleFilter]);

  useEffect(() => {
    void loadEmployees();
  }, [loadEmployees]);

  const openCreateModal = () => {
    createForm.reset({
      employeeCode: '',
      fullName: '',
      departmentName: 'Human Resources',
      designation: 'HR Manager',
      phone: '',
      email: '',
      joiningDate: new Date().toISOString().slice(0, 10),
      employmentType: 'Full-Time',
      portalRoleChoice: 'hr',
      username: '',
      password: '',
      mustChangePassword: true,
    });
    setPhotoUrl(null);
    setCreateOpen(true);
  };

  const handleRoleChoiceChange = (nextRole: 'hr' | 'accountant' | 'exam_section' | 'teacher' | 'none') => {
    if (nextRole === 'hr') {
      createForm.setValue('departmentName', 'Human Resources');
      createForm.setValue('designation', 'HR Manager');
    } else if (nextRole === 'accountant') {
      createForm.setValue('departmentName', 'Accounts & Finance');
      createForm.setValue('designation', 'Accountant');
    } else if (nextRole === 'exam_section') {
      createForm.setValue('departmentName', 'Examination');
      createForm.setValue('designation', 'Exam Controller');
    } else if (nextRole === 'teacher') {
      createForm.setValue('departmentName', 'Academics');
      createForm.setValue('designation', 'Teacher');
    } else {
      createForm.setValue('departmentName', 'Administration');
      createForm.setValue('designation', 'Office Staff');
    }
  };

  const onCreateStaff = async (values: z.infer<typeof staffRegisterSchema>) => {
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
                mustChangePassword: values.mustChangePassword,
              }
            : undefined,
      });
      setCreateOpen(false);
      pushToast({
        variant: 'success',
        title:
          values.portalRoleChoice !== 'none'
            ? `${STAFF_ROLE_LABELS[values.portalRoleChoice]} & Login Created`
            : 'Staff Profile Created',
        description:
          values.portalRoleChoice !== 'none'
            ? `${values.fullName} can log in with username "@${values.username}".`
            : `${values.fullName} added to the staff directory.`,
      });
      void loadEmployees();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Staff Registration Failed',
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
      portalRole: e.portalRole ?? '',
    });
  };

  const onUpdate = async (values: z.infer<typeof employeeEditSchema>) => {
    if (!editTarget) return;
    try {
      await hrService.updateEmployee(editTarget.id, {
        ...values,
        photoUrl: editPhotoUrl,
        portalRole: values.portalRole ? values.portalRole : undefined,
      });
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

  const openLoginModal = (e: EmployeeDto) => {
    setLoginTarget(e);
    loginForm.reset({
      role: e.portalRole ?? 'hr',
      username: e.portalUsername ?? e.employeeCode.toLowerCase().replace(/[^a-z0-9._-]/g, ''),
      password: '',
      hasExistingLogin: Boolean(e.userId),
      mustChangePassword: true,
    });
  };

  const onSaveLogin = async (values: z.infer<typeof staffPortalLoginSchema>) => {
    if (!loginTarget) return;
    try {
      const res = await hrService.issueEmployeePortalLogin(loginTarget.id, {
        username: values.username.trim(),
        password: values.password ? values.password : undefined,
        role: values.role,
        mustChangePassword: values.mustChangePassword,
      });
      setLoginTarget(null);
      pushToast({
        variant: 'success',
        title: loginTarget.userId ? 'Staff Login Updated' : 'Staff Login Issued',
        description: `${STAFF_ROLE_LABELS[res.portalRole]} username "@${res.portalUsername}" saved.`,
      });
      void loadEmployees();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Login Save Failed',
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
    {
      key: 'name',
      header: 'Staff Name',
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
      header: 'Role & Portal Login',
      render: (e) =>
        e.portalUsername && e.portalRole ? (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
            <span>{STAFF_ROLE_LABELS[e.portalRole]}</span>
            <span className="font-mono text-[#0a3b54]">@{e.portalUsername}</span>
          </span>
        ) : (
          <span className="text-xs text-slate-400">Staff Only (No Login)</span>
        ),
    },
    { key: 'status', header: 'Status', render: (e) => e.status },
    {
      key: 'actions',
      header: 'Actions',
      render: (e) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => openLoginModal(e)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <KeyRound className="h-3 w-3" />
            {e.userId ? 'Login / Role' : 'Issue Login'}
          </button>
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
      title="Staff, HR, Accounts & Exam Section"
      subtitle="Add staff, HR managers, accountants, exam controllers, and teachers with role-based usernames & passwords"
      actions={
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add Staff / HR &amp; Issue Login
        </button>
      }
    >
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder="Search employee code, name, department, designation, or username..."
        />
        <select
          aria-label="Filter by staff portal role"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#3b82f6] focus:outline-none"
        >
          <option value="">All Staff Roles</option>
          <option value="hr">HR Managers (hr)</option>
          <option value="accountant">Accountants (accountant)</option>
          <option value="exam_section">Exam Section (exam_section)</option>
          <option value="teacher">Teachers (teacher)</option>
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
        emptyTitle="No staff profiles recorded"
        emptyDescription="Click 'Add Staff / HR & Issue Login' to add HR Managers, Accountants, Exam Section, Teachers, or general school staff."
        emptyAction={
          <button
            type="button"
            onClick={openCreateModal}
            className="rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0f4b6b]"
          >
            Add First Staff / HR
          </button>
        }
      />

      <FormModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Staff / HR / Accountant / Exam Section & Issue Login"
        subtitle="Select the staff portal role and create username & password credentials for login"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={createForm.handleSubmit(onCreateStaff)} className="space-y-4">
          <ImageUploadField label="Staff Profile Photo" value={photoUrl} onChange={setPhotoUrl} shape="circle" />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              id="chr-portalRole"
              label="Staff Role / Portal Access"
              required
              options={[
                { value: 'hr', label: 'HR Manager (HR Portal Login)' },
                { value: 'accountant', label: 'Accountant (Finance Portal Login)' },
                { value: 'exam_section', label: 'Exam Section (Exam Controller Login)' },
                { value: 'teacher', label: 'Teacher (Teacher Portal Login)' },
                { value: 'none', label: 'General Staff (No Portal Login)' },
              ]}
              registration={createForm.register('portalRoleChoice', {
                onChange: (e) =>
                  handleRoleChoiceChange(
                    e.target.value as 'hr' | 'accountant' | 'exam_section' | 'teacher' | 'none',
                  ),
              })}
              error={createForm.formState.errors.portalRoleChoice}
            />
            <FormField
              id="chr-code"
              label="Employee Code"
              required
              placeholder="e.g. HR-001 or ACC-001"
              registration={createForm.register('employeeCode')}
              error={createForm.formState.errors.employeeCode}
            />
            <FormField
              id="chr-name"
              label="Full Name"
              required
              registration={createForm.register('fullName')}
              error={createForm.formState.errors.fullName}
            />
            <FormField
              id="chr-dept"
              label="Department"
              required
              registration={createForm.register('departmentName')}
              error={createForm.formState.errors.departmentName}
            />
            <FormField
              id="chr-desig"
              label="Designation (e.g. HR Officer, Accountant, Receptionist, Librarian)"
              required
              registration={createForm.register('designation')}
              error={createForm.formState.errors.designation}
            />
            <FormField
              id="chr-phone"
              label="Phone"
              required
              registration={createForm.register('phone')}
              error={createForm.formState.errors.phone}
            />
            <FormField
              id="chr-email"
              label="Email"
              type="email"
              required
              registration={createForm.register('email')}
              error={createForm.formState.errors.email}
            />
            <DatePickerField
              id="chr-join"
              label="Joining Date"
              required
              registration={createForm.register('joiningDate')}
              error={createForm.formState.errors.joiningDate}
            />
            <SelectField
              id="chr-type"
              label="Employment Type"
              required
              options={[
                { value: 'Full-Time', label: 'Full-Time' },
                { value: 'Part-Time', label: 'Part-Time' },
                { value: 'Contract', label: 'Contract' },
              ]}
              registration={createForm.register('employmentType')}
              error={createForm.formState.errors.employmentType}
            />
          </div>

          {portalRoleChoice !== 'none' && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">
                  {STAFF_ROLE_LABELS[portalRoleChoice]} Login Credentials
                </span>
                <button
                  type="button"
                  onClick={() =>
                    createForm.setValue('password', generateTempPassword(), {
                      shouldValidate: true,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  <RefreshCw className="h-3 w-3" />
                  Generate Password
                </button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  id="chr-username"
                  label="Login Username"
                  required
                  placeholder={`e.g. ${portalRoleChoice}_staff1`}
                  registration={createForm.register('username')}
                  error={createForm.formState.errors.username}
                />
                <FormField
                  id="chr-password"
                  label="Temporary Password"
                  type="text"
                  required
                  registration={createForm.register('password')}
                  error={createForm.formState.errors.password}
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  {...createForm.register('mustChangePassword')}
                  className="h-4 w-4 rounded border-slate-300 accent-[#3b82f6]"
                />
                <span>Require staff member to change password on first login</span>
              </label>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createForm.formState.isSubmitting}
              className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] disabled:opacity-60"
            >
              {portalRoleChoice !== 'none' ? 'Save Staff & Issue Login' : 'Save Staff Profile'}
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal
        isOpen={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Staff: ${editTarget?.fullName ?? ''}`}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={editForm.handleSubmit(onUpdate)} className="space-y-4">
          <ImageUploadField label="Staff Profile Photo" value={editPhotoUrl} onChange={setEditPhotoUrl} shape="circle" />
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
            {editTarget?.userId && (
              <SelectField
                id="ahr-prole"
                label="Portal Role"
                options={[
                  { value: 'hr', label: 'HR Manager' },
                  { value: 'accountant', label: 'Accountant' },
                  { value: 'exam_section', label: 'Exam Section' },
                  { value: 'teacher', label: 'Teacher' },
                ]}
                registration={editForm.register('portalRole')}
                error={editForm.formState.errors.portalRole}
              />
            )}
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

      <FormModal
        isOpen={Boolean(loginTarget)}
        onClose={() => setLoginTarget(null)}
        title={loginTarget?.userId ? `Manage Login & Role: ${loginTarget.fullName}` : `Issue Staff Portal Login: ${loginTarget?.fullName ?? ''}`}
      >
        <form onSubmit={loginForm.handleSubmit(onSaveLogin)} className="space-y-4">
          <SelectField
            id="sl-role"
            label="Portal Role"
            required
            options={[
              { value: 'hr', label: 'HR Manager (HR Portal)' },
              { value: 'accountant', label: 'Accountant (Finance Portal)' },
              { value: 'exam_section', label: 'Exam Section (Exam Controller Portal)' },
              { value: 'teacher', label: 'Teacher (Teacher Portal)' },
            ]}
            registration={loginForm.register('role')}
            error={loginForm.formState.errors.role}
          />
          <FormField id="sl-user" label="Username" required registration={loginForm.register('username')} error={loginForm.formState.errors.username} />
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-500">
              {loginTarget?.userId
                ? 'Leave password blank to keep current password, or enter a new password to reset.'
                : 'Minimum 8 characters required.'}
            </span>
            <button
              type="button"
              onClick={() => loginForm.setValue('password', generateTempPassword(), { shouldValidate: true })}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3 w-3" />
              Generate
            </button>
          </div>
          <FormField
            id="sl-pass"
            label={loginTarget?.userId ? 'New Password (Optional)' : 'Temporary Password'}
            type="text"
            required={!loginTarget?.userId}
            registration={loginForm.register('password')}
            error={loginForm.formState.errors.password}
          />
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" {...loginForm.register('mustChangePassword')} className="h-4 w-4 rounded border-slate-300 accent-[#3b82f6]" />
            <span>Require password change on next login</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setLoginTarget(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={loginForm.formState.isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              Save Portal Login
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        variant="danger"
        title={`Delete staff "${deleteTarget?.fullName ?? ''}"?`}
        description="This removes the employee profile and any linked portal login."
        confirmLabel="Delete"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDelete()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
