import * as winston from 'winston';
import 'winston-daily-rotate-file';
import { utilities as nestWinstonModuleUtilities, WinstonModuleOptions } from 'nest-winston';

const isProduction = process.env['NODE_ENV'] === 'production';

const tsFormat = (): string => {
  const now = new Date();
  const dhakaOffset = 6 * 60 * 60 * 1000;
  const local = new Date(now.getTime() + dhakaOffset);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const day = String(local.getUTCDate()).padStart(2, '0');
  const month = months[local.getUTCMonth()];
  const year = local.getUTCFullYear();
  const hours = String(local.getUTCHours()).padStart(2, '0');
  const minutes = String(local.getUTCMinutes()).padStart(2, '0');
  const seconds = String(local.getUTCSeconds()).padStart(2, '0');

  return `${day}-${month}-${year} ${hours}:${minutes}:${seconds}`;
};

const jsonLineFormat = winston.format.printf(
  ({ timestamp, level, message, context, trace, error, ...metadata }) => {
    const logObject: Record<string, unknown> = {
      '@timestamp': timestamp,
      level,
      message,
      context: context || null,
    };
    if (error) logObject['error'] = error;
    if (trace) logObject['trace'] = trace;
    if (Object.keys(metadata).length > 0) logObject['metadata'] = metadata;
    return JSON.stringify(logObject);
  }
);

const consoleTransport = new winston.transports.Console({
  level: isProduction ? 'info' : 'debug',
  format: winston.format.combine(
    winston.format.timestamp({ format: tsFormat }),
    nestWinstonModuleUtilities.format.nestLike('FrameForge-api', {
      prettyPrint: true,
      colors: true,
    })
  ),
});

const fileInfoTransport = new winston.transports.DailyRotateFile({
  dirname: 'logs',
  filename: 'info-%DATE%.log',
  level: 'info',
  datePattern: 'YYYY-MM-DD',
  zippedArchive: true,
  maxSize: '20m',
  maxFiles: '30d',
  format: winston.format.combine(
    winston.format((info) => (info.level === 'error' ? false : info))(),
    winston.format.timestamp({ format: tsFormat }),
    jsonLineFormat
  ),
});

const fileErrorTransport = new winston.transports.DailyRotateFile({
  dirname: 'logs',
  filename: 'error-%DATE%.log',
  level: 'error',
  datePattern: 'YYYY-MM-DD',
  zippedArchive: true,
  maxSize: '20m',
  maxFiles: '45d',
  format: winston.format.combine(winston.format.timestamp({ format: tsFormat }), jsonLineFormat),
});

export const loggerConfig: WinstonModuleOptions = {
  level: isProduction ? 'info' : 'debug',
  format: winston.format.combine(winston.format.errors({ stack: true })),
  transports: [consoleTransport, fileInfoTransport, fileErrorTransport],
  exceptionHandlers: [fileErrorTransport],
  rejectionHandlers: [fileErrorTransport],
};
