import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, History, IdCard, KeyRound, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { SearchBar } from '../../components/tables/SearchBar';
import { FilterPanel } from '../../components/tables/FilterPanel';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { FormModal } from '../../components/common/FormModal';
import { ToastContainer } from '../../components/common/ToastContainer';
import { Avatar } from '../../components/common/Avatar';
import { StudentProfileModal } from '../../components/common/StudentProfileModal';
import { AlumniHistoricalProfileModal } from '../../components/common/AlumniHistoricalProfileModal';
import { LifecycleTransitionModal } from '../../components/common/LifecycleTransitionModal';
import { PrintableIdCardModal } from '../../components/print/PrintableIdCardModal';
import { DatePickerField, FormField, SelectField } from '../../components/forms/FormFields';
import { ImageUploadField } from '../../components/forms/ImageUploadField';
import { useDebounce } from '../../hooks/useDebounce';
import { usePagination } from '../../hooks/usePagination';
import { useToastState } from '../../hooks/useToast';
import { schoolService } from '../../services/schoolService';
import { studentsService } from '../../services/studentsService';
import type { StudentDto, StudentLifecycleStatus } from '../../types/domain';
import { useAuth } from '../auth/AuthContext';
import { StudentAdmissionModal } from './StudentAdmissionModal';

const LIFECYCLE_STATUS_OPTIONS: Array<{ value: StudentLifecycleStatus; label: string }> = [
  { value: 'Active', label: 'Active' },
  { value: 'Graduated', label: 'Graduated' },
  { value: 'Passed Out', label: 'Passed Out' },
  { value: 'Transferred', label: 'Transferred' },
  { value: 'Dropped Out', label: 'Dropped Out' },
  { value: 'Discontinued', label: 'Discontinued' },
  { value: 'Completed Academic Level', label: 'Completed Academic Level' },
  { value: 'Archived', label: 'Archived' },
];

const portalLoginSchema = z
  .object({
    role: z.enum(['student', 'parent']),
    fullName: z.string().trim().min(2, 'Full name is required'),
    username: z.string().trim().min(3, 'Username must be at least 3 characters'),
    email: z.string().trim().email('Valid email is required'),
    password: z.string().optional(),
    hasExistingStudentLogin: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    const needsPassword =
      data.role === 'parent' || !data.hasExistingStudentLogin || Boolean(data.password && data.password.length > 0);
    if (needsPassword && (!data.password || data.password.length < 8)) {
      ctx.addIssue({
        code: 'custom',
        path: ['password'],
        message: 'Password must be at least 8 characters',
      });
    }
  });

const editStudentSchema = z.object({
  admissionNo: z.string().trim().min(2, 'Admission number is required'),
  firstName: z.string().trim().min(1, 'First name is required'),
  lastName: z.string().trim().min(1, 'Last name is required'),
  gender: z.enum(['Male', 'Female', 'Other']),
  dateOfBirth: z.string().min(1, 'Date of birth is required'),
  className: z.string().trim().min(1, 'Class is required'),
  sectionName: z.string().trim().min(1, 'Section is required'),
  rollNo: z.string().trim().min(1, 'Roll number is required'),
  guardianName: z.string().trim().min(2, 'Guardian name is required'),
  guardianPhone: z.string().trim().min(7, 'Valid phone number is required'),
  status: z.enum([
    'Active',
    'Graduated',
    'Passed Out',
    'Transferred',
    'Dropped Out',
    'Discontinued',
    'Completed Academic Level',
    'Archived',
  ]),
});

type EditStudentValues = z.infer<typeof editStudentSchema>;
type PortalLoginValues = z.infer<typeof portalLoginSchema>;

function generateTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const bytes = new Uint32Array(10);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export function StudentsModulePage() {
  const { schoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const { page, pageSize, setPage, setPageSize, resetPage } = usePagination(10);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [statusFilter, setStatusFilter] = useState('');
  const [rows, setRows] = useState<StudentDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<StudentDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudentDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [credentialTarget, setCredentialTarget] = useState<StudentDto | null>(null);
  const [editPhotoUrl, setEditPhotoUrl] = useState<string | null>(null);
  const [profileStudentId, setProfileStudentId] = useState<string | null>(null);
  const [historyStudentId, setHistoryStudentId] = useState<string | null>(null);
  const [lifecycleState, setLifecycleState] = useState<{
    student: StudentDto;
    initialStatus?: StudentLifecycleStatus;
  } | null>(null);
  const [idCardStudents, setIdCardStudents] = useState<StudentDto[]>([]);

  const editForm = useForm<EditStudentValues>({
    resolver: zodResolver(editStudentSchema),
  });

  const portalForm = useForm<PortalLoginValues>({
    resolver: zodResolver(portalLoginSchema),
    defaultValues: { role: 'student' },
  });

  const selectedCredentialRole = portalForm.watch('role');

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await studentsService.listStudents({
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
      setApiError((err as { message?: string })?.message || 'Failed to load students.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page, pageSize, statusFilter]);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  const openIssueLoginModal = (student: StudentDto) => {
    setCredentialTarget(student);
    const baseUsername = student.portalUsername || student.admissionNo.toLowerCase().replace(/[^a-z0-9._-]/g, '');
    portalForm.reset({
      role: 'student',
      fullName: `${student.firstName} ${student.lastName}`,
      username: baseUsername,
      email: `${baseUsername}@student.local`,
      password: '',
      hasExistingStudentLogin: Boolean(student.hasPortalLogin),
    });
  };

  const openEditStudent = (student: StudentDto) => {
    setEditTarget(student);
    setEditPhotoUrl(student.photoUrl ?? null);
    editForm.reset({
      admissionNo: student.admissionNo,
      firstName: student.firstName,
      lastName: student.lastName,
      gender: student.gender,
      dateOfBirth: student.dateOfBirth,
      className: student.className,
      sectionName: student.sectionName,
      rollNo: student.rollNo,
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone,
      status: student.status,
    });
  };

  const onQuickStatusChange = async (
    student: StudentDto,
    nextStatus: StudentDto['status'],
  ) => {
    if (nextStatus === student.status) return;
    if (nextStatus !== 'Active') {
      setLifecycleState({ student, initialStatus: nextStatus });
      return;
    }
    try {
      await studentsService.updateStudentStatus(student.id, nextStatus);
      pushToast({
        variant: 'success',
        title: 'Status Updated',
        description: `${student.firstName} ${student.lastName} marked ${nextStatus}.`,
      });
      void loadStudents();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Status Update Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const onUpdateStudent = async (values: EditStudentValues) => {
    if (!editTarget) return;
    try {
      const updated = await studentsService.updateStudent(editTarget.id, {
        ...values,
        photoUrl: editPhotoUrl,
      });
      setEditTarget(null);
      pushToast({
        variant: 'success',
        title: 'Student Updated',
        description: `${updated.firstName} ${updated.lastName} (${updated.admissionNo}) saved.`,
      });
      void loadStudents();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Update Failed',
        description: (err as { message?: string })?.message || 'Could not update student record.',
      });
    }
  };

  const onDeleteStudent = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await studentsService.deleteStudent(deleteTarget.id);
      pushToast({
        variant: 'success',
        title: 'Student Deleted',
        description: `${deleteTarget.firstName} ${deleteTarget.lastName} (${deleteTarget.admissionNo}) removed.`,
      });
      setDeleteTarget(null);
      void loadStudents();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Delete Failed',
        description: (err as { message?: string })?.message || 'Could not delete student record.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const onIssuePortalLogin = async (values: PortalLoginValues) => {
    if (!credentialTarget) return;
    try {
      if (values.role === 'student') {
        const res = await studentsService.upsertStudentPortalLogin(credentialTarget.id, {
          username: values.username.trim(),
          email: values.email.trim(),
          password: values.password ? values.password : undefined,
          mustChangePassword: true,
        });
        pushToast({
          variant: 'success',
          title: credentialTarget.hasPortalLogin ? 'Student Account Updated' : 'Student Account Created',
          description: `Student username "@${res.username}" is active.`,
        });
      } else {
        const created = await schoolService.createUser({
          username: values.username.trim(),
          email: values.email.trim(),
          fullName: values.fullName.trim(),
          role: 'parent',
          password: values.password!,
          mustChangePassword: true,
          linkedEntityId: credentialTarget.id,
        });
        pushToast({
          variant: 'success',
          title: 'Parent Portal Login Issued',
          description: `Parent username "@${created.username}" provisioned.`,
        });
      }
      setCredentialTarget(null);
      portalForm.reset();
      void loadStudents();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Credential Save Failed',
        description: (err as { message?: string })?.message || 'Could not save portal login.',
      });
    }
  };

  const columns: DataColumn<StudentDto>[] = [
    {
      key: 'admissionNo',
      header: 'Admission No',
      sortable: true,
      render: (s) => <span className="font-mono text-xs font-medium">{s.admissionNo}</span>,
    },
    {
      key: 'name',
      header: 'Student Name',
      sortable: true,
      render: (s) => (
        <button
          type="button"
          onClick={() => setProfileStudentId(s.id)}
          className="flex items-center gap-2.5 text-left group"
        >
          <Avatar src={s.photoUrl} name={`${s.firstName} ${s.lastName}`} size="sm" />
          <span className="font-medium text-[#0a3b54] group-hover:underline">
            {s.firstName} {s.lastName}
          </span>
        </button>
      ),
    },
    {
      key: 'class',
      header: 'Class / Section',
      render: (s) => `${s.className} · ${s.sectionName} (Roll ${s.rollNo})`,
    },
    {
      key: 'account',
      header: 'Student Account',
      render: (s) =>
        s.portalUsername ? (
          <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-xs font-medium text-emerald-700">
            @{s.portalUsername}
          </span>
        ) : (
          <span className="text-xs text-slate-400">No Login</span>
        ),
    },
    {
      key: 'guardian',
      header: 'Guardian Contact',
      render: (s) => `${s.guardianName} · ${s.guardianPhone}`,
    },
    {
      key: 'status',
      header: 'Status',
      render: (s) => (
        <select
          aria-label={`Enrollment status for ${s.firstName} ${s.lastName}`}
          value={s.status}
          onChange={(e) => void onQuickStatusChange(s, e.target.value as StudentDto['status'])}
          className={`rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium ${
            s.status === 'Active' ? 'text-emerald-700' : 'text-slate-600'
          }`}
        >
          {LIFECYCLE_STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      ),
    },
    {
      key: 'credentials',
      header: 'Actions',
      render: (s) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setProfileStudentId(s.id)}
            className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
          >
            <Eye className="h-3 w-3" />
            Profile
          </button>
          <button
            type="button"
            onClick={() => setHistoryStudentId(s.id)}
            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
          >
            <History className="h-3 w-3" />
            History
          </button>
          <button
            type="button"
            onClick={() => setLifecycleState({ student: s })}
            className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
          >
            <RefreshCw className="h-3 w-3" />
            Lifecycle
          </button>
          <button
            type="button"
            onClick={() => setIdCardStudents([s])}
            className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-teal-100"
          >
            <IdCard className="h-3 w-3" />
            ID Card
          </button>
          <button
            type="button"
            onClick={() => openEditStudent(s)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => openIssueLoginModal(s)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <KeyRound className="h-3 w-3" />
            {s.hasPortalLogin ? 'Account' : 'Issue Login'}
          </button>
          {s.status === 'Active' && (
            <button
              type="button"
              onClick={() => setDeleteTarget(s)}
              className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
            >
              <Trash2 className="h-3 w-3" />
              Delete
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <DashboardLayout
      expectedRole="admin"
      title="Student Admissions & Directory"
      subtitle="Admit students, generate admission invoices, and manage Student & Parent portal accounts"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {rows.length > 0 && (
            <button
              type="button"
              onClick={() => setIdCardStudents(rows)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <IdCard className="h-4 w-4" />
              Print ID Cards ({rows.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2563eb]"
          >
            <Plus className="h-4 w-4" />
            Admit Student &amp; Issue Account
          </button>
        </div>
      }
    >
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
        <SearchBar
          value={search}
          onChange={(val) => {
            setSearch(val);
            resetPage();
          }}
          placeholder="Search by admission no, name, roll no, or guardian..."
        />
        <FilterPanel
          filters={[
            {
              id: 'status',
              label: 'Status',
              value: statusFilter,
              onChange: (val) => {
                setStatusFilter(val);
                resetPage();
              },
              options: LIFECYCLE_STATUS_OPTIONS,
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
        onRetry={() => void loadStudents()}
        emptyTitle="No student records found"
        emptyDescription="Admit students and issue Student & Parent portal credentials to see them here."
        emptyAction={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0f4b6b]"
          >
            Open Admission Form
          </button>
        }
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />

      <StudentAdmissionModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSuccess={(student) => {
          pushToast({
            variant: 'success',
            title: 'Student Admitted',
            description: `${student.firstName} ${student.lastName} (${student.admissionNo}) and selected accounts saved.`,
          });
          void loadStudents();
        }}
        onError={(message) => {
          pushToast({
            variant: 'error',
            title: 'Admission Failed',
            description: message,
          });
        }}
      />

      <FormModal
        isOpen={Boolean(credentialTarget)}
        onClose={() => setCredentialTarget(null)}
        title={
          credentialTarget?.hasPortalLogin && selectedCredentialRole === 'student'
            ? 'Update Student Portal Account'
            : 'Issue Student or Parent Portal Login'
        }
        subtitle={
          credentialTarget
            ? `Linked to ${credentialTarget.firstName} ${credentialTarget.lastName} (${credentialTarget.admissionNo})`
            : undefined
        }
      >
        <form onSubmit={portalForm.handleSubmit(onIssuePortalLogin)} className="space-y-4">
          <SelectField
            id="pl-role"
            label="Portal Role"
            required
            options={[
              {
                value: 'student',
                label: credentialTarget?.hasPortalLogin
                  ? 'Student Portal Account (Create / Reset)'
                  : 'Student Portal Login',
              },
              { value: 'parent', label: 'Parent / Guardian Portal Login' },
            ]}
            registration={portalForm.register('role', {
              onChange: (e) => {
                if (e.target.value === 'parent' && credentialTarget) {
                  portalForm.setValue('fullName', credentialTarget.guardianName);
                } else if (credentialTarget) {
                  portalForm.setValue(
                    'fullName',
                    `${credentialTarget.firstName} ${credentialTarget.lastName}`,
                  );
                }
              },
            })}
            error={portalForm.formState.errors.role}
          />
          <FormField
            id="pl-fullName"
            label="Account Holder Name"
            required
            registration={portalForm.register('fullName')}
            error={portalForm.formState.errors.fullName}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="pl-username"
              label="Username"
              required
              registration={portalForm.register('username')}
              error={portalForm.formState.errors.username}
            />
            <FormField
              id="pl-email"
              label="Email"
              type="email"
              required
              registration={portalForm.register('email')}
              error={portalForm.formState.errors.email}
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-500">
              {selectedCredentialRole === 'student' && credentialTarget?.hasPortalLogin
                ? 'Leave password blank to keep existing password, or enter a new one to reset.'
                : 'Minimum 8 characters required.'}
            </span>
            <button
              type="button"
              onClick={() =>
                portalForm.setValue('password', generateTempPassword(), { shouldValidate: true })
              }
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3 w-3" />
              Generate Password
            </button>
          </div>
          <FormField
            id="pl-password"
            label={
              selectedCredentialRole === 'student' && credentialTarget?.hasPortalLogin
                ? 'New Password (Optional)'
                : 'Temporary Password'
            }
            type="text"
            required={selectedCredentialRole === 'parent' || !credentialTarget?.hasPortalLogin}
            registration={portalForm.register('password')}
            error={portalForm.formState.errors.password}
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCredentialTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={portalForm.formState.isSubmitting}
              className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
            >
              {selectedCredentialRole === 'student' && credentialTarget?.hasPortalLogin
                ? 'Update Account'
                : 'Issue Login'}
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal
        isOpen={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Student · ${editTarget?.admissionNo ?? ''}`}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={editForm.handleSubmit(onUpdateStudent)} className="space-y-4">
          <ImageUploadField
            label="Student Profile Photo"
            value={editPhotoUrl}
            onChange={setEditPhotoUrl}
            shape="circle"
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="edit-admissionNo"
              label="Admission Number"
              required
              registration={editForm.register('admissionNo')}
              error={editForm.formState.errors.admissionNo}
            />
            <DatePickerField
              id="edit-dob"
              label="Date of Birth"
              required
              registration={editForm.register('dateOfBirth')}
              error={editForm.formState.errors.dateOfBirth}
            />
            <FormField
              id="edit-firstName"
              label="First Name"
              required
              registration={editForm.register('firstName')}
              error={editForm.formState.errors.firstName}
            />
            <FormField
              id="edit-lastName"
              label="Last Name"
              required
              registration={editForm.register('lastName')}
              error={editForm.formState.errors.lastName}
            />
            <SelectField
              id="edit-gender"
              label="Gender"
              required
              options={[
                { value: 'Male', label: 'Male' },
                { value: 'Female', label: 'Female' },
                { value: 'Other', label: 'Other' },
              ]}
              registration={editForm.register('gender')}
              error={editForm.formState.errors.gender}
            />
            <FormField
              id="edit-rollNo"
              label="Roll Number"
              required
              registration={editForm.register('rollNo')}
              error={editForm.formState.errors.rollNo}
            />
            <FormField
              id="edit-className"
              label="Class / Grade"
              required
              registration={editForm.register('className')}
              error={editForm.formState.errors.className}
            />
            <FormField
              id="edit-sectionName"
              label="Section"
              required
              registration={editForm.register('sectionName')}
              error={editForm.formState.errors.sectionName}
            />
            <FormField
              id="edit-guardianName"
              label="Primary Guardian Name"
              required
              registration={editForm.register('guardianName')}
              error={editForm.formState.errors.guardianName}
            />
            <FormField
              id="edit-guardianPhone"
              label="Guardian Contact Phone"
              required
              registration={editForm.register('guardianPhone')}
              error={editForm.formState.errors.guardianPhone}
            />
            <SelectField
              id="edit-status"
              label="Enrollment Status"
              required
              options={LIFECYCLE_STATUS_OPTIONS}
              registration={editForm.register('status')}
              error={editForm.formState.errors.status}
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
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
              Save Changes
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Student Record"
        description={`Permanently remove ${deleteTarget?.firstName} ${deleteTarget?.lastName} (${deleteTarget?.admissionNo}) along with their attendance, marks, and invoices?`}
        confirmLabel="Delete Student"
        variant="danger"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDeleteStudent()}
      />

      <StudentProfileModal
        studentId={profileStudentId}
        open={Boolean(profileStudentId)}
        onClose={() => setProfileStudentId(null)}
      />

      <AlumniHistoricalProfileModal
        studentId={historyStudentId}
        open={Boolean(historyStudentId)}
        onClose={() => setHistoryStudentId(null)}
        onUpdated={() => void loadStudents()}
      />

      <LifecycleTransitionModal
        open={Boolean(lifecycleState)}
        onClose={() => setLifecycleState(null)}
        initialStatus={lifecycleState?.initialStatus}
        student={
          lifecycleState
            ? {
                id: lifecycleState.student.id,
                fullName: `${lifecycleState.student.firstName} ${lifecycleState.student.lastName}`,
                admissionNo: lifecycleState.student.admissionNo,
                registrationNo: lifecycleState.student.registrationNo,
                status: lifecycleState.student.status,
                className: lifecycleState.student.className,
                sectionName: lifecycleState.student.sectionName,
              }
            : null
        }
        onSuccess={(r) => {
          pushToast({
            variant: 'success',
            title: 'Lifecycle Updated',
            description: `Student marked ${r.status}${r.portalAccessDisabled ? ' (portal login deactivated).' : '.'}`,
          });
          void loadStudents();
        }}
        onError={(msg) =>
          pushToast({
            variant: 'error',
            title: 'Lifecycle Update Failed',
            description: msg,
          })
        }
      />

      <PrintableIdCardModal
        open={idCardStudents.length > 0}
        onClose={() => setIdCardStudents([])}
        students={idCardStudents}
        school={schoolSettings}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
