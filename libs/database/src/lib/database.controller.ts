import { Controller, Get } from '@nestjs/common';
import { DatabaseHealthService } from './database.service';
import { Public } from '@FrameForge-api/auth';

@Controller('db-health')
export class DatabaseController {
    constructor(private readonly dbHealthService: DatabaseHealthService) {}

    @Get()
    @Public()
    async healthCheck() {
        const res = await this.dbHealthService.checkHealth();
        return res;
    }
}