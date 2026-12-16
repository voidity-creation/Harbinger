import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { JobsService } from './jobs.service';

/**
 * Starts the AI jobs automatically: once shortly after the API starts, then every
 * JOBS_INTERVAL_MINUTES (default 60). Set JOBS_ENABLED=false in backend/.env to turn
 * the timer off (the "run now" endpoints still work).
 * Plain timers, no extra package needed.
 */
@Injectable()
export class JobsScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(JobsScheduler.name);
  private firstRun?: NodeJS.Timeout;
  private repeat?: NodeJS.Timeout;

  constructor(private readonly jobs: JobsService) {}

  onApplicationBootstrap() {
    if (process.env.JOBS_ENABLED === 'false') {
      this.logger.log('AI jobs timer is off (JOBS_ENABLED=false). Use POST /api/jobs/forecast/run to run by hand.');
      return;
    }
    const minutes = Math.max(5, Number(process.env.JOBS_INTERVAL_MINUTES ?? 60) || 60);
    this.firstRun = setTimeout(() => void this.jobs.runAll(), 15_000);
    this.repeat = setInterval(() => void this.jobs.runAll(), minutes * 60_000);
    this.logger.log(`AI jobs scheduled: first run in 15 s, then every ${minutes} min`);
  }

  onApplicationShutdown() {
    clearTimeout(this.firstRun);
    clearInterval(this.repeat);
  }
}
