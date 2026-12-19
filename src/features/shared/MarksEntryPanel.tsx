import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Lock,
  RotateCcw,
  Save,
  Send,
} from 'lucide-react';
import { Avatar } from '../../components/common/Avatar';
import { EmptyState } from '../../components/common/StateViews';
import { academicsService } from '../../services/academicsService';
import { examsService } from '../../services/examsService';
import type {
  ClassRoomDto,
  ExaminationDto,
  ExamResultDto,
  ExamReviewStatus,
  MarksSheetDto,
  SectionDto,
} from '../../types/domain';

interface MarksCellState {
  marksObtained: string;
  isAbsent: boolean;
  remarks: string;
}

interface MarksEntryPanelProps {
  role: 'admin' | 'exam_section' | 'teacher';
  initialExamId?: string;
  initialClassId?: string;
  onPreviewResult?: (result: ExamResultDto) => void;
  onToast: (toast: {
    variant: 'success' | 'error';
    title: string;
    description?: string;
  }) => void;
  onPublished?: () => void;
}

function computeClientGradeAndGpa(percentage: number): { grade: string; gpa: number } {
  if (percentage >= 90) return { grade: 'A+', gpa: 4.0 };
  if (percentage >= 80) return { grade: 'A', gpa: 3.6 };
  if (percentage >= 70) return { grade: 'B+', gpa: 3.2 };
  if (percentage >= 60) return { grade: 'B', gpa: 2.8 };
  if (percentage >= 50) return { grade: 'C+', gpa: 2.4 };
  if (percentage >= 40) return { grade: 'C', gpa: 2.0 };
  return { grade: 'F', gpa: 0.0 };
}

function getReviewBadgeStyle(status: ExamReviewStatus): string {
  switch (status) {
    case 'Published':
      return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
    case 'Verified':
      return 'bg-blue-50 text-blue-700 border border-blue-200';
    case 'Submitted':
      return 'bg-indigo-50 text-indigo-700 border border-indigo-200';
    case 'Returned':
      return 'bg-rose-50 text-rose-700 border border-rose-200';
    default:
      return 'bg-amber-50 text-amber-700 border border-amber-200';
  }
}

function getReviewLabel(status: ExamReviewStatus): string {
  switch (status) {
    case 'Published':
      return 'Final Published';
    case 'Verified':
      return 'Rechecked (Verified)';
    case 'Submitted':
      return 'Submitted to Exam Section';
    case 'Returned':
      return 'Returned for Correction';
    default:
      return 'Draft';
  }
}

export function MarksEntryPanel({
  role,
  initialExamId,
  initialClassId,
  onPreviewResult,
  onToast,
  onPublished,
}: MarksEntryPanelProps) {
  const [exams, setExams] = useState<ExaminationDto[]>([]);
  const [classes, setClasses] = useState<ClassRoomDto[]>([]);
  const [sections, setSections] = useState<SectionDto[]>([]);
  const [examId, setExamId] = useState(initialExamId ?? '');
  const [classId, setClassId] = useState(initialClassId ?? '');
  const [sectionId, setSectionId] = useState('');

  const [sheet, setSheet] = useState<MarksSheetDto | null>(null);
  const [grid, setGrid] = useState<Record<string, Record<string, MarksCellState>>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [showReturnBox, setShowReturnBox] = useState(false);
  const [returnRemarks, setReturnRemarks] = useState('');
  const [error, setError] = useState<string | null>(null);

  const isController = role === 'admin' || role === 'exam_section';

  useEffect(() => {
    if (initialExamId) setExamId(initialExamId);
  }, [initialExamId]);

  useEffect(() => {
    if (initialClassId) {
      setClassId(initialClassId);
      setSectionId('');
    }
  }, [initialClassId]);

  useEffect(() => {
    void Promise.all([
      examsService.listExaminations(),
      academicsService.listClasses(),
      academicsService.listSections(),
    ])
      .then(([exList, clsList, secList]) => {
        setExams(exList);
        setClasses(clsList);
        setSections(secList);
        setExamId((prev) => prev || initialExamId || exList[0]?.id || '');
        setClassId((prev) => prev || initialClassId || clsList[0]?.id || '');
      })
      .catch((err) => {
        setError((err as { message?: string })?.message || 'Failed to load exams and classes.');
      });
  }, [initialClassId, initialExamId]);

  const classSections = useMemo(
    () => (classId ? sections.filter((s) => s.classId === classId) : []),
    [classId, sections],
  );

  const loadSheet = useCallback(async () => {
    if (!examId || !classId) {
      setSheet(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await examsService.getMarksSheet(examId, classId, sectionId || undefined);
      setSheet(data);
      const nextGrid: Record<string, Record<string, MarksCellState>> = {};
      for (const stu of data.students) {
        nextGrid[stu.id] = {};
        for (const sub of data.subjects) {
          const existing = data.marks[stu.id]?.[sub.id];
          nextGrid[stu.id][sub.id] = {
            marksObtained: existing ? String(existing.marksObtained) : '',
            isAbsent: existing?.isAbsent ?? false,
            remarks: existing?.remarks ?? '',
          };
        }
      }
      setGrid(nextGrid);
    } catch (err) {
      setSheet(null);
      setError((err as { message?: string })?.message || 'Failed to load marks sheet.');
    } finally {
      setLoading(false);
    }
  }, [classId, examId, sectionId]);

  useEffect(() => {
    void loadSheet();
  }, [loadSheet]);

  const updateCell = (
    studentId: string,
    subjectId: string,
    patch: Partial<MarksCellState>,
  ) => {
    setGrid((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] ?? {}),
        [subjectId]: {
          marksObtained: prev[studentId]?.[subjectId]?.marksObtained ?? '',
          isAbsent: prev[studentId]?.[subjectId]?.isAbsent ?? false,
          remarks: prev[studentId]?.[subjectId]?.remarks ?? '',
          ...patch,
        },
      },
    }));
  };

  const collectValidatedEntries = () => {
    if (!sheet) return null;
    const entries: Array<{
      studentId: string;
      subjectId: string;
      marksObtained: number;
      isAbsent: boolean;
      remarks?: string;
    }> = [];

    for (const stu of sheet.students) {
      for (const sub of sheet.subjects) {
        const cell = grid[stu.id]?.[sub.id];
        if (!cell) continue;
        if (!cell.isAbsent && cell.marksObtained.trim() === '') continue;
        const numeric = cell.isAbsent ? 0 : Number(cell.marksObtained);
        if (!cell.isAbsent && (Number.isNaN(numeric) || numeric < 0 || numeric > sub.fullMarks)) {
          onToast({
            variant: 'error',
            title: 'Invalid Marks',
            description: `${stu.fullName} · ${sub.name}: enter marks between 0 and ${sub.fullMarks}.`,
          });
          return null;
        }
        entries.push({
          studentId: stu.id,
          subjectId: sub.id,
          marksObtained: numeric,
          isAbsent: cell.isAbsent,
          remarks: cell.remarks.trim() || undefined,
        });
      }
    }
    return entries;
  };

  const handleSave = async (action: 'draft' | 'submit' | 'verify' | 'publish') => {
    if (!sheet || !examId || !classId) return;
    if (!sheet.canEdit) {
      onToast({
        variant: 'error',
        title: 'Read-Only Access',
        description: 'Only the assigned Class Teacher, Exam Section, or School Admin can edit marks for this class.',
      });
      return;
    }

    const entries = collectValidatedEntries();
    if (!entries) return;

    if (entries.length === 0 && sheet.totalMarkCount === 0) {
      onToast({
        variant: 'error',
        title: 'No Marks Entered',
        description: 'Type marks for at least one student and subject before saving.',
      });
      return;
    }

    setSaving(true);
    try {
      const res = await examsService.saveMarksSheet(examId, {
        classId,
        action,
        entries,
      });
      const titles: Record<typeof action, string> = {
        draft: 'Draft Marks Saved',
        submit: 'Submitted to Exam Section',
        verify: 'Marks Rechecked & Verified',
        publish: 'Results Finally Published',
      };
      const descriptions: Record<typeof action, string> = {
        draft: `${res.savedCount} mark entries saved as draft.`,
        submit: `${res.savedCount} entries sent to Exam Section for recheck & final publishing.`,
        verify: `${res.savedCount} entries verified and ready for final publish.`,
        publish: `${res.savedCount} entries published. Students and parents can now view their own official results.`,
      };
      onToast({
        variant: 'success',
        title: titles[action],
        description: descriptions[action],
      });
      await loadSheet();
      if (onPublished) onPublished();
    } catch (err) {
      onToast({
        variant: 'error',
        title: 'Action Failed',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReviewAction = async (
    action: 'verify' | 'return' | 'publish' | 'unpublish',
    remarks?: string,
  ) => {
    if (!sheet || !examId || !classId) return;
    setReviewing(true);
    try {
      await examsService.reviewClassMarks(examId, {
        classId,
        action,
        remarks,
      });
      const messageMap: Record<typeof action, { title: string; desc: string }> = {
        verify: {
          title: 'Marks Rechecked (Verified)',
          desc: `${sheet.className} marks are verified and ready for final publishing.`,
        },
        return: {
          title: 'Returned to Teacher',
          desc: `${sheet.className} marks were sent back to the teacher for correction.`,
        },
        publish: {
          title: 'Final Result Published',
          desc: `${sheet.className} official results are now visible to students and parents.`,
        },
        unpublish: {
          title: 'Result Unpublished',
          desc: `${sheet.className} results are hidden from students and parents again.`,
        },
      };
      onToast({
        variant: 'success',
        title: messageMap[action].title,
        description: messageMap[action].desc,
      });
      setShowReturnBox(false);
      setReturnRemarks('');
      await loadSheet();
      if (onPublished) onPublished();
    } catch (err) {
      onToast({
        variant: 'error',
        title: 'Review Action Failed',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setReviewing(false);
    }
  };

  const buildStudentPreviewResult = (stu: MarksSheetDto['students'][number]): ExamResultDto | null => {
    if (!sheet) return null;
    const subjects = sheet.subjects
      .map((sub) => {
        const cell = grid[stu.id]?.[sub.id];
        if (!cell) return null;
        if (!cell.isAbsent && cell.marksObtained.trim() === '') return null;
        const obtained = cell.isAbsent ? 0 : Number(cell.marksObtained);
        const subPct = sub.fullMarks > 0 ? (obtained * 100) / sub.fullMarks : 0;
        const subGrade = cell.isAbsent
          ? 'AB'
          : obtained < sub.passMarks
            ? 'F'
            : computeClientGradeAndGpa(subPct).grade;
        return {
          subjectId: sub.id,
          subjectCode: sub.code,
          subjectName: sub.name,
          marksObtained: obtained,
          maxMarks: sub.fullMarks,
          passMarks: sub.passMarks,
          isAbsent: cell.isAbsent,
          grade: subGrade,
          status: (cell.isAbsent ? 'Absent' : obtained >= sub.passMarks ? 'Pass' : 'Fail') as
            | 'Pass'
            | 'Fail'
            | 'Absent',
          remarks: cell.remarks.trim() || undefined,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const totalMarks = subjects.reduce((acc, s) => acc + s.marksObtained, 0);
    const maxTotalMarks = subjects.reduce((acc, s) => acc + s.maxMarks, 0);
    const percentage = maxTotalMarks > 0 ? Math.round((totalMarks * 10000) / maxTotalMarks) / 100 : 0;
    const passed = subjects.length > 0 && subjects.every((s) => s.status === 'Pass');
    const { grade, gpa } = computeClientGradeAndGpa(percentage);

    return {
      id: `${sheet.examinationId}:${stu.id}`,
      examinationId: sheet.examinationId,
      examinationName: sheet.examinationName,
      examType: sheet.examType,
      studentId: stu.id,
      studentName: stu.fullName,
      studentPhotoUrl: stu.photoUrl ?? null,
      admissionNo: stu.admissionNo,
      rollNo: stu.rollNo,
      classId: sheet.classId,
      className: sheet.className,
      sectionName: stu.sectionName,
      totalMarks,
      maxTotalMarks,
      percentage,
      grade: passed ? grade : 'F',
      gpa: passed ? gpa : 0,
      passStatus: passed ? 'Pass' : 'Fail',
      isPublished: sheet.isClassPublished,
      reviewStatus: sheet.reviewStatus,
      subjects,
    };
  };

  const canEdit = Boolean(sheet?.canEdit);
  const canPublish = Boolean(sheet?.canPublish && isController);
  const reviewStatus: ExamReviewStatus = sheet?.reviewStatus ?? 'Draft';

  return (
    <div className="space-y-4">
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <label className="block text-xs font-medium text-slate-700">
          Examination
          <select
            value={examId}
            onChange={(e) => setExamId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
          >
            {exams.length === 0 && <option value="">No examinations scheduled</option>}
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name} ({ex.examType})
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-medium text-slate-700">
          Class
          <select
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              setSectionId('');
            }}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
          >
            {classes.length === 0 && <option value="">No classes found</option>}
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name}
                {cls.classTeacherName ? ` · CT: ${cls.classTeacherName}` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-medium text-slate-700">
          Section Filter
          <select
            value={sectionId}
            onChange={(e) => setSectionId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
          >
            <option value="">All Sections</option>
            {classSections.map((sec) => (
              <option key={sec.id} value={sec.id}>
                Section {sec.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      {loading && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading class marks sheet...
        </div>
      )}

      {!loading && !sheet && (
        <EmptyState
          title="Select an examination and class"
          description="Choose an examination and class above to enter, recheck, or publish marks."
        />
      )}

      {!loading && sheet && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <div className="space-y-1 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-900">
                  {sheet.examinationName} · {sheet.className}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${getReviewBadgeStyle(
                    reviewStatus,
                  )}`}
                >
                  <CheckCircle2 className="h-3 w-3" />
                  {getReviewLabel(reviewStatus)}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Class Teacher:{' '}
                <span className="font-medium text-slate-700">
                  {sheet.classTeacherName || 'Not assigned yet'}
                </span>{' '}
                · Draft: {sheet.draftCount} · Submitted: {sheet.submittedCount} · Verified:{' '}
                {sheet.verifiedCount} · Published: {sheet.publishedMarkCount}/{sheet.totalMarkCount}
              </p>
              {sheet.submittedByName && (
                <p className="text-[11px] text-indigo-700">
                  Submitted by <span className="font-semibold">{sheet.submittedByName}</span>
                  {sheet.submittedAt ? ` on ${new Date(sheet.submittedAt).toLocaleString()}` : ''}
                </p>
              )}
              {sheet.reviewedByName && (
                <p className="text-[11px] text-slate-600">
                  Last reviewed by <span className="font-semibold">{sheet.reviewedByName}</span>
                  {sheet.reviewedAt ? ` on ${new Date(sheet.reviewedAt).toLocaleString()}` : ''}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canEdit && role === 'teacher' && (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave('draft')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {saving ? 'Saving...' : 'Save Draft'}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave('submit')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0a3b54] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0c4a6b] disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {saving ? 'Submitting...' : 'Submit to Exam Section'}
                  </button>
                </>
              )}

              {canEdit && canPublish && (
                <>
                  <button
                    type="button"
                    disabled={saving || reviewing}
                    onClick={() => void handleSave('verify')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    Save &amp; Mark Rechecked
                  </button>
                  {sheet.totalMarkCount > 0 && !sheet.isClassPublished && (
                    <button
                      type="button"
                      disabled={saving || reviewing}
                      onClick={() => setShowReturnBox((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Return to Teacher
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saving || reviewing}
                    onClick={() => void handleSave('publish')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {saving ? 'Publishing...' : 'Final Publish Results'}
                  </button>
                  {sheet.totalMarkCount > 0 && sheet.isClassPublished && (
                    <button
                      type="button"
                      disabled={reviewing}
                      onClick={() => void handleReviewAction('unpublish')}
                      className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                    >
                      Unpublish
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {role === 'teacher' && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-900">
              Teachers enter marks and submit them to the <span className="font-semibold">Exam Section</span>. After rechecking, the Exam Section publishes the official results to Students and Parents.
            </div>
          )}

          {reviewStatus === 'Returned' && sheet.reviewRemarks && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-semibold">Returned by Exam Section — Please Recheck &amp; Resubmit</div>
                <p className="mt-0.5">{sheet.reviewRemarks}</p>
              </div>
            </div>
          )}

          {showReturnBox && canPublish && (
            <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50/60 p-4">
              <label className="block text-xs font-semibold text-rose-900">
                Remarks for Teacher (why marks are being returned)
                <textarea
                  rows={2}
                  value={returnRemarks}
                  onChange={(e) => setReturnRemarks(e.target.value)}
                  placeholder="e.g. Please recheck Math marks for Roll 4 and Roll 9."
                  className="mt-1 w-full rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                />
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={reviewing}
                  onClick={() => void handleReviewAction('return', returnRemarks.trim() || 'Please verify and resubmit marks.')}
                  className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  Confirm Return to Teacher
                </button>
                <button
                  type="button"
                  onClick={() => setShowReturnBox(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {!canEdit && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
              <Lock className="h-4 w-4 shrink-0" />
              <span>
                Read-only view: Only the assigned Class Teacher
                {sheet.classTeacherName ? ` (${sheet.classTeacherName})` : ''}, Exam Section, or School Admin can edit marks for {sheet.className}.
              </span>
            </div>
          )}

          {sheet.subjects.length === 0 ? (
            <EmptyState
              title="No subjects assigned to this class"
              description="Ask the School Admin to assign subjects to this class before entering marks."
            />
          ) : sheet.students.length === 0 ? (
            <EmptyState
              title="No active students found"
              description="Admit students into this class before entering examination marks."
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="min-w-[880px] w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-slate-900 text-[11px] font-semibold uppercase tracking-wide text-white">
                    <th className="sticky left-0 z-10 min-w-[210px] border-r border-slate-700 bg-slate-900 px-3 py-3">
                      Student
                    </th>
                    {sheet.subjects.map((sub) => (
                      <th
                        key={sub.id}
                        className="min-w-[130px] border-r border-slate-700 px-2.5 py-2.5 text-center"
                      >
                        <div>{sub.name}</div>
                        <div className="mt-0.5 text-[10px] font-normal text-slate-300">
                          {sub.code} · FM {sub.fullMarks} / PM {sub.passMarks}
                        </div>
                      </th>
                    ))}
                    <th className="min-w-[100px] border-r border-slate-700 px-2.5 py-3 text-center">
                      Total
                    </th>
                    <th className="min-w-[90px] border-r border-slate-700 px-2.5 py-3 text-center">
                      % / Grade
                    </th>
                    <th className="min-w-[80px] border-r border-slate-700 px-2.5 py-3 text-center">
                      Result
                    </th>
                    {onPreviewResult && (
                      <th className="min-w-[95px] px-2.5 py-3 text-center">Transcript</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sheet.students.map((stu) => {
                    let totalObtained = 0;
                    let totalMax = 0;
                    let anyFail = false;
                    let enteredCount = 0;

                    for (const sub of sheet.subjects) {
                      const cell = grid[stu.id]?.[sub.id];
                      if (!cell) continue;
                      if (cell.isAbsent) {
                        totalMax += sub.fullMarks;
                        anyFail = true;
                        enteredCount += 1;
                      } else if (cell.marksObtained.trim() !== '') {
                        const num = Number(cell.marksObtained);
                        if (!Number.isNaN(num)) {
                          totalObtained += num;
                          totalMax += sub.fullMarks;
                          if (num < sub.passMarks) anyFail = true;
                          enteredCount += 1;
                        }
                      }
                    }

                    const pct = totalMax > 0 ? (totalObtained * 100) / totalMax : 0;
                    const grade = enteredCount > 0 ? computeClientGradeAndGpa(pct).grade : '—';

                    return (
                      <tr key={stu.id} className="hover:bg-slate-50/70">
                        <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <Avatar src={stu.photoUrl} name={stu.fullName} size="sm" />
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-slate-900">
                                {stu.fullName}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Roll {stu.rollNo} · Sec {stu.sectionName} · {stu.admissionNo}
                              </div>
                            </div>
                          </div>
                        </td>
                        {sheet.subjects.map((sub) => {
                          const cell = grid[stu.id]?.[sub.id] ?? {
                            marksObtained: '',
                            isAbsent: false,
                            remarks: '',
                          };
                          const numeric = Number(cell.marksObtained);
                          const isOutOfRange =
                            !cell.isAbsent &&
                            cell.marksObtained.trim() !== '' &&
                            (Number.isNaN(numeric) || numeric < 0 || numeric > sub.fullMarks);
                          const isFailCell =
                            !cell.isAbsent &&
                            cell.marksObtained.trim() !== '' &&
                            !isOutOfRange &&
                            numeric < sub.passMarks;

                          return (
                            <td
                              key={sub.id}
                              className="border-r border-slate-200 px-2 py-2 text-center align-middle"
                            >
                              <div className="flex flex-col items-center gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  max={sub.fullMarks}
                                  step="0.5"
                                  disabled={!canEdit || cell.isAbsent}
                                  value={cell.isAbsent ? '' : cell.marksObtained}
                                  onChange={(e) =>
                                    updateCell(stu.id, sub.id, {
                                      marksObtained: e.target.value,
                                    })
                                  }
                                  placeholder={cell.isAbsent ? 'AB' : `/${sub.fullMarks}`}
                                  className={`w-20 rounded-md border px-2 py-1 text-center text-xs font-medium focus:outline-none disabled:bg-slate-100 disabled:text-slate-400 ${
                                    isOutOfRange
                                      ? 'border-rose-500 bg-rose-50 text-rose-700'
                                      : isFailCell
                                        ? 'border-amber-400 bg-amber-50 text-amber-800'
                                        : 'border-slate-300 bg-white text-slate-900 focus:border-[#3b82f6]'
                                  }`}
                                />
                                <label className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                                  <input
                                    type="checkbox"
                                    disabled={!canEdit}
                                    checked={cell.isAbsent}
                                    onChange={(e) =>
                                      updateCell(stu.id, sub.id, {
                                        isAbsent: e.target.checked,
                                        ...(e.target.checked ? { marksObtained: '0' } : {}),
                                      })
                                    }
                                    className="h-3 w-3 rounded border-slate-300 accent-rose-600"
                                  />
                                  Absent
                                </label>
                              </div>
                            </td>
                          );
                        })}
                        <td className="border-r border-slate-200 px-2.5 py-2 text-center font-mono font-semibold text-slate-900">
                          {enteredCount > 0 ? `${totalObtained}/${totalMax}` : '—'}
                        </td>
                        <td className="border-r border-slate-200 px-2.5 py-2 text-center font-semibold text-slate-800">
                          {enteredCount > 0 ? `${pct.toFixed(1)}% · ${grade}` : '—'}
                        </td>
                        <td className="border-r border-slate-200 px-2.5 py-2 text-center">
                          {enteredCount === 0 ? (
                            <span className="text-slate-400">—</span>
                          ) : anyFail ? (
                            <span className="rounded bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                              Fail
                            </span>
                          ) : (
                            <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                              Pass
                            </span>
                          )}
                        </td>
                        {onPreviewResult && (
                          <td className="px-2.5 py-2 text-center">
                            <button
                              type="button"
                              disabled={enteredCount === 0}
                              onClick={() => {
                                const res = buildStudentPreviewResult(stu);
                                if (res) onPreviewResult(res);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                            >
                              <FileText className="h-3 w-3" />
                              Preview
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
