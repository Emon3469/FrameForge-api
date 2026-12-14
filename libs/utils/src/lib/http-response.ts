import { HttpStatus } from '@nestjs/common';
import type { ApiResponse } from '@FrameForge-api/shared';

export class HttpResponseUtil {
  private static createResponse<T>(
    success: boolean,
    message: string,
    statusCode: HttpStatus,
    data?: T,
    errors?: unknown,
    path?: string
  ): ApiResponse<T> {
    return {
      success,
      message,
      data,
      errors,
      statusCode,
      timestamp: new Date().toISOString(),
      path: path || '',
    };
  }

  static success<T>(data: T, message = 'Success', path?: string): ApiResponse<T> {
    return this.createResponse<T>(true, message, HttpStatus.OK, data, undefined, path);
  }

  static created<T>(data: T, message = 'Resource created successfully', path?: string): ApiResponse<T> {
    return this.createResponse<T>(true, message, HttpStatus.CREATED, data, undefined, path);
  }

  static updated<T>(data: T, message = 'Resource updated successfully', path?: string): ApiResponse<T> {
    return this.createResponse<T>(true, message, HttpStatus.OK, data, undefined, path);
  }

  static deleted<T = null>(data: T = null as T, message = 'Resource deleted successfully', path?: string): ApiResponse<T> {
    return this.createResponse<T>(true, message, HttpStatus.OK, data, undefined, path);
  }
}
