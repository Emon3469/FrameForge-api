import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AppConfig,
  AuthConfig,
  CloudinaryConfig,
  DBConfig,
  PaymentConfig,
} from '@FrameForge-api/shared';

@Injectable()
export class AppConfigService {
  constructor(private readonly configService: ConfigService) {}

  get appConfig(): AppConfig {
    return {
      nodeEnv: this.configService.getOrThrow<'development' | 'production'>('NODE_ENV'),
      port: Number(this.configService.getOrThrow('PORT')),
      allowedOrigins: this.configService.getOrThrow<string[]>('ALLOWED_ORIGINS'),
      appUrl: this.trimSlash(this.configService.getOrThrow<string>('APP_URL')),
      frontendUrl: this.trimSlash(this.configService.getOrThrow<string>('FRONTEND_URL')),
    };
  }

  get dbConfig(): DBConfig {
    return {
      dbName: this.configService.getOrThrow<string>('DB_NAME'),
      dbUrl: this.configService.getOrThrow<string>('DB_URL'),
      poolSize: Number(this.configService.getOrThrow('POOL_SIZE')),
    };
  }

  get authConfig(): AuthConfig {
    return {
      clientId: this.configService.getOrThrow<string>('GOOGLE_CLIENT_ID'),
      clientSecret: this.configService.get<string>('GOOGLE_CLIENT_SECRET'),
      callbackUrl: this.configService.get<string>('GOOGLE_CALLBACK_URL'),
      jwtAccessTokenSecret: this.configService.getOrThrow<string>('JWT_ACCESS_TOKEN_SECRET'),
      jwtRefreshTokenSecret: this.configService.getOrThrow<string>('JWT_REFRESH_TOKEN_SECRET'),
      jwtAccessTokenExpiresIn: this.durationToSeconds(
        this.configService.getOrThrow<string>('JWT_ACCESS_TOKEN_EXPIRES_IN')
      ),
      jwtRefreshTokenExpiresIn: this.durationToSeconds(
        this.configService.getOrThrow<string>('JWT_REFRESH_TOKEN_EXPIRES_IN')
      ),
    };
  }

  get cloudinaryConfig(): CloudinaryConfig {
    return {
      cloudName: this.configService.getOrThrow<string>('CLOUDINARY_CLOUD_NAME'),
      cloudinaryApiKey: this.configService.getOrThrow<string>('CLOUDINARY_API_KEY'),
      cloudinaryApiSecret: this.configService.getOrThrow<string>('CLOUDINARY_API_SECRET'),
    };
  }

  get paymentConfig(): PaymentConfig {
    const isLive = this.configService.get<boolean | string>('SSLCOMMERZ_IS_LIVE');
    return {
      storeId: this.configService.getOrThrow<string>('SSLCOMMERZ_STORE_ID'),
      storePassword: this.configService.getOrThrow<string>('SSLCOMMERZ_STORE_PASSWORD'),
      isLive: isLive === true || String(isLive).toLowerCase() === 'true',
    };
  }

  get isDevelopment(): boolean {
    return this.appConfig.nodeEnv === 'development';
  }

  get isProduction(): boolean {
    return this.appConfig.nodeEnv === 'production';
  }

  private trimSlash(url: string): string {
    return url.replace(/\/+$/, '');
  }

  private durationToSeconds(value: string): number {
    const match = /^(\d+)(s|m|h|d)?$/.exec(String(value).trim());
    if (!match) {
      throw new Error(`Invalid duration "${value}". Use values like 900, 15m, 1h or 7d.`);
    }
    const amount = parseInt(match[1], 10);
    const multipliers: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
    return amount * multipliers[match[2] ?? 's'];
  }
}
