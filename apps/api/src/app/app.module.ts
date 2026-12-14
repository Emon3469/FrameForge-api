import { Module } from '@nestjs/common';
import { LoggerModule } from '@FrameForge-api/logger';
import { AppConfigModule } from '@FrameForge-api/config';
import { DatabaseModule } from '@FrameForge-api/database';
import { AuthModule } from '@FrameForge-api/auth';
import { InventoryModule } from '@FrameForge-api/inventory';
import { ReviewModule } from '@FrameForge-api/review';
import { OrdersModule } from '@FrameForge-api/orders';
import { AdminModule } from '@FrameForge-api/admin';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { HealthController } from './health.controller';

@Module({
  imports: [
    AppConfigModule,
    LoggerModule,
    DatabaseModule,
    AuthModule,
    InventoryModule,
    ReviewModule,
    OrdersModule,
    AdminModule,
  ],
  controllers: [AppController, HealthController],
  providers: [AppService],
})
export class AppModule {}
