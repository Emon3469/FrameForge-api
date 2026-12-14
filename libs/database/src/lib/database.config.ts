import { Logger } from '@nestjs/common';
import type { MongooseModuleFactoryOptions } from '@nestjs/mongoose';
import type { AppConfigService } from '@FrameForge-api/config';

export function buildMongoConfig(config: AppConfigService): MongooseModuleFactoryOptions {
  const logger = new Logger('DatabaseConfig');
  const { dbUrl, dbName, poolSize } = config.dbConfig;
  const isProduction = config.isProduction;

  logger.log(`Connecting to "${dbName}" at ${dbUrl.replace(/\/\/[^@/]*@/, '//***:***@')}`);

  return {
    uri: dbUrl,
    dbName,
    serverSelectionTimeoutMS: isProduction ? 30000 : 5000,
    socketTimeoutMS: 45000,
    connectTimeoutMS: 10000,
    maxPoolSize: poolSize,
    minPoolSize: Math.floor(poolSize * 0.2),
    retryAttempts: 5,
    retryDelay: 2000,
    autoIndex: true,
    autoCreate: true,
    monitorCommands: isProduction,
    readPreference: 'primaryPreferred',
    w: 'majority',
  };
}
