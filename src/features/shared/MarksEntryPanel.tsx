import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Lock, Save, Send } from 'lucide-react';
import { Avatar } from '../../components/common/Avatar';
import { EmptyState } from '../../components/common/StateViews';
import { academicsService } from '../../services/academicsService';
import { examsService } from '../../services/examsService';
import type {
  ClassRoomDto,
  ExaminationDto,
  MarksSheetDto,
  SectionDto,
} from '../../types/domain';

interface MarksCellState {
  marksObtained: string;
  isAbsent: boolean;
  remarks: string;
}

interface MarksEntryPanelProps {
  role: 'admin' | 'teacher';
  onToast: (toast: {
    variant: 'success' | 'error';
    title: string;
    description?: string;
  }) => void;
  onPublished?: () => void;
}

function computeClientGrade(percentage: number): string {
  if (percentage >= 90) return 'A+';
  if (percentage >= 80) return 'A';
  if (percentage >= 70) return 'B+';
  if (percentage >= 60) return 'B';
  if (percentage >= 50) return 'C+';
  if (percentage >= 40) return 'C';
  return 'F';
}

export function MarksEntryPanel({ role, onToast, onPublished }: MarksEntryPanelProps) {
  const [exams, setExams] = useState<ExaminationDto[]>([]);
  const [classes, setClasses] = useState<ClassRoomDto[]>([]);
  const [sections, setSections] = useState<SectionDto[]>([]);
  const [examId, setExamId] = useState('');
  const [classId, setClassId] = useState('');
  const [sectionId, setSectionId] = useState('');

  const [sheet, setSheet] = useState<MarksSheetDto | null>(null);
  const [grid, setGrid] = useState<Record<string, Record<string, MarksCellState>>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingPublish, setTogglingPublish] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        if (exList[0]) setExamId(exList[0].id);
        if (clsList[0]) setClassId(clsList[0].id);
      })
      .catch((err) => {
        setError((err as { message?: string })?.message || 'Failed to load exams and classes.');
      });
  }, []);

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

  const handleSave = async (publish: boolean) => {
    if (!sheet || !examId || !classId) return;
    if (!sheet.canEdit) {
      onToast({
        variant: 'error',
        title: 'Read-Only Access',
        description: 'Only the assigned Class Teacher or School Admin can enter marks for this class.',
      });
      return;
    }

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
          return;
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

    if (entries.length === 0) {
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
        publish,
        entries,
      });
      onToast({
        variant: 'success',
        title: publish ? 'Marks Saved & Published' : 'Draft Marks Saved',
        description: publish
          ? `${res.savedCount} mark entries published. Students and parents can now view their own results.`
          : `${res.savedCount} mark entries saved as draft.`,
      });
      await loadSheet();
      if (publish && onPublished) onPublished();
    } catch (err) {
      onToast({
        variant: 'error',
        title: 'Save Failed',
        description: (err as { message?: string })?.message,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (nextPublished: boolean) => {
    if (!sheet || !examId || !classId) return;
    setTogglingPublish(true);
    try {
      await examsService.publishResults(examId, {
        classId,
        published: nextPublished,
      });
      onToast({
        variant: 'success',
        title: nextPublished ? 'Class Results Published' : 'Class Results Unpublished',
        description: nextPublished
          ? `${sheet.className} results are now visible to students and their parents.`
          : `${sheet.className} results are hidden from students and parents again.`,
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
      setTogglingPublish(false);
    }
  };

  const canEdit = Boolean(sheet?.canEdit);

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
          description="Choose an examination and class above to manually enter student marks and publish results."
        />
      )}

      {!loading && sheet && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <div className="space-y-0.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-900">
                  {sheet.examinationName} · {sheet.className}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                    sheet.isClassPublished
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  <CheckCircle2 className="h-3 w-3" />
                  {sheet.isClassPublished ? 'Published' : 'Draft / Unpublished'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Class Teacher:{' '}
                <span className="font-medium text-slate-700">
                  {sheet.classTeacherName || 'Not assigned yet (Admin can assign in Classes)'}
                </span>{' '}
                · {sheet.publishedMarkCount}/{sheet.totalMarkCount} mark entries published
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canEdit && (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave(false)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {saving ? 'Saving...' : 'Save Draft'}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {saving ? 'Publishing...' : 'Save & Publish Results'}
                  </button>
                  {sheet.totalMarkCount > 0 && sheet.isClassPublished && (
                    <button
                      type="button"
                      disabled={togglingPublish}
                      onClick={() => void handleTogglePublish(false)}
                      className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                    >
                      Unpublish
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {!canEdit && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
              <Lock className="h-4 w-4 shrink-0" />
              <span>
                Read-only view: Only the assigned Class Teacher
                {sheet.classTeacherName ? ` (${sheet.classTeacherName})` : ''} or School Admin can edit and publish marks for {sheet.className}.
              </span>
            </div>
          )}

          {sheet.subjects.length === 0 ? (
            <EmptyState
              title="No subjects assigned to this class"
              description={
                role === 'admin'
                  ? 'Go to Academic Structure → Classes & Sections, edit this class, and assign subjects first.'
                  : 'Ask the School Admin to assign subjects to this class before entering marks.'
              }
            />
          ) : sheet.students.length === 0 ? (
            <EmptyState
              title="No active students found"
              description="Admit students into this class before entering examination marks."
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="min-w-[820px] w-full border-collapse text-left text-xs">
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
                    <th className="min-w-[80px] px-2.5 py-3 text-center">Result</th>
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
                    const grade = enteredCount > 0 ? computeClientGrade(pct) : '—';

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
                        <td className="px-2.5 py-2 text-center">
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
