import { axiosClient } from '../lib/axiosClient';
import type { PaginatedResponse } from '../types/common';
import type {
  AcademicHistoryRecordDto,
  AlumniHistoricalRecordDto,
  AlumniStatsDto,
  AlumniStudentDto,
  BatchProgressionDto,
  CertificateDetailDto,
  CertificateDocumentType,
  StudentBatchDto,
  StudentCertificateDto,
  StudentLifecycleStatus,
} from '../types/domain';

export interface AlumniFilterParams {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
  includeActive?: boolean;
  batchId?: string;
  batchYear?: string | number;
  academicYear?: string;
  className?: string;
  sectionName?: string;
  passedOutYear?: string | number;
  graduationYear?: string | number;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
}

export const alumniService = {
  async getStats(params?: { batchYear?: string | number; academicYear?: string }): Promise<AlumniStatsDto> {
    const res = await axiosClient.get<AlumniStatsDto>('/alumni/stats', { params });
    return res.data;
  },

  async listStudents(params: AlumniFilterParams): Promise<PaginatedResponse<AlumniStudentDto>> {
    const res = await axiosClient.get<PaginatedResponse<AlumniStudentDto>>('/alumni/students', {
      params: {
        ...params,
        includeActive: params.includeActive ? 'true' : undefined,
      },
    });
    return res.data;
  },

  async exportStudents(params: AlumniFilterParams): Promise<{ count: number; items: Array<Record<string, unknown>> }> {
    const res = await axiosClient.get<{ count: number; items: Array<Record<string, unknown>> }>(
      '/alumni/students/export',
      {
        params: {
          ...params,
          includeActive: params.includeActive ? 'true' : undefined,
        },
      },
    );
    return res.data;
  },

  async getHistoricalRecord(studentId: string): Promise<AlumniHistoricalRecordDto> {
    const res = await axiosClient.get<AlumniHistoricalRecordDto>(`/alumni/students/${studentId}/record`);
    return res.data;
  },

  async transitionLifecycle(
    studentId: string,
    payload: {
      status: StudentLifecycleStatus;
      effectiveDate?: string;
      reason?: string;
      lastClassName?: string;
      lastSectionName?: string;
      lastAcademicYear?: string;
      passedOutYear?: number | null;
      graduationYear?: number | null;
      registrationNo?: string;
      finalResultSummary?: string;
      transferToSchool?: string;
      transferAddress?: string;
      transferCertificateNo?: string;
      remarks?: string;
      disablePortalAccess?: boolean;
      recordAcademicSnapshot?: boolean;
    },
  ): Promise<{ id: string; eventId: string; status: StudentLifecycleStatus; portalAccessDisabled: boolean }> {
    const res = await axiosClient.post<{
      id: string;
      eventId: string;
      status: StudentLifecycleStatus;
      portalAccessDisabled: boolean;
    }>(`/alumni/students/${studentId}/lifecycle`, payload);
    return res.data;
  },

  async setPortalAccess(
    studentId: string,
    isActive: boolean,
    reason?: string,
  ): Promise<{ studentId: string; userId: string; portalIsActive: boolean }> {
    const res = await axiosClient.patch<{ studentId: string; userId: string; portalIsActive: boolean }>(
      `/alumni/students/${studentId}/portal-access`,
      { isActive, reason },
    );
    return res.data;
  },

  async listBatches(): Promise<StudentBatchDto[]> {
    const res = await axiosClient.get<StudentBatchDto[]>('/alumni/batches');
    return res.data;
  },

  async createBatch(payload: {
    batchCode?: string;
    name: string;
    admissionYear: number;
    expectedGraduationYear?: number | null;
    description?: string;
    status?: 'Active' | 'Completed' | 'Archived';
  }): Promise<StudentBatchDto> {
    const res = await axiosClient.post<StudentBatchDto>('/alumni/batches', payload);
    return res.data;
  },

  async updateBatch(
    batchId: string,
    payload: {
      batchCode?: string;
      name: string;
      admissionYear: number;
      expectedGraduationYear?: number | null;
      description?: string;
      status?: 'Active' | 'Completed' | 'Archived';
    },
  ): Promise<StudentBatchDto> {
    const res = await axiosClient.put<StudentBatchDto>(`/alumni/batches/${batchId}`, payload);
    return res.data;
  },

  async assignStudentsToBatch(
    batchId: string,
    studentIds: string[],
  ): Promise<{ batchId: string; updatedCount: number }> {
    const res = await axiosClient.post<{ batchId: string; updatedCount: number }>(
      `/alumni/batches/${batchId}/assign`,
      { studentIds },
    );
    return res.data;
  },

  async getBatchProgression(batchId: string): Promise<BatchProgressionDto> {
    const res = await axiosClient.get<BatchProgressionDto>(`/alumni/batches/${batchId}/progression`);
    return res.data;
  },

  async listAcademicHistory(params: {
    page?: number;
    pageSize?: number;
    studentId?: string;
    batchId?: string;
    academicYear?: string;
    className?: string;
    enrollmentType?: string;
    search?: string;
  }): Promise<PaginatedResponse<AcademicHistoryRecordDto>> {
    const res = await axiosClient.get<PaginatedResponse<AcademicHistoryRecordDto>>(
      '/alumni/academic-history',
      { params },
    );
    return res.data;
  },

  async addAcademicHistory(
    studentId: string,
    payload: {
      academicYear: string;
      className?: string;
      sectionName?: string;
      rollNo?: string;
      enrollmentType?: string;
      autoSnapshot?: boolean;
      totalMarksObtained?: number | string | null;
      totalMaxMarks?: number | string | null;
      grade?: string;
      resultStatus?: string;
      promotionDate?: string;
      promotedToClass?: string;
      previousSchoolName?: string;
      remarks?: string;
      isLocked?: boolean;
    },
  ): Promise<{ id: string; studentId: string }> {
    const res = await axiosClient.post<{ id: string; studentId: string }>(
      `/alumni/students/${studentId}/academic-history`,
      payload,
    );
    return res.data;
  },

  async setHistoryLock(historyId: string, isLocked: boolean): Promise<{ id: string; isLocked: boolean }> {
    const res = await axiosClient.patch<{ id: string; isLocked: boolean }>(
      `/alumni/academic-history/${historyId}/lock`,
      { isLocked },
    );
    return res.data;
  },

  async promoteStudents(payload: {
    studentIds: string[];
    previousAcademicYear: string;
    newAcademicYear?: string;
    targetClassName: string;
    targetSectionName?: string;
    promotionDate?: string;
  }): Promise<{ promotedCount: number; targetClassName: string; targetSectionName: string }> {
    const res = await axiosClient.post<{
      promotedCount: number;
      targetClassName: string;
      targetSectionName: string;
    }>('/alumni/promote', payload);
    return res.data;
  },

  async listCertificates(params: {
    page?: number;
    pageSize?: number;
    studentId?: string;
    documentType?: string;
    verificationStatus?: string;
    academicYear?: string;
    search?: string;
  }): Promise<PaginatedResponse<StudentCertificateDto>> {
    const res = await axiosClient.get<PaginatedResponse<StudentCertificateDto>>(
      '/alumni/certificates',
      { params },
    );
    return res.data;
  },

  async getCertificate(certificateId: string): Promise<CertificateDetailDto> {
    const res = await axiosClient.get<CertificateDetailDto>(`/alumni/certificates/${certificateId}`);
    return res.data;
  },

  async issueCertificate(payload: {
    studentId: string;
    documentType: CertificateDocumentType;
    certificateNo?: string;
    academicYear?: string;
    className?: string;
    examinationId?: string | null;
    issueDate?: string;
    remarks?: string;
  }): Promise<CertificateDetailDto> {
    const res = await axiosClient.post<CertificateDetailDto>('/alumni/certificates', payload);
    return res.data;
  },

  async reissueCertificate(
    certificateId: string,
    payload: {
      reason: string;
      certificateNo?: string;
      issueDate?: string;
      remarks?: string;
    },
  ): Promise<CertificateDetailDto> {
    const res = await axiosClient.post<CertificateDetailDto>(
      `/alumni/certificates/${certificateId}/reissue`,
      payload,
    );
    return res.data;
  },

  async updateCertificateStatus(
    certificateId: string,
    verificationStatus: 'Valid' | 'Revoked',
    reason?: string,
  ): Promise<{ id: string; verificationStatus: string }> {
    const res = await axiosClient.patch<{ id: string; verificationStatus: string }>(
      `/alumni/certificates/${certificateId}/status`,
      { verificationStatus, reason },
    );
    return res.data;
  },
};
