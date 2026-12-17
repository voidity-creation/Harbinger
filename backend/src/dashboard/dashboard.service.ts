import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { SIMULATION_PREFIX } from '../alerts/alerts.service';

/** Days-of-supply thresholds. "shock" comes on top, from an active import-shock alert (Dec 17). */
export function statusOf(days: number): 'stable' | 'watch' {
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
              (f.gap_date - (fp.first_day - 1)) AS gap_days,
              sh.alert_id AS shock_id, sh.title AS shock_title, sh.body AS shock_body,
              sh.title_bn AS shock_title_bn, sh.body_bn AS shock_body_bn
         FROM v_national_supply v
         LEFT JOIN LATERAL (
              SELECT forecast_id, gap_date, mape, model_version, created_at
                FROM forecasts
               WHERE commodity_id = v.commodity_id AND scenario = 'normal' AND division_id IS NULL
               ORDER BY created_at DESC, forecast_id DESC
               LIMIT 1) f ON true
         LEFT JOIN LATERAL (
              SELECT MIN(target_date) AS first_day FROM forecast_points WHERE forecast_id = f.forecast_id) fp ON true
         LEFT JOIN LATERAL (
              SELECT alert_id, title, body, title_bn, body_bn FROM alerts
               WHERE commodity_id = v.commodity_id AND alert_type = 'import' AND level = 'red'
                 AND status <> 'dismissed' AND created_at > now() - interval '14 days'
               ORDER BY created_at DESC, alert_id DESC
               LIMIT 1) sh ON true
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
        status: r.shock_id === null ? statusOf(days) : ('shock' as const),
        activeShock:
          r.shock_id === null
            ? null
            : {
                alertId: Number(r.shock_id),
                title: r.shock_title as string,
                titleBn: (r.shock_title_bn ?? r.shock_title) as string,
                body: r.shock_body as string,
                bodyBn: (r.shock_body_bn ?? r.shock_body) as string,
                simulated: String(r.shock_title).startsWith(SIMULATION_PREFIX),
              },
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
