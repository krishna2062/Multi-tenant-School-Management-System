import { axiosClient } from '../lib/axiosClient';
import type { PaginatedResponse } from '../types/common';
import type { DepartmentDto, EmployeeDto, LeaveRequestDto } from '../types/domain';

export const hrService = {
  async listEmployees(params: {
    page?: number;
    pageSize?: number;
    search?: string;
    department?: string;
    status?: string;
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
    joiningDate: string;
    employmentType: 'Full-Time' | 'Part-Time' | 'Contract';
    portalLogin?: {
      username: string;
      password: string;
      role: 'teacher' | 'hr' | 'accountant';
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
      joiningDate: string;
      employmentType: 'Full-Time' | 'Part-Time' | 'Contract';
      status: 'Active' | 'OnLeave' | 'Resigned' | 'Terminated';
    },
  ): Promise<EmployeeDto> {
    const res = await axiosClient.put<EmployeeDto>(`/hr/employees/${employeeId}`, payload);
    return res.data;
  },

  async deleteEmployee(employeeId: string): Promise<void> {
    await axiosClient.delete(`/hr/employees/${employeeId}`);
  },

  async listDepartments(): Promise<DepartmentDto[]> {
    const res = await axiosClient.get<DepartmentDto[]>('/hr/departments');
    return res.data;
  },

  async listLeaveRequests(params?: { scope?: string; status?: string }): Promise<LeaveRequestDto[]> {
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
  ): Promise<void> {
    await axiosClient.patch(`/hr/leaves/${leaveId}/review`, { decision, remarks });
  },
};
