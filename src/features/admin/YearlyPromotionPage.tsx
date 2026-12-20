import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  Edit3,
  GraduationCap,
  History,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  UserMinus,
  Users,
  XCircle,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { StatCard } from '../../components/dashboard/StatCard';
import { FormModal } from '../../components/common/FormModal';
import { ToastContainer } from '../../components/common/ToastContainer';
import { Avatar } from '../../components/common/Avatar';
import { useDebounce } from '../../hooks/useDebounce';
import { useToastState } from '../../hooks/useToast';
import { academicsService } from '../../services/academicsService';
import { enrollmentsService } from '../../services/enrollmentsService';
import type {
  AcademicSessionOverviewDto,
  ClassRoomDto,
  PromotionDecisionInputDto,
  PromotionOperationDto,
  PromotionOutcome,
  PromotionPreviewResponseDto,
  PromotionSummaryDto,
  SectionDto,
  StudentEnrollmentDto,
  StudentEnrollmentTimelineDto,
} from '../../types/domain';

type WorkspaceTab = 'wizard' | 'directory' | 'history';

interface RowDecisionDraft {
  outcome: PromotionOutcome;
  targetClassRoomId: string;
  targetSectionId: string;
  targetRollNo: string;
  remarks: string;
  overrideFailedGuard: boolean;
  transferToSchool: string;
  transferCertificateNo: string;
}

const OUTCOME_BADGE: Record<string, string> = {
  Promoted: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  Retained: 'text-amber-700 bg-amber-50 border-amber-200',
  Graduated: 'text-sky-700 bg-sky-50 border-sky-200',
  Transferred: 'text-violet-700 bg-violet-50 border-violet-200',
  Discontinued: 'text-rose-700 bg-rose-50 border-rose-200',
  Enrolled: 'text-slate-700 bg-slate-50 border-slate-200',
  Pending: 'text-slate-700 bg-slate-50 border-slate-200',
  Active: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  Completed: 'text-sky-700 bg-sky-50 border-sky-200',
  Correction: 'text-amber-800 bg-amber-50 border-amber-200',
  Promote: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  Retain: 'text-amber-700 bg-amber-50 border-amber-200',
  Transfer: 'text-violet-700 bg-violet-50 border-violet-200',
  Discontinue: 'text-rose-700 bg-rose-50 border-rose-200',
  Graduate: 'text-sky-700 bg-sky-50 border-sky-200',
};

function statusChipClass(status: string): string {
  return `inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium ${OUTCOME_BADGE[status] ?? 'border-slate-200 bg-slate-50 text-slate-600'}`;
}

export function YearlyPromotionPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('wizard');

  // Core metadata
  const [sessions, setSessions] = useState<AcademicSessionOverviewDto[]>([]);
  const [finalGrade, setFinalGrade] = useState<number>(10);
  const [classes, setClasses] = useState<ClassRoomDto[]>([]);
  const [sections, setSections] = useState<SectionDto[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(true);

  // Selected sessions
  const [fromSessionId, setFromSessionId] = useState('');
  const [toSessionId, setToSessionId] = useState('');
  const [dirSessionId, setDirSessionId] = useState('');

  // Filters
  const [classFilter, setClassFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [admissionYearFilter, setAdmissionYearFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounce(searchInput, 250);

  // Data
  const [summary, setSummary] = useState<PromotionSummaryDto | null>(null);
  const [enrollments, setEnrollments] = useState<StudentEnrollmentDto[]>([]);
  const [loadingRows, setLoadingRows] = useState(false);

  // Bulk selection + per-row drafts
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [drafts, setDrafts] = useState<Record<string, RowDecisionDraft>>({});
  const [enrollmentDate, setEnrollmentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [bulkOutcome, setBulkOutcome] = useState<PromotionOutcome>('Promoted');

  // Preview modal
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<PromotionPreviewResponseDto | null>(null);
  const [committing, setCommitting] = useState(false);

  // Create academic year modal
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [newSessName, setNewSessName] = useState('');
  const [newSessStart, setNewSessStart] = useState('');
  const [newSessEnd, setNewSessEnd] = useState('');
  const [newSessCurrent, setNewSessCurrent] = useState(false);
  const [savingSession, setSavingSession] = useState(false);

  // History tab
  const [historyRows, setHistoryRows] = useState<PromotionOperationDto[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyActionFilter, setHistoryActionFilter] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const debouncedHistorySearch = useDebounce(historySearch, 250);

  // Timeline modal
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineData, setTimelineData] = useState<StudentEnrollmentTimelineDto | null>(null);

  // Audited Correction modal
  const [correctionTarget, setCorrectionTarget] = useState<StudentEnrollmentDto | null>(null);
  const [corrClassId, setCorrClassId] = useState('');
  const [corrSectionId, setCorrSectionId] = useState('');
  const [corrRollNo, setCorrRollNo] = useState('');
  const [corrReason, setCorrReason] = useState('');
  const [savingCorrection, setSavingCorrection] = useState(false);

  const classByGradeAsc = useMemo(
    () => [...classes].sort((a, b) => a.numericGrade - b.numericGrade),
    [classes],
  );

  const sectionsByClass = useMemo(() => {
    const map = new Map<string, SectionDto[]>();
    for (const s of sections) {
      const list = map.get(s.classId) ?? [];
      list.push(s);
      map.set(s.classId, list);
    }
    return map;
  }, [sections]);

  const computeDefaultDraft = useCallback(
    (row: StudentEnrollmentDto): RowDecisionDraft => {
      const isFinal = row.numericGrade >= finalGrade;
      const outcome: PromotionOutcome =
        row.latestExamStatus === 'Fail'
          ? 'Retained'
          : isFinal
            ? 'Graduated'
            : 'Promoted';

      if (outcome === 'Retained') {
        return {
          outcome,
          targetClassRoomId: row.classRoomId,
          targetSectionId: row.sectionId,
          targetRollNo: row.rollNo,
          remarks: '',
          overrideFailedGuard: false,
          transferToSchool: '',
          transferCertificateNo: '',
        };
      }

      if (outcome === 'Graduated') {
        return {
          outcome,
          targetClassRoomId: '',
          targetSectionId: '',
          targetRollNo: '',
          remarks: '',
          overrideFailedGuard: false,
          transferToSchool: '',
          transferCertificateNo: '',
        };
      }

      const nextClass = classByGradeAsc.find((c) => c.numericGrade > row.numericGrade);
      const nextSections = nextClass ? sectionsByClass.get(nextClass.id) ?? [] : [];
      const matchingSection =
        nextSections.find((s) => s.name.toLowerCase() === row.sectionName.toLowerCase()) ?? nextSections[0];

      return {
        outcome,
        targetClassRoomId: nextClass?.id ?? '',
        targetSectionId: matchingSection?.id ?? '',
        targetRollNo: row.rollNo,
        remarks: '',
        overrideFailedGuard: false,
        transferToSchool: '',
        transferCertificateNo: '',
      };
    },
    [classByGradeAsc, finalGrade, sectionsByClass],
  );

  const loadMetadata = useCallback(async () => {
    setLoadingMeta(true);
    try {
      const [sessRes, clsRes, secRes] = await Promise.all([
        enrollmentsService.listSessions(),
        academicsService.listClasses(),
        academicsService.listSections(),
      ]);
      setSessions(sessRes.sessions);
      setFinalGrade(sessRes.finalGrade || 10);
      setClasses(clsRes);
      setSections(secRes);

      if (sessRes.sessions.length > 0) {
        const current = sessRes.sessions.find((s) => s.isCurrent) ?? sessRes.sessions[0];
        setFromSessionId((prev) => prev || current.id);
        setDirSessionId((prev) => prev || current.id);
        const other = sessRes.sessions.find((s) => s.id !== current.id);
        setToSessionId((prev) => prev || other?.id || '');
      }
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Failed to load academic setup',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setLoadingMeta(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadMetadata();
  }, [loadMetadata]);

  const activeSessionForList = activeTab === 'directory' ? dirSessionId : fromSessionId;

  const loadEnrollmentsAndSummary = useCallback(async () => {
    if (!activeSessionForList) {
      setEnrollments([]);
      return;
    }
    setLoadingRows(true);
    try {
      const [listRes, sumRes] = await Promise.all([
        enrollmentsService.listEnrollments({
          academicSessionId: activeSessionForList,
          classRoomId: classFilter || undefined,
          sectionId: sectionFilter || undefined,
          admissionYear: admissionYearFilter || undefined,
          promotionStatus: statusFilter || undefined,
          search: debouncedSearch || undefined,
          pageSize: 200,
        }),
        enrollmentsService.getSummary(activeSessionForList),
      ]);
      setEnrollments(listRes.items);
      setSummary(sumRes);
      setDrafts((prev) => {
        const next = { ...prev };
        for (const item of listRes.items) {
          if (!next[item.id]) {
            next[item.id] = computeDefaultDraft(item);
          }
        }
        return next;
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Failed to load student enrollments',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setLoadingRows(false);
    }
  }, [
    activeSessionForList,
    admissionYearFilter,
    classFilter,
    computeDefaultDraft,
    debouncedSearch,
    pushToast,
    sectionFilter,
    statusFilter,
  ]);

  useEffect(() => {
    if (activeTab !== 'history') {
      void loadEnrollmentsAndSummary();
    }
  }, [activeTab, loadEnrollmentsAndSummary]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await enrollmentsService.listHistory({
        actionType: historyActionFilter || undefined,
        search: debouncedHistorySearch || undefined,
        pageSize: 50,
      });
      setHistoryRows(res.items);
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Failed to load promotion history',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setHistoryLoading(false);
    }
  }, [debouncedHistorySearch, historyActionFilter, pushToast]);

  useEffect(() => {
    if (activeTab === 'history') {
      void loadHistory();
    }
  }, [activeTab, loadHistory]);

  // Group enrollments by Class & Section
  const groupedEnrollments = useMemo(() => {
    const groups = new Map<string, { label: string; numericGrade: number; rows: StudentEnrollmentDto[] }>();
    for (const row of enrollments) {
      const key = `${row.classRoomId}|${row.sectionId}`;
      const existing = groups.get(key) ?? {
        label: `${row.className} — Section ${row.sectionName}`,
        numericGrade: row.numericGrade,
        rows: [],
      };
      existing.rows.push(row);
      groups.set(key, existing);
    }
    return [...groups.entries()].sort((a, b) => a[1].numericGrade - b[1].numericGrade || a[1].label.localeCompare(b[1].label));
  }, [enrollments]);

  const selectableEnrollments = useMemo(
    () =>
      enrollments.filter(
        (e) =>
          !e.isLocked &&
          e.enrollmentStatus !== 'Transferred' &&
          e.enrollmentStatus !== 'Discontinued' &&
          e.enrollmentStatus !== 'Graduated',
      ),
    [enrollments],
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleGroupSelection = (rows: StudentEnrollmentDto[]) => {
    const eligible = rows.filter(
      (r) =>
        !r.isLocked &&
        r.enrollmentStatus !== 'Transferred' &&
        r.enrollmentStatus !== 'Discontinued' &&
        r.enrollmentStatus !== 'Graduated',
    );
    if (eligible.length === 0) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const allSelected = eligible.every((r) => next.has(r.id));
      for (const r of eligible) {
        if (allSelected) next.delete(r.id);
        else next.add(r.id);
      }
      return next;
    });
  };

  const updateDraft = (row: StudentEnrollmentDto, patch: Partial<RowDecisionDraft>) => {
    setDrafts((prev) => {
      const base = prev[row.id] ?? computeDefaultDraft(row);
      const merged: RowDecisionDraft = { ...base, ...patch };
      if (patch.outcome === 'Retained') {
        merged.targetClassRoomId = row.classRoomId;
        merged.targetSectionId = row.sectionId;
      } else if (patch.outcome === 'Promoted' && !merged.targetClassRoomId) {
        const nextClass = classByGradeAsc.find((c) => c.numericGrade > row.numericGrade);
        const nextSec = nextClass ? (sectionsByClass.get(nextClass.id) ?? [])[0] : undefined;
        merged.targetClassRoomId = nextClass?.id ?? '';
        merged.targetSectionId = nextSec?.id ?? '';
      } else if (
        patch.outcome === 'Transferred' ||
        patch.outcome === 'Discontinued' ||
        patch.outcome === 'Graduated'
      ) {
        merged.targetClassRoomId = '';
        merged.targetSectionId = '';
      }
      if (patch.targetClassRoomId && patch.targetClassRoomId !== base.targetClassRoomId) {
        const secs = sectionsByClass.get(patch.targetClassRoomId) ?? [];
        merged.targetSectionId = secs[0]?.id ?? '';
      }
      return { ...prev, [row.id]: merged };
    });
  };

  const applyBulkOutcome = () => {
    if (selectedIds.size === 0) {
      pushToast({ variant: 'error', title: 'Select at least one student first.' });
      return;
    }
    for (const row of enrollments) {
      if (!selectedIds.has(row.id)) continue;
      if (row.isLocked) continue;
      updateDraft(row, { outcome: bulkOutcome });
    }
    pushToast({
      variant: 'info',
      title: `Outcome updated`,
      description: `Set ${selectedIds.size} selected student(s) to ${bulkOutcome}.`,
    });
  };

  const buildSelectedDecisions = (): PromotionDecisionInputDto[] => {
    const out: PromotionDecisionInputDto[] = [];
    for (const id of selectedIds) {
      const row = enrollments.find((e) => e.id === id);
      if (!row || row.isLocked) continue;
      const d = drafts[id] ?? computeDefaultDraft(row);
      out.push({
        enrollmentId: id,
        outcome: d.outcome,
        targetClassRoomId:
          d.outcome === 'Promoted' || d.outcome === 'Retained' ? d.targetClassRoomId || null : null,
        targetSectionId:
          d.outcome === 'Promoted' || d.outcome === 'Retained' ? d.targetSectionId || null : null,
        targetRollNo:
          d.outcome === 'Promoted' || d.outcome === 'Retained' ? d.targetRollNo || null : null,
        remarks: d.remarks || null,
        overrideFailedGuard: d.overrideFailedGuard,
        transferToSchool: d.transferToSchool || null,
        transferCertificateNo: d.transferCertificateNo || null,
      });
    }
    return out;
  };

  const handleOpenPreview = async () => {
    if (!fromSessionId || !toSessionId) {
      pushToast({
        variant: 'error',
        title: 'Select Academic Years',
        description: 'Choose both the current academic year and target academic year (create a new academic year if needed).',
      });
      return;
    }
    if (fromSessionId === toSessionId) {
      pushToast({
        variant: 'error',
        title: 'Target year must differ',
        description: 'Please pick a different target academic year from the current academic year.',
      });
      return;
    }
    const decisions = buildSelectedDecisions();
    if (decisions.length === 0) {
      pushToast({ variant: 'error', title: 'Select at least one eligible student.' });
      return;
    }

    setPreviewLoading(true);
    setPreviewOpen(true);
    setPreviewData(null);
    try {
      const res = await enrollmentsService.previewPromotion({
        fromSessionId,
        toSessionId,
        decisions,
      });
      setPreviewData(res);
    } catch (err) {
      setPreviewOpen(false);
      pushToast({
        variant: 'error',
        title: 'Preview Failed',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleConfirmPromotion = async () => {
    if (!previewData || previewData.hasBlockingErrors) return;
    const decisions = buildSelectedDecisions();
    if (decisions.length === 0) return;

    setCommitting(true);
    try {
      const idempotencyKey = `promo-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const res = await enrollmentsService.commitPromotion({
        fromSessionId,
        toSessionId,
        enrollmentDate,
        idempotencyKey,
        decisions,
      });
      setPreviewOpen(false);
      setPreviewData(null);
      setSelectedIds(new Set());
      pushToast({
        variant: 'success',
        title: 'Yearly Promotion Completed',
        description: `${res.processedCount} student(s) processed (${res.createdEnrollments} enrolled, ${res.graduatedCount} graduated, ${res.transferredCount} transferred, ${res.discontinuedCount} discontinued).`,
      });
      await Promise.all([loadMetadata(), loadEnrollmentsAndSummary()]);
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Promotion Failed',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setCommitting(false);
    }
  };

  const handleCreateSession = async () => {
    if (!newSessName.trim() || !newSessStart || !newSessEnd) {
      pushToast({ variant: 'error', title: 'Enter academic year name and dates.' });
      return;
    }
    setSavingSession(true);
    try {
      const created = await enrollmentsService.createSession({
        name: newSessName.trim(),
        startDate: newSessStart,
        endDate: newSessEnd,
        isCurrent: newSessCurrent,
      });
      setSessionModalOpen(false);
      setNewSessName('');
      setNewSessStart('');
      setNewSessEnd('');
      setNewSessCurrent(false);
      pushToast({
        variant: 'success',
        title: 'Academic Year Created',
        description: `${created.name} is ready for student promotion.`,
      });
      await loadMetadata();
      if (!created.isCurrent) {
        setToSessionId(created.id);
      } else {
        setFromSessionId(created.id);
      }
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Could not create academic year',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setSavingSession(false);
    }
  };

  const handleActivateSession = async (sessionId: string) => {
    try {
      const activated = await enrollmentsService.activateSession(sessionId);
      pushToast({
        variant: 'success',
        title: 'Active Academic Year Updated',
        description: `${activated.name} is now the active academic year.`,
      });
      await loadMetadata();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Activation failed',
        description: (err as { message?: string })?.message,
      });
    }
  };

  const openTimeline = async (studentId: string) => {
    setTimelineOpen(true);
    setTimelineLoading(true);
    setTimelineData(null);
    try {
      const res = await enrollmentsService.getStudentTimeline(studentId);
      setTimelineData(res);
    } catch (err) {
      setTimelineOpen(false);
      pushToast({
        variant: 'error',
        title: 'Could not load student timeline',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setTimelineLoading(false);
    }
  };

  const openCorrection = (row: StudentEnrollmentDto) => {
    setCorrectionTarget(row);
    setCorrClassId(row.classRoomId);
    setCorrSectionId(row.sectionId);
    setCorrRollNo(row.rollNo);
    setCorrReason('');
  };

  const handleSaveCorrection = async () => {
    if (!correctionTarget) return;
    if (corrReason.trim().length < 5) {
      pushToast({ variant: 'error', title: 'Provide a clear reason (min 5 characters).' });
      return;
    }
    setSavingCorrection(true);
    try {
      await enrollmentsService.correctEnrollment(correctionTarget.id, {
        reason: corrReason.trim(),
        classRoomId: corrClassId,
        sectionId: corrSectionId,
        rollNo: corrRollNo,
      });
      setCorrectionTarget(null);
      pushToast({
        variant: 'success',
        title: 'Audited Correction Saved',
        description: 'Adjustment recorded in the immutable promotion audit log.',
      });
      await loadEnrollmentsAndSummary();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Correction failed',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setSavingCorrection(false);
    }
  };

  const availableFilterSections = classFilter ? sectionsByClass.get(classFilter) ?? [] : sections;

  return (
    <DashboardLayout
      expectedRole="admin"
      title="Yearly Student Promotion & Enrollments"
      subtitle={`Promote, retain, or graduate students across academic years while preserving permanent Student IDs (Final Grade: Grade ${finalGrade})`}
    >
      <div className="space-y-5">
        {/* Top Controls + Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                { id: 'wizard', label: 'Promotion Wizard', icon: ArrowUpRight },
                { id: 'directory', label: 'Academic Year Directory', icon: ClipboardList },
                { id: 'history', label: 'Promotion History & Audit', icon: History },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSessionModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              New Academic Year
            </button>
            <button
              type="button"
              onClick={() => {
                void loadMetadata();
                if (activeTab === 'history') void loadHistory();
                else void loadEnrollmentsAndSummary();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        {activeTab !== 'history' && summary && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
            <StatCard
              label="Current Year"
              value={String(summary.totals.currentYearTotal)}
              helperText={summary.academicYear ?? 'No session'}
              icon={<Users className="h-5 w-5" />}
            />
            <StatCard
              label="Previous Year"
              value={String(summary.totals.previousYearTotal)}
              helperText={summary.previousAcademicYear ?? 'None'}
              icon={<History className="h-5 w-5" />}
            />
            <StatCard
              label="Promoted"
              value={String(summary.totals.promoted)}
              icon={<ArrowUpRight className="h-5 w-5" />}
            />
            <StatCard
              label="Retained"
              value={String(summary.totals.retained)}
              icon={<RotateCcw className="h-5 w-5" />}
            />
            <StatCard
              label="Graduated"
              value={String(summary.totals.graduated)}
              icon={<GraduationCap className="h-5 w-5" />}
            />
            <StatCard
              label="Pending / Left"
              value={`${summary.totals.pending} / ${summary.totals.transferred + summary.totals.discontinued}`}
              helperText="Pending / Transf.+Disc."
              icon={<UserMinus className="h-5 w-5" />}
            />
          </div>
        )}

        {/* TAB 1: PROMOTION WIZARD */}
        {activeTab === 'wizard' && (
          <div className="space-y-4">
            {/* Step 1-2: Academic Year Selector & Enrollment Date */}
            <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  1. Current Academic Year
                </label>
                <select
                  value={fromSessionId}
                  onChange={(e) => {
                    setFromSessionId(e.target.value);
                    setSelectedIds(new Set());
                    setDrafts({});
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  {sessions.length === 0 && <option value="">No academic years</option>}
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} {s.isCurrent ? '(Active)' : ''} — {s.enrollmentCount} students
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  2. Target Academic Year
                </label>
                <select
                  value={toSessionId}
                  onChange={(e) => setToSessionId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  <option value="">Select target academic year</option>
                  {sessions
                    .filter((s) => s.id !== fromSessionId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} {s.isCurrent ? '(Active)' : ''} — {s.enrollmentCount} enrolled
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Effective / Enrollment Date
                </label>
                <input
                  type="date"
                  value={enrollmentDate}
                  onChange={(e) => setEnrollmentDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div className="flex items-end">
                {fromSessionId &&
                  sessions.find((s) => s.id === fromSessionId && !s.isCurrent) && (
                    <button
                      type="button"
                      onClick={() => void handleActivateSession(fromSessionId)}
                      className="w-full rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                    >
                      Set Selected Year Active
                    </button>
                  )}
                {toSessionId &&
                  sessions.find((s) => s.id === toSessionId && !s.isCurrent) &&
                  !sessions.find((s) => s.id === fromSessionId && !s.isCurrent) && (
                    <button
                      type="button"
                      onClick={() => void handleActivateSession(toSessionId)}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Activate {sessions.find((s) => s.id === toSessionId)?.name}
                    </button>
                  )}
              </div>
            </div>

            {/* Filters + Bulk Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search name, ID, roll..."
                    className="w-52 rounded-lg border border-slate-300 py-2 pl-8 pr-3 text-xs text-slate-900"
                  />
                </div>
                <select
                  value={classFilter}
                  onChange={(e) => {
                    setClassFilter(e.target.value);
                    setSectionFilter('');
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                >
                  <option value="">All Classes</option>
                  {classByGradeAsc.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={sectionFilter}
                  onChange={(e) => setSectionFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                >
                  <option value="">All Sections</option>
                  {availableFilterSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      Section {s.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={admissionYearFilter}
                  onChange={(e) => setAdmissionYearFilter(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="Adm. Year"
                  className="w-24 rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-900"
                />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                >
                  <option value="">All Outcomes</option>
                  <option value="Enrolled">Pending</option>
                  <option value="Promoted">Promoted</option>
                  <option value="Retained">Retained</option>
                  <option value="Graduated">Graduated</option>
                  <option value="Transferred">Transferred</option>
                  <option value="Discontinued">Discontinued</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-600">
                  Selected: <strong className="text-slate-900">{selectedIds.size}</strong> / {selectableEnrollments.length}
                </span>
                <select
                  value={bulkOutcome}
                  onChange={(e) => setBulkOutcome(e.target.value as PromotionOutcome)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                >
                  <option value="Promoted">Promoted</option>
                  <option value="Retained">Retained</option>
                  <option value="Graduated">Graduated</option>
                  <option value="Transferred">Transferred</option>
                  <option value="Discontinued">Discontinued</option>
                </select>
                <button
                  type="button"
                  onClick={applyBulkOutcome}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Apply to Selected
                </button>
                <button
                  type="button"
                  onClick={() => void handleOpenPreview()}
                  disabled={selectedIds.size === 0 || !toSessionId}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  Preview Promotion ({selectedIds.size})
                </button>
              </div>
            </div>

            {/* Grouped Class/Section Student Tables */}
            {loadingMeta || loadingRows ? (
              <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
                Loading academic year enrollments...
              </div>
            ) : groupedEnrollments.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
                <p className="text-sm font-semibold text-slate-800">No enrollments found for this academic year</p>
                <p className="mt-1 text-xs text-slate-500">
                  Ensure an active academic year exists and students are enrolled, or adjust your search filters.
                </p>
              </div>
            ) : (
              groupedEnrollments.map(([groupKey, group]) => {
                const eligibleInGroup = group.rows.filter((r) => !r.isLocked);
                const allGroupSelected =
                  eligibleInGroup.length > 0 && eligibleInGroup.every((r) => selectedIds.has(r.id));
                return (
                  <div key={groupKey} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={allGroupSelected}
                          disabled={eligibleInGroup.length === 0}
                          onChange={() => toggleGroupSelection(group.rows)}
                          className="h-4 w-4 rounded border-slate-300"
                        />
                        <h3 className="text-xs font-semibold text-slate-900">
                          {group.label}
                        </h3>
                        <span className="text-[11px] text-slate-500">
                          Grade {group.numericGrade}
                          {group.numericGrade >= finalGrade ? ' (Final Grade)' : ''} · {group.rows.length} student(s)
                        </span>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[960px] text-left text-xs">
                        <thead className="border-b border-slate-100 bg-white text-[11px] font-medium text-slate-500">
                          <tr>
                            <th className="w-10 px-4 py-2.5"></th>
                            <th className="px-3 py-2.5">Student (Permanent ID)</th>
                            <th className="px-3 py-2.5">Roll</th>
                            <th className="px-3 py-2.5">Latest Exam</th>
                            <th className="px-3 py-2.5">Outcome</th>
                            <th className="px-3 py-2.5">Target Class</th>
                            <th className="px-3 py-2.5">Target Section</th>
                            <th className="px-3 py-2.5">New Roll</th>
                            <th className="px-3 py-2.5">Status / Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {group.rows.map((row) => {
                            const draft = drafts[row.id] ?? computeDefaultDraft(row);
                            const needsTarget = draft.outcome === 'Promoted' || draft.outcome === 'Retained';
                            const targetSections = draft.targetClassRoomId
                              ? sectionsByClass.get(draft.targetClassRoomId) ?? []
                              : [];
                            const targetClassOptions =
                              draft.outcome === 'Retained'
                                ? classByGradeAsc.filter((c) => c.numericGrade === row.numericGrade)
                                : classByGradeAsc.filter((c) => c.numericGrade > row.numericGrade);

                            return (
                              <tr key={row.id} className={selectedIds.has(row.id) ? 'bg-blue-50/40' : 'hover:bg-slate-50/60'}>
                                <td className="px-4 py-2.5">
                                  {row.isLocked ? (
                                    <Lock className="h-3.5 w-3.5 text-slate-400" />
                                  ) : (
                                    <input
                                      type="checkbox"
                                      checked={selectedIds.has(row.id)}
                                      onChange={() => toggleSelect(row.id)}
                                      className="h-4 w-4 rounded border-slate-300"
                                    />
                                  )}
                                </td>
                                <td className="px-3 py-2.5">
                                  <div className="flex items-center gap-2.5">
                                    <Avatar name={row.studentName} src={row.photoUrl} size="sm" />
                                    <div className="min-w-0">
                                      <p className="truncate font-medium text-slate-900">{row.studentName}</p>
                                      <p className="font-mono text-[11px] text-slate-500">{row.admissionNo}</p>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 font-mono text-slate-700">{row.rollNo || '—'}</td>
                                <td className="px-3 py-2.5">
                                  {row.latestExamStatus === 'None' ? (
                                    <span className="text-[11px] text-slate-400">No published exam</span>
                                  ) : (
                                    <div className="flex flex-col gap-0.5">
                                      <span
                                        className={`text-[11px] font-semibold ${
                                          row.latestExamStatus === 'Pass' ? 'text-emerald-700' : 'text-rose-700'
                                        }`}
                                      >
                                        {row.latestExamStatus}
                                        {row.latestExamGrade ? ` (${row.latestExamGrade})` : ''}
                                      </span>
                                      {row.latestExamPercentage !== null && (
                                        <span className="text-[10px] text-slate-500">{row.latestExamPercentage}%</span>
                                      )}
                                    </div>
                                  )}
                                </td>
                                <td className="px-3 py-2.5">
                                  {row.isLocked ? (
                                    <span className={statusChipClass(row.promotionStatus)}>{row.promotionStatus}</span>
                                  ) : (
                                    <select
                                      value={draft.outcome}
                                      onChange={(e) => updateDraft(row, { outcome: e.target.value as PromotionOutcome })}
                                      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                                    >
                                      <option value="Promoted">Promoted</option>
                                      <option value="Retained">Retained</option>
                                      <option value="Graduated">Graduated</option>
                                      <option value="Transferred">Transferred</option>
                                      <option value="Discontinued">Discontinued</option>
                                    </select>
                                  )}
                                </td>
                                <td className="px-3 py-2.5">
                                  {row.isLocked || !needsTarget ? (
                                    <span className="text-[11px] text-slate-400">—</span>
                                  ) : (
                                    <select
                                      value={draft.targetClassRoomId}
                                      onChange={(e) => updateDraft(row, { targetClassRoomId: e.target.value })}
                                      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                                    >
                                      <option value="">Select class</option>
                                      {targetClassOptions.map((c) => (
                                        <option key={c.id} value={c.id}>
                                          {c.name}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </td>
                                <td className="px-3 py-2.5">
                                  {row.isLocked || !needsTarget ? (
                                    <span className="text-[11px] text-slate-400">—</span>
                                  ) : (
                                    <select
                                      value={draft.targetSectionId}
                                      onChange={(e) => updateDraft(row, { targetSectionId: e.target.value })}
                                      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                                    >
                                      <option value="">Section</option>
                                      {targetSections.map((s) => (
                                        <option key={s.id} value={s.id}>
                                          {s.name}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </td>
                                <td className="px-3 py-2.5">
                                  {row.isLocked || !needsTarget ? (
                                    <span className="text-[11px] text-slate-400">—</span>
                                  ) : (
                                    <input
                                      type="text"
                                      value={draft.targetRollNo}
                                      onChange={(e) => updateDraft(row, { targetRollNo: e.target.value })}
                                      className="w-16 rounded-md border border-slate-300 px-2 py-1 font-mono text-xs text-slate-900"
                                    />
                                  )}
                                </td>
                                <td className="px-3 py-2.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {!row.isLocked && draft.outcome === 'Promoted' && row.latestExamStatus === 'Fail' && (
                                      <label className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700">
                                        <input
                                          type="checkbox"
                                          checked={draft.overrideFailedGuard}
                                          onChange={(e) => updateDraft(row, { overrideFailedGuard: e.target.checked })}
                                        />
                                        Override fail
                                      </label>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => void openTimeline(row.studentId)}
                                      className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                                    >
                                      Timeline
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openCorrection(row)}
                                      className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                                    >
                                      <Edit3 className="h-3 w-3" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })
            )}

            {/* Class-wise Promotion Statistics */}
            {summary && summary.byClass.length > 0 && (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Class-wise Promotion Statistics ({summary.academicYear})
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left text-xs">
                    <thead className="border-b border-slate-100 text-[11px] font-medium text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Class</th>
                        <th className="px-3 py-2.5 text-right">Total</th>
                        <th className="px-3 py-2.5 text-right">Promoted</th>
                        <th className="px-3 py-2.5 text-right">Retained</th>
                        <th className="px-3 py-2.5 text-right">Graduated</th>
                        <th className="px-3 py-2.5 text-right">Transferred</th>
                        <th className="px-3 py-2.5 text-right">Discontinued</th>
                        <th className="px-4 py-2.5 text-right">Pending</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {summary.byClass.map((c) => (
                        <tr key={c.classRoomId} className="hover:bg-slate-50">
                          <td className="px-4 py-2 font-medium text-slate-900">
                            {c.className} {c.numericGrade >= finalGrade ? '(Final)' : ''}
                          </td>
                          <td className="px-3 py-2 text-right font-mono">{c.total}</td>
                          <td className="px-3 py-2 text-right font-mono text-emerald-700">{c.promoted}</td>
                          <td className="px-3 py-2 text-right font-mono text-amber-700">{c.retained}</td>
                          <td className="px-3 py-2 text-right font-mono text-sky-700">{c.graduated}</td>
                          <td className="px-3 py-2 text-right font-mono text-violet-700">{c.transferred}</td>
                          <td className="px-3 py-2 text-right font-mono text-rose-700">{c.discontinued}</td>
                          <td className="px-4 py-2 text-right font-mono font-semibold text-slate-700">{c.pending}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: ACADEMIC YEAR DIRECTORY */}
        {activeTab === 'directory' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <select
                value={dirSessionId}
                onChange={(e) => setDirSessionId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.isCurrent ? '(Active)' : '(Historical)'} — {s.enrollmentCount} students
                  </option>
                ))}
              </select>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search Student ID, name, roll..."
                  className="w-60 rounded-lg border border-slate-300 py-2 pl-8 pr-3 text-xs text-slate-900"
                />
              </div>
              <select
                value={classFilter}
                onChange={(e) => {
                  setClassFilter(e.target.value);
                  setSectionFilter('');
                }}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
              >
                <option value="">All Classes</option>
                {classByGradeAsc.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={admissionYearFilter}
                onChange={(e) => setAdmissionYearFilter(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Admission Year"
                className="w-28 rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-900"
              />
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-3 py-3">Adm. Year</th>
                      <th className="px-3 py-3">Class & Section</th>
                      <th className="px-3 py-3">Roll</th>
                      <th className="px-3 py-3">Previous Class</th>
                      <th className="px-3 py-3">Enrollment Status</th>
                      <th className="px-3 py-3">Promotion Decision</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loadingRows ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                          Loading enrollments...
                        </td>
                      </tr>
                    ) : enrollments.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                          No enrollment records match the selected academic year and filters.
                        </td>
                      </tr>
                    ) : (
                      enrollments.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <Avatar name={row.studentName} src={row.photoUrl} size="sm" />
                              <div>
                                <p className="font-medium text-slate-900">{row.studentName}</p>
                                <p className="font-mono text-[11px] text-slate-500">{row.admissionNo}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-slate-600">{row.admissionYear ?? '—'}</td>
                          <td className="px-3 py-2.5 font-medium text-slate-800">
                            {row.className} — {row.sectionName}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-slate-700">{row.rollNo || '—'}</td>
                          <td className="px-3 py-2.5 text-slate-500">
                            {row.previousClassName
                              ? `${row.previousClassName}${row.previousSectionName ? ` (${row.previousSectionName})` : ''}`
                              : 'Initial Admission'}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className={statusChipClass(row.enrollmentStatus)}>{row.enrollmentStatus}</span>
                          </td>
                          <td className="px-3 py-2.5">
                            <span className={statusChipClass(row.promotionStatus)}>{row.promotionStatus}</span>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void openTimeline(row.studentId)}
                                className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                              >
                                Full Timeline
                              </button>
                              <button
                                type="button"
                                onClick={() => openCorrection(row)}
                                className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                              >
                                Correct
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: IMMUTABLE PROMOTION HISTORY & AUDIT LOG */}
        {activeTab === 'history' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search student, ID, actor, reason..."
                  className="w-64 rounded-lg border border-slate-300 py-2 pl-8 pr-3 text-xs text-slate-900"
                />
              </div>
              <select
                value={historyActionFilter}
                onChange={(e) => setHistoryActionFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
              >
                <option value="">All Actions</option>
                <option value="Promote">Promote</option>
                <option value="Retain">Retain</option>
                <option value="Graduate">Graduate</option>
                <option value="Transfer">Transfer</option>
                <option value="Discontinue">Discontinue</option>
                <option value="Correction">Audited Correction</option>
              </select>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-3 py-3">Student</th>
                      <th className="px-3 py-3">Action</th>
                      <th className="px-3 py-3">Academic Year Change</th>
                      <th className="px-3 py-3">Class / Roll Transition</th>
                      <th className="px-3 py-3">Remarks / Reason</th>
                      <th className="px-4 py-3">By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {historyLoading ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                          Loading immutable audit log...
                        </td>
                      </tr>
                    ) : historyRows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                          No promotion operations have been recorded yet.
                        </td>
                      </tr>
                    ) : (
                      historyRows.map((op) => {
                        const before = op.beforeSnapshot ?? {};
                        const after = op.afterSnapshot ?? {};
                        return (
                          <tr key={op.id} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">
                              {new Date(op.createdAt).toLocaleString()}
                            </td>
                            <td className="px-3 py-2.5">
                              <p className="font-medium text-slate-900">{op.studentName}</p>
                              <p className="font-mono text-[11px] text-slate-500">{op.admissionNo}</p>
                            </td>
                            <td className="px-3 py-2.5">
                              <span className={statusChipClass(op.actionType)}>{op.actionType}</span>
                            </td>
                            <td className="px-3 py-2.5 text-slate-700">
                              {op.fromAcademicYear || '—'}
                              {op.toAcademicYear && op.toAcademicYear !== op.fromAcademicYear
                                ? ` → ${op.toAcademicYear}`
                                : ''}
                            </td>
                            <td className="px-3 py-2.5 text-slate-700">
                              {String(before.className ?? '—')} ({String(before.sectionName ?? '')} / #{String(before.rollNo ?? '')})
                              {' → '}
                              <strong>
                                {String(after.className ?? '—')} ({String(after.sectionName ?? '')} / #{String(after.rollNo ?? '')})
                              </strong>
                            </td>
                            <td className="max-w-[220px] truncate px-3 py-2.5 text-slate-500" title={op.reason ?? ''}>
                              {op.reason || '—'}
                            </td>
                            <td className="px-4 py-2.5 text-slate-700">{op.actorName}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Preview & Confirm Promotion Modal */}
      <FormModal
        isOpen={previewOpen}
        onClose={() => !committing && setPreviewOpen(false)}
        title="Promotion Preview & Validation"
        subtitle="Review every student's academic year progression, exam checks, and duplicate safeguards before confirming."
        maxWidthClass="max-w-4xl"
        footer={
          <>
            <button
              type="button"
              disabled={committing}
              onClick={() => setPreviewOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={committing || previewLoading || !previewData || previewData.hasBlockingErrors}
              onClick={() => void handleConfirmPromotion()}
              className="rounded-lg bg-[#0a3b54] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0f4b6b] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {committing ? 'Committing Transaction...' : 'Confirm & Commit Promotion'}
            </button>
          </>
        }
      >
        {previewLoading || !previewData ? (
          <p className="py-8 text-center text-xs text-slate-500">Validating rules against target academic year...</p>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-6">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center">
                <p className="text-[11px] text-slate-500">Total</p>
                <p className="font-mono text-lg font-semibold text-slate-900">{previewData.summary.total}</p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-center">
                <p className="text-[11px] text-emerald-700">Promoted</p>
                <p className="font-mono text-lg font-semibold text-emerald-800">{previewData.summary.promoted}</p>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-center">
                <p className="text-[11px] text-amber-700">Retained</p>
                <p className="font-mono text-lg font-semibold text-amber-800">{previewData.summary.retained}</p>
              </div>
              <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-center">
                <p className="text-[11px] text-sky-700">Graduated</p>
                <p className="font-mono text-lg font-semibold text-sky-800">{previewData.summary.graduated}</p>
              </div>
              <div className="rounded-lg border border-violet-200 bg-violet-50 p-3 text-center">
                <p className="text-[11px] text-violet-700">Left / Disc.</p>
                <p className="font-mono text-lg font-semibold text-violet-800">
                  {previewData.summary.transferred + previewData.summary.discontinued}
                </p>
              </div>
              <div className={`rounded-lg border p-3 text-center ${previewData.hasBlockingErrors ? 'border-rose-300 bg-rose-50' : 'border-emerald-200 bg-emerald-50'}`}>
                <p className={`text-[11px] ${previewData.hasBlockingErrors ? 'text-rose-700' : 'text-emerald-700'}`}>Blocked</p>
                <p className={`font-mono text-lg font-semibold ${previewData.hasBlockingErrors ? 'text-rose-800' : 'text-emerald-800'}`}>
                  {previewData.summary.blocked}
                </p>
              </div>
            </div>

            {previewData.hasBlockingErrors && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Resolve the blocking validation errors below before confirming this promotion batch.
                </span>
              </div>
            )}

            <div className="max-h-[45vh] space-y-2 overflow-y-auto pr-1">
              {previewData.items.map((item) => (
                <div
                  key={item.enrollmentId}
                  className={`rounded-lg border p-3 text-xs ${
                    item.valid ? 'border-slate-200 bg-white' : 'border-rose-300 bg-rose-50/40'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {item.valid ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <XCircle className="h-4 w-4 text-rose-600" />
                      )}
                      <span className="font-semibold text-slate-900">{item.studentName}</span>
                      <span className="font-mono text-[11px] text-slate-500">{item.admissionNo}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-600">
                        {item.currentClassName} ({item.currentSectionName})
                        {item.createsNewEnrollment && item.targetClassName
                          ? ` → ${item.targetClassName} (${item.targetSectionName}, Roll #${item.targetRollNo || '—'})`
                          : ' → No new enrollment'}
                      </span>
                      <span className={statusChipClass(item.outcome)}>{item.outcome}</span>
                    </div>
                  </div>
                  {item.errors.length > 0 && (
                    <ul className="mt-2 space-y-1 pl-6 text-[11px] text-rose-700">
                      {item.errors.map((err, idx) => (
                        <li key={idx}>• {err}</li>
                      ))}
                    </ul>
                  )}
                  {item.warnings.length > 0 && (
                    <ul className="mt-1.5 space-y-1 pl-6 text-[11px] text-amber-700">
                      {item.warnings.map((w, idx) => (
                        <li key={idx} className="flex items-start gap-1">
                          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                          <span>{w}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </FormModal>

      {/* New Academic Year Modal */}
      <FormModal
        isOpen={sessionModalOpen}
        onClose={() => !savingSession && setSessionModalOpen(false)}
        title="Create Academic Year"
        subtitle="Add a new academic session for yearly student promotion (e.g. 2083/2084 or 2026-2027)."
        footer={
          <>
            <button
              type="button"
              onClick={() => setSessionModalOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingSession}
              onClick={() => void handleCreateSession()}
              className="rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2563eb] disabled:opacity-60"
            >
              {savingSession ? 'Creating...' : 'Create Academic Year'}
            </button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-700">Academic Year Name</label>
            <input
              type="text"
              value={newSessName}
              onChange={(e) => setNewSessName(e.target.value)}
              placeholder="e.g. 2083/2084 or 2026-2027"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Start Date</label>
              <input
                type="date"
                value={newSessStart}
                onChange={(e) => setNewSessStart(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">End Date</label>
              <input
                type="date"
                value={newSessEnd}
                onChange={(e) => setNewSessEnd(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-slate-700">
            <input
              type="checkbox"
              checked={newSessCurrent}
              onChange={(e) => setNewSessCurrent(e.target.checked)}
            />
            Set as active academic year immediately
          </label>
        </div>
      </FormModal>

      {/* Student Enrollment Timeline Modal */}
      <FormModal
        isOpen={timelineOpen}
        onClose={() => setTimelineOpen(false)}
        title="Permanent Student Enrollment Timeline"
        subtitle={
          timelineData
            ? `${timelineData.student.fullName} · Permanent ID: ${timelineData.student.admissionNo}`
            : 'Loading student history...'
        }
        maxWidthClass="max-w-2xl"
      >
        {timelineLoading || !timelineData ? (
          <p className="py-8 text-center text-xs text-slate-500">Loading academic progression...</p>
        ) : timelineData.enrollments.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">No academic enrollment records found yet.</p>
        ) : (
          <ol className="space-y-3">
            {timelineData.enrollments.map((enr) => (
              <li key={enr.id} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-slate-900">{enr.academicYear}</span>
                    <span className="mx-2 text-slate-400">·</span>
                    <span className="font-medium text-slate-700">
                      {enr.className} (Section {enr.sectionName}, Roll #{enr.rollNo || '—'})
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className={statusChipClass(enr.enrollmentStatus)}>{enr.enrollmentStatus}</span>
                    <span className={statusChipClass(enr.promotionStatus)}>{enr.promotionStatus}</span>
                  </div>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Enrolled: {enr.enrollmentDate}
                  {enr.previousClassName
                    ? ` · Previous: ${enr.previousClassName}${enr.previousSectionName ? ` (${enr.previousSectionName})` : ''}`
                    : ' · Initial Admission'}
                  {enr.decisionRemarks ? ` · Note: ${enr.decisionRemarks}` : ''}
                </p>
              </li>
            ))}
          </ol>
        )}
      </FormModal>

      {/* Audited Correction Modal */}
      <FormModal
        isOpen={Boolean(correctionTarget)}
        onClose={() => !savingCorrection && setCorrectionTarget(null)}
        title="Audited Enrollment Correction"
        subtitle={
          correctionTarget
            ? `${correctionTarget.studentName} (${correctionTarget.admissionNo}) · ${correctionTarget.academicYear}`
            : undefined
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setCorrectionTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingCorrection}
              onClick={() => void handleSaveCorrection()}
              className="rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0f4b6b] disabled:opacity-60"
            >
              {savingCorrection ? 'Saving...' : 'Record Correction'}
            </button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Class</label>
              <select
                value={corrClassId}
                onChange={(e) => {
                  const nextCls = e.target.value;
                  setCorrClassId(nextCls);
                  const secs = sectionsByClass.get(nextCls) ?? [];
                  setCorrSectionId(secs[0]?.id ?? '');
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-slate-900"
              >
                {classByGradeAsc.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Section</label>
              <select
                value={corrSectionId}
                onChange={(e) => setCorrSectionId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-slate-900"
              >
                {(sectionsByClass.get(corrClassId) ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Roll No</label>
              <input
                type="text"
                value={corrRollNo}
                onChange={(e) => setCorrRollNo(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-slate-900"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">
              Mandatory Audit Reason
            </label>
            <textarea
              rows={3}
              value={corrReason}
              onChange={(e) => setCorrReason(e.target.value)}
              placeholder="Explain why this enrollment adjustment is authorized (min 5 characters)..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
            />
          </div>
        </div>
      </FormModal>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
