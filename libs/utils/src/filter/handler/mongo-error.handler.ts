import { HttpStatus } from '@nestjs/common';
import type { mongo } from 'mongoose';
import type { ErrorResponse } from '@FrameForge-api/shared';

export function handleMongoError(exception: mongo.MongoError, path: string): ErrorResponse {
  const isDuplicate = exception.code === 11000;
  const keyPattern = (exception as mongo.MongoError & { keyPattern?: Record<string, number> })
    .keyPattern;

  return {
    success: false,
    message: isDuplicate ? 'Resource already exists' : 'Database Error',
    statusCode: isDuplicate ? HttpStatus.CONFLICT : HttpStatus.INTERNAL_SERVER_ERROR,
    path,
    timestamp: new Date().toISOString(),
    error: {
      code: isDuplicate ? 'DUPLICATE_KEY_ERROR' : 'DATABASE_ERROR',
      ...(isDuplicate && keyPattern && { details: { field: Object.keys(keyPattern)[0] } }),
    },
  };
}
