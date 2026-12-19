import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Bell, BookOpen, CalendarOff, ClipboardCheck, Eye, Plus, Printer, Users, Wallet } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { StatCard } from '../../components/dashboard/StatCard';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { FormModal } from '../../components/common/FormModal';
import { EmptyState } from '../../components/common/StateViews';
import { ToastContainer } from '../../components/common/ToastContainer';
import { Avatar } from '../../components/common/Avatar';
import { LeaveMessageCard } from '../../components/common/LeaveMessageCard';
import { StudentProfileModal } from '../../components/common/StudentProfileModal';
import { WeeklyTimetableTable } from '../../components/common/WeeklyTimetableTable';
import { PrintableResultModal } from '../../components/print/PrintableResultModal';
import { ExamRoutineTable } from '../shared/ExamRoutineTable';
import { PrintableBillModal, type PrintableBillData } from '../../components/print/PrintableBillModal';
import { DatePickerField, FormField, SelectField, TextareaField } from '../../components/forms/FormFields';
import { useToastState } from '../../hooks/useToast';
import { formatCount, formatCurrency, formatDateShort, formatPercent } from '../../lib/formatters';
import { academicsService } from '../../services/academicsService';
import { attendanceService } from '../../services/attendanceService';
import { examsService } from '../../services/examsService';
import { financeService } from '../../services/financeService';
import { hrService } from '../../services/hrService';
import { noticesService } from '../../services/noticesService';
import { studentsService } from '../../services/studentsService';
import type {
  AttendanceRecordDto,
  ExamResultDto,
  ExamRoutineDto,
  HomeworkDto,
  LeaveRequestDto,
  LinkedChildSummaryDto,
  NoticeDto,
  PaymentRecordDto,
  TimetableSlotDto,
} from '../../types/domain';
import { useAuth } from '../auth/AuthContext';

const parentLeaveSchema = z.object({
  studentId: z.string().min(1, 'Select child'),
  leaveType: z.string().trim().min(2, 'Leave type is required'),
  fromDate: z.string().min(1, 'From date is required'),
  toDate: z.string().min(1, 'To date is required'),
  reason: z.string().trim().min(4, 'Reason is required'),
});

export function ParentDashboardPage() {
  const { schoolSettings } = useAuth();
  const [children, setChildren] = useState<LinkedChildSummaryDto[]>([]);
  const [selectedChildId, setSelectedChildId] = useState<string>('');
  const [noticeCount, setNoticeCount] = useState<number | null>(null);
  const [profileStudentId, setProfileStudentId] = useState<string | null>(null);

  useEffect(() => {
    void studentsService
      .listLinkedChildren()
      .then((list) => {
        setChildren(list);
        if (list[0]) setSelectedChildId(list[0].studentId);
      })
      .catch(() => setChildren([]));

    void noticesService
      .listNotices()
      .then((list) => setNoticeCount(list.length))
      .catch(() => setNoticeCount(null));
  }, []);

  const selectedChild = children.find((c) => c.studentId === selectedChildId) ?? null;

  return (
    <DashboardLayout
      expectedRole="parent"
      title="Parent Portal"
      subtitle="Verified linked children, attendance, academic progress, and fee status"
      actions={
        children.length > 0 ? (
          <select
            aria-label="Select linked child"
            value={selectedChildId}
            onChange={(e) => setSelectedChildId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800"
          >
            {children.map((c) => (
              <option key={c.studentId} value={c.studentId}>
                {c.fullName} ({c.className} · {c.sectionName})
              </option>
            ))}
          </select>
        ) : null
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Linked Children"
          value={formatCount(children.length)}
          helperText="Verified guardian relationships"
          icon={<Users className="h-5 w-5" />}
        />
        <StatCard
          label="Child Attendance"
          value={formatPercent(selectedChild?.attendanceRate)}
          helperText="Selected student average"
          icon={<ClipboardCheck className="h-5 w-5" />}
        />
        <StatCard
          label="Pending Fee Balance"
          value={formatCurrency(selectedChild?.pendingFeeAmount ?? null, schoolSettings.currencyCode)}
          helperText="Across linked invoices"
          icon={<Wallet className="h-5 w-5" />}
        />
        <StatCard
          label="School Notices"
          value={formatCount(noticeCount)}
          helperText="Announcements & alerts"
          icon={<Bell className="h-5 w-5" />}
        />
      </div>

      {children.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="No linked children loaded"
          description="Students linked to your parent account by School Administration appear here automatically."
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Linked Children Summary</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {children.map((child) => (
              <button
                type="button"
                key={child.studentId}
                onClick={() => setProfileStudentId(child.studentId)}
                className="flex items-start gap-3 rounded-lg border border-slate-200 p-4 text-left transition-colors hover:border-[#0a3b54]/40 hover:bg-slate-50"
              >
                <Avatar src={child.photoUrl} name={child.fullName} size="lg" />
                <div className="min-w-0 space-y-1">
                  <p className="truncate text-sm font-semibold text-[#0a3b54] hover:underline">
                    {child.fullName}
                  </p>
                  <p className="text-xs text-slate-500">
                    {child.className} · {child.sectionName} (Roll {child.rollNo})
                  </p>
                  <p className="text-xs text-slate-600 pt-1">
                    Pending Fee:{' '}
                    <span className="font-semibold">
                      {formatCurrency(child.pendingFeeAmount, schoolSettings.currencyCode)}
                    </span>
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
      <StudentProfileModal
        studentId={profileStudentId}
        open={Boolean(profileStudentId)}
        onClose={() => setProfileStudentId(null)}
      />
    </DashboardLayout>
  );
}

export function ParentChildrenPage() {
  const [rows, setRows] = useState<LinkedChildSummaryDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [profileStudentId, setProfileStudentId] = useState<string | null>(null);

  const loadChildren = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setRows(await studentsService.listLinkedChildren());
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load linked children.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadChildren();
  }, [loadChildren]);

  const cols: DataColumn<LinkedChildSummaryDto>[] = [
    { key: 'adm', header: 'Admission No', render: (c) => c.admissionNo },
    {
      key: 'name',
      header: 'Student Name',
      render: (c) => (
        <button
          type="button"
          onClick={() => setProfileStudentId(c.studentId)}
          className="flex items-center gap-2.5 text-left group"
        >
          <Avatar src={c.photoUrl} name={c.fullName} size="sm" />
          <span className="font-medium text-[#0a3b54] group-hover:underline">{c.fullName}</span>
        </button>
      ),
    },
    { key: 'class', header: 'Class / Section', render: (c) => `${c.className} · ${c.sectionName}` },
    { key: 'roll', header: 'Roll No', align: 'right', render: (c) => c.rollNo },
    { key: 'att', header: 'Attendance', align: 'right', render: (c) => formatPercent(c.attendanceRate) },
    {
      key: 'profile',
      header: 'Profile',
      render: (c) => (
        <button
          type="button"
          onClick={() => setProfileStudentId(c.studentId)}
          className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
        >
          <Eye className="h-3 w-3" />
          View Details
        </button>
      ),
    },
  ];
  return (
    <DashboardLayout
      expectedRole="parent"
      title="Linked Children"
      subtitle="Click any child to view complete profile, attendance, results, fees & leave messages"
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.studentId}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadChildren()}
        emptyTitle="No linked children found"
        emptyDescription="Contact School Administration to verify and link your child's admission record."
      />
      <StudentProfileModal
        studentId={profileStudentId}
        open={Boolean(profileStudentId)}
        onClose={() => setProfileStudentId(null)}
      />
    </DashboardLayout>
  );
}

export function ParentAcademicsPage() {
  const [children, setChildren] = useState<LinkedChildSummaryDto[]>([]);
  const [selectedChildId, setSelectedChildId] = useState('');
  const [rows, setRows] = useState<TimetableSlotDto[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void studentsService.listLinkedChildren().then((list) => {
      setChildren(list);
      if (list[0]) setSelectedChildId(list[0].studentId);
    });
  }, []);

  useEffect(() => {
    if (!selectedChildId) return;
    setLoading(true);
    void academicsService
      .listTimetable({ studentId: selectedChildId })
      .then(setRows)
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, [selectedChildId]);

  return (
    <DashboardLayout
      expectedRole="parent"
      title="Child Academics & Weekly Routine"
      subtitle="Weekly timetable showing time range, subject, teacher name, and room for your linked child"
      actions={
        children.length > 0 ? (
          <select
            value={selectedChildId}
            onChange={(e) => setSelectedChildId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800"
          >
            {children.map((c) => (
              <option key={c.studentId} value={c.studentId}>
                {c.fullName}
              </option>
            ))}
          </select>
        ) : null
      }
    >
      {children.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-5 w-5" />}
          title="No child academic profile loaded"
          description="Select a linked child once student-parent relationships are stored in PostgreSQL."
        />
      ) : loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading class routine...
        </div>
      ) : (
        <WeeklyTimetableTable
          slots={rows}
          mode="student"
          emptyMessage="Weekly class timetable for the selected child will appear here once published."
        />
      )}
    </DashboardLayout>
  );
}

export function ParentAttendancePage() {
  const [rows, setRows] = useState<AttendanceRecordDto[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    void studentsService
      .listLinkedChildren()
      .then(async (children) => {
        if (children.length === 0) return [];
        const all = await Promise.all(
          children.map((c) => attendanceService.listStudentAttendance({ studentId: c.studentId })),
        );
        return all.flat();
      })
      .then(setRows)
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, []);

  const cols: DataColumn<AttendanceRecordDto>[] = [
    { key: 'student', header: 'Child', render: (a) => a.studentName },
    { key: 'date', header: 'Date', render: (a) => formatDateShort(a.attendanceDate) },
    { key: 'status', header: 'Status', render: (a) => a.status },
    { key: 'remarks', header: 'Remarks', render: (a) => a.remarks || '—' },
  ];
  return (
    <DashboardLayout
      expectedRole="parent"
      title="Child Attendance Overview"
      subtitle="Daily attendance history for your linked children"
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        emptyTitle="No attendance entries"
        emptyDescription="Attendance records for your linked children will appear here."
      />
    </DashboardLayout>
  );
}

export function ParentHomeworkPage() {
  const [rows, setRows] = useState<HomeworkDto[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    void studentsService
      .listLinkedChildren()
      .then(async (children) => {
        if (children.length === 0) return [];
        const all = await Promise.all(
          children.map((c) => academicsService.listHomework({ studentId: c.studentId })),
        );
        return all.flat();
      })
      .then(setRows)
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, []);

  const cols: DataColumn<HomeworkDto>[] = [
    { key: 'title', header: 'Homework', render: (h) => h.title },
    { key: 'class', header: 'Class', render: (h) => `${h.className} · ${h.sectionName}` },
    { key: 'subject', header: 'Subject', render: (h) => h.subjectName },
    { key: 'due', header: 'Due Date', render: (h) => formatDateShort(h.dueDate) },
  ];
  return (
    <DashboardLayout
      expectedRole="parent"
      title="Child Homework"
      subtitle="Active assignments for your linked children's classes"
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        emptyTitle="No homework listed"
        emptyDescription="Homework assigned to your linked children's classes will appear here."
      />
    </DashboardLayout>
  );
}

export function ParentResultsPage() {
  const { schoolSettings } = useAuth();
  const [activeTab, setActiveTab] = useState<'results' | 'routine'>('results');
  const [rows, setRows] = useState<ExamResultDto[]>([]);
  const [routines, setRoutines] = useState<ExamRoutineDto[]>([]);
  const [printResult, setPrintResult] = useState<ExamResultDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [routineLoading, setRoutineLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    void studentsService
      .listLinkedChildren()
      .then(async (children) => {
        if (children.length === 0) return [];
        const all = await Promise.all(
          children.map((c) => examsService.listResults({ studentId: c.studentId })),
        );
        return all.flat();
      })
      .then(setRows)
      .catch(() => setRows([]))
      .finally(() => setLoading(false));

    setRoutineLoading(true);
    void examsService
      .listRoutines()
      .then(setRoutines)
      .catch(() => setRoutines([]))
      .finally(() => setRoutineLoading(false));
  }, []);

  const cols: DataColumn<ExamResultDto>[] = [
    {
      key: 'student',
      header: 'Child',
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <Avatar src={r.studentPhotoUrl} name={r.studentName} size="sm" />
          <span className="font-medium text-slate-900">{r.studentName}</span>
        </div>
      ),
    },
    { key: 'exam', header: 'Examination', render: (r) => r.examinationName },
    { key: 'pct', header: 'Percentage', align: 'right', render: (r) => `${r.percentage.toFixed(1)}%` },
    { key: 'grade', header: 'Grade', render: (r) => r.grade },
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
      expectedRole="parent"
      title="Exams, Results & Report Cards"
      subtitle="View officially published results and upcoming exam timetables for your linked children"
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
          emptyTitle="No published results"
          emptyDescription="Published examination results for your linked children will appear here."
        />
      ) : routineLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading exam routine...
        </div>
      ) : (
        <ExamRoutineTable
          routines={routines}
          title="Children's Exam Routine / Timetable"
          showClassColumn={true}
          emptyTitle="No exam routine published yet"
          emptyDescription="Exam dates, times, and hall numbers for your children's classes will appear here once scheduled."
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

export function ParentFeesPage() {
  const { schoolSettings } = useAuth();
  const [rows, setRows] = useState<PaymentRecordDto[]>([]);
  const [printBill, setPrintBill] = useState<PrintableBillData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    void studentsService
      .listLinkedChildren()
      .then(async (children) => {
        if (children.length === 0) return [];
        const all = await Promise.all(
          children.map((c) => financeService.listPayments({ studentId: c.studentId })),
        );
        return all.flat();
      })
      .then(setRows)
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, []);

  const cols: DataColumn<PaymentRecordDto>[] = [
    { key: 'receipt', header: 'Receipt No', render: (p) => <span className="font-mono text-xs">{p.receiptNo}</span> },
    { key: 'student', header: 'Child', render: (p) => p.studentName },
    { key: 'amount', header: 'Paid Amount', align: 'right', render: (p) => formatCurrency(p.amount, schoolSettings.currencyCode) },
    { key: 'date', header: 'Payment Date', render: (p) => formatDateShort(p.paidAt) },
    {
      key: 'print',
      header: 'Receipt',
      render: (p) => (
        <button
          type="button"
          onClick={() =>
            setPrintBill({
              documentType: 'RECEIPT',
              documentNo: p.receiptNo,
              secondaryNo: p.invoiceNo,
              date: p.paidAt,
              studentName: p.studentName,
              admissionNo: p.admissionNo,
              className: p.className,
              title: p.invoiceTitle || 'School Fee Payment',
              grossAmount: p.amount,
              paidAmount: p.amount,
              paymentMethod: p.paymentMethod,
              collectedByName: p.collectedByName,
              status: p.isReversed ? 'Reversed' : 'Paid',
            })
          }
          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Printer className="h-3.5 w-3.5" />
          Print Receipt
        </button>
      ),
    },
  ];
  return (
    <DashboardLayout
      expectedRole="parent"
      title="Fees & Payment History"
      subtitle="Verified printable payment receipts for your linked children"
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        emptyTitle="No fee payments recorded"
        emptyDescription="Receipts for your linked children will appear here."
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

export function ParentLeavesPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [rows, setRows] = useState<LeaveRequestDto[]>([]);
  const [children, setChildren] = useState<LinkedChildSummaryDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [profileStudentId, setProfileStudentId] = useState<string | null>(null);

  const form = useForm<z.infer<typeof parentLeaveSchema>>({
    resolver: zodResolver(parentLeaveSchema),
    defaultValues: { leaveType: 'Sick Leave' },
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [leaves, kids] = await Promise.all([
        hrService.listLeaveRequests({ scope: 'Student' }),
        studentsService.listLinkedChildren(),
      ]);
      setRows(leaves);
      setChildren(kids);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const onSubmitLeave = async (values: z.infer<typeof parentLeaveSchema>) => {
    try {
      await hrService.submitLeaveRequest(values);
      setModalOpen(false);
      form.reset({ leaveType: 'Sick Leave' });
      pushToast({
        variant: 'success',
        title: 'Leave Message Sent',
        description: 'Your child’s teacher and school admin can now review and reply.',
      });
      void loadData();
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
      expectedRole="parent"
      title="Student Leave Messages"
      subtitle="View leave messages and teacher/admin approval replies for your linked children"
      actions={
        children.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              form.reset({ studentId: children[0]?.studentId ?? '', leaveType: 'Sick Leave', fromDate: '', toDate: '', reason: '' });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
          >
            <Plus className="h-4 w-4" />
            Send Child Leave
          </button>
        ) : null
      }
    >
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white py-12 text-center text-sm text-slate-500">
          Loading leave messages...
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<CalendarOff className="h-5 w-5" />}
          title="No leave messages"
          description="Leave messages submitted by you or your child and approval replies will appear here."
        />
      ) : (
        <div className="space-y-3">
          {rows.map((leave) => (
            <LeaveMessageCard
              key={leave.id}
              leave={leave}
              onStudentClick={(id) => setProfileStudentId(id)}
            />
          ))}
        </div>
      )}

      <StudentProfileModal
        studentId={profileStudentId}
        open={Boolean(profileStudentId)}
        onClose={() => setProfileStudentId(null)}
      />

      <FormModal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Submit Child Leave Application">
        <form onSubmit={form.handleSubmit(onSubmitLeave)} className="space-y-4">
          <SelectField
            id="pl-child"
            label="Linked Child"
            required
            options={children.map((c) => ({ value: c.studentId, label: `${c.fullName} (${c.className})` }))}
            registration={form.register('studentId')}
            error={form.formState.errors.studentId}
          />
          <FormField id="pl-type" label="Leave Type" required registration={form.register('leaveType')} error={form.formState.errors.leaveType} />
          <div className="grid gap-4 sm:grid-cols-2">
            <DatePickerField id="pl-from" label="From Date" required registration={form.register('fromDate')} error={form.formState.errors.fromDate} />
            <DatePickerField id="pl-to" label="To Date" required registration={form.register('toDate')} error={form.formState.errors.toDate} />
          </div>
          <TextareaField id="pl-reason" label="Reason" rows={3} required registration={form.register('reason')} error={form.formState.errors.reason} />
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

export function ParentNoticesPage() {
  const [rows, setRows] = useState<NoticeDto[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    void noticesService
      .listNotices()
      .then(setRows)
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, []);

  const cols: DataColumn<NoticeDto>[] = [
    { key: 'title', header: 'Announcement', render: (n) => n.title },
    { key: 'body', header: 'Details', render: (n) => <span className="text-xs text-slate-600 line-clamp-2">{n.body}</span> },
    { key: 'date', header: 'Published', render: (n) => formatDateShort(n.publishedAt) },
  ];
  return (
    <DashboardLayout
      expectedRole="parent"
      title="School Notices"
      subtitle="Official notices and parent portal alerts"
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        emptyTitle="No school notices"
        emptyDescription="Announcements sent to parents will appear here."
      />
    </DashboardLayout>
  );
}
