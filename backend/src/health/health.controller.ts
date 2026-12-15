import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DbService } from '../db/db.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly db: DbService) {}

  /** GET /api/health → checks the API is up and can reach PostgreSQL. */
  @Get()
  async health() {
    const rows = await this.db.query<{ now: string }>('SELECT now() AS now');
    return { ok: true, database: 'connected', time: rows[0].now };
  }
}
