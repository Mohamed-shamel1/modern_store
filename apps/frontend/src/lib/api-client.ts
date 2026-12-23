import { APP_METADATA } from '@modern-store/shared-config';
import type { ApiErrorResponse } from '@modern-store/shared-types';

export function getLocalApiBaseUrl(): string {
  return (
    import.meta.env.VITE_LOCAL_API_URL ||
    `http://${APP_METADATA.defaultApiHost}:${APP_METADATA.defaultApiPort}${APP_METADATA.apiBasePath}`
  );
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly messageAr: string;

  constructor(status: number, code: string, messageAr: string) {
    super(messageAr);
    this.status = status;
    this.code = code;
    this.messageAr = messageAr;
  }
}

export async function apiRequest<T>(
  path: string,
  options?: RequestInit & { token?: string | null },
): Promise<T> {
  const headers = new Headers(options?.headers);
  headers.set('Content-Type', 'application/json');
  if (options?.token) {
    headers.set('Authorization', `Bearer ${options.token}`);
  }

  const response = await fetch(`${getLocalApiBaseUrl()}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let payload: ApiErrorResponse | null = null;
    try {
      payload = (await response.json()) as ApiErrorResponse;
    } catch {
      payload = null;
    }
    throw new ApiClientError(
      response.status,
      payload?.code ?? `HTTP_${response.status}`,
      payload?.messageAr ?? 'تعذر إتمام الطلب — تأكد من تشغيل الخادم المحلي',
    );
  }

  return (await response.json()) as T;
}
