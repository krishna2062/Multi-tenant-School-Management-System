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

  async generateBulkInvoices(payload: {
    title: string;
    dueDate: string;
    classRoomId?: string;
    feeStructureIds?: string[];
    grossAmount?: number;
    discountAmount?: number;
    skipDuplicates?: boolean;
  }): Promise<{ createdCount: number; skippedCount: number; totalNetAmount: number }> {
    const res = await axiosClient.post<{
      createdCount: number;
      skippedCount: number;
      totalNetAmount: number;
    }>('/finance/invoices/bulk', payload);
    return res.data;
  },

  async reversePayment(
    paymentId: string,
    reason: string,
  ): Promise<{
    id: string;
    receiptNo: string;
    isReversed: boolean;
    reversalReason: string;
    reversedAt: string;
  }> {
    const res = await axiosClient.post(`/finance/payments/${paymentId}/reverse`, { reason });
    return res.data;
  },

  async listDiscountRules(): Promise<
    Array<{
      id: string;
      name: string;
      category: string;
      discountType: 'Percentage' | 'Fixed';
      value: number;
      description: string;
      isActive: boolean;
      createdAt: string;
    }>
  > {
    const res = await axiosClient.get('/finance/discounts');
    return res.data;
  },

  async listAppliedDiscounts(): Promise<
    Array<{
      id: string;
      invoiceNo: string;
      studentName: string;
      admissionNo: string;
      className: string;
      title: string;
      grossAmount: number;
      discountAmount: number;
      netAmount: number;
      status: string;
      dueDate: string;
    }>
  > {
    const res = await axiosClient.get('/finance/discounts/applied');
    return res.data;
  },

  async createDiscountRule(payload: {
    name: string;
    category: string;
    discountType: 'Percentage' | 'Fixed';
    value: number;
    description?: string;
  }) {
    const res = await axiosClient.post('/finance/discounts', payload);
    return res.data;
  },

  async updateDiscountRule(
    ruleId: string,
    payload: {
      name: string;
      category: string;
      discountType: 'Percentage' | 'Fixed';
      value: number;
      description?: string;
      isActive?: boolean;
    },
  ) {
    const res = await axiosClient.put(`/finance/discounts/${ruleId}`, payload);
    return res.data;
  },

  async deleteDiscountRule(ruleId: string): Promise<void> {
    await axiosClient.delete(`/finance/discounts/${ruleId}`);
  },
};

