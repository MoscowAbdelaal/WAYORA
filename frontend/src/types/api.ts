export interface ApiResponse<T> {
  statusCode: number;
  data: T;
  message?: string;
}

export interface ApiError {
  statusCode: number;
  timestamp: string;
  path: string;
  message: string | string[];
  error?: string;
  errors?: Array<{ field: string; messages: string[] }>;
  field?: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginationParams {
  page?: number;
  limit?: number;
  sort?: string;
  order?: 'asc' | 'desc';
}

export interface HealthResponse {
  status: string;
  service: string;
  timestamp: string;
  uptime: number;
  environment: string;
  database: {
    configured: boolean;
    status: string;
  };
}
