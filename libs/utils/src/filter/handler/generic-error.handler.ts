import { HttpStatus } from '@nestjs/common';
import type { ErrorResponse } from '@FrameForge-api/shared';

export function handleGenericError(exception: unknown, path: string): ErrorResponse {
  const details = exception instanceof Error ? exception.message : 'Unknown error';
  return {
    success: false,
    message: 'Internal Server Error',
    statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
    path,
    timestamp: new Date().toISOString(),
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      details: process.env['NODE_ENV'] === 'development' ? details : undefined,
    },
  };
}
