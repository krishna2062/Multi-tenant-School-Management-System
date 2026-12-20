import { axiosClient } from '../lib/axiosClient';
import type { PaginatedResponse } from '../types/common';
import type {
  LinkedChildSummaryDto,
  ParentDto,
  StudentDto,
  StudentProfileDetailDto,
} from '../types/domain';

export const studentsService = {
  async listStudents(params: {
    page?: number;
    pageSize?: number;
    search?: string;
    className?: string;
    status?: string;
    batchId?: string;
  }): Promise<PaginatedResponse<StudentDto>> {
    const res = await axiosClient.get<PaginatedResponse<StudentDto>>('/students', { params });
    return res.data;
  },

  async createStudent(payload: {
    admissionNo: string;
    registrationNo?: string | null;
    admissionDate?: string | null;
    batchId?: string | null;
    admissionBatchYear?: number | null;
    previousSchoolName?: string | null;
    previousSchoolAddress?: string | null;
    firstName: string;
    lastName: string;
    gender: 'Male' | 'Female' | 'Other';
    dateOfBirth: string;
    className: string;
    sectionName: string;
    rollNo: string;
    guardianName: string;
    guardianPhone: string;
    guardianEmail?: string;
    photoUrl?: string | null;
    studentPortalLogin?: {
      username: string;
      email: string;
      password: string;
    };
    parentPortalLogin?: {
      username: string;
      email: string;
      password: string;
    };
    initialInvoice?: {
      title: string;
      dueDate: string;
      grossAmount: number;
      discountAmount?: number;
    };
  }): Promise<StudentDto> {
    const res = await axiosClient.post<StudentDto>('/students', payload);
    return res.data;
  },

  async updateStudent(
    studentId: string,
    payload: {
      admissionNo: string;
      registrationNo?: string | null;
      admissionDate?: string | null;
      batchId?: string | null;
      admissionBatchYear?: number | null;
      previousSchoolName?: string | null;
      previousSchoolAddress?: string | null;
      firstName: string;
      lastName: string;
      gender: 'Male' | 'Female' | 'Other';
      dateOfBirth: string;
      className: string;
      sectionName: string;
      rollNo: string;
      guardianName: string;
      guardianPhone: string;
      photoUrl?: string | null;
      status: StudentDto['status'];
    },
  ): Promise<StudentDto> {
    const res = await axiosClient.put<StudentDto>(`/students/${studentId}`, payload);
    return res.data;
  },

  async updateStudentStatus(
    studentId: string,
    status: StudentDto['status'],
    disablePortalAccess?: boolean,
  ): Promise<{ id: string; status: StudentDto['status']; portalAccessDisabled?: boolean }> {
    const res = await axiosClient.patch<{
      id: string;
      status: StudentDto['status'];
      portalAccessDisabled?: boolean;
    }>(`/students/${studentId}/status`, { status, disablePortalAccess });
    return res.data;
  },

  async upsertStudentPortalLogin(
    studentId: string,
    payload: {
      username: string;
      email?: string;
      password?: string;
      mustChangePassword?: boolean;
    },
  ): Promise<{ userId: string; username: string; studentId: string }> {
    const res = await axiosClient.post<{ userId: string; username: string; studentId: string }>(
      `/students/${studentId}/portal-login`,
      payload,
    );
    return res.data;
  },

  async getStudentProfile(studentId: string): Promise<StudentProfileDetailDto> {
    const res = await axiosClient.get<StudentProfileDetailDto>(`/students/${studentId}/profile`);
    return res.data;
  },

  async deleteStudent(studentId: string): Promise<void> {
    await axiosClient.delete(`/students/${studentId}`);
  },

  async listParents(params: {
    page?: number;
    pageSize?: number;
    search?: string;
  }): Promise<PaginatedResponse<ParentDto>> {
    const res = await axiosClient.get<PaginatedResponse<ParentDto>>('/parents', { params });
    return res.data;
  },

  async createParent(payload: {
    fullName: string;
    phone: string;
    email: string;
    occupation?: string;
    photoUrl?: string | null;
    portalLogin?: {
      username: string;
      password: string;
    };
  }): Promise<ParentDto> {
    const res = await axiosClient.post<ParentDto>('/parents', payload);
    return res.data;
  },

  async updateParent(
    parentId: string,
    payload: {
      fullName: string;
      phone: string;
      email: string;
      occupation?: string;
      photoUrl?: string | null;
    },
  ): Promise<ParentDto> {
    const res = await axiosClient.put<ParentDto>(`/parents/${parentId}`, payload);
    return res.data;
  },

  async deleteParent(parentId: string): Promise<void> {
    await axiosClient.delete(`/parents/${parentId}`);
  },

  async listLinkedChildren(): Promise<LinkedChildSummaryDto[]> {
    const res = await axiosClient.get<LinkedChildSummaryDto[]>('/parents/me/children');
    return res.data;
  },
};

