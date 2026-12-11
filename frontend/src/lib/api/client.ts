import { env } from '../config/env';
import { ApiError } from '../../types/api';

interface RequestOptions extends RequestInit {
  params?: Record<string, string | number | boolean | undefined>;
}

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  private buildUrl(path: string, params?: Record<string, string | number | boolean | undefined>): string {
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const url = new URL(`${this.baseUrl}${cleanPath}`);

    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          url.searchParams.append(key, String(value));
        }
      });
    }

    return url.toString();
  }

  private async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const { params, headers, ...rest } = options;
    const url = this.buildUrl(path, params);

    const isFormData = typeof FormData !== 'undefined' && rest.body instanceof FormData;
    const defaultHeaders: Record<string, string> = {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      Accept: 'application/json',
    };

    const config: RequestInit = {
      ...rest,
      headers: {
        ...defaultHeaders,
        ...(headers as Record<string, string>),
      },
      // Include credentials to automatically send/receive httpOnly auth cookies (ACC-19)
      credentials: 'include',
    };

    try {
      const response = await fetch(url, config);

      if (!response.ok) {
        if (response.status === 401 && !/^\/auth\/(?:login|register|logout|refresh|me)$/.test(path)) {
          if (typeof window !== 'undefined') window.dispatchEvent(new Event('wayora:session-expired'));
        }
        let errorData: Partial<ApiError>;
        try {
          errorData = await response.json();
        } catch {
          errorData = {
            statusCode: response.status,
            message: response.statusText || 'API request failed',
          };
        }

        const error: ApiError = {
          statusCode: errorData.statusCode || response.status,
          timestamp: errorData.timestamp || new Date().toISOString(),
          path: errorData.path || path,
          message: errorData.message || 'An error occurred during request',
          error: errorData.error,
          errors: errorData.errors,
          field: errorData.field,
        };

        throw error;
      }

      // Return empty response for 204 No Content
      if (response.status === 204) {
        return {} as T;
      }

      return (await response.json()) as T;
    } catch (err) {
      if ((err as ApiError).statusCode) {
        throw err;
      }
      throw {
        statusCode: 0,
        timestamp: new Date().toISOString(),
        path,
        message: err instanceof Error ? err.message : 'Network error or backend unreachable',
      } as ApiError;
    }
  }

  public get<T>(path: string, params?: Record<string, string | number | boolean | undefined>, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, { ...options, method: 'GET', params });
  }

  public post<T>(path: string, data?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, {
      ...options,
      method: 'POST',
      body: data ? JSON.stringify(data) : undefined,
    });
  }

  public postFormData<T>(path: string, formData: FormData, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, {
      ...options,
      method: 'POST',
      body: formData,
    });
  }

  public put<T>(path: string, data?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, {
      ...options,
      method: 'PUT',
      body: data ? JSON.stringify(data) : undefined,
    });
  }

  public patch<T>(path: string, data?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, {
      ...options,
      method: 'PATCH',
      body: data ? JSON.stringify(data) : undefined,
    });
  }

  public delete<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, { ...options, method: 'DELETE' });
  }

  /** Binary downloads still share the same base URL, cookie credentials, and error contract. */
  public async getBlob(path: string, options: RequestOptions = {}): Promise<Blob> {
    const { params, headers, ...rest } = options;
    const url = this.buildUrl(path, params);
    try {
      const response = await fetch(url, {
        ...rest,
        method: 'GET',
        headers: { Accept: 'application/octet-stream', ...(headers as Record<string, string>) },
        credentials: 'include',
      });
      if (!response.ok) {
        let details: Partial<ApiError> = {};
        try { details = await response.json() as ApiError; } catch { /* Keep the HTTP response status. */ }
        if (response.status === 401 && typeof window !== 'undefined') window.dispatchEvent(new Event('wayora:session-expired'));
        throw {
          statusCode: details.statusCode ?? response.status,
          timestamp: details.timestamp ?? new Date().toISOString(),
          path: details.path ?? path,
          message: details.message ?? 'The download could not be completed.',
        } satisfies ApiError;
      }
      return await response.blob();
    } catch (cause) {
      if ((cause as ApiError).statusCode) throw cause;
      throw { statusCode: 0, timestamp: new Date().toISOString(), path, message: cause instanceof Error ? cause.message : 'Network error or backend unreachable' } satisfies ApiError;
    }
  }

  /** Multipart upload. The browser sets the boundary; a JSON content type would drop the file. */
  public async sendForm<T>(path: string, method: 'POST' | 'PATCH', body: FormData): Promise<T> {
    const url = this.buildUrl(path);
    const response = await fetch(url, { method, body, credentials: 'include', headers: { Accept: 'application/json' } });
    if (!response.ok) {
      if (response.status === 401 && typeof window !== 'undefined') window.dispatchEvent(new Event('wayora:session-expired'));
      let errorData: Partial<ApiError> = {};
      try {
        errorData = await response.json();
      } catch {
        errorData = { message: response.statusText || 'API request failed' };
      }
      throw {
        statusCode: errorData.statusCode || response.status,
        timestamp: errorData.timestamp || new Date().toISOString(),
        path: errorData.path || path,
        message: errorData.message || 'An error occurred during request',
        error: errorData.error,
        errors: errorData.errors,
        field: errorData.field,
      } satisfies ApiError;
    }
    if (response.status === 204) return {} as T;
    return (await response.json()) as T;
  }
}

export const apiClient = new ApiClient(env.apiUrl);

