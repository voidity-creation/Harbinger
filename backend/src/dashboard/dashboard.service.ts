import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';

/** Days-of-supply thresholds. "shock" is added later by the shock simulator (Dec 17). */
function statusOf(days: number): 'stable' | 'watch' {
  return days >= 45 ? 'stable' : 'watch';
}

@Injectable()
export class DashboardService {
  constructor(private readonly db: DbService) {}

  /**
   * National stock, import pipeline and days of supply per commodity (from the v_national_supply view),
   * plus the newest AI forecast (Dec 15): when supply is expected to fall below the gap line.
   */
  async overview() {
    const rows = await this.db.query(
      `SELECT v.commodity_id, v.stock_t, v.pipeline_t, v.daily_demand_t, v.days_of_supply,
              f.gap_date::text AS gap_date, f.mape, f.model_version, f.created_at AS forecast_at,
              (f.gap_date - (fp.first_day - 1)) AS gap_days
         FROM v_national_supply v
         LEFT JOIN LATERAL (
              SELECT forecast_id, gap_date, mape, model_version, created_at
                FROM forecasts
               WHERE commodity_id = v.commodity_id AND scenario = 'normal' AND division_id IS NULL
               ORDER BY created_at DESC, forecast_id DESC
               LIMIT 1) f ON true
         LEFT JOIN LATERAL (
              SELECT MIN(target_date) AS first_day FROM forecast_points WHERE forecast_id = f.forecast_id) fp ON true
        ORDER BY v.commodity_id`,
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
        // AI forecast (null until the forecast job has run once)
        forecastGapDays: r.gap_days === null ? null : Number(r.gap_days), // days until supply < 30 days; null = no gap in 60 days
        forecastGapDate: r.gap_date,
        forecastMape: r.mape === null ? null : Number(r.mape),
        forecastModel: r.model_version ?? null,
        forecastAt: r.forecast_at ? new Date(r.forecast_at).toISOString() : null,
      };
    });
  }
}
