import { HttpStatus } from '@nestjs/common';
import type { Error as MongooseError } from 'mongoose';
import type { ErrorResponse } from '@FrameForge-api/shared';

export function handleMongooseCastError(
  exception: MongooseError.CastError,
  path: string
): ErrorResponse {
  return {
    success: false,
    message: `Invalid value for field '${exception.path}': ${String(exception.value)}`,
    statusCode: HttpStatus.BAD_REQUEST,
    path,
    timestamp: new Date().toISOString(),
    error: {
      code: 'INVALID_ID',
      details: { field: exception.path, value: exception.value },
    },
  };
}
