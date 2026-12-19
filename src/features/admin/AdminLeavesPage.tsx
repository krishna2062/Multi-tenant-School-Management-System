import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { LeaveMessageCard } from '../../components/common/LeaveMessageCard';
import { StudentProfileModal } from '../../components/common/StudentProfileModal';
import { EmptyState, ErrorState } from '../../components/common/StateViews';
import { ToastContainer } from '../../components/common/ToastContainer';
import { useToastState } from '../../hooks/useToast';
import { hrService } from '../../services/hrService';
import type { LeaveRequestDto } from '../../types/domain';
import { CalendarOff } from 'lucide-react';

export function AdminLeavesPage() {
  const { toasts, pushToast, dismissToast } = useToastState();
  const [rows, setRows] = useState<LeaveRequestDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [scopeFilter, setScopeFilter] = useState<'all' | 'Student' | 'Staff'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Pending' | 'Approved' | 'Rejected'>('all');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  const loadLeaves = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const params: { scope?: string; status?: string } = {};
      if (scopeFilter !== 'all') params.scope = scopeFilter;
      if (statusFilter !== 'all') params.status = statusFilter;
      setRows(await hrService.listLeaveRequests(params));
    } catch (err) {
      setApiError((err as { message?: string })?.message || 'Failed to load leave requests.');
    } finally {
      setLoading(false);
    }
  }, [scopeFilter, statusFilter]);

  useEffect(() => {
    void loadLeaves();
  }, [loadLeaves]);

  const handleReview = async (
    leave: LeaveRequestDto,
    decision: 'Approved' | 'Rejected',
    remarks: string,
  ) => {
    try {
      await hrService.reviewLeaveRequest(leave.id, decision, remarks || undefined);
      pushToast({
        variant: 'success',
        title: `Leave ${decision}`,
        description: `${leave.requesterName}'s leave request has been ${decision.toLowerCase()} with your reply.`,
      });
      void loadLeaves();
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Action Failed',
        description: (err as { message?: string })?.message || 'Could not update leave request.',
      });
    }
  };

  const pendingCount = rows.filter((r) => r.status === 'Pending').length;

  return (
    <DashboardLayout
      expectedRole="admin"
      title="Leave Requests & Approvals"
      subtitle="Read student and staff leave messages and send approval or rejection replies"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'Student', 'Staff'] as const).map((sc) => (
            <button
              key={sc}
              type="button"
              onClick={() => setScopeFilter(sc)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                scopeFilter === sc
                  ? 'bg-[#0a3b54] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {sc === 'all' ? 'All Leaves' : `${sc} Leaves`}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">
            Pending: <span className="font-semibold text-amber-700">{pendingCount}</span>
          </span>
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | 'Pending' | 'Approved' | 'Rejected')
            }
            aria-label="Filter leave requests by status"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-[#3b82f6] focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="Pending">Pending Only</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white py-12 text-center text-sm text-slate-500">
          Loading leave messages...
        </div>
      ) : apiError ? (
        <ErrorState message={apiError} onRetry={() => void loadLeaves()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<CalendarOff className="h-5 w-5" />}
          title="No leave messages found"
          description="Student and staff leave applications submitted in your school will appear here."
        />
      ) : (
        <div className="space-y-3">
          {rows.map((leave) => (
            <LeaveMessageCard
              key={leave.id}
              leave={leave}
              canReview
              onReview={handleReview}
              onStudentClick={(id) => setSelectedStudentId(id)}
            />
          ))}
        </div>
      )}

      <StudentProfileModal
        studentId={selectedStudentId}
        open={Boolean(selectedStudentId)}
        onClose={() => setSelectedStudentId(null)}
        onLeaveUpdated={() => void loadLeaves()}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  );
}
