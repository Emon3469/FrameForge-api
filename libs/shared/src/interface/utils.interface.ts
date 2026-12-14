export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  errors?: unknown;
  statusCode: number;
  timestamp: string;
  path: string;
}

export interface SuccessResponse<T> {
  success: true;
  message: string;
  data: T;
  statusCode: number;
  timestamp: string;
  path: string;
}

export interface ValidationError {
  field: string;
  message: string;
}

export interface ErrorResponse {
  success: false;
  message: string;
  error: {
    code: string;
    details?: unknown;
    validationErrors?: ValidationError[];
  };
  statusCode: number;
  timestamp: string;
  path: string;
}

export interface HttpExceptionResponse {
  message?: string | string[];
  error?: string;
  code?: string;
  details?: unknown;
  statusCode?: number;
}

export interface StackFrame {
  function: string;
  file: string;
  line?: number;
  column?: number;
}
