import { HttpStatus } from '@nestjs/common';
import type { Error as MongooseError } from 'mongoose';
import type { ErrorResponse } from '@FrameForge-api/shared';

export function handleMongooseValidationError(
  exception: MongooseError.ValidationError,
  path: string
): ErrorResponse {
  const validationErrors = Object.values(exception.errors).map((error) => ({
    field: error.path,
    message: error.message,
  }));

  return {
    success: false,
    message: 'Validation failed',
    statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
    path,
    timestamp: new Date().toISOString(),
    error: {
      code: 'VALIDATION_ERROR',
      validationErrors,
    },
  };
}
