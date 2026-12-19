import { axiosClient } from '../lib/axiosClient';
import type { UserProfile } from '../types/auth';
import type { PaginatedResponse } from '../types/common';
import type {
  NoticeDto,
  PlatformAuditLogDto,
  PlatformSettingsDto,
  SchoolTenantDto,
  SubscriptionPlanDto,
  SuperAdminMetricsDto,
} from '../types/domain';

export interface CreateSchoolWithAdminPayload {
  schoolCode: string;
  schoolName: string;
  portalTitle: string;
  logoUrl: string;
  panNo?: string;
  billPrefix?: string;
  billFormat?: 'standard' | 'modern' | 'compact';
  resultFormat?: 'standard' | 'detailed' | 'compact';
  resultHeaderNote?: string;
  principalName?: string;
  address: string;
  phone: string;
  email: string;
  subscriptionPlan: string;
  maxStudents: number;
  dateCalendarMode: 'AD' | 'BS';
  activeSessionName: string;
  adminFullName: string;
  adminUsername: string;
  adminEmail: string;
  adminPhone?: string;
  adminPassword: string;
  mustChangePassword?: boolean;
}

export const superAdminService = {
  async getMetrics(): Promise<SuperAdminMetricsDto> {
    const res = await axiosClient.get<SuperAdminMetricsDto>('/superadmin/dashboard/summary');
    return res.data;
  },

  async listSchools(params: {
    page?: number;
    pageSize?: number;
    search?: string;
    status?: string;
  }): Promise<PaginatedResponse<SchoolTenantDto>> {
    const res = await axiosClient.get<PaginatedResponse<SchoolTenantDto>>('/superadmin/schools', {
      params,
    });
    return res.data;
  },

  async createSchoolWithAdmin(payload: CreateSchoolWithAdminPayload): Promise<SchoolTenantDto> {
    const res = await axiosClient.post<SchoolTenantDto>('/superadmin/schools', payload);
    return res.data;
  },

  async updateSchool(
    schoolId: string,
    payload: {
      schoolName: string;
      portalTitle: string;
      logoUrl?: string | null;
      panNo?: string;
      billPrefix?: string;
      billFormat?: 'standard' | 'modern' | 'compact';
      resultFormat?: 'standard' | 'detailed' | 'compact';
      resultHeaderNote?: string;
      principalName?: string;
      address: string;
      phone: string;
      email: string;
      subscriptionPlan: string;
      maxStudents: number;
      dateCalendarMode: 'AD' | 'BS';
      activeSessionName: string;
    },
  ): Promise<SchoolTenantDto> {
    const res = await axiosClient.put<SchoolTenantDto>(`/superadmin/schools/${schoolId}`, payload);
    return res.data;
  },

  async deleteSchool(schoolId: string): Promise<void> {
    await axiosClient.delete(`/superadmin/schools/${schoolId}`);
  },

  async updateSchoolStatus(
    schoolId: string,
    status: 'Active' | 'Suspended' | 'Trial',
  ): Promise<void> {
    await axiosClient.patch(`/superadmin/schools/${schoolId}/status`, { status });
  },

  async listSchoolAdmins(params: {
    page?: number;
    pageSize?: number;
    search?: string;
    schoolId?: string;
  }): Promise<PaginatedResponse<UserProfile>> {
    const res = await axiosClient.get<PaginatedResponse<UserProfile>>(
      '/superadmin/school-admins',
      { params },
    );
    return res.data;
  },

  async createSchoolAdmin(payload: {
    schoolId: string;
    fullName: string;
    username: string;
    email: string;
    phone?: string;
    password: string;
    mustChangePassword?: boolean;
  }): Promise<UserProfile> {
    const res = await axiosClient.post<UserProfile>('/superadmin/school-admins', payload);
    return res.data;
  },

  async updateSchoolAdmin(
    userId: string,
    payload: {
      fullName: string;
      username: string;
      email: string;
      phone?: string;
    },
  ): Promise<UserProfile> {
    const res = await axiosClient.put<UserProfile>(`/superadmin/school-admins/${userId}`, payload);
    return res.data;
  },

  async deleteSchoolAdmin(userId: string): Promise<void> {
    await axiosClient.delete(`/superadmin/school-admins/${userId}`);
  },

  async resetSchoolAdminPassword(
    userId: string,
    payload: { newPassword: string; mustChangePassword: boolean },
  ): Promise<void> {
    await axiosClient.patch(`/superadmin/school-admins/${userId}/reset-password`, payload);
  },

  async toggleSchoolAdminStatus(userId: string, isActive: boolean): Promise<void> {
    await axiosClient.patch(`/superadmin/school-admins/${userId}/status`, { isActive });
  },

  async listPlans(): Promise<SubscriptionPlanDto[]> {
    const res = await axiosClient.get<SubscriptionPlanDto[]>('/superadmin/plans');
    return res.data;
  },

  async createPlan(payload: {
    code: string;
    name: string;
    monthlyPrice: number;
    currencyCode: string;
    maxStudents: number;
    maxStaff: number;
  }): Promise<SubscriptionPlanDto> {
    const res = await axiosClient.post<SubscriptionPlanDto>('/superadmin/plans', payload);
    return res.data;
  },

  async updatePlan(
    planId: string,
    payload: {
      code: string;
      name: string;
      monthlyPrice: number;
      currencyCode: string;
      maxStudents: number;
      maxStaff: number;
    },
  ): Promise<SubscriptionPlanDto> {
    const res = await axiosClient.put<SubscriptionPlanDto>(`/superadmin/plans/${planId}`, payload);
    return res.data;
  },

  async deletePlan(planId: string): Promise<void> {
    await axiosClient.delete(`/superadmin/plans/${planId}`);
  },

  async listGlobalNotices(): Promise<NoticeDto[]> {
    const res = await axiosClient.get<NoticeDto[]>('/superadmin/notices');
    return res.data;
  },

  async createGlobalNotice(payload: {
    title: string;
    body: string;
    audienceRole: string;
  }): Promise<NoticeDto> {
    const res = await axiosClient.post<NoticeDto>('/superadmin/notices', payload);
    return res.data;
  },

  async updateGlobalNotice(
    noticeId: string,
    payload: { title: string; body: string; audienceRole: string },
  ): Promise<NoticeDto> {
    const res = await axiosClient.put<NoticeDto>(`/superadmin/notices/${noticeId}`, payload);
    return res.data;
  },

  async deleteGlobalNotice(noticeId: string): Promise<void> {
    await axiosClient.delete(`/superadmin/notices/${noticeId}`);
  },

  async listAuditLogs(params: {
    page?: number;
    pageSize?: number;
    search?: string;
  }): Promise<PaginatedResponse<PlatformAuditLogDto>> {
    const res = await axiosClient.get<PaginatedResponse<PlatformAuditLogDto>>(
      '/superadmin/audit-logs',
      { params },
    );
    return res.data;
  },

  async getPlatformSettings(): Promise<PlatformSettingsDto> {
    const res = await axiosClient.get<PlatformSettingsDto>('/superadmin/settings');
    return res.data;
  },

  async updatePlatformSettings(payload: PlatformSettingsDto): Promise<PlatformSettingsDto> {
    const res = await axiosClient.put<PlatformSettingsDto>('/superadmin/settings', payload);
    return res.data;
  },
};
