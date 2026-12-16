import { Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { AiClientService } from '../ai-client/ai-client.service';
import { AiDataService } from './ai-data.service';
import { JobsService } from './jobs.service';

/** Run the AI jobs on demand (for the demo) and see whether the AI service is connected. */
@ApiTags('jobs (AI)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('regulator', 'admin')
@Controller('jobs')
export class JobsController {
  constructor(
    private readonly jobs: JobsService,
    private readonly ai: AiClientService,
    private readonly data: AiDataService,
  ) {}

  /** GET /api/jobs/status → AI service reachable? models loaded? last job runs, data date */
  @Get('status')
  async status() {
    const health = await this.ai.health();
    return {
      ai: { ...this.ai.status(), reachable: !!health, models: health?.models ?? null },
      asOfDate: await this.data.asOfDate(),
      ...this.jobs.lastRuns(),
    };
  }

  /** POST /api/jobs/forecast/run → forecast every commodity now */
  @Post('forecast/run')
  @HttpCode(200)
  runForecast() {
    return this.jobs.runForecast();
  }

  /** POST /api/jobs/hoarding/run → check every holder for hoarding now */
  @Post('hoarding/run')
  @HttpCode(200)
  runHoarding() {
    return this.jobs.runHoarding();
  }
}
