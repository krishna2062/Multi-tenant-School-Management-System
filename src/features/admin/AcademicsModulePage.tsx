import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { FormModal } from '../../components/common/FormModal';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { ToastContainer } from '../../components/common/ToastContainer';
import { DatePickerField, FormField, SelectField } from '../../components/forms/FormFields';
import { useToastState } from '../../hooks/useToast';
import { academicsService } from '../../services/academicsService';
import type { AcademicSessionDto, ClassRoomDto, SubjectDto } from '../../types/domain';

type AcademicTab = 'sessions' | 'classes' | 'subjects';

const classSchema = z.object({
  name: z.string().trim().min(1, 'Class name is required'),
  numericGrade: z.number({ message: 'Enter a valid grade between 1 and 12' }).int().min(1).max(12),
});

const subjectSchema = z.object({
  code: z.string().trim().min(2, 'Subject code is required'),
  name: z.string().trim().min(2, 'Subject name is required'),
  type: z.enum(['Core', 'Elective', 'Lab']),
});

const sessionSchema = z.object({
  name: z.string().trim().min(3, 'Session name is required'),
  startDate: z.string().min(1, 'Start date required'),
  endDate: z.string().min(1, 'End date required'),
  isCurrent: z.boolean(),
});

export function AcademicsModulePage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [tab, setTab] = useState<AcademicTab>('classes');
  const [modalOpen, setModalOpen] = useState(false);

  const [sessions, setSessions] = useState<AcademicSessionDto[]>([]);
  const [classes, setClasses] = useState<ClassRoomDto[]>([]);
  const [subjects, setSubjects] = useState<SubjectDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const [editClass, setEditClass] = useState<ClassRoomDto | null>(null);
  const [editSubject, setEditSubject] = useState<SubjectDto | null>(null);
  const [editSession, setEditSession] = useState<AcademicSessionDto | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'class'; item: ClassRoomDto }
    | { kind: 'subject'; item: SubjectDto }
    | { kind: 'session'; item: AcademicSessionDto }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  const classForm = useForm<z.infer<typeof classSchema>>({ resolver: zodResolver(classSchema) });
  const subjectForm = useForm<z.infer<typeof subjectSchema>>({
    resolver: zodResolver(subjectSchema),
    defaultValues: { type: 'Core' },
  });
  const sessionForm = useForm<z.infer<typeof sessionSchema>>({
    resolver: zodResolver(sessionSchema),
    defaultValues: { isCurrent: false },
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [cls, subs, sess] = await Promise.all([
        academicsService.listClasses(),
        academicsService.listSubjects(),
        academicsService.listSessions(),
      ]);
      setClasses(cls);
      setSubjects(subs);
      setSessions(sess);
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load academic records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openCreateModal = () => {
    setEditClass(null);
    setEditSubject(null);
    setEditSession(null);
    classForm.reset({ name: '', numericGrade: 1 });
    subjectForm.reset({ code: '', name: '', type: 'Core' });
    sessionForm.reset({ name: '', startDate: '', endDate: '', isCurrent: false });
    setModalOpen(true);
  };

  const openEditClass = (item: ClassRoomDto) => {
    setEditClass(item);
    setEditSubject(null);
    setEditSession(null);
    classForm.reset({ name: item.name, numericGrade: item.numericGrade });
    setModalOpen(true);
  };

  const openEditSubject = (item: SubjectDto) => {
    setEditSubject(item);
    setEditClass(null);
    setEditSession(null);
    subjectForm.reset({ code: item.code, name: item.name, type: item.type });
    setModalOpen(true);
  };

  const openEditSession = (item: AcademicSessionDto) => {
    setEditSession(item);
    setEditClass(null);
    setEditSubject(null);
    sessionForm.reset({
      name: item.name,
      startDate: item.startDate,
      endDate: item.endDate,
      isCurrent: item.isCurrent,
    });
    setModalOpen(true);
  };

  const submitClass = async (values: z.infer<typeof classSchema>) => {
    try {
      if (editClass) {
        await academicsService.updateClass(editClass.id, values);
        pushToast({ variant: 'success', title: 'Class Updated' });
      } else {
        await academicsService.createClass(values);
        pushToast({ variant: 'success', title: 'Class Created' });
      }
      setModalOpen(false);
      setEditClass(null);
      classForm.reset();
      void loadAll();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Save Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const submitSubject = async (values: z.infer<typeof subjectSchema>) => {
    try {
      if (editSubject) {
        await academicsService.updateSubject(editSubject.id, values);
        pushToast({ variant: 'success', title: 'Subject Updated' });
      } else {
        await academicsService.createSubject(values);
        pushToast({ variant: 'success', title: 'Subject Created' });
      }
      setModalOpen(false);
      setEditSubject(null);
      subjectForm.reset();
      void loadAll();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Save Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const submitSession = async (values: z.infer<typeof sessionSchema>) => {
    try {
      if (editSession) {
        await academicsService.updateSession(editSession.id, values);
        pushToast({ variant: 'success', title: 'Academic Session Updated' });
      } else {
        await academicsService.createSession(values);
        pushToast({ variant: 'success', title: 'Academic Session Created' });
      }
      setModalOpen(false);
      setEditSession(null);
      sessionForm.reset();
      void loadAll();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Save Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const onConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === 'class') {
        await academicsService.deleteClass(deleteTarget.item.id);
        pushToast({ variant: 'success', title: 'Class Deleted' });
      } else if (deleteTarget.kind === 'subject') {
        await academicsService.deleteSubject(deleteTarget.item.id);
        pushToast({ variant: 'success', title: 'Subject Deleted' });
      } else {
        await academicsService.deleteSession(deleteTarget.item.id);
        pushToast({ variant: 'success', title: 'Academic Session Deleted' });
      }
      setDeleteTarget(null);
      void loadAll();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Delete Failed',
        description: (err as { message?: string })?.message || 'Unable to delete record.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const classCols: DataColumn<ClassRoomDto>[] = [
    { key: 'name', header: 'Class Name', render: (c) => c.name },
    { key: 'grade', header: 'Numeric Grade', align: 'right', render: (c) => c.numericGrade },
    { key: 'sections', header: 'Sections', align: 'right', render: (c) => c.sectionCount },
    { key: 'students', header: 'Enrolled Students', align: 'right', render: (c) => c.studentCount },
    {
      key: 'actions',
      header: 'Actions',
      render: (c) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEditClass(c)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget({ kind: 'class', item: c })}
            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
          >
            <Trash2 className="h-3 w-3" />
            Delete
          </button>
        </div>
      ),
    },
  ];

  const subjectCols: DataColumn<SubjectDto>[] = [
    { key: 'code', header: 'Code', render: (s) => <span className="font-mono text-xs">{s.code}</span> },
    { key: 'name', header: 'Subject Name', render: (s) => s.name },
    { key: 'type', header: 'Type', render: (s) => s.type },
    {
      key: 'actions',
      header: 'Actions',
      render: (s) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEditSubject(s)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget({ kind: 'subject', item: s })}
            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
          >
            <Trash2 className="h-3 w-3" />
            Delete
          </button>
        </div>
      ),
    },
  ];

  const sessionCols: DataColumn<AcademicSessionDto>[] = [
    { key: 'name', header: 'Academic Year', render: (s) => s.name },
    { key: 'start', header: 'Start Date', render: (s) => s.startDate },
    { key: 'end', header: 'End Date', render: (s) => s.endDate },
    {
      key: 'current',
      header: 'Active',
      render: (s) => (
        <span className={`text-xs font-semibold ${s.isCurrent ? 'text-emerald-700' : 'text-slate-500'}`}>
          {s.isCurrent ? 'Current' : 'Inactive'}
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
            onClick={() => openEditSession(s)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget({ kind: 'session', item: s })}
            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
          >
            <Trash2 className="h-3 w-3" />
            Delete
          </button>
        </div>
      ),
    },
  ];

  const isEditing = Boolean(editClass || editSubject || editSession);

  return (
    <DashboardLayout
      expectedRole="admin"
      title="Academic Structure"
      subtitle="Manage academic sessions, classes, sections, and curriculum subjects"
      actions={
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add {tab === 'classes' ? 'Class' : tab === 'subjects' ? 'Subject' : 'Session'}
        </button>
      }
    >
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
        {(
          [
            { id: 'classes', label: 'Classes & Sections' },
            { id: 'subjects', label: 'Subjects' },
            { id: 'sessions', label: 'Academic Sessions' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === item.id
                ? 'bg-[#0a3b54] text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'classes' && (
        <DataTable
          columns={classCols}
          rows={classes}
          rowKey={(r) => r.id}
          isLoading={loading}
          error={apiError}
          onRetry={() => void loadAll()}
          emptyTitle="No classes configured"
          emptyDescription="Add grade levels and sections to enroll students and assign subjects."
        />
      )}
      {tab === 'subjects' && (
        <DataTable
          columns={subjectCols}
          rows={subjects}
          rowKey={(r) => r.id}
          isLoading={loading}
          error={apiError}
          onRetry={() => void loadAll()}
          emptyTitle="No subjects configured"
          emptyDescription="Define core, elective, and lab subjects for class assignment."
        />
      )}
      {tab === 'sessions' && (
        <DataTable
          columns={sessionCols}
          rows={sessions}
          rowKey={(r) => r.id}
          isLoading={loading}
          error={apiError}
          onRetry={() => void loadAll()}
          emptyTitle="No academic sessions configured"
          emptyDescription="Create an academic year (e.g. 2082-83) to anchor admissions, exams, and fee structures."
        />
      )}

      <FormModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditClass(null);
          setEditSubject(null);
          setEditSession(null);
        }}
        title={`${isEditing ? 'Edit' : 'Create'} ${
          tab === 'classes' ? 'Class' : tab === 'subjects' ? 'Subject' : 'Academic Session'
        }`}
      >
        {tab === 'classes' && (
          <form onSubmit={classForm.handleSubmit(submitClass)} className="space-y-4">
            <FormField
              id="className"
              label="Class Name"
              required
              placeholder="e.g. Grade 10"
              registration={classForm.register('name')}
              error={classForm.formState.errors.name}
            />
            <FormField
              id="numericGrade"
              label="Numeric Grade (1–12)"
              type="number"
              required
              registration={classForm.register('numericGrade', { valueAsNumber: true })}
              error={classForm.formState.errors.numericGrade}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={classForm.formState.isSubmitting}
                className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
              >
                {editClass ? 'Save Changes' : 'Save Class'}
              </button>
            </div>
          </form>
        )}
        {tab === 'subjects' && (
          <form onSubmit={subjectForm.handleSubmit(submitSubject)} className="space-y-4">
            <FormField
              id="subCode"
              label="Subject Code"
              required
              placeholder="e.g. MATH-101"
              registration={subjectForm.register('code')}
              error={subjectForm.formState.errors.code}
            />
            <FormField
              id="subName"
              label="Subject Name"
              required
              placeholder="e.g. Compulsory Mathematics"
              registration={subjectForm.register('name')}
              error={subjectForm.formState.errors.name}
            />
            <SelectField
              id="subType"
              label="Subject Type"
              required
              options={[
                { value: 'Core', label: 'Core' },
                { value: 'Elective', label: 'Elective' },
                { value: 'Lab', label: 'Lab / Practical' },
              ]}
              registration={subjectForm.register('type')}
              error={subjectForm.formState.errors.type}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={subjectForm.formState.isSubmitting}
                className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
              >
                {editSubject ? 'Save Changes' : 'Save Subject'}
              </button>
            </div>
          </form>
        )}
        {tab === 'sessions' && (
          <form onSubmit={sessionForm.handleSubmit(submitSession)} className="space-y-4">
            <FormField
              id="sessName"
              label="Session Name"
              required
              placeholder="e.g. 2082-2083"
              registration={sessionForm.register('name')}
              error={sessionForm.formState.errors.name}
            />
            <DatePickerField
              id="startDate"
              label="Start Date"
              required
              registration={sessionForm.register('startDate')}
              error={sessionForm.formState.errors.startDate}
            />
            <DatePickerField
              id="endDate"
              label="End Date"
              required
              registration={sessionForm.register('endDate')}
              error={sessionForm.formState.errors.endDate}
            />
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                {...sessionForm.register('isCurrent')}
                className="h-4 w-4 rounded border-slate-300 text-[#3b82f6]"
              />
              Set as active current academic session
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sessionForm.formState.isSubmitting}
                className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
              >
                {editSession ? 'Save Changes' : 'Save Session'}
              </button>
            </div>
          </form>
        )}
      </FormModal>

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        variant="danger"
        title={
          deleteTarget?.kind === 'class'
            ? `Delete class "${deleteTarget.item.name}"?`
            : deleteTarget?.kind === 'subject'
              ? `Delete subject "${deleteTarget.item.name}"?`
              : `Delete session "${deleteTarget?.item.name ?? ''}"?`
        }
        description="This permanently removes the record from PostgreSQL. Related timetable or homework links will be cleaned up."
        confirmLabel="Delete"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onConfirmDelete()}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
