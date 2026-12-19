import { axiosClient } from '../lib/axiosClient';
import type { PaginatedResponse } from '../types/common';
import type {
  DepartmentDto,
  EmployeeAttendanceEntryDto,
  EmployeeAttendanceStatus,
  EmployeeDocumentDto,
  EmployeeDto,
  HrReportSummaryDto,
  LeaveRequestDto,
  PayrollRecordDto,
  PayrollStatus,
} from '../types/domain';

export const hrService = {
  async listEmployees(params: {
    page?: number;
    pageSize?: number;
    search?: string;
    department?: string;
    status?: string;
    role?: string;
  }): Promise<PaginatedResponse<EmployeeDto>> {
    const res = await axiosClient.get<PaginatedResponse<EmployeeDto>>('/hr/employees', { params });
    return res.data;
  },

  async createEmployee(payload: {
    employeeCode: string;
    fullName: string;
    departmentName: string;
    designation: string;
    phone: string;
    email: string;
    photoUrl?: string | null;
    joiningDate: string;
    employmentType: 'Full-Time' | 'Part-Time' | 'Contract';
    baseSalary?: number;
    portalLogin?: {
      username: string;
      password: string;
      role: 'teacher' | 'hr' | 'accountant' | 'exam_section';
      mustChangePassword?: boolean;
    };
  }): Promise<EmployeeDto> {
    const res = await axiosClient.post<EmployeeDto>('/hr/employees', payload);
    return res.data;
  },

  async updateEmployee(
    employeeId: string,
    payload: {
      employeeCode: string;
      fullName: string;
      departmentName: string;
      designation: string;
      phone: string;
      email: string;
      photoUrl?: string | null;
      joiningDate: string;
      employmentType: 'Full-Time' | 'Part-Time' | 'Contract';
      status: 'Active' | 'OnLeave' | 'Resigned' | 'Terminated';
      baseSalary?: number;
      portalRole?: 'teacher' | 'hr' | 'accountant' | 'exam_section';
    },
  ): Promise<EmployeeDto> {
    const res = await axiosClient.put<EmployeeDto>(`/hr/employees/${employeeId}`, payload);
    return res.data;
  },

  async issueEmployeePortalLogin(
    employeeId: string,
    payload: {
      username: string;
      password?: string;
      role: 'teacher' | 'hr' | 'accountant' | 'exam_section';
      mustChangePassword?: boolean;
    },
  ): Promise<{
    employeeId: string;
    userId: string;
    portalUsername: string;
    portalRole: 'teacher' | 'hr' | 'accountant' | 'exam_section';
    portalIsActive: boolean;
  }> {
    const res = await axiosClient.post<{
      employeeId: string;
      userId: string;
      portalUsername: string;
      portalRole: 'teacher' | 'hr' | 'accountant' | 'exam_section';
      portalIsActive: boolean;
    }>(`/hr/employees/${employeeId}/portal-login`, payload);
    return res.data;
  },

  async deleteEmployee(employeeId: string): Promise<void> {
    await axiosClient.delete(`/hr/employees/${employeeId}`);
  },

  async listDepartments(): Promise<DepartmentDto[]> {
    const res = await axiosClient.get<DepartmentDto[]>('/hr/departments');
    return res.data;
  },

  async listLeaveRequests(params?: {
    scope?: string;
    status?: string;
    studentId?: string;
  }): Promise<LeaveRequestDto[]> {
    const res = await axiosClient.get<LeaveRequestDto[]>('/hr/leaves', { params });
    return res.data;
  },

  async submitLeaveRequest(payload: {
    leaveType: string;
    fromDate: string;
    toDate: string;
    reason: string;
    studentId?: string;
  }): Promise<LeaveRequestDto> {
    const res = await axiosClient.post<LeaveRequestDto>('/hr/leaves', payload);
    return res.data;
  },

  async reviewLeaveRequest(
    leaveId: string,
    decision: 'Approved' | 'Rejected',
    remarks?: string,
  ): Promise<LeaveRequestDto> {
    const res = await axiosClient.patch<LeaveRequestDto>(`/hr/leaves/${leaveId}/review`, {
      decision,
      remarks,
    });
    return res.data;
  },

  async listEmployeeAttendance(date: string): Promise<EmployeeAttendanceEntryDto[]> {
    const res = await axiosClient.get<EmployeeAttendanceEntryDto[]>('/hr/attendance', {
      params: { date },
    });
    return res.data;
  },

  async saveEmployeeAttendanceBatch(payload: {
    attendanceDate: string;
    entries: Array<{
      employeeId: string;
      status: EmployeeAttendanceStatus;
      checkInTime?: string;
      checkOutTime?: string;
      remarks?: string;
    }>;
  }): Promise<{ savedCount: number }> {
    const res = await axiosClient.post<{ savedCount: number }>('/hr/attendance/batch', payload);
    return res.data;
  },

  async listDocuments(params?: { employeeId?: string }): Promise<EmployeeDocumentDto[]> {
    const res = await axiosClient.get<EmployeeDocumentDto[]>('/hr/documents', { params });
    return res.data;
  },

  async uploadDocument(payload: {
    employeeId: string;
    title: string;
    documentType: EmployeeDocumentDto['documentType'];
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    fileDataUrl: string;
  }): Promise<EmployeeDocumentDto> {
    const res = await axiosClient.post<EmployeeDocumentDto>('/hr/documents', payload);
    return res.data;
  },

  async downloadDocument(
    documentId: string,
  ): Promise<{ fileName: string; mimeType: string; fileDataUrl: string }> {
    const res = await axiosClient.get<{ fileName: string; mimeType: string; fileDataUrl: string }>(
      `/hr/documents/${documentId}/download`,
    );
    return res.data;
  },

  async deleteDocument(documentId: string): Promise<void> {
    await axiosClient.delete(`/hr/documents/${documentId}`);
  },

  async listPayroll(month: string): Promise<PayrollRecordDto[]> {
    const res = await axiosClient.get<PayrollRecordDto[]>('/hr/payroll', { params: { month } });
    return res.data;
  },

  async generatePayroll(payload: {
    month: string;
    workingDays?: number;
  }): Promise<{ generatedCount: number; month: string }> {
    const res = await axiosClient.post<{ generatedCount: number; month: string }>(
      '/hr/payroll/generate',
      payload,
    );
    return res.data;
  },

  async updatePayroll(
    payrollId: string,
    payload: {
      workingDays: number;
      baseSalary: number;
      allowanceAmount: number;
      deductionAmount: number;
      remarks?: string;
      status?: PayrollStatus;
    },
  ): Promise<PayrollRecordDto> {
    const res = await axiosClient.put<PayrollRecordDto>(`/hr/payroll/${payrollId}`, payload);
    return res.data;
  },

  async updatePayrollStatus(payrollId: string, status: PayrollStatus): Promise<PayrollRecordDto> {
    const res = await axiosClient.patch<PayrollRecordDto>(`/hr/payroll/${payrollId}/status`, {
      status,
    });
    return res.data;
  },

  async deletePayroll(payrollId: string): Promise<void> {
    await axiosClient.delete(`/hr/payroll/${payrollId}`);
  },

  async getHrReportSummary(month: string): Promise<HrReportSummaryDto> {
    const res = await axiosClient.get<HrReportSummaryDto>('/hr/reports/summary', {
      params: { month },
    });
    return res.data;
  },
};
