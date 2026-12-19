import React from 'react';
import { Printer, X } from 'lucide-react';
import type { SchoolSettingsDto } from '../../types/auth';
import { formatCurrency, formatDateByMode } from '../../lib/formatters';

export interface PrintableBillData {
  documentType: 'INVOICE' | 'RECEIPT';
  documentNo: string;
  secondaryNo?: string;
  date: string;
  dueDate?: string;
  studentName: string;
  admissionNo?: string;
  className?: string;
  title: string;
  grossAmount: number;
  discountAmount?: number;
  netAmount?: number;
  paidAmount: number;
  balanceAmount?: number;
  status?: string;
  paymentMethod?: string;
  collectedByName?: string;
}

interface PrintableBillModalProps {
  open: boolean;
  onClose: () => void;
  bill: PrintableBillData | null;
  school: SchoolSettingsDto | null;
}

export const PrintableBillModal: React.FC<PrintableBillModalProps> = ({
  open,
  onClose,
  bill,
  school,
}) => {
  if (!open || !bill) return null;

  const format = school?.billFormat || 'standard';
  const currency = school?.currencyCode || 'NPR';
  const netAmount = bill.netAmount ?? Math.max(0, bill.grossAmount - (bill.discountAmount ?? 0));
  const balanceAmount = bill.balanceAmount ?? Math.max(0, netAmount - bill.paidAmount);

  const isModern = format === 'modern';
  const isCompact = format === 'compact';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 print:static print:bg-white print:p-0">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl print:max-h-none print:max-w-none print:rounded-none print:shadow-none">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3 print:hidden">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {bill.documentType === 'RECEIPT' ? 'Fee Payment Receipt' : 'Student Fee Bill / Invoice'}
            </h3>
            <p className="text-xs text-slate-500">
              Format: <span className="font-medium capitalize">{format}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
            >
              <Printer className="h-3.5 w-3.5" />
              Print {bill.documentType === 'RECEIPT' ? 'Receipt' : 'Bill'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-6 print:overflow-visible print:p-2">
          <div
            className={`print-area mx-auto border border-slate-300 bg-white text-slate-900 ${
              isCompact ? 'max-w-md p-4 text-xs' : 'p-7 text-sm'
            } ${isModern ? 'rounded-2xl border-slate-200' : 'rounded-none'}`}
          >
            {/* Header */}
            <div
              className={`flex items-start gap-4 border-b pb-4 ${
                isModern
                  ? '-mx-7 -mt-7 mb-5 rounded-t-2xl bg-slate-900 px-7 pt-6 text-white'
                  : 'border-slate-300'
              } ${isCompact ? 'flex-col items-center text-center gap-2' : ''}`}
            >
              {school?.logoUrl && (
                <img
                  src={school.logoUrl}
                  alt={school.schoolName}
                  className={`shrink-0 rounded-lg border bg-white object-contain p-1 ${
                    isCompact ? 'h-12 w-12' : 'h-16 w-16'
                  }`}
                />
              )}
              <div className="min-w-0 flex-1">
                <h1 className={`${isCompact ? 'text-base' : 'text-xl'} font-bold tracking-tight`}>
                  {school?.schoolName || 'School'}
                </h1>
                {school?.address && (
                  <p className={`mt-0.5 text-xs ${isModern ? 'text-slate-300' : 'text-slate-600'}`}>
                    {school.address}
                  </p>
                )}
                <div
                  className={`mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] ${
                    isCompact ? 'justify-center' : ''
                  } ${isModern ? 'text-slate-300' : 'text-slate-600'}`}
                >
                  {school?.phone && <span>Tel: {school.phone}</span>}
                  {school?.email && <span>Email: {school.email}</span>}
                  {school?.panNo && (
                    <span className="font-semibold">PAN No: {school.panNo}</span>
                  )}
                </div>
              </div>
              {!isCompact && (
                <div className="text-right">
                  <span
                    className={`inline-block rounded px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
                      isModern
                        ? 'bg-emerald-500 text-white'
                        : 'border border-slate-900 text-slate-900'
                    }`}
                  >
                    {bill.documentType === 'RECEIPT' ? 'PAYMENT RECEIPT' : 'FEE BILL'}
                  </span>
                  <div className={`mt-1.5 font-mono text-xs font-semibold ${isModern ? 'text-white' : 'text-slate-900'}`}>
                    #{bill.documentNo}
                  </div>
                </div>
              )}
            </div>

            {isCompact && (
              <div className="my-3 text-center">
                <div className="font-bold uppercase tracking-wider">
                  {bill.documentType === 'RECEIPT' ? 'Payment Receipt' : 'Fee Bill'} #{bill.documentNo}
                </div>
              </div>
            )}

            {/* Bill Info */}
            <div className={`grid gap-3 border-b border-slate-200 pb-4 ${isCompact ? 'grid-cols-1' : 'grid-cols-2'}`}>
              <div className="space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Student Details
                </div>
                <div className="font-semibold text-slate-900">{bill.studentName}</div>
                <div className="text-xs text-slate-600">
                  {bill.className && <span>Class: {bill.className}</span>}
                  {bill.className && bill.admissionNo && <span> · </span>}
                  {bill.admissionNo && <span>Adm No: {bill.admissionNo}</span>}
                </div>
              </div>
              <div className={`space-y-1 ${isCompact ? '' : 'text-right'}`}>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Billing Reference
                </div>
                <div className="text-xs text-slate-700">
                  <span className="text-slate-500">Date:</span>{' '}
                  <span className="font-medium">
                    {formatDateByMode(bill.date, school?.dateCalendarMode, true)}
                  </span>
                </div>
                {bill.dueDate && (
                  <div className="text-xs text-slate-700">
                    <span className="text-slate-500">Due Date:</span>{' '}
                    <span className="font-medium">
                      {formatDateByMode(bill.dueDate, school?.dateCalendarMode, true)}
                    </span>
                  </div>
                )}
                {bill.secondaryNo && (
                  <div className="text-xs text-slate-700">
                    <span className="text-slate-500">Invoice Ref:</span>{' '}
                    <span className="font-mono font-medium">{bill.secondaryNo}</span>
                  </div>
                )}
                {bill.paymentMethod && (
                  <div className="text-xs text-slate-700">
                    <span className="text-slate-500">Method:</span>{' '}
                    <span className="font-medium">{bill.paymentMethod}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Particulars Table */}
            <div className="py-4">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-y border-slate-300 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    <th className="px-2 py-2">Particulars</th>
                    <th className="px-2 py-2 text-right">Amount ({currency})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="px-2 py-3 font-medium text-slate-900">{bill.title}</td>
                    <td className="px-2 py-3 text-right font-mono">
                      {formatCurrency(bill.grossAmount, currency)}
                    </td>
                  </tr>
                  {(bill.discountAmount ?? 0) > 0 && (
                    <tr>
                      <td className="px-2 py-2 text-slate-600">Discount / Scholarship</td>
                      <td className="px-2 py-2 text-right font-mono text-emerald-700">
                        - {formatCurrency(bill.discountAmount ?? 0, currency)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              <div className="mt-4 ml-auto max-w-xs space-y-1.5 border-t border-slate-300 pt-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600">Net Total</span>
                  <span className="font-mono font-semibold">
                    {formatCurrency(netAmount, currency)}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-700">
                  <span>{bill.documentType === 'RECEIPT' ? 'Amount Paid' : 'Paid So Far'}</span>
                  <span className="font-mono font-semibold">
                    {formatCurrency(bill.paidAmount, currency)}
                  </span>
                </div>
                {bill.documentType === 'INVOICE' && (
                  <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-900">
                    <span>Balance Due</span>
                    <span className="font-mono">{formatCurrency(balanceAmount, currency)}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="mt-6 flex items-end justify-between border-t border-slate-200 pt-6 text-[11px] text-slate-500">
              <div>
                {bill.status && (
                  <span className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 font-semibold uppercase text-slate-700">
                    Status: {bill.status}
                  </span>
                )}
                {bill.collectedByName && (
                  <div className="mt-1">Received by: {bill.collectedByName}</div>
                )}
              </div>
              <div className="text-center">
                <div className="mb-1 h-8 w-36 border-b border-slate-400" />
                <div>Authorized Signature</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
