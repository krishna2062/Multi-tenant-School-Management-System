import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { FormModal } from '../../components/common/FormModal';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { ToastContainer } from '../../components/common/ToastContainer';
import { DatePickerField, FormField, SelectField } from '../../components/forms/FormFields';
import { useToastState } from '../../hooks/useToast';
import { academicsService } from '../../services/academicsService';
import { hrService } from '../../services/hrService';
import type {
  AcademicSessionDto,
  ClassRoomDto,
  EmployeeDto,
  SubjectDto,
} from '../../types/domain';

type AcademicTab = 'sessions' | 'classes' | 'subjects';

interface NewSubjectDraft {
  code: string;
  name: string;
  type: 'Core' | 'Elective' | 'Lab';
  fullMarks: number;
  passMarks: number;
}

const classSchema = z.object({
  name: z.string().trim().min(1, 'Class name is required'),
  numericGrade: z.number({ message: 'Enter a valid grade between 1 and 12' }).int().min(1).max(12),
  classTeacherEmployeeId: z.string().optional(),
});

const subjectSchema = z.object({
  code: z.string().trim().min(2, 'Subject code is required'),
  name: z.string().trim().min(2, 'Subject name is required'),
  type: z.enum(['Core', 'Elective', 'Lab']),
  fullMarks: z.number({ message: 'Enter full marks' }).positive('Must be > 0').max(500),
  passMarks: z.number({ message: 'Enter pass marks' }).min(0, 'Must be >= 0'),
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
  const [employees, setEmployees] = useState<EmployeeDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const [editClass, setEditClass] = useState<ClassRoomDto | null>(null);
  const [editSubject, setEditSubject] = useState<SubjectDto | null>(null);
  const [editSession, setEditSession] = useState<AcademicSessionDto | null>(null);

  // Class modal subject assignment state
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [newSubjects, setNewSubjects] = useState<NewSubjectDraft[]>([]);
  const [inlineSub, setInlineSub] = useState<NewSubjectDraft>({
    code: '',
    name: '',
    type: 'Core',
    fullMarks: 100,
    passMarks: 40,
  });

  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'class'; item: ClassRoomDto }
    | { kind: 'subject'; item: SubjectDto }
    | { kind: 'session'; item: AcademicSessionDto }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  const classForm = useForm<z.infer<typeof classSchema>>({
    resolver: zodResolver(classSchema),
    defaultValues: { classTeacherEmployeeId: '' },
  });
  const subjectForm = useForm<z.infer<typeof subjectSchema>>({
    resolver: zodResolver(subjectSchema),
    defaultValues: { type: 'Core', fullMarks: 100, passMarks: 40 },
  });
  const sessionForm = useForm<z.infer<typeof sessionSchema>>({
    resolver: zodResolver(sessionSchema),
    defaultValues: { isCurrent: false },
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [cls, subs, sess, empRes] = await Promise.all([
        academicsService.listClasses(),
        academicsService.listSubjects(),
        academicsService.listSessions(),
        hrService.listEmployees({ page: 1, pageSize: 100 }),
      ]);
      setClasses(cls);
      setSubjects(subs);
      setSessions(sess);
      setEmployees(empRes.items);
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load academic records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const resetInlineSubjectDraft = () => {
    setInlineSub({ code: '', name: '', type: 'Core', fullMarks: 100, passMarks: 40 });
  };

  const openCreateModal = () => {
    setEditClass(null);
    setEditSubject(null);
    setEditSession(null);
    setSelectedSubjectIds([]);
    setNewSubjects([]);
    resetInlineSubjectDraft();
    classForm.reset({ name: '', numericGrade: 1, classTeacherEmployeeId: '' });
    subjectForm.reset({ code: '', name: '', type: 'Core', fullMarks: 100, passMarks: 40 });
    sessionForm.reset({ name: '', startDate: '', endDate: '', isCurrent: false });
    setModalOpen(true);
  };

  const openEditClass = (item: ClassRoomDto) => {
    setEditClass(item);
    setEditSubject(null);
    setEditSession(null);
    setSelectedSubjectIds((item.subjects ?? []).map((s) => s.id));
    setNewSubjects([]);
    resetInlineSubjectDraft();
    classForm.reset({
      name: item.name,
      numericGrade: item.numericGrade,
      classTeacherEmployeeId: item.classTeacherEmployeeId ?? '',
    });
    setModalOpen(true);
  };

  const openEditSubject = (item: SubjectDto) => {
    setEditSubject(item);
    setEditClass(null);
    setEditSession(null);
    subjectForm.reset({
      code: item.code,
      name: item.name,
      type: item.type,
      fullMarks: item.fullMarks ?? 100,
      passMarks: item.passMarks ?? 40,
    });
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

  const toggleSubjectId = (id: string) => {
    setSelectedSubjectIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const addInlineSubject = () => {
    const code = inlineSub.code.trim().toUpperCase();
    const name = inlineSub.name.trim();
    if (!code || !name) {
      pushToast({
        variant: 'error',
        title: 'Enter Subject Code & Name',
        description: 'Both code and name are required to add a new subject.',
      });
      return;
    }
    if (inlineSub.passMarks > inlineSub.fullMarks) {
      pushToast({
        variant: 'error',
        title: 'Invalid Marks',
        description: 'Pass marks cannot exceed full marks.',
      });
      return;
    }
    if (newSubjects.some((s) => s.code === code)) {
      pushToast({ variant: 'error', title: 'Duplicate Code', description: `${code} is already queued.` });
      return;
    }
    setNewSubjects((prev) => [
      ...prev,
      {
        code,
        name,
        type: inlineSub.type,
        fullMarks: Number(inlineSub.fullMarks) || 100,
        passMarks: Number(inlineSub.passMarks) || 40,
      },
    ]);
    resetInlineSubjectDraft();
  };

  const submitClass = async (values: z.infer<typeof classSchema>) => {
    try {
      const payload = {
        name: values.name,
        numericGrade: values.numericGrade,
        classTeacherEmployeeId: values.classTeacherEmployeeId || null,
        subjectIds: selectedSubjectIds,
        newSubjects: newSubjects.length > 0 ? newSubjects : undefined,
      };
      if (editClass) {
        await academicsService.updateClass(editClass.id, payload);
        pushToast({ variant: 'success', title: 'Class Updated', description: 'Class teacher and subjects saved.' });
      } else {
        await academicsService.createClass(payload);
        pushToast({ variant: 'success', title: 'Class Created', description: 'Class created with assigned subjects.' });
      }
      setModalOpen(false);
      setEditClass(null);
      setSelectedSubjectIds([]);
      setNewSubjects([]);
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
    if (values.passMarks > values.fullMarks) {
      pushToast({
        variant: 'error',
        title: 'Invalid Marks',
        description: 'Pass marks cannot exceed full marks.',
      });
      return;
    }
    try {
      if (editSubject) {
        await academicsService.updateSubject(editSubject.id, values);
        pushToast({ variant: 'success', title: 'Subject Updated' });
      } else {
        await academicsService.createSubject(values);
        pushToast({ variant: 'success', title: 'Subject Registered' });
      }
      setModalOpen(false);
      setEditSubject(null);
      subjectForm.reset({ code: '', name: '', type: 'Core', fullMarks: 100, passMarks: 40 });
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
    { key: 'name', header: 'Class Name', render: (c) => <span className="font-semibold text-slate-900">{c.name}</span> },
    { key: 'grade', header: 'Grade', align: 'right', render: (c) => c.numericGrade },
    {
      key: 'teacher',
      header: 'Class Teacher',
      render: (c) =>
        c.classTeacherName ? (
          <span className="font-medium text-slate-800">{c.classTeacherName}</span>
        ) : (
          <span className="text-xs text-slate-400">Not assigned</span>
        ),
    },
    {
      key: 'subjects',
      header: 'Assigned Subjects',
      render: (c) => {
        const list = c.subjects ?? [];
        if (list.length === 0) return <span className="text-xs text-slate-400">None assigned</span>;
        return (
          <div className="flex flex-wrap gap-1">
            {list.slice(0, 4).map((s) => (
              <span
                key={s.id}
                className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700"
              >
                {s.name}
              </span>
            ))}
            {list.length > 4 && (
              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                +{list.length - 4} more
              </span>
            )}
          </div>
        );
      },
    },
    { key: 'sections', header: 'Sections', align: 'right', render: (c) => c.sectionCount },
    { key: 'students', header: 'Students', align: 'right', render: (c) => c.studentCount },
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
    { key: 'name', header: 'Subject Name', render: (s) => <span className="font-medium text-slate-900">{s.name}</span> },
    { key: 'type', header: 'Type', render: (s) => s.type },
    { key: 'fm', header: 'Full Marks', align: 'right', render: (s) => s.fullMarks ?? 100 },
    { key: 'pm', header: 'Pass Marks', align: 'right', render: (s) => s.passMarks ?? 40 },
    { key: 'classes', header: 'Classes Using', align: 'right', render: (s) => s.assignedClassCount ?? 0 },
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
      title="Academic Structure & Subjects"
      subtitle="Register subjects, create classes with assigned subjects & class teachers, and manage academic sessions"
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
            { id: 'classes', label: `Classes & Sections (${classes.length})` },
            { id: 'subjects', label: `Subjects (${subjects.length})` },
            { id: 'sessions', label: `Academic Sessions (${sessions.length})` },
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
          emptyDescription="Add grade levels, assign a Class Teacher, and attach curriculum subjects."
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
          emptyTitle="No subjects registered"
          emptyDescription="Register core, elective, and lab subjects with full marks and pass marks."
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
        maxWidthClass={tab === 'classes' ? 'max-w-2xl' : 'max-w-lg'}
      >
        {tab === 'classes' && (
          <form onSubmit={classForm.handleSubmit(submitClass)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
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
            </div>

            <SelectField
              id="classTeacherEmployeeId"
              label="Assigned Class Teacher (can enter & publish results)"
              options={[
                { value: '', label: '— No Class Teacher Assigned —' },
                ...employees.map((e) => ({
                  value: e.id,
                  label: `${e.fullName} (${e.employeeCode}${e.portalRole ? ` · ${e.portalRole}` : ''})`,
                })),
              ]}
              registration={classForm.register('classTeacherEmployeeId')}
              error={classForm.formState.errors.classTeacherEmployeeId}
            />

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-slate-900">
                  Assign Subjects to Class
                </h4>
                <span className="text-[11px] text-slate-500">
                  {selectedSubjectIds.length + newSubjects.length} selected
                </span>
              </div>

              {subjects.length > 0 ? (
                <div className="grid max-h-44 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {subjects.map((s) => {
                    const checked = selectedSubjectIds.includes(s.id);
                    return (
                      <label
                        key={s.id}
                        className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition ${
                          checked
                            ? 'border-[#3b82f6] bg-blue-50 text-slate-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSubjectId(s.id)}
                          className="h-3.5 w-3.5 rounded border-slate-300 accent-[#3b82f6]"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium">{s.name}</div>
                          <div className="text-[10px] text-slate-500">
                            {s.code} · FM {s.fullMarks ?? 100} / PM {s.passMarks ?? 40}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  No subjects registered yet. Add new subjects below!
                </p>
              )}

              {newSubjects.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {newSubjects.map((ns) => (
                    <span
                      key={ns.code}
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-800"
                    >
                      <span>
                        New: {ns.code} - {ns.name} ({ns.fullMarks}/{ns.passMarks})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setNewSubjects((prev) => prev.filter((item) => item.code !== ns.code))
                        }
                        className="text-emerald-700 hover:text-rose-600"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="border-t border-slate-200 pt-3">
                <p className="mb-2 text-[11px] font-semibold text-slate-700">
                  Quick-Add New Subject While Creating Class
                </p>
                <div className="grid gap-2 sm:grid-cols-12">
                  <input
                    type="text"
                    placeholder="Code (MATH)"
                    value={inlineSub.code}
                    onChange={(e) => setInlineSub((p) => ({ ...p, code: e.target.value }))}
                    className="sm:col-span-3 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Subject Name"
                    value={inlineSub.name}
                    onChange={(e) => setInlineSub((p) => ({ ...p, name: e.target.value }))}
                    className="sm:col-span-4 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    placeholder="FM"
                    title="Full Marks"
                    value={inlineSub.fullMarks}
                    onChange={(e) =>
                      setInlineSub((p) => ({ ...p, fullMarks: Number(e.target.value) }))
                    }
                    className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    placeholder="PM"
                    title="Pass Marks"
                    value={inlineSub.passMarks}
                    onChange={(e) =>
                      setInlineSub((p) => ({ ...p, passMarks: Number(e.target.value) }))
                    }
                    className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={addInlineSubject}
                    className="sm:col-span-1 inline-flex items-center justify-center rounded-lg bg-[#0a3b54] px-2 py-1.5 text-xs font-semibold text-white hover:bg-[#0f4b6b]"
                    title="Add Subject"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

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
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                id="subFullMarks"
                label="Full Marks"
                type="number"
                required
                registration={subjectForm.register('fullMarks', { valueAsNumber: true })}
                error={subjectForm.formState.errors.fullMarks}
              />
              <FormField
                id="subPassMarks"
                label="Pass Marks"
                type="number"
                required
                registration={subjectForm.register('passMarks', { valueAsNumber: true })}
                error={subjectForm.formState.errors.passMarks}
              />
            </div>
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
