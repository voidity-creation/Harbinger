import { Module } from '@nestjs/common';
import { AiDataService } from './ai-data.service';
import { ForecastJob } from './forecast.job';
import { AnomalyJob } from './anomaly.job';
import { JobsService } from './jobs.service';
import { JobsScheduler } from './jobs.scheduler';
import { JobsController } from './jobs.controller';

@Module({
  controllers: [JobsController],
  providers: [AiDataService, ForecastJob, AnomalyJob, JobsService, JobsScheduler],
  exports: [AiDataService, ForecastJob], // the shock simulator (Dec 17) reuses these
})
export class JobsModule {}
