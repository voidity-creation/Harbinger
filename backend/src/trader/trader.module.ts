import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module';
import { TraderController } from './trader.controller';
import { TraderService } from './trader.service';

@Module({
  imports: [JobsModule], // AiDataService: which day counts as "today" in the ledger
  controllers: [TraderController],
  providers: [TraderService],
})
export class TraderModule {}
