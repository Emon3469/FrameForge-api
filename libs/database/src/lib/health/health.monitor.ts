import type { DBHealthCheckResult } from '@FrameForge-api/shared';
import { DatabaseHealthChecker } from './health.checker';

export class DatabaseHealthMonitor {
  private timer?: NodeJS.Timeout;
  private last?: DBHealthCheckResult;
  private failures = 0;
  private readonly MAX_FAILURES = 3;

  constructor(
    private readonly checker: DatabaseHealthChecker,
    private readonly interval = 10000
  ) {}

  start() {
    if (!this.timer) {
      this.timer = setInterval(() => {
        this.check().catch(() => undefined);
      }, this.interval);
      this.timer.unref();
    }
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  async check(): Promise<DBHealthCheckResult> {
    const result = await this.checker.check();

    if (result.status === 'unhealthy') {
      this.failures++;
    } else {
      this.failures = 0;
    }

    if (this.failures >= this.MAX_FAILURES) {
      result.status = 'unhealthy';
      result.errors.push(`${this.failures} consecutive failures`);
    }

    this.last = result;
    return result;
  }

  getLast() {
    return this.last;
  }
}
