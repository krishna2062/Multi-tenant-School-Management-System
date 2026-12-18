import { axiosClient } from '../lib/axiosClient';
import type { ExaminationDto, ExamResultDto } from '../types/domain';

export const examsService = {
  async listExaminations(): Promise<ExaminationDto[]> {
    const res = await axiosClient.get<ExaminationDto[]>('/examinations');
    return res.data;
  },

  async createExamination(payload: {
    name: string;
    examType: string;
    startDate: string;
    endDate: string;
  }): Promise<ExaminationDto> {
    const res = await axiosClient.post<ExaminationDto>('/examinations', payload);
    return res.data;
  },

  async updateExamination(
    examinationId: string,
    payload: {
      name: string;
      examType: string;
      startDate: string;
      endDate: string;
    },
  ): Promise<ExaminationDto> {
    const res = await axiosClient.put<ExaminationDto>(`/examinations/${examinationId}`, payload);
    return res.data;
  },

  async deleteExamination(examinationId: string): Promise<void> {
    await axiosClient.delete(`/examinations/${examinationId}`);
  },

  async publishResults(examinationId: string): Promise<void> {
    await axiosClient.post(`/examinations/${examinationId}/publish`);
  },

  async listResults(params: {
    examinationId?: string;
    studentId?: string;
  }): Promise<ExamResultDto[]> {
    const res = await axiosClient.get<ExamResultDto[]>('/results', { params });
    return res.data;
  },

  async submitMarks(payload: {
    examSubjectId: string;
    entries: Array<{ studentId: string; marksObtained: number; isAbsent: boolean; remarks?: string }>;
  }): Promise<void> {
    await axiosClient.post('/marks/batch', payload);
  },
};
