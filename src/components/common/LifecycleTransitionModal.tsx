import { useEffect, useState } from 'react';
import { FormModal } from './FormModal';
import { alumniService } from '../../services/alumniService';
import type { StudentLifecycleStatus } from '../../types/domain';

const LIFECYCLE_OPTIONS: StudentLifecycleStatus[] = [
  'Active',
  'Graduated',
  'Passed Out',
  'Transferred',
  'Dropped Out',
  'Discontinued',
  'Completed Academic Level',
  'Archived',
];

interface LifecycleTransitionModalProps {
  open: boolean;
  onClose: () => void;
  student: {
    id: string;
    fullName: string;
    admissionNo: string;
    registrationNo?: string | null;
    status: StudentLifecycleStatus;
    className: string;
    sectionName: string;
    lastAcademicYear?: string | null;
  } | null;
  initialStatus?: StudentLifecycleStatus;
  onSuccess: (result: { status: StudentLifecycleStatus; portalAccessDisabled: boolean }) => void;
  onError: (message: string) => void;
}

export function LifecycleTransitionModal({
  open,
  onClose,
  student,
  initialStatus,
  onSuccess,
  onError,
}: LifecycleTransitionModalProps) {
  const today = new Date().toISOString().slice(0, 10);
  const currentYear = String(new Date().getFullYear());

  const [status, setStatus] = useState<StudentLifecycleStatus>('Graduated');
  const [effectiveDate, setEffectiveDate] = useState(today);
  const [registrationNo, setRegistrationNo] = useState('');
  const [lastClassName, setLastClassName] = useState('');
  const [lastSectionName, setLastSectionName] = useState('');
  const [lastAcademicYear, setLastAcademicYear] = useState('');
  const [passedOutYear, setPassedOutYear] = useState(currentYear);
  const [graduationYear, setGraduationYear] = useState(currentYear);
  const [finalResultSummary, setFinalResultSummary] = useState('');
  const [reason, setReason] = useState('');
  const [transferToSchool, setTransferToSchool] = useState('');
  const [transferAddress, setTransferAddress] = useState('');
  const [transferCertificateNo, setTransferCertificateNo] = useState('');
  const [remarks, setRemarks] = useState('');
  const [disablePortalAccess, setDisablePortalAccess] = useState(true);
  const [recordAcademicSnapshot, setRecordAcademicSnapshot] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open && student) {
      setStatus(initialStatus ?? (student.status === 'Active' ? 'Graduated' : student.status));
      setEffectiveDate(today);
      setRegistrationNo(student.registrationNo ?? '');
      setLastClassName(student.className);
      setLastSectionName(student.sectionName);
      setLastAcademicYear(student.lastAcademicYear ?? '');
      setPassedOutYear(currentYear);
      setGraduationYear(currentYear);
      setFinalResultSummary('');
      setReason('');
      setTransferToSchool('');
      setTransferAddress('');
      setTransferCertificateNo('');
      setRemarks('');
      setDisablePortalAccess(true);
      setRecordAcademicSnapshot(true);
    }
  }, [open, student, initialStatus, today, currentYear]);

  if (!student) return null;

  const isLeaving = status !== 'Active';
  const isTransfer = status === 'Transferred';
  const isCompletion = ['Graduated', 'Passed Out', 'Completed Academic Level'].includes(status);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await alumniService.transitionLifecycle(student.id, {
        status,
        effectiveDate,
        registrationNo: registrationNo.trim() || undefined,
        lastClassName: lastClassName.trim() || undefined,
        lastSectionName: lastSectionName.trim() || undefined,
        lastAcademicYear: lastAcademicYear.trim() || undefined,
        passedOutYear: isCompletion && passedOutYear ? Number(passedOutYear) : null,
        graduationYear: status === 'Graduated' && graduationYear ? Number(graduationYear) : null,
        finalResultSummary: finalResultSummary.trim() || undefined,
        reason: reason.trim() || undefined,
        transferToSchool: isTransfer ? transferToSchool.trim() || undefined : undefined,
        transferAddress: isTransfer ? transferAddress.trim() || undefined : undefined,
        transferCertificateNo: isTransfer ? transferCertificateNo.trim() || undefined : undefined,
        remarks: remarks.trim() || undefined,
        disablePortalAccess: isLeaving ? disablePortalAccess : false,
        recordAcademicSnapshot: isLeaving ? recordAcademicSnapshot : false,
      });
      onClose();
      onSuccess({ status: res.status, portalAccessDisabled: res.portalAccessDisabled });
    } catch (err) {
      onError((err as { message?: string })?.message || 'Could not update student lifecycle status.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FormModal
      isOpen={open}
      onClose={onClose}
      title="Update Student Lifecycle Status"
      subtitle={`${student.fullName} (${student.admissionNo}) · Current status: ${student.status}`}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">New Lifecycle Status *</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as StudentLifecycleStatus)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#3b82f6] focus:outline-none"
            >
              {LIFECYCLE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Effective Date *</label>
            <input
              type="date"
              required
              value={effectiveDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#3b82f6] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Registration Number</label>
            <input
              type="text"
              value={registrationNo}
              onChange={(e) => setRegistrationNo(e.target.value)}
              placeholder="Optional official reg. no"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#3b82f6] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Last Academic Year</label>
            <input
              type="text"
              value={lastAcademicYear}
              onChange={(e) => setLastAcademicYear(e.target.value)}
              placeholder="e.g. 2081/2082 or 2025"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#3b82f6] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Last Studied Class</label>
            <input
              type="text"
              value={lastClassName}
              onChange={(e) => setLastClassName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#3b82f6] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Last Section</label>
            <input
              type="text"
              value={lastSectionName}
              onChange={(e) => setLastSectionName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#3b82f6] focus:outline-none"
            />
          </div>
          {isCompletion && (
            <>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Passed Out Year</label>
                <input
                  type="number"
                  value={passedOutYear}
                  onChange={(e) => setPassedOutYear(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#3b82f6] focus:outline-none"
                />
              </div>
              {status === 'Graduated' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Graduation Year</label>
                  <input
                    type="number"
                    value={graduationYear}
                    onChange={(e) => setGraduationYear(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#3b82f6] focus:outline-none"
                  />
                </div>
              )}
            </>
          )}
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">Final Examination Result Summary</label>
            <input
              type="text"
              value={finalResultSummary}
              onChange={(e) => setFinalResultSummary(e.target.value)}
              placeholder="e.g. Passed Grade 10 · GPA 3.65 (A)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#3b82f6] focus:outline-none"
            />
          </div>
        </div>

        {isTransfer && (
          <div className="grid gap-3 rounded-lg border border-blue-200 bg-blue-50/50 p-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <p className="text-xs font-semibold text-[#0a3b54]">Transfer Destination Details</p>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-700">Transferred To School</label>
              <input
                type="text"
                value={transferToSchool}
                onChange={(e) => setTransferToSchool(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-[#3b82f6] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-700">TC Number (Optional)</label>
              <input
                type="text"
                value={transferCertificateNo}
                onChange={(e) => setTransferCertificateNo(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-[#3b82f6] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-slate-700">School Address</label>
              <input
                type="text"
                value={transferAddress}
                onChange={(e) => setTransferAddress(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-[#3b82f6] focus:outline-none"
              />
            </div>
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            {isLeaving ? 'Leaving / Transition Reason' : 'Reactivation Reason'}
          </label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Completed Grade 10 final examinations"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#3b82f6] focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Remarks</label>
          <textarea
            rows={2}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[#3b82f6] focus:outline-none"
          />
        </div>

        {isLeaving && (
          <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-xs text-slate-800">
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={disablePortalAccess}
                onChange={(e) => setDisablePortalAccess(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#0a3b54]"
              />
              <span>
                <strong>Deactivate student portal login</strong> (recommended). Student account and all
                historical academic records are preserved permanently and access can be restored later.
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={recordAcademicSnapshot}
                onChange={(e) => setRecordAcademicSnapshot(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#0a3b54]"
              />
              <span>
                <strong>Snapshot current academic history</strong> (saves class, subjects, attendance &amp;
                published exam summary permanently).
              </span>
            </label>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0f4b6b] disabled:opacity-60"
          >
            {submitting ? 'Saving...' : 'Save Lifecycle Update'}
          </button>
        </div>
      </form>
    </FormModal>
  );
}
