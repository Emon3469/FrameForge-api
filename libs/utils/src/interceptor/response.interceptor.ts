import { CallHandler, ExecutionContext, HttpStatus, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import type { Request, Response } from 'express';
import type { AppLogger } from '@FrameForge-api/logger';
import type { SuccessResponse } from '@FrameForge-api/shared';

@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<T, SuccessResponse<T> | T> {
  constructor(private readonly logger: AppLogger) {}

  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<SuccessResponse<T> | T> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const ctx = context.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const { method, originalUrl, ip, headers } = request;
    const userAgent = headers['user-agent'] || 'unknown';
    const user = (request as Request & { user?: { id?: string } }).user;
    const controller = context.getClass().name;
    const handler = context.getHandler().name;
    const startTime = Date.now();

    return next.handle().pipe(
      map((data) => {
        const statusCode = response.statusCode || HttpStatus.OK;
        const duration = Date.now() - startTime;

        this.logger.logWithMetadata(
          `✓ ${method} ${originalUrl} ${statusCode} - ${duration}ms`,
          {
            method,
            url: originalUrl,
            statusCode,
            duration: `${duration}ms`,
            userId: user?.id,
            ip: (headers['x-forwarded-for'] as string) || ip,
            userAgent,
            controller,
            handler,
          },
          'HTTP'
        );

        if (response.headersSent) {
          return data;
        }

        const isAlreadyWrapped =
          data !== null &&
          typeof data === 'object' &&
          'success' in (data as object) &&
          'statusCode' in (data as object) &&
          'message' in (data as object);

        if (isAlreadyWrapped) {
          const wrapped = data as unknown as SuccessResponse<unknown>;
          wrapped.path = wrapped.path || originalUrl;
          wrapped.timestamp = wrapped.timestamp || new Date().toISOString();
          wrapped.statusCode = statusCode;
          return data;
        }

        const successResponse: SuccessResponse<T> = {
          success: true,
          message: 'Request successful',
          data,
          statusCode,
          timestamp: new Date().toISOString(),
          path: originalUrl,
        };
        return successResponse;
      })
    );
  }
}
