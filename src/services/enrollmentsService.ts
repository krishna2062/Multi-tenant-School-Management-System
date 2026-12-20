import { axiosClient } from '../lib/axiosClient';
import type { PaginatedResponse } from '../types/common';
import type {
  AcademicSessionOverviewDto,
  PromotionDecisionInputDto,
  PromotionPreviewResponseDto,
  PromotionOperationDto,
  PromotionSummaryDto,
  StudentEnrollmentDto,
  StudentEnrollmentTimelineDto,
} from '../types/domain';

export const enrollmentsService = {
  async listSessions(): Promise<{ finalGrade: number; sessions: AcademicSessionOverviewDto[] }> {
    const res = await axiosClient.get<{ finalGrade: number; sessions: AcademicSessionOverviewDto[] }>(
      '/enrollments/sessions',
    );
    return res.data;
  },

  async createSession(payload: {
    name: string;
    startDate: string;
    endDate: string;
    isCurrent?: boolean;
  }): Promise<AcademicSessionOverviewDto> {
    const res = await axiosClient.post<AcademicSessionOverviewDto>('/enrollments/sessions', payload);
    return res.data;
  },

  async activateSession(sessionId: string): Promise<AcademicSessionOverviewDto> {
    const res = await axiosClient.post<AcademicSessionOverviewDto>(
      `/enrollments/sessions/${sessionId}/activate`,
    );
    return res.data;
  },

  async listEnrollments(params: {
    academicSessionId?: string;
    classRoomId?: string;
    sectionId?: string;
    admissionYear?: string;
    enrollmentStatus?: string;
    promotionStatus?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResponse<StudentEnrollmentDto>> {
    const res = await axiosClient.get<PaginatedResponse<StudentEnrollmentDto>>('/enrollments', {
      params,
    });
    return res.data;
  },

  async getSummary(academicSessionId?: string): Promise<PromotionSummaryDto> {
    const res = await axiosClient.get<PromotionSummaryDto>('/enrollments/summary', {
      params: academicSessionId ? { academicSessionId } : undefined,
    });
    return res.data;
  },

  async getStudentTimeline(studentId: string): Promise<StudentEnrollmentTimelineDto> {
    const res = await axiosClient.get<StudentEnrollmentTimelineDto>(
      `/enrollments/students/${studentId}/timeline`,
    );
    return res.data;
  },

  async previewPromotion(payload: {
    fromSessionId: string;
    toSessionId: string;
    decisions: PromotionDecisionInputDto[];
  }): Promise<PromotionPreviewResponseDto> {
    const res = await axiosClient.post<PromotionPreviewResponseDto>('/enrollments/preview', payload);
    return res.data;
  },

  async commitPromotion(payload: {
    fromSessionId: string;
    toSessionId: string;
    enrollmentDate?: string;
    idempotencyKey?: string;
    decisions: PromotionDecisionInputDto[];
  }): Promise<{
    processedCount: number;
    createdEnrollments: number;
    graduatedCount: number;
    transferredCount: number;
    discontinuedCount: number;
  }> {
    const res = await axiosClient.post('/enrollments/promote', payload);
    return res.data;
  },

  async correctEnrollment(
    enrollmentId: string,
    payload: {
      reason: string;
      classRoomId?: string;
      sectionId?: string;
      rollNo?: string;
      enrollmentStatus?: string;
      promotionStatus?: string;
    },
  ): Promise<{ id: string }> {
    const res = await axiosClient.post<{ id: string }>(
      `/enrollments/${enrollmentId}/correct`,
      payload,
    );
    return res.data;
  },

  async listHistory(params: {
    page?: number;
    pageSize?: number;
    actionType?: string;
    studentId?: string;
    search?: string;
  }): Promise<PaginatedResponse<PromotionOperationDto>> {
    const res = await axiosClient.get<PaginatedResponse<PromotionOperationDto>>(
      '/enrollments/history',
      { params },
    );
    return res.data;
  },
};
