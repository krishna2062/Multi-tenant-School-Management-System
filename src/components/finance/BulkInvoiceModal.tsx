import { useEffect, useState, type FormEvent } from 'react';
import { Layers } from 'lucide-react';
import { FormModal } from '../common/FormModal';
import { academicsService } from '../../services/academicsService';
import { financeService } from '../../services/financeService';
import { formatCurrency } from '../../lib/formatters';
import type { ClassRoomDto, FeeStructureDto } from '../../types/domain';

interface BulkInvoiceModalProps {
  open: boolean;
  onClose: () => void;
  currencyCode?: string;
  onSuccess: (result: { createdCount: number; skippedCount: number; totalNetAmount: number }) => void;
  onError: (message: string) => void;
}

export function BulkInvoiceModal({
  open,
  onClose,
  currencyCode = 'NPR',
  onSuccess,
  onError,
}: BulkInvoiceModalProps) {
  const [classes, setClasses] = useState<ClassRoomDto[]>([]);
  const [feeStructures, setFeeStructures] = useState<FeeStructureDto[]>([]);
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 15);
    return d.toISOString().slice(0, 10);
  });
  const [classRoomId, setClassRoomId] = useState('');
  const [mode, setMode] = useState<'structures' | 'custom'>('structures');
  const [selectedFeeIds, setSelectedFeeIds] = useState<string[]>([]);
  const [customGross, setCustomGross] = useState<string>('');
  const [discountAmount, setDiscountAmount] = useState<string>('0');
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    void Promise.all([
      academicsService.listClasses(),
      financeService.listFeeStructures(),
    ])
      .then(([cls, fees]) => {
        setClasses(cls);
        setFeeStructures(fees.filter((f) => f.isActive));
      })
      .catch(() => {
        // Keep empty defaults; submit handles errors
      });
  }, [open]);

  const toggleFeeId = (id: string) => {
    setSelectedFeeIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const selectedStructuresTotal = feeStructures
    .filter((f) => selectedFeeIds.includes(f.id))
    .reduce((sum, f) => sum + Number(f.amount || 0), 0);

  const previewGross = mode === 'structures' ? selectedStructuresTotal : Number(customGross || 0);
  const previewDiscount = Math.max(0, Number(discountAmount || 0));
  const previewNet = Math.max(0, previewGross - previewDiscount);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      onError('Please enter an invoice title (e.g., Baisakh Monthly Tuition Fee).');
      return;
    }
    if (!dueDate) {
      onError('Please select a due date.');
      return;
    }
    if (mode === 'structures' && selectedFeeIds.length === 0) {
      onError('Please select at least one fee structure or switch to Custom Amount.');
      return;
    }
    if (mode === 'custom' && (!Number.isFinite(Number(customGross)) || Number(customGross) <= 0)) {
      onError('Please enter a valid positive custom amount.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await financeService.generateBulkInvoices({
        title: title.trim(),
        dueDate,
        classRoomId: classRoomId || undefined,
        feeStructureIds: mode === 'structures' ? selectedFeeIds : undefined,
        grossAmount: mode === 'custom' ? Number(customGross) : undefined,
        discountAmount: previewDiscount,
        skipDuplicates,
      });
      onSuccess(res);
      setTitle('');
      setSelectedFeeIds([]);
      setCustomGross('');
      setDiscountAmount('0');
      onClose();
    } catch (err) {
      onError((err as { message?: string })?.message || 'Bulk invoice generation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FormModal
      isOpen={open}
      onClose={onClose}
      title="Bulk Generate Monthly Fee Bills"
      subtitle="Create invoices for an entire class or all active students in one transaction"
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label htmlFor="bulk-inv-title" className="mb-1 block text-xs font-medium text-slate-700">
            Bill Title <span className="text-red-500">*</span>
          </label>
          <input
            id="bulk-inv-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Monthly Tuition Fee - Kartik 2083"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#3b82f6] focus:outline-none focus:ring-2 focus:ring-[#3b82f6]/20"
            required
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="bulk-inv-class" className="mb-1 block text-xs font-medium text-slate-700">
              Target Students
            </label>
            <select
              id="bulk-inv-class"
              value={classRoomId}
              onChange={(e) => setClassRoomId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            >
              <option value="">All Active Students (School-wide)</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.studentCount} students)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="bulk-inv-due" className="mb-1 block text-xs font-medium text-slate-700">
              Due Date <span className="text-red-500">*</span>
            </label>
            <input
              id="bulk-inv-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
              required
            />
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-medium text-slate-700">Billing Calculation Mode</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMode('structures')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                mode === 'structures'
                  ? 'border-[#0a3b54] bg-[#0a3b54] text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              From Fee Structures
            </button>
            <button
              type="button"
              onClick={() => setMode('custom')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                mode === 'custom'
                  ? 'border-[#0a3b54] bg-[#0a3b54] text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Custom Amount
            </button>
          </div>
        </div>

        {mode === 'structures' ? (
          <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3">
            {feeStructures.length === 0 ? (
              <p className="text-xs text-slate-500">
                No active fee structures found. Switch to Custom Amount or add fee structures first.
              </p>
            ) : (
              feeStructures.map((fs) => (
                <label
                  key={fs.id}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-md bg-white px-2.5 py-2 text-xs border border-slate-200 hover:border-slate-300"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selectedFeeIds.includes(fs.id)}
                      onChange={() => toggleFeeId(fs.id)}
                      className="h-3.5 w-3.5 accent-[#0a3b54]"
                    />
                    <span>
                      <span className="font-medium text-slate-900">{fs.feeName}</span>
                      <span className="ml-1.5 text-[11px] text-slate-500">
                        ({fs.className} · {fs.frequency})
                      </span>
                    </span>
                  </span>
                  <span className="font-mono font-semibold text-slate-700 tabular-nums">
                    {formatCurrency(fs.amount, currencyCode)}
                  </span>
                </label>
              ))
            )}
          </div>
        ) : (
          <div>
            <label htmlFor="bulk-inv-gross" className="mb-1 block text-xs font-medium text-slate-700">
              Gross Amount Per Student ({currencyCode}) <span className="text-red-500">*</span>
            </label>
            <input
              id="bulk-inv-gross"
              type="number"
              min="0"
              step="0.01"
              value={customGross}
              onChange={(e) => setCustomGross(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
              required
            />
          </div>
        )}

        <div>
          <label htmlFor="bulk-inv-disc" className="mb-1 block text-xs font-medium text-slate-700">
            Flat Discount Per Student ({currencyCode})
          </label>
          <input
            id="bulk-inv-disc"
            type="number"
            min="0"
            step="0.01"
            value={discountAmount}
            onChange={(e) => setDiscountAmount(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
          />
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={skipDuplicates}
            onChange={(e) => setSkipDuplicates(e.target.checked)}
            className="h-4 w-4 accent-[#0a3b54]"
          />
          <span>Skip students who already have a bill with this exact title</span>
        </label>

        <div className="flex items-center justify-between rounded-lg border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-xs">
          <span className="text-slate-700">Estimated net per student</span>
          <span className="font-mono font-bold text-[#0a3b54] tabular-nums">
            {formatCurrency(previewNet, currencyCode)}
          </span>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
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
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0a3b54] px-4 py-2 text-xs font-semibold text-white hover:bg-[#082f44] disabled:opacity-60"
          >
            <Layers className="h-3.5 w-3.5" />
            {submitting ? 'Generating...' : 'Generate Bills'}
          </button>
        </div>
      </form>
    </FormModal>
  );
}
