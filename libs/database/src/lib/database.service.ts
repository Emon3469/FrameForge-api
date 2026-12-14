import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { DatabaseHealthMonitor } from './health/health.monitor';
import { DatabaseHealthChecker } from './health/health.checker';

@Injectable()
export class DatabaseHealthService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseHealthService.name);
  private readonly checker: DatabaseHealthChecker;
  private readonly monitor: DatabaseHealthMonitor;

  constructor(@InjectConnection() private readonly connection: Connection) {
    this.checker = new DatabaseHealthChecker(this.connection);
    this.monitor = new DatabaseHealthMonitor(this.checker, 10000);
  }

  async onModuleInit() {
    const connected = await this.waitForConnection(15000);
    if (!connected) {
      this.logger.warn('MongoDB is not connected yet, health monitor will keep checking');
    }
    this.monitor.start();
  }

  onModuleDestroy() {
    this.monitor.stop();
  }

  async checkHealth() {
    return this.monitor.check();
  }

  private waitForConnection(timeoutMs: number): Promise<boolean> {
    return new Promise((resolve) => {
      if (this.connection.readyState === 1) {
        resolve(true);
        return;
      }
      const timer = setTimeout(() => resolve(false), timeoutMs);
      this.connection.once('connected', () => {
        clearTimeout(timer);
        resolve(true);
      });
    });
  }
}
