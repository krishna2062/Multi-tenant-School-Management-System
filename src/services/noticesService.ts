import { axiosClient } from '../lib/axiosClient';
import type { NoticeDto } from '../types/domain';

export const noticesService = {
  async listNotices(): Promise<NoticeDto[]> {
    const res = await axiosClient.get<NoticeDto[]>('/notices');
    return res.data;
  },

  async createNotice(payload: {
    title: string;
    body: string;
    audienceRole: string;
  }): Promise<NoticeDto> {
    const res = await axiosClient.post<NoticeDto>('/notices', payload);
    return res.data;
  },

  async updateNotice(
    noticeId: string,
    payload: { title: string; body: string; audienceRole: string },
  ): Promise<NoticeDto> {
    const res = await axiosClient.put<NoticeDto>(`/notices/${noticeId}`, payload);
    return res.data;
  },

  async deleteNotice(noticeId: string): Promise<void> {
    await axiosClient.delete(`/notices/${noticeId}`);
  },

  async markAsRead(noticeId: string): Promise<void> {
    await axiosClient.post(`/notices/${noticeId}/read`);
  },

  async markAllAsRead(): Promise<{ markedCount: number }> {
    const res = await axiosClient.post<{ markedCount: number }>('/notices/read-all');
    return res.data;
  },
};

