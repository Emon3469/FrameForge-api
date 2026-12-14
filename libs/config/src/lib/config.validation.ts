import { Logger } from '@nestjs/common';
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  validateSync,
  ValidationError,
} from 'class-validator';

enum Environment {
  Development = 'development',
  Production = 'production',
}

const DURATION_REGEX = /^\d+(s|m|h|d)?$/;

class EnvironmentVariables {
  @IsEnum(Environment, {
    message: 'NODE_ENV must be either production or development',
  })
  NODE_ENV: Environment = Environment.Development;

  @Type(() => Number)
  @IsNumber({}, { message: 'PORT must be a valid number' })
  @Min(1000, { message: 'PORT must be at least 1000' })
  @Max(65535, { message: 'PORT must be less than 65535' })
  PORT: number = 3000;

  @Transform(({ obj }) =>
    typeof obj.ALLOWED_ORIGINS === 'string'
      ? obj.ALLOWED_ORIGINS.split(',')
          .map((origin: string) => origin.trim())
          .filter(Boolean)
      : []
  )
  @IsArray()
  @ArrayNotEmpty({ message: 'ALLOWED_ORIGINS must contain at least one origin' })
  @IsString({ each: true })
  @Matches(/^(https?:\/\/.+|\*)$/, {
    each: true,
    message: 'ALLOWED_ORIGINS must be a comma separated list of http(s) URLs',
  })
  ALLOWED_ORIGINS!: string[];

  @IsUrl({ require_tld: false }, { message: 'APP_URL must be a valid URL' })
  APP_URL!: string;

  @IsUrl({ require_tld: false }, { message: 'FRONTEND_URL must be a valid URL' })
  FRONTEND_URL!: string;

  @IsString({ message: 'DB_URL must be a valid string' })
  @IsNotEmpty({ message: 'DB_URL is required' })
  DB_URL!: string;

  @IsString({ message: 'DB_NAME must be a valid string' })
  @IsNotEmpty({ message: 'DB_NAME is required' })
  DB_NAME!: string;

  @Type(() => Number)
  @IsNumber({}, { message: 'POOL_SIZE must be a number' })
  @Min(1, { message: 'POOL_SIZE must be at least 1' })
  @Max(100, { message: 'POOL_SIZE must be at most 100' })
  POOL_SIZE: number = 10;

  @IsString({ message: 'GOOGLE_CLIENT_ID must be a valid string' })
  @IsNotEmpty({ message: 'GOOGLE_CLIENT_ID is required' })
  GOOGLE_CLIENT_ID!: string;

  @IsOptional()
  @IsString()
  GOOGLE_CLIENT_SECRET?: string;

  @IsOptional()
  @IsString()
  GOOGLE_CALLBACK_URL?: string;

  @IsString({ message: 'JWT_ACCESS_TOKEN_SECRET must be a valid string' })
  @IsNotEmpty({ message: 'JWT_ACCESS_TOKEN_SECRET is required' })
  JWT_ACCESS_TOKEN_SECRET!: string;

  @Matches(DURATION_REGEX, {
    message: 'JWT_ACCESS_TOKEN_EXPIRES_IN must look like 15m, 1h, 7d or 900',
  })
  JWT_ACCESS_TOKEN_EXPIRES_IN: string = '15m';

  @IsString({ message: 'JWT_REFRESH_TOKEN_SECRET must be a valid string' })
  @IsNotEmpty({ message: 'JWT_REFRESH_TOKEN_SECRET is required' })
  JWT_REFRESH_TOKEN_SECRET!: string;

  @Matches(DURATION_REGEX, {
    message: 'JWT_REFRESH_TOKEN_EXPIRES_IN must look like 15m, 1h, 7d or 900',
  })
  JWT_REFRESH_TOKEN_EXPIRES_IN: string = '7d';

  @IsString({ message: 'CLOUDINARY_CLOUD_NAME must be a valid string' })
  @IsNotEmpty({ message: 'CLOUDINARY_CLOUD_NAME is required' })
  CLOUDINARY_CLOUD_NAME!: string;

  @IsString({ message: 'CLOUDINARY_API_KEY must be a valid string' })
  @IsNotEmpty({ message: 'CLOUDINARY_API_KEY is required' })
  CLOUDINARY_API_KEY!: string;

  @IsString({ message: 'CLOUDINARY_API_SECRET must be a valid string' })
  @IsNotEmpty({ message: 'CLOUDINARY_API_SECRET is required' })
  CLOUDINARY_API_SECRET!: string;

  @IsString({ message: 'SSLCOMMERZ_STORE_ID must be a valid string' })
  @IsNotEmpty({ message: 'SSLCOMMERZ_STORE_ID is required' })
  SSLCOMMERZ_STORE_ID!: string;

  @IsString({ message: 'SSLCOMMERZ_STORE_PASSWORD must be a valid string' })
  @IsNotEmpty({ message: 'SSLCOMMERZ_STORE_PASSWORD is required' })
  SSLCOMMERZ_STORE_PASSWORD!: string;

  @Transform(({ obj }) => String(obj.SSLCOMMERZ_IS_LIVE ?? 'false').trim().toLowerCase() === 'true')
  @IsBoolean({ message: 'SSLCOMMERZ_IS_LIVE must be true or false' })
  SSLCOMMERZ_IS_LIVE: boolean = false;
}

export type ValidatedEnv = EnvironmentVariables;

const logger = new Logger('ConfigValidation');

function formatValidationErrors(errors: ValidationError[]): string {
  return errors
    .map((err) => {
      const messages = Object.values(err.constraints || {});
      return ` ✗ ${err.property}: ${messages.join(', ')}`;
    })
    .join('\n');
}

export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const cleanConfig = Object.entries(config).reduce((acc, [key, value]) => {
    acc[key] = value === '' ? undefined : value;
    return acc;
  }, {} as Record<string, unknown>);

  const validatedConfig = plainToInstance(EnvironmentVariables, cleanConfig, {
    exposeDefaultValues: true,
  });

  const errors = validateSync(validatedConfig, { skipMissingProperties: false });

  if (errors.length > 0) {
    const formattedErrors = formatValidationErrors(errors);
    logger.error(`Environment variable validation failed:\n${formattedErrors}`);
    throw new Error(
      `Invalid environment configuration. Fix the variables above in your .env file.\n${formattedErrors}`
    );
  }

  logger.log('✓ Environment variables validated successfully');
  return { ...cleanConfig, ...validatedConfig };
}
