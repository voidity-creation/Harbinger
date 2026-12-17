import { Module } from '@nestjs/common';
import { ShockModule } from '../shock/shock.module';
import { PublicController } from './public.controller';
import { PublicService } from './public.service';
import { ReportLimitGuard } from './report-limit.guard';

@Module({
  imports: [ShockModule], // which imports are at risk because of an active shock
  controllers: [PublicController],
  providers: [PublicService, ReportLimitGuard],
})
export class PublicModule {}
