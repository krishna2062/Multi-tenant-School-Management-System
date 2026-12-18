import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Award,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  NotebookPen,
  Plus,
  Wallet,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { StatCard } from '../../components/dashboard/StatCard';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { FormModal } from '../../components/common/FormModal';
import { EmptyState } from '../../components/common/StateViews';
import { ToastContainer } from '../../components/common/ToastContainer';
import { DatePickerField, FormField, TextareaField } from '../../components/forms/FormFields';
import { useToastState } from '../../hooks/useToast';
import { formatCount, formatCurrency, formatDateShort, formatPercent } from '../../lib/formatters';
import { academicsService } from '../../services/academicsService';
import { attendanceService } from '../../services/attendanceService';
import { examsService } from '../../services/examsService';
import { financeService } from '../../services/financeService';
import { hrService } from '../../services/hrService';
import { noticesService } from '../../services/noticesService';
import type {
  AttendanceRecordDto,
  ExamResultDto,
  HomeworkDto,
  LeaveRequestDto,
  NoticeDto,
  StudentFeeInvoiceDto,
  SubjectDto,
  TimetableSlotDto,
} from '../../types/domain';
import { useAuth } from '../auth/AuthContext';

const leaveSchema = z.object({
  leaveType: z.string().trim().min(2, 'Leave type is required'),
  fromDate: z.string().min(1, 'From date is required'),
  toDate: z.string().min(1, 'To date is required'),
  reason: z.string().trim().min(4, 'Reason is required'),
});

export function StudentDashboardPage() {
  const { schoolSettings } = useAuth();
  const [attRate, setAttRate] = useState<number | null>(null);
  const [subjectCount, setSubjectCount] = useState<number | null>(null);
  const [homeworkCount, setHomeworkCount] = useState<number | null>(null);
  const [pendingFees, setPendingFees] = useState<number | null>(null);
  const [routine, setRoutine] = useState<TimetableSlotDto[]>([]);
  const [results, setResults] = useState<ExamResultDto[]>([]);

  useEffect(() => {
    void academicsService
      .listSubjects()
      .then((subs) => setSubjectCount(subs.length))
      .catch(() => setSubjectCount(null));

    void academicsService
      .listHomework()
      .then((hws) => setHomeworkCount(hws.length))
      .catch(() => setHomeworkCount(null));

    void academicsService
      .listTimetable()
      .then(setRoutine)
      .catch(() => setRoutine([]));

    void attendanceService
      .listStudentAttendance({})
      .then((recs) => {
        if (recs.length === 0) {
          setAttRate(null);
          return;
        }
        const present = recs.filter((r) => r.status === 'Present' || r.status === 'Late').length;
        setAttRate(Math.round((present * 1000) / recs.length) / 10);
      })
      .catch(() => setAttRate(null));

    void financeService
      .listInvoices({ page: 1, pageSize: 50 })
      .then((res) => {
        const due = res.items
          .filter((i) => i.status !== 'Void')
          .reduce((acc, i) => acc + i.balanceAmount, 0);
        setPendingFees(due);
      })
      .catch(() => setPendingFees(null));

    void examsService
      .listResults({})
      .then(setResults)
      .catch(() => setResults([]));
  }, []);

  return (
    <DashboardLayout
      expectedRole="student"
      title="Student Dashboard"
      subtitle="Personal attendance, routine, homework, published results, and fee status"
      actions={
        <Link
          to="/student/exams"
          className="rounded-lg bg-[#3b82f6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] whitespace-nowrap"
        >
          View Results
        </Link>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="My Attendance Rate"
          value={formatPercent(attRate)}
          helperText="Current academic session"
          icon={<ClipboardCheck className="h-5 w-5" />}
        />
        <StatCard
          label="Enrolled Subjects"
          value={formatCount(subjectCount)}
          helperText="Active school subjects"
          icon={<BookOpen className="h-5 w-5" />}
        />
        <StatCard
          label="Active Homework"
          value={formatCount(homeworkCount)}
          helperText="Coursework assignments"
          icon={<NotebookPen className="h-5 w-5" />}
        />
        <StatCard
          label="Outstanding Fees"
          value={formatCurrency(pendingFees, schoolSettings.currencyCode)}
          helperText="Personal fee balance"
          icon={<Wallet className="h-5 w-5" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {routine.length === 0 ? (
          <EmptyState
            icon={<CalendarClock className="h-5 w-5" />}
            title="No routine classes loaded"
            description="Your personal class routine will display here once scheduled."
          />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Class Routine Preview</h3>
            <ul className="divide-y divide-slate-100">
              {routine.slice(0, 5).map((slot) => (
                <li key={slot.id} className="flex items-center justify-between py-2 text-xs">
                  <span className="font-medium text-slate-800">
                    {slot.dayLabel} · {slot.subjectName}
                  </span>
                  <span className="text-slate-500 tabular-nums">
                    {slot.startTime} - {slot.endTime}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {results.length === 0 ? (
          <EmptyState
            icon={<Award className="h-5 w-5" />}
            title="No published exam results"
            description="Only examinations officially published by Administration appear in your result card."
          />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Published Results</h3>
            <ul className="divide-y divide-slate-100">
              {results.slice(0, 5).map((res) => (
                <li key={res.id} className="flex items-center justify-between py-2 text-xs">
                  <span className="font-medium text-slate-800">{res.examinationName}</span>
                  <span className="font-semibold text-[#0a3b54] tabular-nums">
                    {res.percentage.toFixed(1)}% ({res.grade})
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

export function StudentAcademicsPage() {
  const [subjects, setSubjects] = useState<SubjectDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadSubjects = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setSubjects(await academicsService.listSubjects());
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load subjects.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSubjects();
  }, [loadSubjects]);

  const cols: DataColumn<SubjectDto>[] = [
    { key: 'code', header: 'Code', render: (s) => <span className="font-mono text-xs">{s.code}</span> },
    { key: 'name', header: 'Subject Name', render: (s) => s.name },
    { key: 'type', header: 'Category', render: (s) => s.type },
  ];

  return (
    <DashboardLayout
      expectedRole="student"
      title="Class & Subjects"
      subtitle="Curriculum subjects configured for your school"
    >
      <DataTable
        columns={cols}
        rows={subjects}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadSubjects()}
        emptyTitle="No curriculum subjects loaded"
        emptyDescription="Your curriculum subjects will appear here once configured."
      />
    </DashboardLayout>
  );
}

export function StudentRoutinePage() {
  const [rows, setRows] = useState<TimetableSlotDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadRoutine = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setRows(await academicsService.listTimetable());
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load timetable.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRoutine();
  }, [loadRoutine]);

  const cols: DataColumn<TimetableSlotDto>[] = [
    { key: 'day', header: 'Day', render: (t) => t.dayLabel },
    { key: 'time', header: 'Time', render: (t) => `${t.startTime} - ${t.endTime}` },
    { key: 'subject', header: 'Subject', render: (t) => t.subjectName },
    { key: 'teacher', header: 'Teacher', render: (t) => t.teacherName },
    { key: 'room', header: 'Room', render: (t) => t.roomNo },
  ];
  return (
    <DashboardLayout
      expectedRole="student"
      title="Class Routine"
      subtitle="Weekly class schedule for your enrolled section"
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadRoutine()}
        emptyTitle="No timetable available"
        emptyDescription="Your section's weekly class schedule will appear here once published."
      />
    </DashboardLayout>
  );
}

export function StudentAttendancePage() {
  const [rows, setRows] = useState<AttendanceRecordDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setRows(await attendanceService.listStudentAttendance({}));
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load attendance.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  const cols: DataColumn<AttendanceRecordDto>[] = [
    { key: 'date', header: 'Date', render: (a) => formatDateShort(a.attendanceDate) },
    { key: 'status', header: 'Status', render: (a) => a.status },
    { key: 'remarks', header: 'Remarks', render: (a) => a.remarks || '—' },
  ];
  return (
    <DashboardLayout
      expectedRole="student"
      title="Attendance History"
      subtitle="Your personal daily attendance record (read-only)"
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadAttendance()}
        emptyTitle="No attendance records"
        emptyDescription="Your attendance history will appear here once daily roll calls are saved."
      />
    </DashboardLayout>
  );
}

export function StudentHomeworkPage() {
  const [rows, setRows] = useState<HomeworkDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadHomework = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setRows(await academicsService.listHomework());
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load homework.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHomework();
  }, [loadHomework]);

  const cols: DataColumn<HomeworkDto>[] = [
    { key: 'title', header: 'Homework', render: (h) => h.title },
    { key: 'subject', header: 'Subject', render: (h) => h.subjectName },
    { key: 'inst', header: 'Instructions', render: (h) => <span className="text-xs text-slate-600 line-clamp-2">{h.instructions}</span> },
    { key: 'due', header: 'Due Date', render: (h) => formatDateShort(h.dueDate) },
  ];
  return (
    <DashboardLayout
      expectedRole="student"
      title="Homework & Assignments"
      subtitle="Coursework assigned to your class and section"
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadHomework()}
        emptyTitle="No homework assigned"
        emptyDescription="Homework posted by your subject teachers will appear here."
      />
    </DashboardLayout>
  );
}

export function StudentExamsResultsPage() {
  const [rows, setRows] = useState<ExamResultDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadResults = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setRows(await examsService.listResults({}));
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load exam results.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadResults();
  }, [loadResults]);

  const cols: DataColumn<ExamResultDto>[] = [
    { key: 'exam', header: 'Examination', render: (r) => r.examinationName },
    { key: 'marks', header: 'Marks', align: 'right', render: (r) => `${r.totalMarks} / ${r.maxTotalMarks}` },
    { key: 'pct', header: 'Percentage', align: 'right', render: (r) => `${r.percentage.toFixed(1)}%` },
    { key: 'grade', header: 'Grade', render: (r) => r.grade },
    { key: 'status', header: 'Result', render: (r) => r.passStatus },
  ];
  return (
    <DashboardLayout
      expectedRole="student"
      title="Exam Schedule & Published Results"
      subtitle="Official examination dates and published personal mark sheets"
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadResults()}
        emptyTitle="No published results"
        emptyDescription="Published examination results strictly for your student account will appear here."
      />
    </DashboardLayout>
  );
}

export function StudentFeesPage() {
  const { schoolSettings } = useAuth();
  const [rows, setRows] = useState<StudentFeeInvoiceDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadFees = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await financeService.listInvoices({ page: 1, pageSize: 50 });
      setRows(res.items);
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load fee invoices.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFees();
  }, [loadFees]);

  const cols: DataColumn<StudentFeeInvoiceDto>[] = [
    { key: 'inv', header: 'Invoice No', render: (i) => <span className="font-mono text-xs">{i.invoiceNo}</span> },
    { key: 'title', header: 'Description', render: (i) => i.title },
    { key: 'net', header: 'Amount', align: 'right', render: (i) => formatCurrency(i.netAmount, schoolSettings.currencyCode) },
    { key: 'bal', header: 'Balance', align: 'right', render: (i) => formatCurrency(i.balanceAmount, schoolSettings.currencyCode) },
    { key: 'status', header: 'Status', render: (i) => i.status },
  ];
  return (
    <DashboardLayout
      expectedRole="student"
      title="Fee Status & Receipts"
      subtitle="Your personal fee invoices and payment history"
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadFees()}
        emptyTitle="No fee invoices"
        emptyDescription="Invoices billed to your student account will appear here."
      />
    </DashboardLayout>
  );
}

export function StudentNoticesPage() {
  const [rows, setRows] = useState<NoticeDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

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

  const cols: DataColumn<NoticeDto>[] = [
    { key: 'title', header: 'Title', render: (n) => n.title },
    { key: 'body', header: 'Message', render: (n) => <span className="text-xs text-slate-600 line-clamp-2">{n.body}</span> },
    { key: 'date', header: 'Published', render: (n) => formatDateShort(n.publishedAt) },
  ];
  return (
    <DashboardLayout
      expectedRole="student"
      title="Notices & School Events"
      subtitle="Announcements relevant to students and your class"
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadNotices()}
        emptyTitle="No notices yet"
        emptyDescription="School announcements will appear here."
      />
    </DashboardLayout>
  );
}

export function StudentLeavesPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [rows, setRows] = useState<LeaveRequestDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const form = useForm<z.infer<typeof leaveSchema>>({
    resolver: zodResolver(leaveSchema),
    defaultValues: { leaveType: 'Sick Leave' },
  });

  const loadLeaves = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setRows(await hrService.listLeaveRequests({ scope: 'Student' }));
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load leave requests.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLeaves();
  }, [loadLeaves]);

  const onSubmitLeave = async (values: z.infer<typeof leaveSchema>) => {
    try {
      await hrService.submitLeaveRequest(values);
      setModalOpen(false);
      form.reset({ leaveType: 'Sick Leave' });
      pushToast({ variant: 'success', title: 'Leave Request Submitted' });
      void loadLeaves();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Submission Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const cols: DataColumn<LeaveRequestDto>[] = [
    { key: 'type', header: 'Type', render: (l) => l.leaveType },
    { key: 'dates', header: 'Dates', render: (l) => `${formatDateShort(l.fromDate)} – ${formatDateShort(l.toDate)}` },
    { key: 'reason', header: 'Reason', render: (l) => l.reason },
    { key: 'status', header: 'Status', render: (l) => l.status },
  ];
  return (
    <DashboardLayout
      expectedRole="student"
      title="My Leave Requests"
      subtitle="Track absence applications submitted to your class teacher"
      actions={
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
        >
          <Plus className="h-4 w-4" />
          Apply for Leave
        </button>
      }
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadLeaves()}
        emptyTitle="No leave requests submitted"
        emptyDescription="Your submitted leave requests will appear here."
      />

      <FormModal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Submit Leave Request">
        <form onSubmit={form.handleSubmit(onSubmitLeave)} className="space-y-4">
          <FormField id="sl-type" label="Leave Type" required registration={form.register('leaveType')} error={form.formState.errors.leaveType} />
          <div className="grid gap-4 sm:grid-cols-2">
            <DatePickerField id="sl-from" label="From Date" required registration={form.register('fromDate')} error={form.formState.errors.fromDate} />
            <DatePickerField id="sl-to" label="To Date" required registration={form.register('toDate')} error={form.formState.errors.toDate} />
          </div>
          <TextareaField id="sl-reason" label="Reason" rows={3} required registration={form.register('reason')} error={form.formState.errors.reason} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={form.formState.isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              Submit Request
            </button>
          </div>
        </form>
      </FormModal>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
