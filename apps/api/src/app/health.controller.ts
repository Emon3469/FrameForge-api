import { Controller, Get } from '@nestjs/common';
import type { HealthResponse } from '@nestjs-template/types';
import { Public } from '@FrameForge-api/auth';

@Controller('health')
export class HealthController {
  @Public()
  @Get()
  check(): HealthResponse {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    };
  }
}
