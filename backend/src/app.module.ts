import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DbModule } from './db/db.module';
import { AuthModule } from './auth/auth.module';
import { CommoditiesModule } from './commodities/commodities.module';
import { TraderModule } from './trader/trader.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { HealthController } from './health/health.controller';

// Root module. New feature modules (prices, alerts, shock, public, ai-client, jobs) get added here later.
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }), // reads backend/.env
    DbModule,
    AuthModule,
    CommoditiesModule,
    TraderModule,
    DashboardModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
