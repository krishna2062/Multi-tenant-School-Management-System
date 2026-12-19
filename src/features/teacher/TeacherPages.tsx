import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BookOpen,
  CalendarClock,
  CalendarOff,
  ClipboardCheck,
  Download,
  Eye,
  FileSpreadsheet,
  NotebookPen,
  Pencil,
  Plus,
  Printer,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { StatCard } from '../../components/dashboard/StatCard';
import { AnalyticsChartCard } from '../../components/dashboard/AnalyticsChartCard';
import { DataTable, type DataColumn } from '../../components/tables/DataTable';
import { FormModal } from '../../components/common/FormModal';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { EmptyState, ErrorState } from '../../components/common/StateViews';
import { ToastContainer } from '../../components/common/ToastContainer';
import { Avatar } from '../../components/common/Avatar';
import { LeaveMessageCard } from '../../components/common/LeaveMessageCard';
import { StudentProfileModal } from '../../components/common/StudentProfileModal';
import { WeeklyTimetableTable } from '../../components/common/WeeklyTimetableTable';
import { PrintableResultModal } from '../../components/print/PrintableResultModal';
import { MarksEntryPanel } from '../shared/MarksEntryPanel';
import { ExamRoutineTable } from '../shared/ExamRoutineTable';
import { useAuth } from '../auth/AuthContext';
import {
  DatePickerField,
  FormField,
  SelectField,
  TextareaField,
} from '../../components/forms/FormFields';
import { useToastState } from '../../hooks/useToast';
import { formatCount, formatDateShort, formatPercent } from '../../lib/formatters';
import { downloadCsv } from '../../lib/csvExport';
import { academicsService } from '../../services/academicsService';
import { attendanceService } from '../../services/attendanceService';
import { examsService } from '../../services/examsService';
import { hrService } from '../../services/hrService';
import { noticesService } from '../../services/noticesService';
import { schoolService } from '../../services/schoolService';
import { studentsService } from '../../services/studentsService';
import type {
  AttendanceRecordDto,
  ClassRoomDto,
  DashboardMetricsDto,
  ExaminationDto,
  ExamResultDto,
  ExamRoutineDto,
  HomeworkDto,
  LeaveRequestDto,
  NoticeDto,
  SectionDto,
  StudentDto,
  SubjectDto,
  TimetableSlotDto,
} from '../../types/domain';

const homeworkSchema = z.object({
  classId: z.string().min(1, 'Class is required'),
  sectionId: z.string().min(1, 'Section is required'),
  subjectId: z.string().min(1, 'Subject is required'),
  title: z.string().trim().min(3, 'Homework title is required'),
  dueDate: z.string().min(1, 'Due date is required'),
  instructions: z.string().trim().min(5, 'Instructions are required'),
});

const leaveSchema = z.object({
  leaveType: z.string().trim().min(2, 'Leave type is required'),
  fromDate: z.string().min(1, 'Start date is required'),
  toDate: z.string().min(1, 'End date is required'),
  reason: z.string().trim().min(4, 'Reason is required'),
});

export function TeacherDashboardPage() {
  const [metrics, setMetrics] = useState<DashboardMetricsDto | null>(null);
  const [allSlots, setAllSlots] = useState<TimetableSlotDto[]>([]);
  const [todaySlots, setTodaySlots] = useState<TimetableSlotDto[]>([]);

  useEffect(() => {
    void schoolService
      .getDashboardMetrics('teacher')
      .then(setMetrics)
      .catch(() => setMetrics(null));

    const todayDow = new Date().getDay();
    void academicsService
      .listTimetable()
      .then((slots) => {
        setAllSlots(slots);
        setTodaySlots(slots.filter((s) => s.dayOfWeek === todayDow));
      })
      .catch(() => {
        setAllSlots([]);
        setTodaySlots([]);
      });
  }, []);

  return (
    <DashboardLayout
      expectedRole="teacher"
      title="Teacher Dashboard"
      subtitle="Assigned classes, daily attendance, homework, and exam marks entry"
      actions={
        <>
          <Link
            to="/teacher/attendance"
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            Mark Attendance
          </Link>
          <Link
            to="/teacher/marks"
            className="rounded-lg bg-[#3b82f6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] whitespace-nowrap"
          >
            Enter Marks
          </Link>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Assigned Classes"
          value={formatCount(metrics?.assignedClassesCount)}
          helperText="Active session teaching load"
          icon={<BookOpen className="h-5 w-5" />}
        />
        <StatCard
          label="Today's Periods"
          value={formatCount(todaySlots.length)}
          helperText="From assigned class routine"
          icon={<CalendarClock className="h-5 w-5" />}
        />
        <StatCard
          label="Pending Marks Entry"
          value={formatCount(metrics?.pendingMarksEntries)}
          helperText="Assigned exam subjects"
          icon={<FileSpreadsheet className="h-5 w-5" />}
        />
        <StatCard
          label="Total Students"
          value={formatCount(metrics?.totalStudents)}
          helperText="Active school enrollment"
          icon={<NotebookPen className="h-5 w-5" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <AnalyticsChartCard
          title="Class Attendance Trend"
          subtitle="Attendance rate across your assigned classes"
          hasData={false}
          emptyDescription="Attendance trend charts populate once daily attendance is marked for assigned classes."
        >
          <div />
        </AnalyticsChartCard>
        {todaySlots.length === 0 ? (
          <EmptyState
            icon={<CalendarClock className="h-5 w-5" />}
            title="No teaching periods scheduled today"
            description="Your assigned class routine slots will appear here once configured by Administration."
          />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Today&apos;s Class Routine</h3>
            <ul className="divide-y divide-slate-100">
              {todaySlots.map((s) => (
                <li key={s.id} className="flex items-center justify-between py-2 text-xs">
                  <span className="font-medium text-slate-800">
                    {s.className} · {s.sectionName} — {s.subjectName}
                  </span>
                  <span className="text-slate-500 tabular-nums">
                    {s.startTime} - {s.endTime} (Room {s.roomNo})
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">My Weekly Teaching Routine</h3>
          <Link to="/teacher/routine" className="text-xs font-semibold text-[#3b82f6] hover:underline">
            Full Timetable →
          </Link>
        </div>
        <WeeklyTimetableTable
          slots={allSlots}
          mode="teacher"
          emptyMessage="No teaching periods assigned to you yet. Once Administration sets your routine across classes and subjects, it appears here."
        />
      </div>
    </DashboardLayout>
  );
}

export function TeacherClassesPage() {
  const [classes, setClasses] = useState<ClassRoomDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadClasses = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setClasses(await academicsService.listClasses());
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load classes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  const cols: DataColumn<ClassRoomDto>[] = [
    { key: 'name', header: 'Class Name', render: (c) => c.name },
    { key: 'grade', header: 'Grade', align: 'right', render: (c) => c.numericGrade },
    { key: 'sections', header: 'Sections', align: 'right', render: (c) => c.sectionCount },
    { key: 'students', header: 'Students', align: 'right', render: (c) => c.studentCount },
  ];

  return (
    <DashboardLayout
      expectedRole="teacher"
      title="My Assigned Classes & Subjects"
      subtitle="Classes and curriculum sections active in the current school session"
    >
      <DataTable
        columns={cols}
        rows={classes}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadClasses()}
        emptyTitle="No classes configured yet"
        emptyDescription="Assigned classes and subject allocations will appear here."
      />
    </DashboardLayout>
  );
}

export function TeacherStudentsPage() {
  const [rows, setRows] = useState<StudentDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [profileStudentId, setProfileStudentId] = useState<string | null>(null);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await studentsService.listStudents({ page: 1, pageSize: 100 });
      setRows(res.items);
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load students.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  const cols: DataColumn<StudentDto>[] = [
    { key: 'adm', header: 'Admission No', render: (s) => s.admissionNo },
    {
      key: 'name',
      header: 'Student Name',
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
    { key: 'class', header: 'Class', render: (s) => `${s.className} · ${s.sectionName}` },
    { key: 'roll', header: 'Roll No', align: 'right', render: (s) => s.rollNo },
    { key: 'status', header: 'Status', render: (s) => s.status },
    {
      key: 'profile',
      header: 'Details',
      render: (s) => (
        <button
          type="button"
          onClick={() => setProfileStudentId(s.id)}
          className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
        >
          <Eye className="h-3 w-3" />
          View Profile
        </button>
      ),
    },
  ];

  return (
    <DashboardLayout
      expectedRole="teacher"
      title="My Students"
      subtitle="Click any student to inspect complete profile, attendance, results & leave messages"
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadStudents()}
        emptyTitle="No students loaded"
        emptyDescription="Enrolled students in your classes will appear here."
      />
      <StudentProfileModal
        studentId={profileStudentId}
        open={Boolean(profileStudentId)}
        onClose={() => setProfileStudentId(null)}
      />
    </DashboardLayout>
  );
}

export function TeacherAttendancePage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [rows, setRows] = useState<AttendanceRecordDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [markModalOpen, setMarkModalOpen] = useState(false);
  const [classes, setClasses] = useState<ClassRoomDto[]>([]);
  const [sections, setSections] = useState<SectionDto[]>([]);
  const [students, setStudents] = useState<StudentDto[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [statuses, setStatuses] = useState<Record<string, 'Present' | 'Absent' | 'Late' | 'Excused'>>({});
  const [savingBatch, setSavingBatch] = useState(false);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [att, cls, secs, stuRes] = await Promise.all([
        attendanceService.listStudentAttendance({ date }),
        academicsService.listClasses(),
        academicsService.listSections(),
        studentsService.listStudents({ page: 1, pageSize: 100 }),
      ]);
      setRows(att);
      setClasses(cls);
      setSections(secs);
      setStudents(stuRes.items);
      if (!selectedClassId && cls[0]) setSelectedClassId(cls[0].id);
      if (!selectedSectionId && secs[0]) setSelectedSectionId(secs[0].id);
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load attendance.');
    } finally {
      setLoading(false);
    }
  }, [date, selectedClassId, selectedSectionId]);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  const classSections = selectedClassId
    ? sections.filter((s) => s.classId === selectedClassId)
    : sections;
  const activeClass = classes.find((c) => c.id === selectedClassId);
  const activeSection = sections.find((s) => s.id === selectedSectionId);
  const roster = students.filter(
    (st) =>
      (!activeClass || st.className === activeClass.name) &&
      (!activeSection || st.sectionName === activeSection.name),
  );

  const onSubmitBatch = async () => {
    if (!selectedClassId || !selectedSectionId || roster.length === 0) {
      pushToast({ variant: 'error', title: 'Select a class/section with enrolled students.' });
      return;
    }
    setSavingBatch(true);
    try {
      await attendanceService.saveBatchAttendance({
        attendanceDate: date,
        classId: selectedClassId,
        sectionId: selectedSectionId,
        entries: roster.map((s) => ({
          studentId: s.id,
          status: statuses[s.id] ?? 'Present',
        })),
      });
      setMarkModalOpen(false);
      pushToast({ variant: 'success', title: 'Attendance Saved' });
      void loadAttendance();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Save Failed',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setSavingBatch(false);
    }
  };

  const cols: DataColumn<AttendanceRecordDto>[] = [
    { key: 'adm', header: 'Admission No', render: (a) => a.admissionNo },
    { key: 'name', header: 'Student Name', render: (a) => a.studentName },
    { key: 'class', header: 'Class', render: (a) => `${a.className} · ${a.sectionName}` },
    { key: 'status', header: 'Status', render: (a) => a.status },
    { key: 'remarks', header: 'Remarks', render: (a) => a.remarks || '—' },
  ];

  return (
    <DashboardLayout
      expectedRole="teacher"
      title="Attendance Entry & History"
      subtitle="Mark daily attendance for assigned classes (updates existing entry if already marked today)"
      actions={
        <button
          type="button"
          onClick={() => setMarkModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
        >
          <ClipboardCheck className="h-4 w-4" />
          Mark / Update Attendance
        </button>
      }
    >
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="text-xs font-medium text-slate-600">
          Date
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
        emptyTitle="No attendance recorded for selected date"
        emptyDescription="Click 'Mark / Update Attendance' to save daily roll call."
      />

      <FormModal isOpen={markModalOpen} onClose={() => setMarkModalOpen(false)} title={`Mark Attendance (${date})`} maxWidthClass="max-w-2xl">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-700">
              Class
              <select
                value={selectedClassId}
                onChange={(e) => {
                  const cid = e.target.value;
                  setSelectedClassId(cid);
                  const firstSec = sections.find((s) => s.classId === cid);
                  if (firstSec) setSelectedSectionId(firstSec.id);
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Section
              <select
                value={selectedSectionId}
                onChange={(e) => setSelectedSectionId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {classSections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {roster.length === 0 ? (
            <p className="text-xs text-slate-500">No students enrolled in this class &amp; section.</p>
          ) : (
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200">
              {roster.map((stu) => (
                <div key={stu.id} className="flex items-center justify-between px-3 py-2 text-xs">
                  <span className="font-medium text-slate-800">
                    {stu.rollNo}. {stu.firstName} {stu.lastName}
                  </span>
                  <select
                    value={statuses[stu.id] ?? 'Present'}
                    onChange={(e) =>
                      setStatuses((prev) => ({
                        ...prev,
                        [stu.id]: e.target.value as 'Present' | 'Absent' | 'Late' | 'Excused',
                      }))
                    }
                    className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                  >
                    <option value="Present">Present</option>
                    <option value="Absent">Absent</option>
                    <option value="Late">Late</option>
                    <option value="Excused">Excused</option>
                  </select>
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setMarkModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button
              type="button"
              disabled={savingBatch || roster.length === 0}
              onClick={() => void onSubmitBatch()}
              className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] disabled:opacity-50"
            >
              Save Roll Call
            </button>
          </div>
        </div>
      </FormModal>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function TeacherHomeworkPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [modalOpen, setModalOpen] = useState(false);
  const [rows, setRows] = useState<HomeworkDto[]>([]);
  const [classes, setClasses] = useState<ClassRoomDto[]>([]);
  const [sections, setSections] = useState<SectionDto[]>([]);
  const [subjects, setSubjects] = useState<SubjectDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<HomeworkDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<HomeworkDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof homeworkSchema>>({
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
    reset({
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
    reset({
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
        pushToast({ variant: 'success', title: 'Homework Assigned' });
      }
      setModalOpen(false);
      setEditTarget(null);
      reset();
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

  const selectedClassId = watch('classId');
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
      expectedRole="teacher"
      title="Homework & Assignments"
      subtitle="Create, update, and manage coursework for your classes"
      actions={
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]"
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
        emptyDescription="Assignments you create for assigned subjects will appear here."
      />

      <FormModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditTarget(null);
        }}
        title={editTarget ? 'Edit Homework' : 'Assign Homework'}
      >
        <form onSubmit={handleSubmit(onSave)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <SelectField id="hw-class" label="Class" required options={classes.map((c) => ({ value: c.id, label: c.name }))} registration={register('classId')} error={errors.classId} />
            <SelectField id="hw-sec" label="Section" required options={filteredSections.map((s) => ({ value: s.id, label: `${s.className} · ${s.name}` }))} registration={register('sectionId')} error={errors.sectionId} />
            <SelectField id="hw-sub" label="Subject" required options={subjects.map((s) => ({ value: s.id, label: s.name }))} registration={register('subjectId')} error={errors.subjectId} />
          </div>
          <FormField id="hw-title" label="Homework Title" required registration={register('title')} error={errors.title} />
          <DatePickerField id="hw-due" label="Due Date" required registration={register('dueDate')} error={errors.dueDate} />
          <TextareaField id="hw-inst" label="Instructions" rows={3} required registration={register('instructions')} error={errors.instructions} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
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

export function TeacherMarksPage() {
  const { schoolSettings } = useAuth();
  const { toasts, pushToast, dismissToast } = useToastState();
  const [activeTab, setActiveTab] = useState<'entry' | 'exams' | 'routine' | 'results'>('entry');
  const [exams, setExams] = useState<ExaminationDto[]>([]);
  const [routines, setRoutines] = useState<ExamRoutineDto[]>([]);
  const [results, setResults] = useState<ExamResultDto[]>([]);
  const [printResult, setPrintResult] = useState<ExamResultDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [routineLoading, setRoutineLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadExams = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setExams(await examsService.listExaminations());
    } catch (err) {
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
    void loadExams();
    void loadResults();
    void loadRoutines();
  }, [loadExams, loadResults, loadRoutines]);

  const cols: DataColumn<ExaminationDto>[] = [
    { key: 'name', header: 'Examination', render: (e) => e.name },
    { key: 'type', header: 'Type', render: (e) => e.examType },
    { key: 'dates', header: 'Schedule', render: (e) => `${formatDateShort(e.startDate)} – ${formatDateShort(e.endDate)}` },
    { key: 'status', header: 'Workflow State', render: (e) => e.status },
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
    { key: 'marks', header: 'Marks', align: 'right', render: (r) => `${r.totalMarks} / ${r.maxTotalMarks}` },
    { key: 'pct', header: '% / Grade', align: 'right', render: (r) => `${r.percentage.toFixed(1)}% (${r.grade})` },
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
      expectedRole="teacher"
      title="Marks Entry & Result Publishing"
      subtitle="Class teachers can manually enter subject marks for every student in their class and publish results"
    >
      <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1 print:hidden">
        {(
          [
            { id: 'entry', label: 'Manual Marks Entry' },
            { id: 'results', label: `Results & Print (${results.length})` },
            { id: 'routine', label: `Exam Routine (${routines.length})` },
            { id: 'exams', label: `Exam Schedule (${exams.length})` },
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

      {activeTab === 'entry' && (
        <MarksEntryPanel
          role="teacher"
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
          emptyTitle="No student results recorded yet"
          emptyDescription="Enter marks under Manual Marks Entry and submit them to the Exam Section for recheck and final publishing."
        />
      )}

      {activeTab === 'routine' &&
        (routineLoading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            Loading exam routine...
          </div>
        ) : (
          <ExamRoutineTable
            routines={routines}
            title="School Exam Routine / Timetable"
            showClassColumn={true}
            emptyTitle="No exam routine published yet"
            emptyDescription="Scheduled exam dates, times, and hall numbers will appear here once published by the Exam Section."
          />
        ))}

      {activeTab === 'exams' && (
        <DataTable
          columns={cols}
          rows={exams}
          rowKey={(r) => r.id}
          isLoading={loading}
          error={apiError}
          onRetry={() => void loadExams()}
          emptyTitle="No active examinations"
          emptyDescription="Scheduled examinations configured by Administration will appear here."
        />
      )}

      <PrintableResultModal
        open={Boolean(printResult)}
        onClose={() => setPrintResult(null)}
        result={printResult}
        school={schoolSettings}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function TeacherPerformancePage() {
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<Awaited<ReturnType<typeof academicsService.getTeacherPerformance>> | null>(null);
  const [profileStudentId, setProfileStudentId] = useState<string | null>(null);

  const loadPerformance = useCallback(async (classId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await academicsService.getTeacherPerformance(classId || undefined);
      setData(res);
      if (!classId && res.selectedClassId) {
        setSelectedClassId(res.selectedClassId);
      }
    } catch (err) {
      setError((err as { message?: string })?.message || 'Failed to load class performance analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPerformance();
  }, [loadPerformance]);

  const handleClassChange = (nextClassId: string) => {
    setSelectedClassId(nextClassId);
    void loadPerformance(nextClassId);
  };

  const handleExportCsv = () => {
    if (!data || data.studentRows.length === 0) return;
    downloadCsv(
      `class_performance_${data.selectedClassId || 'all'}`,
      ['Admission No', 'Roll No', 'Student Name', 'Section', 'Entries', 'Obtained', 'Max Marks', 'Average %', 'Pass Rate %', 'Absent Marks', 'Attendance 30d %'],
      data.studentRows.map((r) => [
        r.admissionNo,
        r.rollNo,
        r.studentName,
        r.sectionName,
        r.entriesCount,
        r.totalObtained,
        r.totalMax,
        r.averagePercent,
        r.passRatePercent,
        r.absentMarksCount,
        r.attendancePercent ?? '',
      ]),
    );
  };

  const selectedClassName =
    data?.classes.find((c) => c.id === (selectedClassId || data.selectedClassId))?.name || '';

  return (
    <DashboardLayout
      expectedRole="teacher"
      title="Student Performance"
      subtitle="Subject-level score distributions and 30-day attendance correlations for your classes"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {data && data.classes.length > 0 && (
            <select
              aria-label="Select class"
              value={selectedClassId || data.selectedClassId || ''}
              onChange={(e) => handleClassChange(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
            >
              {data.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={!data || data.studentRows.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      }
    >
      {error ? (
        <ErrorState message={error} onRetry={() => void loadPerformance(selectedClassId)} />
      ) : loading && !data ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Loading performance analytics...
        </div>
      ) : !data || data.classes.length === 0 ? (
        <EmptyState
          icon={<TrendingUp className="h-5 w-5" />}
          title="No assigned classes found"
          description="Once classes are assigned to you in the timetable or as class teacher, analytics will appear here."
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Students in Class"
              value={formatCount(data.overview.studentCount)}
              helperText={selectedClassName}
              icon={<BookOpen className="h-5 w-5" />}
            />
            <StatCard
              label="Class Average"
              value={formatPercent(data.overview.averagePercent)}
              helperText="Across entered marks"
              icon={<TrendingUp className="h-5 w-5" />}
            />
            <StatCard
              label="Pass Rate"
              value={formatPercent(data.overview.passRatePercent)}
              helperText={`${data.overview.absentMarksCount} absent mark entries`}
              icon={<ClipboardCheck className="h-5 w-5" />}
            />
            <StatCard
              label="30-Day Attendance"
              value={formatPercent(data.overview.attendancePercent)}
              helperText="Present / Late average"
              icon={<CalendarClock className="h-5 w-5" />}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="mb-1 text-sm font-semibold text-slate-900">
                Subject Average Score (%)
              </h3>
              <p className="mb-4 text-xs text-slate-500">
                Average percentage score per subject for {selectedClassName}
              </p>
              {data.subjectAverages.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-500">
                  No exam marks entered for this class yet.
                </p>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.subjectAverages}
                      margin={{ top: 8, right: 12, left: -12, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="subjectName" tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(value) => [`${Number(value).toFixed(1)}%`, 'Average']} />
                      <Bar dataKey="averagePercent" fill="#0a3b54" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="mb-1 text-sm font-semibold text-slate-900">Subject Breakdown</h3>
              <p className="mb-4 text-xs text-slate-500">
                Highest, lowest, pass rate, and absent counts by subject
              </p>
              {data.subjectAverages.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-500">
                  No subject mark entries yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-3 font-medium">Subject</th>
                        <th className="px-2 py-2 text-right font-medium">Avg %</th>
                        <th className="px-2 py-2 text-right font-medium">Pass %</th>
                        <th className="px-2 py-2 text-right font-medium">High</th>
                        <th className="px-2 py-2 text-right font-medium">Low</th>
                        <th className="py-2 pl-2 text-right font-medium">AB</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.subjectAverages.map((sub) => (
                        <tr key={sub.subjectId}>
                          <td className="py-2 pr-3 font-medium text-slate-900">{sub.subjectName}</td>
                          <td className="px-2 py-2 text-right tabular-nums">
                            {sub.averagePercent.toFixed(1)}%
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">
                            {sub.passRatePercent.toFixed(1)}%
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">
                            {sub.highestScore ?? '—'}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">
                            {sub.lowestScore ?? '—'}
                          </td>
                          <td className="py-2 pl-2 text-right tabular-nums text-slate-500">
                            {sub.absentCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-1 text-sm font-semibold text-slate-900">
              Student Performance &amp; Attendance Correlation
            </h3>
            <p className="mb-4 text-xs text-slate-500">
              Click any student to open their full profile, attendance, results, and leave history.
            </p>
            {data.studentRows.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No active students enrolled in this class.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 pr-3 font-medium">Student</th>
                      <th className="px-2 py-2.5 font-medium">Sec / Roll</th>
                      <th className="px-2 py-2.5 text-right font-medium">Total / Max</th>
                      <th className="px-2 py-2.5 text-right font-medium">Average %</th>
                      <th className="px-2 py-2.5 text-right font-medium">Pass Rate %</th>
                      <th className="px-2 py-2.5 text-right font-medium">AB</th>
                      <th className="py-2.5 pl-2 text-right font-medium">Attendance (30d)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.studentRows.map((row) => (
                      <tr key={row.studentId} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-3">
                          <button
                            type="button"
                            onClick={() => setProfileStudentId(row.studentId)}
                            className="flex items-center gap-2.5 text-left hover:underline"
                          >
                            <Avatar src={row.photoUrl} name={row.studentName} size="sm" />
                            <div>
                              <div className="font-semibold text-[#0a3b54]">{row.studentName}</div>
                              <div className="font-mono text-[10px] text-slate-400">
                                {row.admissionNo}
                              </div>
                            </div>
                          </button>
                        </td>
                        <td className="px-2 py-2.5 text-slate-600">
                          {row.sectionName} · Roll {row.rollNo}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                          {row.entriesCount > 0 ? `${row.totalObtained} / ${row.totalMax}` : '—'}
                        </td>
                        <td className="px-2 py-2.5 text-right font-semibold tabular-nums">
                          {row.entriesCount > 0 ? `${row.averagePercent.toFixed(1)}%` : '—'}
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums">
                          {row.entriesCount > 0 ? `${row.passRatePercent.toFixed(1)}%` : '—'}
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-slate-500">
                          {row.absentMarksCount}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-semibold tabular-nums">
                          {row.attendancePercent !== null ? (
                            <span
                              className={
                                row.attendancePercent >= 75
                                  ? 'text-emerald-700'
                                  : 'text-rose-700'
                              }
                            >
                              {row.attendancePercent.toFixed(1)}%
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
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

export function TeacherRoutinePage() {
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
      expectedRole="teacher"
      title="My Teaching Routine"
      subtitle="Weekly timetable across all classes and subjects assigned to you (minimum 1 hour per period)"
    >
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading weekly routine...
        </div>
      ) : apiError ? (
        <EmptyState
          title="Could not load routine"
          description={apiError}
        />
      ) : (
        <WeeklyTimetableTable
          slots={rows}
          mode="teacher"
          emptyMessage="No teaching periods assigned to you yet. Administration can assign your schedule in Class Routine."
        />
      )}
    </DashboardLayout>
  );
}

export function TeacherLeavesPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [rows, setRows] = useState<LeaveRequestDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'Student' | 'Staff'>('Student');
  const [profileStudentId, setProfileStudentId] = useState<string | null>(null);

  const form = useForm<z.infer<typeof leaveSchema>>({
    resolver: zodResolver(leaveSchema),
    defaultValues: { leaveType: 'Casual Leave' },
  });

  const loadLeaves = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      setRows(await hrService.listLeaveRequests());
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
      form.reset({ leaveType: 'Casual Leave' });
      setActiveTab('Staff');
      pushToast({ variant: 'success', title: 'Leave Request Sent' });
      void loadLeaves();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Submission Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const handleReview = async (
    leave: LeaveRequestDto,
    decision: 'Approved' | 'Rejected',
    remarks: string,
  ) => {
    try {
      await hrService.reviewLeaveRequest(leave.id, decision, remarks || undefined);
      pushToast({
        variant: 'success',
        title: `Student Leave ${decision}`,
        description: 'Your approval reply is now visible to the student and parent.',
      });
      void loadLeaves();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Action Failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const studentLeaves = rows.filter((r) => r.scope === 'Student');
  const staffLeaves = rows.filter((r) => r.scope === 'Staff');
  const visibleLeaves = activeTab === 'Student' ? studentLeaves : staffLeaves;
  const pendingStudentCount = studentLeaves.filter((r) => r.status === 'Pending').length;

  return (
    <DashboardLayout
      expectedRole="teacher"
      title="Leave Messages & Approvals"
      subtitle="Read student leave messages, approve or reject with a reply, and submit your own leave"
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
      <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <button
          type="button"
          onClick={() => setActiveTab('Student')}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            activeTab === 'Student'
              ? 'bg-[#0a3b54] text-white'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          Student Leaves ({studentLeaves.length})
          {pendingStudentCount > 0 ? ` · ${pendingStudentCount} pending` : ''}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('Staff')}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            activeTab === 'Staff'
              ? 'bg-[#0a3b54] text-white'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          My Leave Messages ({staffLeaves.length})
        </button>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white py-12 text-center text-sm text-slate-500">
          Loading leave messages...
        </div>
      ) : apiError ? (
        <ErrorState message={apiError} onRetry={() => void loadLeaves()} />
      ) : visibleLeaves.length === 0 ? (
        <EmptyState
          icon={<CalendarOff className="h-5 w-5" />}
          title={activeTab === 'Student' ? 'No student leave messages' : 'No personal leave requests'}
          description={
            activeTab === 'Student'
              ? 'Leave messages sent by students or parents will appear here for your approval.'
              : 'Your submitted leave requests and Admin/HR replies will appear here.'
          }
        />
      ) : (
        <div className="space-y-3">
          {visibleLeaves.map((leave) => (
            <LeaveMessageCard
              key={leave.id}
              leave={leave}
              canReview={activeTab === 'Student'}
              onReview={handleReview}
              onStudentClick={(id) => setProfileStudentId(id)}
            />
          ))}
        </div>
      )}

      <FormModal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Submit Leave Application">
        <form onSubmit={form.handleSubmit(onSubmitLeave)} className="space-y-4">
          <FormField id="tl-type" label="Leave Type" required registration={form.register('leaveType')} error={form.formState.errors.leaveType} />
          <div className="grid gap-4 sm:grid-cols-2">
            <DatePickerField id="tl-from" label="From Date" required registration={form.register('fromDate')} error={form.formState.errors.fromDate} />
            <DatePickerField id="tl-to" label="To Date" required registration={form.register('toDate')} error={form.formState.errors.toDate} />
          </div>
          <TextareaField id="tl-reason" label="Leave Message / Reason" rows={4} required registration={form.register('reason')} error={form.formState.errors.reason} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={form.formState.isSubmitting} className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb]">
              Send Leave Message
            </button>
          </div>
        </form>
      </FormModal>

      <StudentProfileModal
        studentId={profileStudentId}
        open={Boolean(profileStudentId)}
        onClose={() => setProfileStudentId(null)}
        onLeaveUpdated={() => void loadLeaves()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}

export function TeacherNoticesPage() {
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
    { key: 'title', header: 'Notice', render: (n) => n.title },
    { key: 'body', header: 'Details', render: (n) => <span className="text-xs text-slate-600 line-clamp-2">{n.body}</span> },
    { key: 'date', header: 'Published', render: (n) => formatDateShort(n.publishedAt) },
  ];
  return (
    <DashboardLayout
      expectedRole="teacher"
      title="School & Faculty Notices"
      subtitle="Announcements relevant to teachers and assigned classes"
    >
      <DataTable
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={loading}
        error={apiError}
        onRetry={() => void loadNotices()}
        emptyTitle="No notices available"
        emptyDescription="School and faculty announcements will appear here."
      />
    </DashboardLayout>
  );
}
