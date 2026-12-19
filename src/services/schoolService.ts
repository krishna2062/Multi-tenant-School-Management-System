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

  async getReportsSummary() {
    const res = await axiosClient.get<{
      enrollmentByClass: Array<{
        classId: string;
        className: string;
        studentCount: number;
        maleCount: number;
        femaleCount: number;
      }>;
      attendance30d: {
        total: number;
        present: number;
        absent: number;
        late: number;
        leave: number;
        ratePercent: number;
      };
      examSummary: {
        totalEntries: number;
        publishedEntries: number;
        averagePercent: number;
        passedCount: number;
        failedCount: number;
        passRatePercent: number;
      };
      financeMonthly: Array<{
        month: string;
        collected: number;
        expenses: number;
      }>;
      totals: {
        totalBilled: number;
        totalCollected: number;
        totalDiscounts: number;
        totalExpenses: number;
        homeworkCount: number;
        noticeCount: number;
        subjectCount: number;
        timetableCount: number;
        pendingLeaves: number;
        approvedLeaves: number;
      };
    }>('/dashboard/reports-summary');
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

