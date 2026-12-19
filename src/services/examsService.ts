import { axiosClient } from '../lib/axiosClient';
import type {
  ExaminationDto,
  ExamResultDto,
  ExamReviewQueueItemDto,
  ExamReviewStatus,
  ExamRoutineDto,
  MarksSheetDto,
} from '../types/domain';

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

  async listRoutines(params?: {
    examinationId?: string;
    classId?: string;
  }): Promise<ExamRoutineDto[]> {
    const res = await axiosClient.get<ExamRoutineDto[]>('/examinations/routines', { params });
    return res.data;
  },

  async createRoutine(payload: {
    examinationId: string;
    classId: string;
    subjectId: string;
    examDate: string;
    startTime: string;
    endTime: string;
    roomNo?: string;
    fullMarks: number;
    passMarks: number;
    instructions?: string;
  }): Promise<ExamRoutineDto> {
    const res = await axiosClient.post<ExamRoutineDto>('/examinations/routines', payload);
    return res.data;
  },

  async updateRoutine(
    routineId: string,
    payload: {
      examinationId: string;
      classId: string;
      subjectId: string;
      examDate: string;
      startTime: string;
      endTime: string;
      roomNo?: string;
      fullMarks: number;
      passMarks: number;
      instructions?: string;
    },
  ): Promise<ExamRoutineDto> {
    const res = await axiosClient.put<ExamRoutineDto>(
      `/examinations/routines/${routineId}`,
      payload,
    );
    return res.data;
  },

  async deleteRoutine(routineId: string): Promise<void> {
    await axiosClient.delete(`/examinations/routines/${routineId}`);
  },

  async listReviewQueue(params?: {
    examinationId?: string;
  }): Promise<ExamReviewQueueItemDto[]> {
    const res = await axiosClient.get<ExamReviewQueueItemDto[]>('/examinations/review-queue', {
      params,
    });
    return res.data;
  },

  async reviewClassMarks(
    examinationId: string,
    payload: {
      classId: string;
      action: 'verify' | 'return' | 'publish' | 'unpublish';
      remarks?: string;
    },
  ): Promise<{ examinationId: string; classId: string; reviewStatus: ExamReviewStatus; published: boolean }> {
    const res = await axiosClient.post<{
      examinationId: string;
      classId: string;
      reviewStatus: ExamReviewStatus;
      published: boolean;
    }>(`/examinations/${examinationId}/review`, payload);
    return res.data;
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
      action?: 'draft' | 'submit' | 'verify' | 'return' | 'publish';
      reviewRemarks?: string;
      entries: Array<{
        studentId: string;
        subjectId: string;
        marksObtained: number | string;
        isAbsent: boolean;
        remarks?: string;
      }>;
    },
  ): Promise<{ savedCount: number; published: boolean; reviewStatus?: ExamReviewStatus }> {
    const res = await axiosClient.put<{
      savedCount: number;
      published: boolean;
      reviewStatus?: ExamReviewStatus;
    }>(`/examinations/${examinationId}/marks-sheet`, payload);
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
