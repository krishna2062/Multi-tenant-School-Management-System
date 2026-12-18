import { axiosClient } from '../lib/axiosClient';
import type { AttendanceRecordDto } from '../types/domain';

export const attendanceService = {
  async listStudentAttendance(params: {
    date?: string;
    classId?: string;
    sectionId?: string;
    studentId?: string;
  }): Promise<AttendanceRecordDto[]> {
    const res = await axiosClient.get<AttendanceRecordDto[]>('/attendance/students', { params });
    return res.data;
  },

  async saveBatchAttendance(payload: {
    attendanceDate: string;
    classId: string;
    sectionId: string;
    entries: Array<{ studentId: string; status: 'Present' | 'Absent' | 'Late' | 'Excused'; remarks?: string }>;
  }): Promise<void> {
    await axiosClient.post('/attendance/students/batch', payload);
  },
};
