import { axiosClient } from '../lib/axiosClient';
import type {
  AcademicSessionDto,
  ClassRoomDto,
  HomeworkDto,
  SectionDto,
  SubjectDto,
  TimetableSlotDto,
} from '../types/domain';

export const academicsService = {
  async listSessions(): Promise<AcademicSessionDto[]> {
    const res = await axiosClient.get<AcademicSessionDto[]>('/academics/sessions');
    return res.data;
  },

  async createSession(payload: Omit<AcademicSessionDto, 'id'>): Promise<AcademicSessionDto> {
    const res = await axiosClient.post<AcademicSessionDto>('/academics/sessions', payload);
    return res.data;
  },

  async updateSession(
    sessionId: string,
    payload: Omit<AcademicSessionDto, 'id'>,
  ): Promise<AcademicSessionDto> {
    const res = await axiosClient.put<AcademicSessionDto>(
      `/academics/sessions/${sessionId}`,
      payload,
    );
    return res.data;
  },

  async deleteSession(sessionId: string): Promise<void> {
    await axiosClient.delete(`/academics/sessions/${sessionId}`);
  },

  async listClasses(): Promise<ClassRoomDto[]> {
    const res = await axiosClient.get<ClassRoomDto[]>('/academics/classes');
    return res.data;
  },

  async createClass(payload: {
    name: string;
    numericGrade: number;
    classTeacherEmployeeId?: string | null;
    subjectIds?: string[];
    newSubjects?: Array<{ code: string; name: string; type?: string; fullMarks?: number; passMarks?: number }>;
  }): Promise<ClassRoomDto> {
    const res = await axiosClient.post<ClassRoomDto>('/academics/classes', payload);
    return res.data;
  },

  async updateClass(
    classId: string,
    payload: {
      name: string;
      numericGrade: number;
      classTeacherEmployeeId?: string | null;
      subjectIds?: string[];
      newSubjects?: Array<{ code: string; name: string; type?: string; fullMarks?: number; passMarks?: number }>;
    },
  ): Promise<ClassRoomDto> {
    const res = await axiosClient.put<ClassRoomDto>(`/academics/classes/${classId}`, payload);
    return res.data;
  },

  async deleteClass(classId: string): Promise<void> {
    await axiosClient.delete(`/academics/classes/${classId}`);
  },

  async listSections(classId?: string): Promise<SectionDto[]> {
    const res = await axiosClient.get<SectionDto[]>('/academics/sections', {
      params: classId ? { classId } : undefined,
    });
    return res.data;
  },

  async listSubjects(classId?: string): Promise<SubjectDto[]> {
    const res = await axiosClient.get<SubjectDto[]>('/academics/subjects', {
      params: classId ? { classId } : undefined,
    });
    return res.data;
  },

  async createSubject(payload: Omit<SubjectDto, 'id' | 'isActive' | 'assignedClassCount'>): Promise<SubjectDto> {
    const res = await axiosClient.post<SubjectDto>('/academics/subjects', payload);
    return res.data;
  },

  async updateSubject(
    subjectId: string,
    payload: Omit<SubjectDto, 'id' | 'isActive' | 'assignedClassCount'>,
  ): Promise<SubjectDto> {
    const res = await axiosClient.put<SubjectDto>(`/academics/subjects/${subjectId}`, payload);
    return res.data;
  },

  async deleteSubject(subjectId: string): Promise<void> {
    await axiosClient.delete(`/academics/subjects/${subjectId}`);
  },

  async listTimetable(params?: {
    classId?: string;
    sectionId?: string;
    studentId?: string;
    teacherEmployeeId?: string;
    scope?: 'all' | 'mine';
  }): Promise<TimetableSlotDto[]> {
    const res = await axiosClient.get<TimetableSlotDto[]>('/academics/timetable', { params });
    return res.data;
  },

  async createTimetableSlot(payload: {
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    classId: string;
    sectionId: string;
    subjectId: string;
    teacherEmployeeId: string;
    roomNo: string;
  }): Promise<TimetableSlotDto> {
    const res = await axiosClient.post<TimetableSlotDto>('/academics/timetable', payload);
    return res.data;
  },

  async updateTimetableSlot(
    slotId: string,
    payload: {
      dayOfWeek: number;
      startTime: string;
      endTime: string;
      classId: string;
      sectionId: string;
      subjectId: string;
      teacherEmployeeId: string;
      roomNo: string;
    },
  ): Promise<TimetableSlotDto> {
    const res = await axiosClient.put<TimetableSlotDto>(`/academics/timetable/${slotId}`, payload);
    return res.data;
  },

  async deleteTimetableSlot(slotId: string): Promise<void> {
    await axiosClient.delete(`/academics/timetable/${slotId}`);
  },

  async listHomework(params?: {
    classId?: string;
    studentId?: string;
  }): Promise<HomeworkDto[]> {
    const res = await axiosClient.get<HomeworkDto[]>('/homework', { params });
    return res.data;
  },

  async createHomework(payload: {
    classId: string;
    sectionId: string;
    subjectId: string;
    title: string;
    dueDate: string;
    instructions: string;
  }): Promise<HomeworkDto> {
    const res = await axiosClient.post<HomeworkDto>('/homework', payload);
    return res.data;
  },

  async updateHomework(
    homeworkId: string,
    payload: {
      classId: string;
      sectionId: string;
      subjectId: string;
      title: string;
      dueDate: string;
      instructions: string;
    },
  ): Promise<HomeworkDto> {
    const res = await axiosClient.put<HomeworkDto>(`/homework/${homeworkId}`, payload);
    return res.data;
  },

  async deleteHomework(homeworkId: string): Promise<void> {
    await axiosClient.delete(`/homework/${homeworkId}`);
  },

  async getTeacherPerformance(classId?: string) {
    const res = await axiosClient.get<{
      classes: Array<{ id: string; name: string }>;
      selectedClassId: string | null;
      overview: {
        studentCount: number;
        averagePercent: number;
        passRatePercent: number;
        attendancePercent: number;
        absentMarksCount: number;
      };
      subjectAverages: Array<{
        subjectId: string;
        subjectName: string;
        entriesCount: number;
        averagePercent: number;
        passRatePercent: number;
        absentCount: number;
        highestScore: number | null;
        lowestScore: number | null;
      }>;
      studentRows: Array<{
        studentId: string;
        studentName: string;
        admissionNo: string;
        rollNo: string;
        sectionName: string;
        photoUrl: string | null;
        entriesCount: number;
        totalObtained: number;
        totalMax: number;
        averagePercent: number;
        passRatePercent: number;
        absentMarksCount: number;
        attendancePercent: number | null;
      }>;
    }>('/academics/teacher-performance', {
      params: classId ? { classId } : undefined,
    });
    return res.data;
  },
};

