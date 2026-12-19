import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Award,
  Bell,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileSpreadsheet,
  GraduationCap,
  IdCard,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { StatCard } from '../../components/dashboard/StatCard';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { SearchBar } from '../../components/tables/SearchBar';
import { Avatar } from '../../components/common/Avatar';
import { FormModal } from '../../components/common/FormModal';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { ToastContainer } from '../../components/common/ToastContainer';
import { EmptyState } from '../../components/common/StateViews';
import { StudentProfileModal } from '../../components/common/StudentProfileModal';
import { PrintableResultModal } from '../../components/print/PrintableResultModal';
import { PrintableIdCardModal } from '../../components/print/PrintableIdCardModal';
import {
  PrintableAdmitCardModal,
  type AdmitCardStudentInfo,
} from '../../components/print/PrintableAdmitCardModal';
import { PrintableBulkResultsModal } from '../../components/print/PrintableBulkResultsModal';
import {
  DatePickerField,
  FormField,
  SelectField,
  TextareaField,
} from '../../components/forms/FormFields';
import { useAuth } from '../auth/AuthContext';
import { useDebounce } from '../../hooks/useDebounce';
import { usePagination } from '../../hooks/usePagination';
import { useToastState } from '../../hooks/useToast';
import { formatDateShort } from '../../lib/formatters';
import { academicsService } from '../../services/academicsService';
import { examsService } from '../../services/examsService';
import { noticesService } from '../../services/noticesService';
import { studentsService } from '../../services/studentsService';
import { MarksEntryPanel } from '../shared/MarksEntryPanel';
import type {
  ClassRoomDto,
  ExaminationDto,
  ExamResultDto,
  ExamReviewQueueItemDto,
  ExamReviewStatus,
  ExamRoutineDto,
  NoticeDto,
  StudentDto,
  SubjectDto,
} from '../../types/domain';

const examSchema = z.object({
  name: z.string().trim().min(2, 'Examination name is required'),
  examType: z.string().trim().min(2, 'Exam type is required'),
  startDate: z.string().min(1, 'Start date is required'),
  endDate: z.string().min(1, 'End date is required'),
});

const noticeSchema = z.object({
  title: z.string().trim().min(3, 'Notice title is required'),
  audienceRole: z.enum(['all', 'teacher', 'student', 'parent', 'hr', 'accountant', 'exam_section']),
  body: z.string().trim().min(5, 'Notice body is required'),
});

const routineSchema = z.object({
  examinationId: z.string().min(1, 'Select an examination'),
  classId: z.string().min(1, 'Select a class'),
  subjectId: z.string().min(1, 'Select a subject'),
  examDate: z.string().min(1, 'Exam date is required'),
  startTime: z.string().trim().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format (e.g. 10:00)'),
  endTime: z.string().trim().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format (e.g. 13:00)'),
  roomNo: z.string().optional(),
  fullMarks: z.number({ message: 'Enter valid full marks' }).positive('Must be positive'),
  passMarks: z.number({ message: 'Enter valid pass marks' }).min(0, 'Cannot be negative'),
  instructions: z.string().optional(),
});

function reviewBadgeClass(status: ExamReviewStatus): string {
  switch (status) {
    case 'Published':
      return 'border border-emerald-200 bg-emerald-50 text-emerald-700';
    case 'Verified':
      return 'border border-blue-200 bg-blue-50 text-blue-700';
    case 'Submitted':
      return 'border border-indigo-200 bg-indigo-50 text-indigo-700';
    case 'Returned':
      return 'border border-rose-200 bg-rose-50 text-rose-700';
    default:
      return 'border border-amber-200 bg-amber-50 text-amber-700';
  }
}

export function ExamDashboardPage() {
  const [totalStudents, setTotalStudents] = useState(0);
  const [exams, setExams] = useState<ExaminationDto[]>([]);
  const [routines, setRoutines] = useState<ExamRoutineDto[]>([]);
  const [queue, setQueue] = useState<ExamReviewQueueItemDto[]>([]);
  const [notices, setNotices] = useState<NoticeDto[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void Promise.allSettled([
      studentsService.listStudents({ page: 1, pageSize: 1 }),
      examsService.listExaminations(),
      examsService.listRoutines(),
      examsService.listReviewQueue(),
      noticesService.listNotices(),
    ])
      .then(([stuRes, exRes, rtRes, qRes, nRes]) => {
        if (stuRes.status === 'fulfilled') setTotalStudents(stuRes.value.totalCount);
        if (exRes.status === 'fulfilled') setExams(exRes.value);
        if (rtRes.status === 'fulfilled') setRoutines(rtRes.value);
        if (qRes.status === 'fulfilled') setQueue(qRes.value);
        if (nRes.status === 'fulfilled') setNotices(nRes.value.slice(0, 5));
      })
      .finally(() => setLoading(false));
  }, []);

  const awaitingRecheck = queue.filter((q) => q.reviewStatus === 'Submitted').length;
  const verifiedReady = queue.filter((q) => q.reviewStatus === 'Verified').length;
  const publishedSheets = queue.filter((q) => q.reviewStatus === 'Published').length;
  const today = new Date().toISOString().slice(0, 10);
  const upcomingRoutines = routines.filter((r) => r.examDate >= today).slice(0, 6);

  return (
    <DashboardLayout
      expectedRole="exam_section"
      title="Examination Controller Dashboard"
      subtitle="Manage exam notices, exam routines, student records, marks recheck, and official result publishing"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Students"
          value={loading ? '—' : String(totalStudents)}
          helperText="Active school student records"
          icon={<GraduationCap className="h-5 w-5" />}
        />
        <StatCard
          label="Examinations"
          value={loading ? '—' : String(exams.length)}
          helperText={`${routines.length} scheduled paper slots`}
          icon={<FileSpreadsheet className="h-5 w-5" />}
        />
        <StatCard
          label="Awaiting Recheck"
          value={loading ? '—' : String(awaitingRecheck)}
          helperText={`${verifiedReady} verified & ready to publish`}
          icon={<ClipboardCheck className="h-5 w-5" />}
        />
        <StatCard
          label="Final Published"
          value={loading ? '—' : String(publishedSheets)}
          helperText="Live for students & parents"
          icon={<Award className="h-5 w-5" />}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          to="/exam/marks-review"
          className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 transition hover:border-[#0a3b54] hover:shadow-xs"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
            <ClipboardCheck className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900">Marks Review Queue</div>
            <div className="text-[11px] text-slate-500">Recheck &amp; final publish</div>
          </div>
        </Link>
        <Link
          to="/exam/routine"
          className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 transition hover:border-[#0a3b54] hover:shadow-xs"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
            <CalendarClock className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900">Exam Routine</div>
            <div className="text-[11px] text-slate-500">Manage exam timetable</div>
          </div>
        </Link>
        <Link
          to="/exam/notices"
          className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 transition hover:border-[#0a3b54] hover:shadow-xs"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
            <Bell className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900">Exam Notices</div>
            <div className="text-[11px] text-slate-500">Publish exam circulars</div>
          </div>
        </Link>
        <Link
          to="/exam/students"
          className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 transition hover:border-[#0a3b54] hover:shadow-xs"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
            <GraduationCap className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900">Student Directory</div>
            <div className="text-[11px] text-slate-500">Full student details</div>
          </div>
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Upcoming Exam Routine</h2>
            <Link to="/exam/routine" className="text-xs font-medium text-[#0a3b54] hover:underline">
              Manage all
            </Link>
          </div>
          {upcomingRoutines.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No upcoming exam papers scheduled yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {upcomingRoutines.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-900">
                      {r.subjectName} <span className="font-normal text-slate-500">({r.className})</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {r.examinationName} {r.roomNo ? `· Room ${r.roomNo}` : ''}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-medium text-slate-800">{formatDateShort(r.examDate)}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {r.startTime} – {r.endTime}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Recent Exam &amp; School Notices</h2>
            <Link to="/exam/notices" className="text-xs font-medium text-[#0a3b54] hover:underline">
              Manage notices
            </Link>
          </div>
          {notices.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No notices published yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {notices.map((n) => (
                <div key={n.id} className="py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{n.title}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-600">
                      {n.audienceRole}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-600">{n.body}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
}

export function ExamNoticesPage() {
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
    defaultValues: { title: '', audienceRole: 'all', body: '' },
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
    form.reset({ title: '', audienceRole: 'all', body: '' });
    setModalOpen(true);
  };

  const openEdit = (n: NoticeDto) => {
    setEditTarget(n);
    const validAudience = (
      ['all', 'teacher', 'student', 'parent', 'hr', 'accountant', 'exam_section'].includes(
        n.audienceRole,
      )
        ? n.audienceRole
        : 'all'
    ) as z.infer<typeof noticeSchema>['audienceRole'];
    form.reset({ title: n.title, audienceRole: validAudience, body: n.body });
    setModalOpen(true);
  };

  const onSave = async (values: z.infer<typeof noticeSchema>) => {
    try {
      if (editTarget) {
        await noticesService.updateNotice(editTarget.id, values);
        pushToast({ variant: 'success', title: 'Exam Notice Updated' });
      } else {
        await noticesService.createNotice(values);
        pushToast({ variant: 'success', title: 'Exam Notice Published' });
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
    { key: 'title', header: 'Notice Title', render: (n) => <span className="font-medium text-slate-900">{n.title}</span> },
    { key: 'audience', header: 'Audience', render: (n) => <span className="uppercase text-xs text-slate-600">{n.audienceRole}</span> },
    { key: 'by', header: 'Published By', render: (n) => n.publishedByName },
    { key: 'date', header: 'Date', render: (n) => formatDateShort(n.publishedAt) },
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
      expectedRole="exam_section"
      title="Exam Notices & Circulars"
      subtitle="Publish examination schedules, admit card updates, and result notices to students, parents, and teachers"
      actions={
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Publish Exam Notice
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
        emptyDescription="Publish exam circulars and result announcements for students, parents, and faculty."
      />

      <FormModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditTarget(null);
        }}
        title={editTarget ? 'Edit Exam Notice' : 'Publish Exam Notice'}
      >
        <form onSubmit={form.handleSubmit(onSave)} className="space-y-4">
          <FormField id="exn-title" label="Notice Title" required registration={form.register('title')} error={form.formState.errors.title} />
          <SelectField
            id="exn-aud"
            label="Target Audience"
            required
            options={[
              { value: 'all', label: 'All School Users' },
              { value: 'student', label: 'Students Only' },
              { value: 'parent', label: 'Parents Only' },
              { value: 'teacher', label: 'Teachers Only' },
              { value: 'exam_section', label: 'Exam Section Only' },
            ]}
            registration={form.register('audienceRole')}
            error={form.formState.errors.audienceRole}
          />
          <TextareaField id="exn-body" label="Announcement Body" rows={5} required registration={form.register('body')} error={form.formState.errors.body} />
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
        title="Delete Notice"
        description={`Delete notice "${deleteTarget?.title}"?`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDelete()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function ExamExaminationsPage() {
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
  });

  const loadExams = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setRows(await examsService.listExaminations());
    } catch (err) {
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
    form.reset({ name: e.name, examType: e.examType, startDate: e.startDate, endDate: e.endDate });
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

  const onTogglePublishAll = async (exam: ExaminationDto) => {
    try {
      const nextPublished = exam.status !== 'Published';
      await examsService.publishResults(exam.id, { published: nextPublished });
      pushToast({
        variant: 'success',
        title: nextPublished ? 'Examination Final Published' : 'Examination Unpublished',
        description: nextPublished
          ? `All marks for ${exam.name} are now published to students and parents.`
          : `${exam.name} has been moved back to unpublished status.`,
      });
      void loadExams();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Publish Toggle Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const cols: DataColumn<ExaminationDto>[] = [
    { key: 'name', header: 'Examination Name', render: (e) => <span className="font-semibold text-slate-900">{e.name}</span> },
    { key: 'type', header: 'Type', render: (e) => e.examType },
    { key: 'session', header: 'Session', render: (e) => e.academicSessionName },
    {
      key: 'dates',
      header: 'Schedule',
      render: (e) => `${formatDateShort(e.startDate)} – ${formatDateShort(e.endDate)}`,
    },
    {
      key: 'status',
      header: 'Status',
      render: (e) => (
        <span
          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
            e.status === 'Published'
              ? 'bg-emerald-50 text-emerald-700'
              : 'bg-amber-50 text-amber-700'
          }`}
        >
          {e.status}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (e) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void onTogglePublishAll(e)}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
              e.status === 'Published'
                ? 'border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                : 'bg-emerald-600 text-white hover:bg-emerald-700'
            }`}
          >
            <Send className="h-3 w-3" />
            {e.status === 'Published' ? 'Unpublish' : 'Publish All'}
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
      expectedRole="exam_section"
      title="Examinations"
      subtitle="Create and schedule exams anytime — Unit Tests, Terminals, Pre-Boards, or Final Exams"
      actions={
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Create Examination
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
        emptyTitle="No examinations created yet"
        emptyDescription="Create an examination anytime to set its routine and collect marks from teachers."
      />

      <FormModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditTarget(null);
        }}
        title={editTarget ? 'Edit Examination' : 'Create New Examination'}
      >
        <form onSubmit={form.handleSubmit(onSave)} className="space-y-4">
          <FormField id="ee-name" label="Examination Name" required placeholder="e.g. First Terminal Examination 2083" registration={form.register('name')} error={form.formState.errors.name} />
          <SelectField
            id="ee-type"
            label="Exam Type"
            required
            options={[
              { value: 'Unit Test', label: 'Unit Test' },
              { value: 'Monthly Test', label: 'Monthly Test' },
              { value: 'Terminal', label: 'Terminal Examination' },
              { value: 'Mid-Term', label: 'Mid-Term Examination' },
              { value: 'Pre-Board', label: 'Pre-Board' },
              { value: 'Final', label: 'Final / Annual Examination' },
            ]}
            registration={form.register('examType')}
            error={form.formState.errors.examType}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <DatePickerField id="ee-start" label="Start Date" required registration={form.register('startDate')} error={form.formState.errors.startDate} />
            <DatePickerField id="ee-end" label="End Date" required registration={form.register('endDate')} error={form.formState.errors.endDate} />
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
        title="Delete Examination"
        description={`Delete "${deleteTarget?.name}" along with its routine and marks?`}
        confirmLabel="Delete Examination"
        variant="danger"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDelete()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function ExamRoutinePage() {
  const { schoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const [exams, setExams] = useState<ExaminationDto[]>([]);
  const [classes, setClasses] = useState<ClassRoomDto[]>([]);
  const [subjects, setSubjects] = useState<SubjectDto[]>([]);
  const [rows, setRows] = useState<ExamRoutineDto[]>([]);
  const [examFilter, setExamFilter] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<ExamRoutineDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExamRoutineDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [admitPickerOpen, setAdmitPickerOpen] = useState(false);
  const [admitExamId, setAdmitExamId] = useState('');
  const [admitClassId, setAdmitClassId] = useState('');
  const [admitLoading, setAdmitLoading] = useState(false);
  const [admitPrintOpen, setAdmitPrintOpen] = useState(false);
  const [admitStudents, setAdmitStudents] = useState<AdmitCardStudentInfo[]>([]);
  const [admitRoutines, setAdmitRoutines] = useState<ExamRoutineDto[]>([]);
  const [admitExamName, setAdmitExamName] = useState('');

  const form = useForm<z.infer<typeof routineSchema>>({
    resolver: zodResolver(routineSchema),
    defaultValues: {
      startTime: '10:00',
      endTime: '13:00',
      fullMarks: 100,
      passMarks: 40,
      roomNo: '',
      instructions: '',
    },
  });

  useEffect(() => {
    void Promise.all([
      examsService.listExaminations(),
      academicsService.listClasses(),
      academicsService.listSubjects(),
    ])
      .then(([exList, clsList, subList]) => {
        setExams(exList);
        setClasses(clsList);
        setSubjects(subList);
      })
      .catch((err) => {
        pushToast({
          variant: 'error',
          title: 'Failed to Load Filters',
          description: (err as { message?: string })?.message || 'Could not load exams, classes, or subjects.',
        });
      });
  }, [pushToast]);

  const loadRoutines = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setRows(
        await examsService.listRoutines({
          examinationId: examFilter || undefined,
          classId: classFilter || undefined,
        }),
      );
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load exam routine.');
    } finally {
      setLoading(false);
    }
  }, [classFilter, examFilter]);

  useEffect(() => {
    void loadRoutines();
  }, [loadRoutines]);

  const openCreate = () => {
    setEditTarget(null);
    form.reset({
      examinationId: examFilter || exams[0]?.id || '',
      classId: classFilter || classes[0]?.id || '',
      subjectId: subjects[0]?.id || '',
      examDate: new Date().toISOString().slice(0, 10),
      startTime: '10:00',
      endTime: '13:00',
      roomNo: '',
      fullMarks: 100,
      passMarks: 40,
      instructions: '',
    });
    setModalOpen(true);
  };

  const openEdit = (r: ExamRoutineDto) => {
    setEditTarget(r);
    form.reset({
      examinationId: r.examinationId,
      classId: r.classId,
      subjectId: r.subjectId,
      examDate: r.examDate,
      startTime: r.startTime,
      endTime: r.endTime,
      roomNo: r.roomNo,
      fullMarks: r.fullMarks,
      passMarks: r.passMarks,
      instructions: r.instructions,
    });
    setModalOpen(true);
  };

  const onSave = async (values: z.infer<typeof routineSchema>) => {
    try {
      if (editTarget) {
        await examsService.updateRoutine(editTarget.id, values);
        pushToast({ variant: 'success', title: 'Exam Routine Updated' });
      } else {
        await examsService.createRoutine(values);
        pushToast({ variant: 'success', title: 'Exam Routine Slot Added' });
      }
      setModalOpen(false);
      setEditTarget(null);
      void loadRoutines();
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
      await examsService.deleteRoutine(deleteTarget.id);
      setDeleteTarget(null);
      pushToast({ variant: 'success', title: 'Routine Slot Removed' });
      void loadRoutines();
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

  const cols: DataColumn<ExamRoutineDto>[] = [
    { key: 'date', header: 'Date', render: (r) => <span className="font-medium text-slate-900">{formatDateShort(r.examDate)}</span> },
    { key: 'time', header: 'Time', render: (r) => <span className="font-mono text-xs">{r.startTime} – {r.endTime}</span> },
    { key: 'exam', header: 'Examination', render: (r) => r.examinationName },
    { key: 'class', header: 'Class', render: (r) => r.className },
    {
      key: 'subject',
      header: 'Subject',
      render: (r) => (
        <span>
          {r.subjectName} <span className="font-mono text-[11px] text-slate-500">({r.subjectCode})</span>
        </span>
      ),
    },
    { key: 'marks', header: 'FM / PM', render: (r) => <span className="font-mono text-xs">{r.fullMarks} / {r.passMarks}</span> },
    { key: 'room', header: 'Room', render: (r) => r.roomNo || '—' },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1.5 print:hidden">
          <button
            type="button"
            onClick={() => openEdit(r)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(r)}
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
      expectedRole="exam_section"
      title="Exam Routine / Timetable"
      subtitle="Publish date-wise and subject-wise exam timetables with rooms and marks criteria"
      actions={
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => {
              setAdmitExamId(examFilter || exams[0]?.id || '');
              setAdmitClassId(classFilter || classes[0]?.id || '');
              setAdmitPickerOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Admit Cards
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Routine
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Add Paper Slot
          </button>
        </div>
      }
    >
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 print:hidden">
        <label className="block text-xs font-medium text-slate-700">
          Filter by Examination
          <select
            value={examFilter}
            onChange={(e) => setExamFilter(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
          >
            <option value="">All Examinations</option>
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name} ({ex.examType})
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-medium text-slate-700">
          Filter by Class
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
          >
            <option value="">All Classes</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadRoutines()}
        emptyTitle="No exam routine entries yet"
        emptyDescription="Add exam dates, start/end times, subjects, and rooms to build the exam timetable."
      />

      <FormModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditTarget(null);
        }}
        title={editTarget ? 'Edit Exam Routine Slot' : 'Add Exam Routine Slot'}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={form.handleSubmit(onSave)} className="space-y-4">
          <SelectField
            id="er-exam"
            label="Examination"
            required
            options={exams.map((ex) => ({ value: ex.id, label: `${ex.name} (${ex.examType})` }))}
            registration={form.register('examinationId')}
            error={form.formState.errors.examinationId}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              id="er-cls"
              label="Class"
              required
              options={classes.map((c) => ({ value: c.id, label: c.name }))}
              registration={form.register('classId')}
              error={form.formState.errors.classId}
            />
            <SelectField
              id="er-sub"
              label="Subject"
              required
              options={subjects.map((s) => ({ value: s.id, label: `${s.name} (${s.code})` }))}
              registration={form.register('subjectId')}
              error={form.formState.errors.subjectId}
            />
            <DatePickerField id="er-date" label="Exam Date" required registration={form.register('examDate')} error={form.formState.errors.examDate} />
            <FormField id="er-room" label="Room / Hall No." placeholder="e.g. Hall A / Room 201" registration={form.register('roomNo')} error={form.formState.errors.roomNo} />
            <FormField id="er-start" label="Start Time (HH:MM)" required placeholder="10:00" registration={form.register('startTime')} error={form.formState.errors.startTime} />
            <FormField id="er-end" label="End Time (HH:MM)" required placeholder="13:00" registration={form.register('endTime')} error={form.formState.errors.endTime} />
            <FormField
              id="er-fm"
              label="Full Marks"
              type="number"
              required
              registration={form.register('fullMarks', { valueAsNumber: true })}
              error={form.formState.errors.fullMarks}
            />
            <FormField
              id="er-pm"
              label="Pass Marks"
              type="number"
              required
              registration={form.register('passMarks', { valueAsNumber: true })}
              error={form.formState.errors.passMarks}
            />
          </div>
          <TextareaField id="er-inst" label="Instructions (Optional)" rows={2} placeholder="e.g. Bring geometry box and admit card." registration={form.register('instructions')} error={form.formState.errors.instructions} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={form.formState.isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              {editTarget ? 'Save Changes' : 'Add Slot'}
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal
        isOpen={admitPickerOpen}
        onClose={() => setAdmitPickerOpen(false)}
        title="Print Class Admit Cards (Pravesh Patra)"
      >
        <div className="space-y-4">
          <label className="block text-xs font-medium text-slate-700">
            Select Examination
            <select
              value={admitExamId}
              onChange={(e) => setAdmitExamId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            >
              <option value="">Select exam...</option>
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name} ({ex.examType})
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Select Class
            <select
              value={admitClassId}
              onChange={(e) => setAdmitClassId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            >
              <option value="">Select class...</option>
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAdmitPickerOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={admitLoading || !admitExamId || !admitClassId}
              onClick={async () => {
                const examObj = exams.find((x) => x.id === admitExamId);
                const clsObj = classes.find((x) => x.id === admitClassId);
                if (!examObj || !clsObj) return;
                setAdmitLoading(true);
                try {
                  const [stuRes, rtList] = await Promise.all([
                    studentsService.listStudents({
                      className: clsObj.name,
                      page: 1,
                      pageSize: 200,
                    }),
                    examsService.listRoutines({
                      examinationId: examObj.id,
                      classId: clsObj.id,
                    }),
                  ]);
                  if (stuRes.items.length === 0) {
                    pushToast({
                      variant: 'warning',
                      title: 'No Students Found',
                      description: `No students are enrolled in ${clsObj.name}.`,
                    });
                    return;
                  }
                  setAdmitExamName(examObj.name);
                  setAdmitRoutines(rtList);
                  setAdmitStudents(
                    stuRes.items.map((s) => ({
                      id: s.id,
                      fullName: `${s.firstName} ${s.lastName}`.trim(),
                      admissionNo: s.admissionNo,
                      rollNo: s.rollNo,
                      className: s.className,
                      sectionName: s.sectionName,
                      photoUrl: s.photoUrl,
                      guardianName: s.guardianName,
                    })),
                  );
                  setAdmitPickerOpen(false);
                  setAdmitPrintOpen(true);
                } catch (err) {
                  pushToast({
                    variant: 'error',
                    title: 'Failed to Load Admit Cards',
                    description: (err as { message?: string })?.message,
                  });
                } finally {
                  setAdmitLoading(false);
                }
              }}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {admitLoading ? 'Loading...' : 'Generate Admit Cards'}
            </button>
          </div>
        </div>
      </FormModal>

      <PrintableAdmitCardModal
        open={admitPrintOpen}
        onClose={() => setAdmitPrintOpen(false)}
        school={schoolSettings}
        examinationName={admitExamName}
        students={admitStudents}
        routines={admitRoutines}
      />

      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Routine Entry"
        description={`Remove ${deleteTarget?.subjectName} (${deleteTarget?.className}) on ${deleteTarget ? formatDateShort(deleteTarget.examDate) : ''}?`}
        confirmLabel="Remove"
        variant="danger"
        isLoading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void onDelete()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function ExamStudentsPage() {
  const { schoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const { page, pageSize, setPage, setPageSize, resetPage } = usePagination(12);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [className, setClassName] = useState('');
  const [classes, setClasses] = useState<ClassRoomDto[]>([]);
  const [exams, setExams] = useState<ExaminationDto[]>([]);
  const [rows, setRows] = useState<StudentDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [profileStudentId, setProfileStudentId] = useState<string | null>(null);
  const [admitTarget, setAdmitTarget] = useState<StudentDto | null>(null);
  const [selectedExamId, setSelectedExamId] = useState('');
  const [admitLoading, setAdmitLoading] = useState(false);
  const [idCardStudents, setIdCardStudents] = useState<StudentDto[]>([]);
  const [admitPrintData, setAdmitPrintData] = useState<{
    examinationName: string;
    student: AdmitCardStudentInfo;
    routines: ExamRoutineDto[];
  } | null>(null);

  useEffect(() => {
    void Promise.all([
      academicsService.listClasses(),
      examsService.listExaminations(),
    ])
      .then(([clsList, exList]) => {
        setClasses(clsList);
        setExams(exList);
        if (exList[0]) setSelectedExamId(exList[0].id);
      })
      .catch(() => {});
  }, []);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await studentsService.listStudents({
        page,
        pageSize,
        search: debouncedSearch || undefined,
        className: className || undefined,
      });
      setRows(res.items);
      setTotalCount(res.totalCount);
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load students.');
    } finally {
      setLoading(false);
    }
  }, [className, debouncedSearch, page, pageSize]);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  const cols: DataColumn<StudentDto>[] = [
    { key: 'adm', header: 'Admission No', render: (s) => <span className="font-mono text-xs">{s.admissionNo}</span> },
    {
      key: 'name',
      header: 'Student',
      render: (s) => (
        <button
          type="button"
          onClick={() => setProfileStudentId(s.id)}
          className="flex items-center gap-2.5 text-left hover:underline"
        >
          <Avatar src={s.photoUrl} name={`${s.firstName} ${s.lastName}`} size="sm" />
          <span className="font-semibold text-[#0a3b54]">
            {s.firstName} {s.lastName}
          </span>
        </button>
      ),
    },
    { key: 'class', header: 'Class / Section', render: (s) => `${s.className} (${s.sectionName})` },
    { key: 'roll', header: 'Roll No', render: (s) => s.rollNo },
    { key: 'guardian', header: 'Guardian', render: (s) => `${s.guardianName} (${s.guardianPhone})` },
    {
      key: 'status',
      header: 'Status',
      render: (s) => (
        <span className={`text-xs font-semibold ${s.status === 'Active' ? 'text-emerald-700' : 'text-slate-500'}`}>
          {s.status}
        </span>
      ),
    },
    {
      key: 'action',
      header: 'Actions',
      render: (s) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setProfileStudentId(s.id)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Eye className="h-3 w-3" />
            Details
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
            onClick={() => {
              setAdmitTarget(s);
              if (!selectedExamId && exams[0]) setSelectedExamId(exams[0].id);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
          >
            <Printer className="h-3 w-3" />
            Admit Card
          </button>
        </div>
      ),
    },
  ];

  return (
    <DashboardLayout
      expectedRole="exam_section"
      title="All Students Directory"
      subtitle={`Total ${totalCount} student records — click any student to view complete profile, attendance, results & leaves`}
      actions={
        rows.length > 0 ? (
          <button
            type="button"
            onClick={() => setIdCardStudents(rows)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <IdCard className="h-4 w-4" />
            Print ID Cards ({rows.length})
          </button>
        ) : undefined
      }
    >
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
        <SearchBar
          value={search}
          onChange={(v) => {
            setSearch(v);
            resetPage();
          }}
          placeholder="Search student name, admission no, roll no, or guardian..."
        />
        <select
          aria-label="Filter by class"
          value={className}
          onChange={(e) => {
            setClassName(e.target.value);
            resetPage();
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
        >
          <option value="">All Classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadStudents()}
        emptyTitle="No students found"
        emptyDescription="Try clearing search or class filters."
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />

      <StudentProfileModal
        studentId={profileStudentId}
        open={Boolean(profileStudentId)}
        onClose={() => setProfileStudentId(null)}
      />

      <FormModal
        isOpen={Boolean(admitTarget)}
        onClose={() => setAdmitTarget(null)}
        title={`Generate Admit Card — ${admitTarget ? `${admitTarget.firstName} ${admitTarget.lastName}` : ''}`}
      >
        <div className="space-y-4">
          <label className="block text-xs font-medium text-slate-700">
            Select Examination
            <select
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            >
              <option value="">Select exam...</option>
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name} ({ex.examType})
                </option>
              ))}
            </select>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAdmitTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={admitLoading || !selectedExamId || !admitTarget}
              onClick={async () => {
                if (!admitTarget) return;
                const examObj = exams.find((x) => x.id === selectedExamId);
                if (!examObj) return;
                const clsObj = classes.find(
                  (c) => c.name.toLowerCase() === admitTarget.className.toLowerCase(),
                );
                setAdmitLoading(true);
                try {
                  const rtList = await examsService.listRoutines({
                    examinationId: examObj.id,
                    classId: clsObj?.id,
                  });
                  setAdmitPrintData({
                    examinationName: examObj.name,
                    student: {
                      id: admitTarget.id,
                      fullName: `${admitTarget.firstName} ${admitTarget.lastName}`.trim(),
                      admissionNo: admitTarget.admissionNo,
                      rollNo: admitTarget.rollNo,
                      className: admitTarget.className,
                      sectionName: admitTarget.sectionName,
                      photoUrl: admitTarget.photoUrl,
                      guardianName: admitTarget.guardianName,
                    },
                    routines: rtList,
                  });
                  setAdmitTarget(null);
                } catch (err) {
                  pushToast({
                    variant: 'error',
                    title: 'Failed to Load Routine',
                    description: (err as { message?: string })?.message,
                  });
                } finally {
                  setAdmitLoading(false);
                }
              }}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {admitLoading ? 'Loading...' : 'Open Admit Card'}
            </button>
          </div>
        </div>
      </FormModal>

      <PrintableAdmitCardModal
        open={Boolean(admitPrintData)}
        onClose={() => setAdmitPrintData(null)}
        school={schoolSettings}
        examinationName={admitPrintData?.examinationName ?? ''}
        students={admitPrintData ? [admitPrintData.student] : []}
        routines={admitPrintData?.routines ?? []}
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

export function ExamMarksReviewPage() {
  const { schoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const [queue, setQueue] = useState<ExamReviewQueueItemDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedExamId, setSelectedExamId] = useState<string | undefined>(undefined);
  const [selectedClassId, setSelectedClassId] = useState<string | undefined>(undefined);
  const [previewResult, setPreviewResult] = useState<ExamResultDto | null>(null);
  const [returnTarget, setReturnTarget] = useState<ExamReviewQueueItemDto | null>(null);
  const [returnRemarks, setReturnRemarks] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('');

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const list = await examsService.listReviewQueue();
      setQueue(list);
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Failed to Load Queue',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const filteredQueue = useMemo(
    () => (statusFilter ? queue.filter((q) => q.reviewStatus === statusFilter) : queue),
    [queue, statusFilter],
  );

  const runQuickAction = async (
    item: ExamReviewQueueItemDto,
    action: 'verify' | 'return' | 'publish' | 'unpublish',
    remarks?: string,
  ) => {
    const key = `${item.examinationId}:${item.classId}`;
    setBusyKey(key);
    try {
      await examsService.reviewClassMarks(item.examinationId, {
        classId: item.classId,
        action,
        remarks,
      });
      pushToast({
        variant: 'success',
        title:
          action === 'publish'
            ? 'Final Result Published'
            : action === 'verify'
              ? 'Marked Rechecked (Verified)'
              : action === 'return'
                ? 'Returned to Teacher'
                : 'Unpublished',
        description: `${item.examinationName} · ${item.className}`,
      });
      setReturnTarget(null);
      setReturnRemarks('');
      await loadQueue();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Action Failed',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <DashboardLayout
      expectedRole="exam_section"
      title="Marks Review, Recheck & Final Publish"
      subtitle="Review marks submitted by teachers, preview exact transcripts/certificates, return corrections, and publish final results"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {['', 'Submitted', 'Verified', 'Draft', 'Returned', 'Published'].map((st) => (
            <button
              key={st || 'all'}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                statusFilter === st
                  ? 'bg-[#0a3b54] text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {st || 'All Submissions'}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void loadQueue()}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Refresh Queue
        </button>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading marks review queue...
        </div>
      ) : filteredQueue.length === 0 ? (
        <EmptyState
          title="No mark sheets in this queue"
          description="When teachers enter or submit exam marks, they appear here for recheck and final publishing."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredQueue.map((item) => {
            const key = `${item.examinationId}:${item.classId}`;
            const isSelected = selectedExamId === item.examinationId && selectedClassId === item.classId;
            return (
              <div
                key={key}
                className={`rounded-xl border bg-white p-4 transition ${
                  isSelected ? 'border-[#0a3b54] ring-1 ring-[#0a3b54]/30' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {item.examinationName} · {item.className}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {item.examType} · {item.studentCount} students · {item.subjectCount} subjects
                      {item.classTeacherName ? ` · CT: ${item.classTeacherName}` : ''}
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${reviewBadgeClass(item.reviewStatus)}`}>
                    {item.reviewStatus}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
                  <span>Draft: {item.draftCount}</span>
                  <span>Submitted: {item.submittedCount}</span>
                  <span>Verified: {item.verifiedCount}</span>
                  <span>Published: {item.publishedCount}/{item.totalMarkCount}</span>
                </div>

                {item.submittedByName && (
                  <p className="mt-2 text-[11px] text-indigo-700">
                    Submitted by <span className="font-semibold">{item.submittedByName}</span>
                    {item.submittedAt ? ` · ${new Date(item.submittedAt).toLocaleString()}` : ''}
                  </p>
                )}
                {item.reviewRemarks && (
                  <p className="mt-1 rounded bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700">
                    Remarks: {item.reviewRemarks}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedExamId(item.examinationId);
                      setSelectedClassId(item.classId);
                    }}
                    className="rounded-md bg-[#0a3b54] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0c4a6b]"
                  >
                    Open Recheck Sheet
                  </button>
                  {item.reviewStatus !== 'Verified' && item.reviewStatus !== 'Published' && (
                    <button
                      type="button"
                      disabled={busyKey === key}
                      onClick={() => void runQuickAction(item, 'verify')}
                      className="inline-flex items-center gap-1 rounded-md border border-blue-300 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Verify
                    </button>
                  )}
                  {item.reviewStatus !== 'Published' && (
                    <>
                      <button
                        type="button"
                        disabled={busyKey === key}
                        onClick={() => {
                          setReturnTarget(item);
                          setReturnRemarks('');
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Return
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === key}
                        onClick={() => void runQuickAction(item, 'publish')}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Final Publish
                      </button>
                    </>
                  )}
                  {item.reviewStatus === 'Published' && (
                    <button
                      type="button"
                      disabled={busyKey === key}
                      onClick={() => void runQuickAction(item, 'unpublish')}
                      className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
                    >
                      Unpublish
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <section className="space-y-3 pt-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Detailed Marks Recheck Sheet</h2>
          <p className="text-xs text-slate-500">
            Verify or edit any mark, preview each student&apos;s exact certificate/transcript, return for correction, or publish final results.
          </p>
        </div>
        <MarksEntryPanel
          role="exam_section"
          initialExamId={selectedExamId}
          initialClassId={selectedClassId}
          onPreviewResult={(res) => setPreviewResult(res)}
          onToast={(toast) => pushToast(toast)}
          onPublished={() => void loadQueue()}
        />
      </section>

      <FormModal
        isOpen={Boolean(returnTarget)}
        onClose={() => setReturnTarget(null)}
        title={`Return Marks · ${returnTarget?.className ?? ''}`}
        subtitle={returnTarget?.examinationName}
      >
        <div className="space-y-4">
          <label className="block text-xs font-medium text-slate-700">
            Remarks / Correction Note for Teacher
            <textarea
              rows={3}
              value={returnRemarks}
              onChange={(e) => setReturnRemarks(e.target.value)}
              placeholder="Explain which marks or students need rechecking..."
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReturnTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() =>
                returnTarget &&
                void runQuickAction(
                  returnTarget,
                  'return',
                  returnRemarks.trim() || 'Please recheck marks and resubmit to Exam Section.',
                )
              }
              className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
            >
              Confirm Return
            </button>
          </div>
        </div>
      </FormModal>

      <PrintableResultModal
        open={Boolean(previewResult)}
        onClose={() => setPreviewResult(null)}
        result={previewResult}
        school={schoolSettings}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function ExamResultsPage() {
  const { schoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const [exams, setExams] = useState<ExaminationDto[]>([]);
  const [classes, setClasses] = useState<ClassRoomDto[]>([]);
  const [results, setResults] = useState<ExamResultDto[]>([]);
  const [examFilter, setExamFilter] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [previewResult, setPreviewResult] = useState<ExamResultDto | null>(null);
  const [bulkPrintOpen, setBulkPrintOpen] = useState(false);

  useEffect(() => {
    void Promise.all([examsService.listExaminations(), academicsService.listClasses()])
      .then(([exList, clsList]) => {
        setExams(exList);
        setClasses(clsList);
      })
      .catch((err) => {
        pushToast({
          variant: 'error',
          title: 'Failed to Load Filters',
          description: (err as { message?: string })?.message || 'Could not load exams or classes.',
        });
      });
  }, [pushToast]);

  const loadResults = useCallback(async () => {
    setLoading(true);
    try {
      setResults(
        await examsService.listResults({
          examinationId: examFilter || undefined,
          classId: classFilter || undefined,
        }),
      );
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Failed to Load Results',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setLoading(false);
    }
  }, [classFilter, examFilter, pushToast]);

  useEffect(() => {
    void loadResults();
  }, [loadResults]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return results.filter((r) => {
      if (statusFilter && (r.reviewStatus ?? (r.isPublished ? 'Published' : 'Draft')) !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        r.studentName.toLowerCase().includes(q) ||
        r.admissionNo.toLowerCase().includes(q) ||
        (r.rollNo ?? '').toLowerCase().includes(q) ||
        r.examinationName.toLowerCase().includes(q)
      );
    });
  }, [results, search, statusFilter]);

  const cols: DataColumn<ExamResultDto>[] = [
    {
      key: 'student',
      header: 'Student',
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <Avatar src={r.studentPhotoUrl} name={r.studentName} size="sm" />
          <div>
            <div className="font-semibold text-slate-900">{r.studentName}</div>
            <div className="text-[11px] text-slate-500">
              {r.className} {r.sectionName ? `(${r.sectionName})` : ''} · Roll {r.rollNo || '—'} · {r.admissionNo}
            </div>
          </div>
        </div>
      ),
    },
    { key: 'exam', header: 'Examination', render: (r) => r.examinationName },
    { key: 'total', header: 'Marks', render: (r) => <span className="font-mono text-xs">{r.totalMarks} / {r.maxTotalMarks}</span> },
    { key: 'pct', header: '% / Grade', render: (r) => <span className="font-semibold">{r.percentage.toFixed(1)}% · {r.grade}</span> },
    {
      key: 'pass',
      header: 'Result',
      render: (r) => (
        <span className={`rounded px-2 py-0.5 text-[11px] font-bold ${r.passStatus === 'Pass' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
          {r.passStatus}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Workflow Status',
      render: (r) => {
        const st: ExamReviewStatus = r.reviewStatus ?? (r.isPublished ? 'Published' : 'Draft');
        return (
          <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${reviewBadgeClass(st)}`}>
            {st}
          </span>
        );
      },
    },
    {
      key: 'actions',
      header: 'Certificate / Transcript',
      render: (r) => (
        <button
          type="button"
          onClick={() => setPreviewResult(r)}
          className="inline-flex items-center gap-1 rounded-md bg-[#0a3b54] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0c4a6b]"
        >
          <Printer className="h-3.5 w-3.5" />
          View &amp; Print
        </button>
      ),
    },
  ];

  return (
    <DashboardLayout
      expectedRole="exam_section"
      title="Results & Official Certificates"
      subtitle="Preview and print student grade sheets/transcripts in your school's configured certificate format"
      actions={
        <button
          type="button"
          disabled={filtered.length === 0}
          onClick={() => setBulkPrintOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Printer className="h-3.5 w-3.5" />
          Print All (Bulk: {filtered.length})
        </button>
      }
    >
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <SearchBar value={search} onChange={setSearch} placeholder="Search student, roll, or admission no..." />
        <select
          value={examFilter}
          onChange={(e) => setExamFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
        >
          <option value="">All Examinations</option>
          {exams.map((ex) => (
            <option key={ex.id} value={ex.id}>
              {ex.name}
            </option>
          ))}
        </select>
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
        >
          <option value="">All Classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
        >
          <option value="">All Statuses</option>
          <option value="Submitted">Submitted</option>
          <option value="Verified">Verified</option>
          <option value="Published">Published</option>
          <option value="Returned">Returned</option>
          <option value="Draft">Draft</option>
        </select>
      </div>

      <DataTable
        columns={cols}
        rows={filtered}
        rowKey={(r) => r.id}
        isLoading={loading}
        emptyTitle="No student results available"
        emptyDescription="Results submitted by teachers will appear here in official certificate/transcript format."
      />

      <PrintableResultModal
        open={Boolean(previewResult)}
        onClose={() => setPreviewResult(null)}
        result={previewResult}
        school={schoolSettings}
      />

      <PrintableBulkResultsModal
        open={bulkPrintOpen}
        onClose={() => setBulkPrintOpen(false)}
        results={filtered}
        school={schoolSettings}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
