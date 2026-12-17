import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DbModule } from './db/db.module';
import { AuthModule } from './auth/auth.module';
import { CommoditiesModule } from './commodities/commodities.module';
import { TraderModule } from './trader/trader.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { AiClientModule } from './ai-client/ai-client.module';
import { JobsModule } from './jobs/jobs.module';
import { AlertsModule } from './alerts/alerts.module';
import { PricesModule } from './prices/prices.module';
import { ForecastsModule } from './forecasts/forecasts.module';
import { ShockModule } from './shock/shock.module';
import { PublicModule } from './public/public.module';
import { ReportsModule } from './reports/reports.module';
import { HealthController } from './health/health.controller';

// Root module.
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }), // reads backend/.env
    DbModule,
    AuthModule,
    CommoditiesModule,
    TraderModule,
    DashboardModule,
    AiClientModule, // Dec 15: talks to the Python AI service
    JobsModule, //     Dec 15: hourly forecast + hoarding jobs
    AlertsModule, //   Dec 15: list alerts, regulator actions
    PricesModule, //   Dec 15: weekly prices
    ForecastsModule, // Dec 15: latest forecast for the dashboard chart
    ShockModule, //    Dec 17: shock radar + shock simulator
    PublicModule, //   Dec 18: barometer, rumour check, citizen reports (no login)
    ReportsModule, //  Dec 18: citizen reports for the regulator
  ],
  controllers: [HealthController],
})
export class AppModule {}
