import { axiosClient } from '../lib/axiosClient';
import type { ExaminationDto, ExamResultDto, MarksSheetDto } from '../types/domain';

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

  async getMarksSheet(
    examinationId: string,
    classId: string,
    sectionId?: string,
  ): Promise<MarksSheetDto> {
    const res = await axiosClient.get<MarksSheetDto>(
      `/examinations/${examinationId}/marks-sheet`,
      { params: { classId, ...(sectionId ? { sectionId } : {}) } },
    );
    return res.data;
  },

  async saveMarksSheet(
    examinationId: string,
    payload: {
      classId: string;
      publish?: boolean;
      entries: Array<{
        studentId: string;
        subjectId: string;
        marksObtained: number | string;
        isAbsent: boolean;
        remarks?: string;
      }>;
    },
  ): Promise<{ savedCount: number; published: boolean }> {
    const res = await axiosClient.put<{ savedCount: number; published: boolean }>(
      `/examinations/${examinationId}/marks-sheet`,
      payload,
    );
    return res.data;
  },

  async publishResults(
    examinationId: string,
    options?: { classId?: string; published?: boolean },
  ): Promise<void> {
    await axiosClient.post(`/examinations/${examinationId}/publish`, options ?? {});
  },

  async listResults(params: {
    examinationId?: string;
    classId?: string;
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
