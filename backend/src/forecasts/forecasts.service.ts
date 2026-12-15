import { Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';

@Injectable()
export class ForecastsService {
  constructor(private readonly db: DbService) {}

  /** The newest national forecast for a commodity, with all its daily points (for the dashboard chart). */
  async latest(commodityId: string, scenario: 'normal' | 'shock') {
    const head = await this.db.query(
      `SELECT forecast_id, created_at, horizon_days, gap_date::text AS gap_date, mape, model_version, scenario
         FROM forecasts
        WHERE commodity_id = $1 AND scenario = $2 AND division_id IS NULL
        ORDER BY created_at DESC, forecast_id DESC
        LIMIT 1`,
      [commodityId, scenario],
    );
    if (!head.length) {
      throw new NotFoundException(
        `No ${scenario} forecast for "${commodityId}" yet. Run POST /api/jobs/forecast/run or wait for the hourly job.`,
      );
    }
    const f = head[0];
    const points = await this.db.query(
      `SELECT target_date::text AS date, days_of_supply, lower_bound, upper_bound
         FROM forecast_points WHERE forecast_id = $1 ORDER BY target_date`,
      [f.forecast_id],
    );
    return {
      forecastId: Number(f.forecast_id),
      commodityId,
      scenario: f.scenario,
      createdAt: new Date(f.created_at).toISOString(),
      modelVersion: f.model_version,
      horizonDays: Number(f.horizon_days),
      gapDate: f.gap_date,
      mape: f.mape === null ? null : Number(f.mape),
      points: points.map((p) => ({
        date: p.date,
        value: Number(p.days_of_supply),
        lower: p.lower_bound === null ? null : Number(p.lower_bound),
        upper: p.upper_bound === null ? null : Number(p.upper_bound),
      })),
    };
  }
}
