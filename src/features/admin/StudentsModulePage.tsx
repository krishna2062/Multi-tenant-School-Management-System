import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { KeyRound, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { SearchBar } from '../../components/tables/SearchBar';
import { FilterPanel } from '../../components/tables/FilterPanel';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { FormModal } from '../../components/common/FormModal';
import { ToastContainer } from '../../components/common/ToastContainer';
import { DatePickerField, FormField, SelectField } from '../../components/forms/FormFields';
import { useDebounce } from '../../hooks/useDebounce';
import { usePagination } from '../../hooks/usePagination';
import { useToastState } from '../../hooks/useToast';
import { schoolService } from '../../services/schoolService';
import { studentsService } from '../../services/studentsService';
import type { StudentDto } from '../../types/domain';

const studentSchema = z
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
  });

const portalLoginSchema = z.object({
  role: z.enum(['student', 'parent']),
  fullName: z.string().trim().min(2, 'Full name is required'),
  username: z.string().trim().min(3, 'Username must be at least 3 characters'),
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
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
  status: z.enum(['Active', 'Transferred', 'Graduated', 'Archived']),
});

type StudentFormValues = z.infer<typeof studentSchema>;
type EditStudentValues = z.infer<typeof editStudentSchema>;
type PortalLoginValues = z.infer<typeof portalLoginSchema>;

function generateTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const bytes = new Uint32Array(10);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export function StudentsModulePage() {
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

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<StudentFormValues>({
    resolver: zodResolver(studentSchema),
    defaultValues: {
      issueStudentLogin: true,
      issueParentLogin: true,
    },
  });

  const editForm = useForm<EditStudentValues>({
    resolver: zodResolver(editStudentSchema),
  });

  const portalForm = useForm<PortalLoginValues>({
    resolver: zodResolver(portalLoginSchema),
    defaultValues: { role: 'student' },
  });

  const issueStudentLogin = watch('issueStudentLogin');
  const issueParentLogin = watch('issueParentLogin');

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

  const onCreateStudent = async (values: StudentFormValues) => {
    try {
      await studentsService.createStudent({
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
      });
      setModalOpen(false);
      reset({ issueStudentLogin: true, issueParentLogin: true });
      pushToast({
        variant: 'success',
        title: 'Student Admitted',
        description: `${values.firstName} ${values.lastName} (${values.admissionNo}) and selected portal credentials saved.`,
      });
      void loadStudents();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Admission Failed',
        description: (err as { message?: string })?.message || 'Could not save student record.',
      });
    }
  };

  const openIssueLoginModal = (student: StudentDto) => {
    setCredentialTarget(student);
    portalForm.reset({
      role: 'student',
      fullName: `${student.firstName} ${student.lastName}`,
      username: '',
      email: '',
      password: '',
    });
  };

  const openEditStudent = (student: StudentDto) => {
    setEditTarget(student);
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

  const onUpdateStudent = async (values: EditStudentValues) => {
    if (!editTarget) return;
    try {
      const updated = await studentsService.updateStudent(editTarget.id, values);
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
      const created = await schoolService.createUser({
        username: values.username,
        email: values.email,
        fullName: values.fullName,
        role: values.role,
        password: values.password,
        mustChangePassword: true,
        linkedEntityId: credentialTarget.id,
      });
      setCredentialTarget(null);
      portalForm.reset();
      pushToast({
        variant: 'success',
        title: 'Portal Login Issued',
        description: `${values.role === 'student' ? 'Student' : 'Parent'} username "${created.username}" provisioned.`,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Credential Creation Failed',
        description: (err as { message?: string })?.message || 'Could not create portal login.',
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
        <span className="font-medium text-slate-900">
          {s.firstName} {s.lastName}
        </span>
      ),
    },
    {
      key: 'class',
      header: 'Class / Section',
      render: (s) => `${s.className} · ${s.sectionName}`,
    },
    {
      key: 'rollNo',
      header: 'Roll No',
      align: 'right',
      render: (s) => <span className="font-mono">{s.rollNo}</span>,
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
        <span
          className={`text-xs font-medium ${
            s.status === 'Active' ? 'text-emerald-700' : 'text-slate-600'
          }`}
        >
          {s.status}
        </span>
      ),
    },
    {
      key: 'credentials',
      header: 'Actions',
      render: (s) => (
        <div className="flex flex-wrap items-center gap-1.5">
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
            Login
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
      expectedRole="admin"
      title="Student Management"
      subtitle="Admissions, class placements, and School Admin credential issuance for Students & Parents"
      actions={
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2563eb] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Admit Student &amp; Issue Logins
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
          placeholder="Search by admission no or student name..."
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
              options: [
                { value: 'Active', label: 'Active' },
                { value: 'Transferred', label: 'Transferred' },
                { value: 'Graduated', label: 'Graduated' },
                { value: 'Archived', label: 'Archived' },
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
        onRetry={() => void loadStudents()}
        emptyTitle="No student records found"
        emptyDescription="Admit students and issue Student & Parent portal credentials once PostgreSQL is connected."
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

      <FormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="New Student Admission & Portal Credentials"
        subtitle="School Admin can issue Student and Parent portal usernames & passwords during admission"
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSubmit(onCreateStudent)} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="admissionNo"
              label="Admission Number"
              required
              placeholder="e.g. ADM-2082-001"
              registration={register('admissionNo')}
              error={errors.admissionNo}
            />
            <DatePickerField
              id="dateOfBirth"
              label="Date of Birth"
              required
              registration={register('dateOfBirth')}
              error={errors.dateOfBirth}
            />
            <FormField
              id="firstName"
              label="First Name"
              required
              registration={register('firstName')}
              error={errors.firstName}
            />
            <FormField
              id="lastName"
              label="Last Name"
              required
              registration={register('lastName')}
              error={errors.lastName}
            />
            <SelectField
              id="gender"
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
              id="rollNo"
              label="Roll Number"
              required
              registration={register('rollNo')}
              error={errors.rollNo}
            />
            <FormField
              id="className"
              label="Class / Grade"
              required
              placeholder="e.g. Grade 10"
              registration={register('className')}
              error={errors.className}
            />
            <FormField
              id="sectionName"
              label="Section"
              required
              placeholder="e.g. A"
              registration={register('sectionName')}
              error={errors.sectionName}
            />
            <FormField
              id="guardianName"
              label="Primary Guardian Name"
              required
              registration={register('guardianName')}
              error={errors.guardianName}
            />
            <FormField
              id="guardianPhone"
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
                <span>Issue Student Portal Username &amp; Password</span>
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
                  id="st-username"
                  label="Student Username"
                  required
                  registration={register('studentUsername')}
                  error={errors.studentUsername}
                />
                <FormField
                  id="st-email"
                  label="Student Email"
                  type="email"
                  required
                  registration={register('studentEmail')}
                  error={errors.studentEmail}
                />
                <FormField
                  id="st-password"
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
                <span>Issue Parent / Guardian Portal Username &amp; Password</span>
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
                  id="pa-username"
                  label="Parent Username"
                  required
                  registration={register('parentUsername')}
                  error={errors.parentUsername}
                />
                <FormField
                  id="pa-email"
                  label="Parent Email"
                  type="email"
                  required
                  registration={register('parentEmail')}
                  error={errors.parentEmail}
                />
                <FormField
                  id="pa-password"
                  label="Parent Password"
                  type="text"
                  required
                  registration={register('parentPassword')}
                  error={errors.parentPassword}
                />
              </div>
            )}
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
              {isSubmitting ? 'Saving...' : 'Save Student & Credentials'}
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal
        isOpen={Boolean(credentialTarget)}
        onClose={() => setCredentialTarget(null)}
        title="Issue Student or Parent Portal Login"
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
              { value: 'student', label: 'Student Portal Login' },
              { value: 'parent', label: 'Parent / Guardian Portal Login' },
            ]}
            registration={portalForm.register('role')}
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
          <div className="flex justify-end">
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
            label="Temporary Password"
            type="text"
            required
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
              Issue Login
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
              options={[
                { value: 'Active', label: 'Active' },
                { value: 'Transferred', label: 'Transferred' },
                { value: 'Graduated', label: 'Graduated' },
                { value: 'Archived', label: 'Archived' },
              ]}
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

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
