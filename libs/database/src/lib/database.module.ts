import { Logger, Module, OnModuleInit } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { AppConfigService } from '@FrameForge-api/config';
import { buildMongoConfig } from './database.config';
import { setUpMongoDbConnection } from './database.connection';
import { DatabaseController } from './database.controller';
import { DatabaseHealthService } from './database.service';

@Module({
  imports: [
    MongooseModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        ...buildMongoConfig(config),
        connectionFactory: (connection: Connection) =>
          setUpMongoDbConnection(connection, config.dbConfig.dbName, config.isProduction),
      }),
    }),
  ],
  controllers: [DatabaseController],
  providers: [DatabaseHealthService],
  exports: [MongooseModule, DatabaseHealthService],
})
export class DatabaseModule implements OnModuleInit {
  private readonly logger = new Logger(DatabaseModule.name);

  onModuleInit() {
    this.logger.log('DatabaseModule initialized');
  }
}
