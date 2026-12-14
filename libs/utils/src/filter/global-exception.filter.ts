import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Error as MongooseError, mongo } from 'mongoose';
import type { AppLogger } from '@FrameForge-api/logger';
import type { ErrorResponse } from '@FrameForge-api/shared';
import { parseStackTrace } from '../lib/stack-trace-parser';
import { handleHttpError } from './handler/http-error.handler';
import { handleMongooseValidationError } from './handler/validation-error.handler';
import { handleMongooseCastError } from './handler/mongoose-cast-error.handler';
import { handleMongoError } from './handler/mongo-error.handler';
import { handleGenericError } from './handler/generic-error.handler';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: AppLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const path = request.url;
    const errorResponse = this.resolveError(exception, path);

    const metadata: Record<string, unknown> = {
      statusCode: errorResponse.statusCode,
      errorCode: errorResponse.error.code,
      path,
      method: request.method,
      timestamp: errorResponse.timestamp,
    };

    if (process.env['NODE_ENV'] === 'development') {
      if (exception instanceof Error) {
        const stackTrace = parseStackTrace(exception, 3);
        if (stackTrace.length > 0) metadata['trace'] = stackTrace;
      }
      if (errorResponse.error.details) metadata['details'] = errorResponse.error.details;
      if (errorResponse.error.validationErrors) {
        metadata['validationErrors'] = errorResponse.error.validationErrors;
      }
    }

    const logMessage = `${request.method} ${path} - ${errorResponse.statusCode} - ${errorResponse.message}`;
    const error = exception instanceof Error ? exception : new Error(String(exception));
    this.logger.errorWithMetadata(logMessage, error, metadata, 'HTTP');

    if (response.headersSent) {
      return;
    }
    response.status(errorResponse.statusCode).json(errorResponse);
  }

  private resolveError(exception: unknown, path: string): ErrorResponse {
    if (exception instanceof HttpException) {
      return handleHttpError(exception, path);
    }
    if (exception instanceof MongooseError.ValidationError) {
      return handleMongooseValidationError(exception, path);
    }
    if (exception instanceof MongooseError.CastError) {
      return handleMongooseCastError(exception, path);
    }
    if (exception instanceof mongo.MongoError) {
      return handleMongoError(exception, path);
    }
    return handleGenericError(exception, path);
  }
}
