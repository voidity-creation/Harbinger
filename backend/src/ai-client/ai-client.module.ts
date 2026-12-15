import { Global, Module } from '@nestjs/common';
import { AiClientService } from './ai-client.service';

/** Global: any module (jobs now, shock simulator on Dec 17) can inject AiClientService. */
@Global()
@Module({
  providers: [AiClientService],
  exports: [AiClientService],
})
export class AiClientModule {}
