import { useState } from 'react';
import { CalendarDays, CheckCircle2, Clock, MessageSquare, Send, XCircle } from 'lucide-react';
import { Avatar } from './Avatar';
import { formatDateShort } from '../../lib/formatters';
import type { LeaveRequestDto } from '../../types/domain';

interface LeaveMessageCardProps {
  leave: LeaveRequestDto;
  canReview?: boolean;
  onReview?: (
    leave: LeaveRequestDto,
    decision: 'Approved' | 'Rejected',
    remarks: string,
  ) => Promise<void> | void;
  onStudentClick?: (studentId: string) => void;
}

const ROLE_LABELS: Record<string, string> = {
  superadmin: 'Super Admin',
  admin: 'School Admin',
  teacher: 'Teacher',
  student: 'Student',
  parent: 'Parent',
  hr: 'HR Manager',
  accountant: 'Accountant',
  exam_section: 'Exam Section',
};

function computeDays(fromDate: string, toDate: string): number {
  const from = new Date(`${fromDate}T00:00:00`);
  const to = new Date(`${toDate}T00:00:00`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 1;
  const diff = Math.round((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000)) + 1;
  return Math.max(1, diff);
}

function formatTimestamp(iso?: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function LeaveMessageCard({
  leave,
  canReview = false,
  onReview,
  onStudentClick,
}: LeaveMessageCardProps) {
  const [replyMode, setReplyMode] = useState<'Approved' | 'Rejected' | null>(null);
  const [replyText, setReplyText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const days = computeDays(leave.fromDate, leave.toDate);
  const senderRoleLabel = leave.requesterRole ? ROLE_LABELS[leave.requesterRole] ?? leave.requesterRole : leave.scope;
  const reviewerRoleLabel = leave.reviewedByRole ? ROLE_LABELS[leave.reviewedByRole] ?? leave.reviewedByRole : '';

  const statusTone =
    leave.status === 'Approved'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : leave.status === 'Rejected'
        ? 'border-red-200 bg-red-50 text-red-700'
        : leave.status === 'Cancelled'
          ? 'border-slate-200 bg-slate-100 text-slate-600'
          : 'border-amber-200 bg-amber-50 text-amber-700';

  const StatusIcon =
    leave.status === 'Approved'
      ? CheckCircle2
      : leave.status === 'Rejected'
        ? XCircle
        : Clock;

  const submitDecision = async () => {
    if (!replyMode || !onReview) return;
    setSubmitting(true);
    try {
      await onReview(leave, replyMode, replyText.trim());
      setReplyMode(null);
      setReplyText('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-colors hover:border-slate-300">
      {/* Header: Sender & Status */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <Avatar src={leave.requesterPhotoUrl} name={leave.requesterName} size="md" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-slate-900">{leave.requesterName}</span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                {senderRoleLabel}
              </span>
              <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                {leave.leaveType}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                {formatDateShort(leave.fromDate)} – {formatDateShort(leave.toDate)} ({days} {days === 1 ? 'day' : 'days'})
              </span>
              {leave.createdAt && (
                <span className="text-[11px] text-slate-400">Sent {formatTimestamp(leave.createdAt)}</span>
              )}
            </div>
            {leave.studentName && (
              <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-600">
                <span className="text-slate-400">For student:</span>
                {onStudentClick && leave.studentId ? (
                  <button
                    type="button"
                    onClick={() => onStudentClick(leave.studentId!)}
                    className="inline-flex items-center gap-1.5 font-medium text-[#0a3b54] hover:underline"
                  >
                    <Avatar src={leave.studentPhotoUrl} name={leave.studentName} size="xs" />
                    {leave.studentName}
                    {leave.studentClass ? <span className="text-slate-400">({leave.studentClass})</span> : null}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                    <Avatar src={leave.studentPhotoUrl} name={leave.studentName} size="xs" />
                    {leave.studentName}
                    {leave.studentClass ? <span className="text-slate-400">({leave.studentClass})</span> : null}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${statusTone}`}
        >
          <StatusIcon className="h-3.5 w-3.5" />
          {leave.status}
        </span>
      </div>

      {/* Message Body Bubble */}
      <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
        <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          <MessageSquare className="h-3 w-3" />
          Leave Message
        </div>
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{leave.reason}</p>
      </div>

      {/* Approval / Rejection Reply Thread */}
      {(leave.status === 'Approved' || leave.status === 'Rejected') && (
        <div
          className={`mt-3 ml-4 flex items-start gap-3 rounded-lg border px-4 py-3 ${
            leave.status === 'Approved'
              ? 'border-emerald-200 bg-emerald-50/70'
              : 'border-red-200 bg-red-50/70'
          }`}
        >
          <Avatar
            src={leave.reviewedByPhotoUrl}
            name={leave.reviewedByName || 'Reviewer'}
            size="sm"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`text-xs font-semibold ${
                  leave.status === 'Approved' ? 'text-emerald-800' : 'text-red-800'
                }`}
              >
                {leave.status === 'Approved' ? 'Approved' : 'Rejected'} by{' '}
                {leave.reviewedByName || 'School Staff'}
              </span>
              {reviewerRoleLabel && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                    leave.status === 'Approved'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-red-100 text-red-800'
                  }`}
                >
                  {reviewerRoleLabel}
                </span>
              )}
              {leave.reviewedAt && (
                <span className="text-[11px] text-slate-500">{formatTimestamp(leave.reviewedAt)}</span>
              )}
            </div>
            <p className="mt-1 whitespace-pre-wrap text-xs text-slate-700">
              {leave.reviewRemarks?.trim()
                ? leave.reviewRemarks
                : leave.status === 'Approved'
                  ? 'Your leave request has been approved.'
                  : 'Your leave request was declined.'}
            </p>
          </div>
        </div>
      )}

      {/* Pending Review Actions */}
      {leave.status === 'Pending' && canReview && onReview && (
        <div className="mt-3 border-t border-slate-100 pt-3">
          {replyMode ? (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-slate-700">
                {replyMode === 'Approved' ? 'Approve Leave' : 'Reject Leave'} — add a reply message (optional):
              </p>
              <textarea
                rows={2}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={
                  replyMode === 'Approved'
                    ? 'e.g. Approved. Take care and catch up on missed notes.'
                    : 'e.g. Please contact the class teacher regarding exam dates.'
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#3b82f6] focus:outline-none focus:ring-1 focus:ring-[#3b82f6]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void submitDecision()}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60 ${
                    replyMode === 'Approved'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-red-600 hover:bg-red-700'
                  }`}
                >
                  <Send className="h-3.5 w-3.5" />
                  {submitting
                    ? 'Sending...'
                    : replyMode === 'Approved'
                      ? 'Confirm Approval'
                      : 'Confirm Rejection'}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setReplyMode(null);
                    setReplyText('');
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setReplyMode('Approved')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Approve &amp; Reply
              </button>
              <button
                type="button"
                onClick={() => setReplyMode('Rejected')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                <XCircle className="h-3.5 w-3.5" />
                Reject &amp; Reply
              </button>
            </div>
          )}
        </div>
      )}

      {leave.status === 'Pending' && !canReview && (
        <p className="mt-2.5 text-[11px] font-medium text-amber-700">
          Waiting for approval from Class Teacher or School Administration.
        </p>
      )}
    </article>
  );
}
