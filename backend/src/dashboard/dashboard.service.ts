import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';

/** Days-of-supply thresholds. "shock" is added later by the shock simulator (Dec 18). */
function statusOf(days: number): 'stable' | 'watch' {
  return days >= 45 ? 'stable' : 'watch';
}

@Injectable()
export class DashboardService {
  constructor(private readonly db: DbService) {}

  /** National stock, import pipeline and days of supply per commodity (from the v_national_supply view). */
  async overview() {
    const rows = await this.db.query(
      `SELECT commodity_id, stock_t, pipeline_t, daily_demand_t, days_of_supply
         FROM v_national_supply ORDER BY commodity_id`,
    );
    return rows.map((r) => {
      const days = Number(r.days_of_supply);
      return {
        commodityId: r.commodity_id,
        stockT: Number(r.stock_t),
        pipelineT: Number(r.pipeline_t),
        dailyDemandT: Number(r.daily_demand_t),
        daysOfSupply: days,
        status: statusOf(days),
      };
    });
  }
}
