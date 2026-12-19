import { axiosClient } from '../lib/axiosClient';
import type { AuthResponseDto, LoginRequestDto, UserProfile } from '../types/auth';

export const authService = {
  async login(payload: LoginRequestDto): Promise<AuthResponseDto> {
    const res = await axiosClient.post<AuthResponseDto>('/auth/login', payload);
    return res.data;
  },

  async refresh(): Promise<AuthResponseDto> {
    const res = await axiosClient.post<AuthResponseDto>('/auth/refresh');
    return res.data;
  },

  async logout(): Promise<void> {
    await axiosClient.post('/auth/logout');
  },

  async getMe(): Promise<UserProfile> {
    const res = await axiosClient.get<UserProfile>('/auth/me');
    return res.data;
  },

  async updateMyPhoto(photoUrl: string | null): Promise<UserProfile> {
    const res = await axiosClient.patch<UserProfile>('/auth/me/photo', { photoUrl });
    return res.data;
  },

  async changePassword(payload: {
    currentPassword: string;
    newPassword: string;
  }): Promise<AuthResponseDto | void> {
    const res = await axiosClient.post<AuthResponseDto>('/auth/change-password', payload);
    return res.data;
  },
};
