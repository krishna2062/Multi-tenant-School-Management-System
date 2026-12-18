import { axiosClient } from '../lib/axiosClient';
import type {
  RoleCode,
  SchoolCreatableRoleCode,
  SchoolSettingsDto,
  UserProfile,
} from '../types/auth';
import type { PaginatedResponse } from '../types/common';
import type { DashboardMetricsDto } from '../types/domain';

export const schoolService = {
  async getSchoolSettings(): Promise<SchoolSettingsDto> {
    const res = await axiosClient.get<SchoolSettingsDto>('/settings/school');
    return res.data;
  },

  async updateSchoolSettings(payload: Partial<SchoolSettingsDto>): Promise<SchoolSettingsDto> {
    const res = await axiosClient.put<SchoolSettingsDto>('/settings/school', payload);
    return res.data;
  },

  async getDashboardMetrics(role: RoleCode): Promise<DashboardMetricsDto> {
    const res = await axiosClient.get<DashboardMetricsDto>(`/dashboard/${role}/summary`);
    return res.data;
  },

  async listUsers(params: {
    page?: number;
    pageSize?: number;
    search?: string;
    role?: string;
  }): Promise<PaginatedResponse<UserProfile>> {
    const res = await axiosClient.get<PaginatedResponse<UserProfile>>('/users', { params });
    return res.data;
  },

  async createUser(payload: {
    username: string;
    email: string;
    fullName: string;
    phone?: string;
    role: SchoolCreatableRoleCode;
    password: string;
    mustChangePassword?: boolean;
    linkedEntityId?: string;
  }): Promise<UserProfile> {
    const res = await axiosClient.post<UserProfile>('/users', payload);
    return res.data;
  },

  async updateUser(
    userId: string,
    payload: {
      username: string;
      email: string;
      fullName: string;
      phone?: string;
      role: SchoolCreatableRoleCode;
    },
  ): Promise<UserProfile> {
    const res = await axiosClient.put<UserProfile>(`/users/${userId}`, payload);
    return res.data;
  },

  async deleteUser(userId: string): Promise<void> {
    await axiosClient.delete(`/users/${userId}`);
  },

  async resetUserPassword(
    userId: string,
    payload: { newPassword: string; mustChangePassword: boolean },
  ): Promise<void> {
    await axiosClient.patch(`/users/${userId}/reset-password`, payload);
  },

  async toggleUserStatus(userId: string, isActive: boolean): Promise<void> {
    await axiosClient.patch(`/users/${userId}/status`, { isActive });
  },
};

