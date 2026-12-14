import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { AppLogger } from '@FrameForge-api/logger';
import { AppConfigService } from '@FrameForge-api/config';
import { GlobalExceptionFilter, ResponseInterceptor } from '@FrameForge-api/utils';
import { JwtAuthGuard } from '@FrameForge-api/auth';
import { API_PREFIX } from '@FrameForge-api/shared';
import { AppModule } from './app/app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });

  const logger = app.get(AppLogger);
  app.useLogger(logger);

  const config = app.get(AppConfigService);
  const { allowedOrigins, port, nodeEnv } = config.appConfig;

  app.set('trust proxy', 1);
  app.setGlobalPrefix(API_PREFIX);
  app.use(cookieParser());

  app.enableCors({
    credentials: true,
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const allowAll = nodeEnv !== 'production' && allowedOrigins.includes('*');
      callback(null, allowAll || allowedOrigins.includes(origin));
    },
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    })
  );

  app.useGlobalFilters(new GlobalExceptionFilter(logger));
  app.useGlobalInterceptors(new ResponseInterceptor(logger));
  app.useGlobalGuards(new JwtAuthGuard(app.get(Reflector)));
  app.enableShutdownHooks();

  await app.listen(port);
  logger.log(`Application is running on: http://localhost:${port}/${API_PREFIX}`, 'Bootstrap');
}

bootstrap().catch((error) => {
  console.error('Failed to start the application:', error);
  process.exit(1);
});
