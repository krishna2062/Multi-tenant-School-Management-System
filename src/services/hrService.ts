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
};
