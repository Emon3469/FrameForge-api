import { HttpException } from '@nestjs/common';
import type { ErrorResponse, HttpExceptionResponse } from '@FrameForge-api/shared';

export function handleHttpError(exception: HttpException, path: string): ErrorResponse {
  const statusCode = exception.getStatus();
  const raw = exception.getResponse();
  const response: HttpExceptionResponse =
    typeof raw === 'string' ? { message: raw } : (raw as HttpExceptionResponse);
  const isValidationError = Array.isArray(response.message);

  const message = isValidationError
    ? 'Validation Failed'
    : typeof response.message === 'string'
      ? response.message
      : exception.message;

  const code = (response.code || response.error || 'HTTP_EXCEPTION')
    .toString()
    .toUpperCase()
    .replace(/\s+/g, '_');

  return {
    success: false,
    message,
    statusCode,
    path,
    timestamp: new Date().toISOString(),
    error: {
      code,
      ...(response.details !== undefined && { details: response.details }),
      ...(isValidationError && {
        validationErrors: (response.message as string[]).map((msg) => ({
          field: msg.split(' ')[0],
          message: msg,
        })),
      }),
    },
  };
}
