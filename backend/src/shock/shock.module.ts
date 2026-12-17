import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module';
import { CommoditiesModule } from '../commodities/commodities.module';
import { DashboardModule } from '../dashboard/dashboard.module';
import { JobsModule } from '../jobs/jobs.module';
import { ShockController } from './shock.controller';
import { ShockService } from './shock.service';
import { SimulatorService } from './simulator.service';
import { RadarFeedService } from './radar-feed.service';

@Module({
  imports: [AlertsModule, CommoditiesModule, DashboardModule, JobsModule], // AiClientModule and DbModule are global
  controllers: [ShockController],
  providers: [ShockService, SimulatorService, RadarFeedService],
  exports: [SimulatorService], // the public barometer (Dec 18) asks which imports are at risk
})
export class ShockModule {}
