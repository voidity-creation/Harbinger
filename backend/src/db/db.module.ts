import { Global, Module } from '@nestjs/common';
import { DbService } from './db.service';

// @Global: every module can inject DbService without importing DbModule again.
@Global()
@Module({
  providers: [DbService],
  exports: [DbService],
})
export class DbModule {}
