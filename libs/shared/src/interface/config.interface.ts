export interface AppConfig {
  nodeEnv: 'development' | 'production';
  port: number;
  allowedOrigins: string[];
  appUrl: string;
  frontendUrl: string;
}

export interface DBConfig {
  dbName: string;
  dbUrl: string;
  poolSize: number;
}

export interface AuthConfig {
  clientId: string;
  clientSecret?: string;
  callbackUrl?: string;
  jwtAccessTokenSecret: string;
  jwtRefreshTokenSecret: string;
  jwtAccessTokenExpiresIn: number;
  jwtRefreshTokenExpiresIn: number;
}

export interface CloudinaryConfig {
  cloudName: string;
  cloudinaryApiKey: string;
  cloudinaryApiSecret: string;
}

export interface PaymentConfig {
  storeId: string;
  storePassword: string;
  isLive: boolean;
}
