import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { ApiError } from '../types/common';

function resolveApiBaseUrl(): string {
  const stripQuotes = (s: string) => s.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  const rawEnv = import.meta.env.VITE_API_BASE_URL;
  if (typeof rawEnv !== 'string') return '/api/v1';

  let raw = stripQuotes(rawEnv).replace(/^(?:VITE_API_BASE_URL)?\s*=+\s*/i, '');
  raw = stripQuotes(raw);
  if (!raw) return '/api/v1';

  const isLocalDotNetDefault =
    /^https?:\/\/(localhost|127\.0\.0\.1):(5000|5001|7001|7000)(\/|$)/i.test(raw);
  if (
    isLocalDotNetDefault &&
    typeof window !== 'undefined' &&
    !['5000', '5001', '7000', '7001'].includes(window.location.port)
  ) {
    return '/api/v1';
  }

  if (raw.startsWith('/')) {
    return raw.replace(/\/+$/, '') || '/api/v1';
  }

  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      if (
        typeof window !== 'undefined' &&
        parsed.origin === window.location.origin &&
        (parsed.pathname === '' || parsed.pathname === '/')
      ) {
        return '/api/v1';
      }
      return parsed.toString().replace(/\/+$/, '');
    } catch {
      return '/api/v1';
    }
  }

  return '/api/v1';
}

const API_BASE_URL = resolveApiBaseUrl();

let inMemoryAccessToken: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;
let inFlightRefreshPromise: Promise<{ accessToken: string; expiresAt: string; user: unknown }> | null = null;

export function setAccessToken(token: string | null) {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function registerUnauthorizedHandler(handler: () => void) {
  onUnauthorizedCallback = handler;
}

export const axiosClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  },
});

export function refreshSessionOnce<T = { accessToken: string; expiresAt: string; user: unknown }>(): Promise<T> {
  if (!inFlightRefreshPromise) {
    inFlightRefreshPromise = axiosClient
      .post<{ accessToken: string; expiresAt: string; user: unknown }>('/auth/refresh')
      .then((res) => {
        if (res.data?.accessToken) {
          setAccessToken(res.data.accessToken);
        }
        return res.data;
      })
      .finally(() => {
        inFlightRefreshPromise = null;
      });
  }
  return inFlightRefreshPromise as Promise<T>;
}

axiosClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (inMemoryAccessToken && config.headers) {
    config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }
  return config;
});

interface RetryableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

axiosClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalConfig = error.config as RetryableConfig | undefined;

    if (
      error.response?.status === 401 &&
      originalConfig &&
      !originalConfig._retry &&
      !originalConfig.url?.includes('/auth/login') &&
      !originalConfig.url?.includes('/auth/refresh')
    ) {
      originalConfig._retry = true;
      try {
        const refreshed = await refreshSessionOnce<{ accessToken: string }>();
        const nextToken = refreshed.accessToken;
        if (originalConfig.headers) {
          originalConfig.headers.Authorization = `Bearer ${nextToken}`;
        }
        return axiosClient(originalConfig);
      } catch (refreshErr) {
        const normalized = normalizeApiError(refreshErr);
        const isAuthFailure =
          normalized.status === 401 ||
          (normalized.status === 403 &&
            (normalized.code === 'ACCOUNT_SUSPENDED' ||
              normalized.code === 'SCHOOL_SUSPENDED' ||
              normalized.code === 'MAINTENANCE_MODE'));
        if (isAuthFailure) {
          setAccessToken(null);
          onUnauthorizedCallback?.();
        }
        return Promise.reject(normalized);
      }
    }

    return Promise.reject(normalizeApiError(error));
  },
);

export function normalizeApiError(error: unknown): ApiError {
  if (axios.isAxiosError(error)) {
    if (!error.response) {
      return {
        status: 0,
        code: 'API_UNAVAILABLE',
        message:
          'Unable to reach the backend API server. Please ensure the server is running and try again.',
        isNetworkError: true,
      };
    }

    const data = error.response.data as
      | { message?: string; title?: string; code?: string; errors?: Record<string, string[]> }
      | undefined;

    return {
      status: error.response.status,
      code: data?.code || `HTTP_${error.response.status}`,
      message:
        data?.message ||
        data?.title ||
        error.message ||
        'Request failed with an unexpected server error.',
      details: data?.errors,
    };
  }

  return {
    status: 500,
    code: 'UNKNOWN_ERROR',
    message: error instanceof Error ? error.message : 'An unexpected error occurred.',
  };
}
