import { axiosClient } from '../lib/axiosClient';
import type { PaginatedResponse } from '../types/common';
import type {
  ExpenseRecordDto,
  FeeStructureDto,
  FinanceSummaryDto,
  PaymentRecordDto,
  StudentFeeInvoiceDto,
} from '../types/domain';

export const financeService = {
  async getSummary(): Promise<FinanceSummaryDto> {
    const res = await axiosClient.get<FinanceSummaryDto>('/finance/summary');
    return res.data;
  },

  async listFeeStructures(): Promise<FeeStructureDto[]> {
    const res = await axiosClient.get<FeeStructureDto[]>('/finance/fee-structures');
    return res.data;
  },

  async createFeeStructure(payload: Omit<FeeStructureDto, 'id' | 'isActive'>): Promise<FeeStructureDto> {
    const res = await axiosClient.post<FeeStructureDto>('/finance/fee-structures', payload);
    return res.data;
  },

  async updateFeeStructure(
    feeStructureId: string,
    payload: Omit<FeeStructureDto, 'id' | 'isActive'>,
  ): Promise<FeeStructureDto> {
    const res = await axiosClient.put<FeeStructureDto>(
      `/finance/fee-structures/${feeStructureId}`,
      payload,
    );
    return res.data;
  },

  async deleteFeeStructure(feeStructureId: string): Promise<void> {
    await axiosClient.delete(`/finance/fee-structures/${feeStructureId}`);
  },

  async listInvoices(params: {
    page?: number;
    pageSize?: number;
    status?: string;
    studentId?: string;
    search?: string;
  }): Promise<PaginatedResponse<StudentFeeInvoiceDto>> {
    const res = await axiosClient.get<PaginatedResponse<StudentFeeInvoiceDto>>('/finance/invoices', { params });
    return res.data;
  },

  async createInvoice(payload: {
    studentId: string;
    title: string;
    dueDate: string;
    grossAmount: number;
    discountAmount: number;
  }): Promise<StudentFeeInvoiceDto> {
    const res = await axiosClient.post<StudentFeeInvoiceDto>('/finance/invoices', payload);
    return res.data;
  },

  async updateInvoice(
    invoiceId: string,
    payload: {
      title: string;
      dueDate: string;
      grossAmount: number;
      discountAmount: number;
      status: string;
    },
  ): Promise<StudentFeeInvoiceDto> {
    const res = await axiosClient.put<StudentFeeInvoiceDto>(
      `/finance/invoices/${invoiceId}`,
      payload,
    );
    return res.data;
  },

  async updateInvoiceStatus(
    invoiceId: string,
    status: 'Unpaid' | 'Partial' | 'Paid' | 'Void',
    options?: { paymentMethod?: string; recordPayment?: boolean },
  ): Promise<StudentFeeInvoiceDto> {
    const res = await axiosClient.patch<StudentFeeInvoiceDto>(
      `/finance/invoices/${invoiceId}/status`,
      { status, ...options },
    );
    return res.data;
  },

  async deleteInvoice(invoiceId: string): Promise<void> {
    await axiosClient.delete(`/finance/invoices/${invoiceId}`);
  },

  async collectPayment(payload: {
    invoiceId: string;
    amount: number;
    paymentMethod: string;
    referenceNo?: string;
  }): Promise<PaymentRecordDto> {
    const res = await axiosClient.post<PaymentRecordDto>('/finance/payments', payload);
    return res.data;
  },

  async listPayments(params?: { studentId?: string }): Promise<PaymentRecordDto[]> {
    const res = await axiosClient.get<PaymentRecordDto[]>('/finance/payments', { params });
    return res.data;
  },

  async listExpenses(): Promise<ExpenseRecordDto[]> {
    const res = await axiosClient.get<ExpenseRecordDto[]>('/finance/expenses');
    return res.data;
  },

  async createExpense(payload: Omit<ExpenseRecordDto, 'id' | 'expenseNo'>): Promise<ExpenseRecordDto> {
    const res = await axiosClient.post<ExpenseRecordDto>('/finance/expenses', payload);
    return res.data;
  },

  async updateExpense(
    expenseId: string,
    payload: Omit<ExpenseRecordDto, 'id' | 'expenseNo'>,
  ): Promise<ExpenseRecordDto> {
    const res = await axiosClient.put<ExpenseRecordDto>(`/finance/expenses/${expenseId}`, payload);
    return res.data;
  },

  async deleteExpense(expenseId: string): Promise<void> {
    await axiosClient.delete(`/finance/expenses/${expenseId}`);
  },
};

