import { Inject, Injectable, LoggerService as NestLoggerService } from '@nestjs/common';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import type { Logger } from 'winston';

@Injectable()
export class AppLogger implements NestLoggerService {
  private context?: string;

  constructor(@Inject(WINSTON_MODULE_PROVIDER) private readonly winstonLogger: Logger) {}

  setContext(context: string) {
    this.context = context;
  }

  private ctx(context?: string): string {
    return context || this.context || 'Application';
  }

  log(message: unknown, context?: string) {
    this.winstonLogger.info(this.stringify(message), { context: this.ctx(context) });
  }

  error(message: unknown, trace?: string | Error, context?: string) {
    if (trace instanceof Error) {
      this.winstonLogger.error(this.stringify(message), {
        context: this.ctx(context),
        trace: trace.stack,
        error: { name: trace.name, message: trace.message },
      });
      return;
    }
    this.winstonLogger.error(this.stringify(message), { context: this.ctx(context), trace });
  }

  warn(message: unknown, context?: string) {
    this.winstonLogger.warn(this.stringify(message), { context: this.ctx(context) });
  }

  debug(message: unknown, context?: string) {
    this.winstonLogger.debug(this.stringify(message), { context: this.ctx(context) });
  }

  verbose(message: unknown, context?: string) {
    this.winstonLogger.verbose(this.stringify(message), { context: this.ctx(context) });
  }

  logWithMetadata(message: string, metadata: Record<string, unknown>, context?: string) {
    this.winstonLogger.info(message, { context: this.ctx(context), ...metadata });
  }

  errorWithMetadata(
    message: string,
    error: Error,
    metadata: Record<string, unknown>,
    context?: string
  ) {
    this.winstonLogger.error(message, {
      context: this.ctx(context),
      trace: error.stack,
      error: { name: error.name, message: error.message },
      ...metadata,
    });
  }

  private stringify(message: unknown): string {
    if (typeof message === 'string') return message;
    if (message instanceof Error) return message.message;
    try {
      return JSON.stringify(message);
    } catch {
      return String(message);
    }
  }
}
