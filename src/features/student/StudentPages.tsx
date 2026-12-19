import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Award,
  BookOpen,
  CalendarOff,
  ClipboardCheck,
  NotebookPen,
  Plus,
  Printer,
  Wallet,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { StatCard } from '../../components/dashboard/StatCard';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { FormModal } from '../../components/common/FormModal';
import { EmptyState, ErrorState } from '../../components/common/StateViews';
import { ToastContainer } from '../../components/common/ToastContainer';
import { LeaveMessageCard } from '../../components/common/LeaveMessageCard';
import { WeeklyTimetableTable } from '../../components/common/WeeklyTimetableTable';
import { PrintableResultModal } from '../../components/print/PrintableResultModal';
import { ExamRoutineTable } from '../shared/ExamRoutineTable';
import { PrintableBillModal, type PrintableBillData } from '../../components/print/PrintableBillModal';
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
  ExamRoutineDto,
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

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Weekly Class Routine Table</h3>
          <Link to="/student/routine" className="text-xs font-semibold text-[#3b82f6] hover:underline">
            View Full Routine →
          </Link>
        </div>
        <WeeklyTimetableTable
          slots={routine}
          mode="student"
          emptyMessage="Your class routine table will appear here once scheduled by your school."
        />
      </div>

      {results.length === 0 ? (
        <EmptyState
          icon={<Award className="h-5 w-5" />}
          title="No published exam results"
          description="Only examinations officially published for your account appear here."
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">My Published Results</h3>
            <Link to="/student/exams" className="text-xs font-semibold text-[#3b82f6] hover:underline">
              Open Report Cards →
            </Link>
          </div>
          <ul className="divide-y divide-slate-100">
            {results.slice(0, 5).map((res) => (
              <li key={res.id} className="flex items-center justify-between py-2 text-xs">
                <span className="font-medium text-slate-800">{res.examinationName}</span>
                <span className="font-semibold text-[#0a3b54] tabular-nums">
                  {res.percentage.toFixed(1)}% ({res.grade}) · {res.passStatus}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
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

  return (
    <DashboardLayout
      expectedRole="student"
      title="Class Routine Table"
      subtitle="Weekly timetable showing time range, duration, subject, teacher name, and room number"
    >
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading class routine...
        </div>
      ) : apiError ? (
        <EmptyState title="Failed to load class routine" description={apiError} />
      ) : (
        <WeeklyTimetableTable
          slots={rows}
          mode="student"
          emptyMessage="Your class routine table will appear here once published by Administration."
        />
      )}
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
  const { schoolSettings } = useAuth();
  const [activeTab, setActiveTab] = useState<'results' | 'routine'>('results');
  const [rows, setRows] = useState<ExamResultDto[]>([]);
  const [routines, setRoutines] = useState<ExamRoutineDto[]>([]);
  const [printResult, setPrintResult] = useState<ExamResultDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [routineLoading, setRoutineLoading] = useState(false);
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

  const loadRoutines = useCallback(async () => {
    setRoutineLoading(true);
    try {
      setRoutines(await examsService.listRoutines());
    } catch {
      setRoutines([]);
    } finally {
      setRoutineLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadResults();
    void loadRoutines();
  }, [loadResults, loadRoutines]);

  const cols: DataColumn<ExamResultDto>[] = [
    { key: 'exam', header: 'Examination', render: (r) => r.examinationName },
    { key: 'marks', header: 'Marks', align: 'right', render: (r) => `${r.totalMarks} / ${r.maxTotalMarks}` },
    { key: 'pct', header: 'Percentage', align: 'right', render: (r) => `${r.percentage.toFixed(1)}%` },
    { key: 'grade', header: 'Grade / GPA', render: (r) => `${r.grade}${(r.gpa ?? 0) > 0 ? ` (${r.gpa?.toFixed(2)})` : ''}` },
    {
      key: 'status',
      header: 'Result',
      render: (r) => (
        <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${r.passStatus === 'Pass' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
          {r.passStatus}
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
      expectedRole="student"
      title="Exams & Published Results"
      subtitle="View your officially published examination report cards and upcoming exam timetable"
    >
      <div className="mb-4 inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1 print:hidden">
        {(
          [
            { id: 'results', label: `Published Results (${rows.length})` },
            { id: 'routine', label: `Exam Routine (${routines.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
              activeTab === tab.id ? 'bg-[#0a3b54] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'results' ? (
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
      ) : routineLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading exam routine...
        </div>
      ) : (
        <ExamRoutineTable
          routines={routines}
          title="My Exam Routine / Timetable"
          showClassColumn={false}
          emptyTitle="No exam routine scheduled yet"
          emptyDescription="Exam dates, times, and hall numbers for your class will appear here once published by the Exam Section."
        />
      )}

      <PrintableResultModal
        open={Boolean(printResult)}
        onClose={() => setPrintResult(null)}
        result={printResult}
        school={schoolSettings}
      />
    </DashboardLayout>
  );
}

export function StudentFeesPage() {
  const { schoolSettings } = useAuth();
  const [rows, setRows] = useState<StudentFeeInvoiceDto[]>([]);
  const [printBill, setPrintBill] = useState<PrintableBillData | null>(null);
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
    {
      key: 'print',
      header: 'Bill',
      render: (i) => (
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
          <Printer className="h-3.5 w-3.5" />
          Print Bill
        </button>
      ),
    },
  ];
  return (
    <DashboardLayout
      expectedRole="student"
      title="Fee Status & Receipts"
      subtitle="Your personal fee invoices and printable school bills"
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
      <PrintableBillModal
        open={Boolean(printBill)}
        onClose={() => setPrintBill(null)}
        bill={printBill}
        school={schoolSettings}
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
      pushToast({
        variant: 'success',
        title: 'Leave Message Sent',
        description: 'Your class teacher and school admin can now review and reply.',
      });
      void loadLeaves();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Submission Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  return (
    <DashboardLayout
      expectedRole="student"
      title="My Leave Messages"
      subtitle="Send leave messages and see approvals or replies from your Teacher or School Admin"
      actions={
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
        >
          <Plus className="h-4 w-4" />
          Write Leave Message
        </button>
      }
    >
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white py-12 text-center text-sm text-slate-500">
          Loading your leave messages...
        </div>
      ) : apiError ? (
        <ErrorState message={apiError} onRetry={() => void loadLeaves()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<CalendarOff className="h-5 w-5" />}
          title="No leave messages sent"
          description="Write a leave message to notify your class teacher and school admin."
        />
      ) : (
        <div className="space-y-3">
          {rows.map((leave) => (
            <LeaveMessageCard key={leave.id} leave={leave} />
          ))}
        </div>
      )}

      <FormModal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Send Leave Message">
        <form onSubmit={form.handleSubmit(onSubmitLeave)} className="space-y-4">
          <FormField id="sl-type" label="Leave Type" required registration={form.register('leaveType')} error={form.formState.errors.leaveType} />
          <div className="grid gap-4 sm:grid-cols-2">
            <DatePickerField id="sl-from" label="From Date" required registration={form.register('fromDate')} error={form.formState.errors.fromDate} />
            <DatePickerField id="sl-to" label="To Date" required registration={form.register('toDate')} error={form.formState.errors.toDate} />
          </div>
          <TextareaField id="sl-reason" label="Leave Message" rows={4} required placeholder="Write your reason clearly for your teacher and admin..." registration={form.register('reason')} error={form.formState.errors.reason} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={form.formState.isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              Send Message
            </button>
          </div>
        </form>
      </FormModal>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
