import { Injectable, Logger } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { AiClientService } from '../ai-client/ai-client.service';
import { ForecastResponse } from '../ai-client/ai.types';
import { AiDataService } from './ai-data.service';

export interface ForecastOneResult {
  commodityId: string;
  ok: boolean;
  forecastId?: number;
  gapDate?: string | null;
  currentDaysOfSupply?: number;
  modelVersion?: string;
  error?: string;
}

/**
 * Forecast job: for every commodity, send the last 90 days to the AI forecaster
 * (POST /forecast) and save the answer into forecasts + forecast_points.
 * If the AI is unavailable, nothing is saved: the previous forecast stays.
 */
@Injectable()
export class ForecastJob {
  private readonly logger = new Logger(ForecastJob.name);
  static readonly HORIZON_DAYS = 60;
  static readonly KEEP_DAYS = 7; // normal forecasts older than this are deleted (hourly runs add up)

  constructor(
    private readonly db: DbService,
    private readonly ai: AiClientService,
    private readonly data: AiDataService,
  ) {}

  async run(): Promise<{ asOf: string | null; results: ForecastOneResult[] }> {
    const asOf = await this.data.asOfDate();
    if (!asOf) return { asOf, results: [] }; // empty ledger
    const results: ForecastOneResult[] = [];
    for (const c of await this.data.commodityIds()) {
      results.push(await this.forecastOne(c, asOf));
    }
    await this.db.query(
      `DELETE FROM forecasts WHERE scenario = 'normal' AND created_at < now() - ($1::int * interval '1 day')`,
      [ForecastJob.KEEP_DAYS],
    );
    const ok = results.filter((r) => r.ok).length;
    this.logger.log(`Forecast job (as of ${asOf}): ${ok}/${results.length} commodities saved`);
    return { asOf, results };
  }

  /**
   * One commodity. Also used by the shock simulator (Dec 17) with scenario 'shock'.
   * Returns ok:false (and saves nothing) when there is no history or the AI is unavailable.
   */
  async forecastOne(
    commodityId: string,
    asOf: string,
    options: { scenario?: 'normal' | 'shock'; pipelineLostT?: number; pipelineLostPct?: number; newOrdersLostTPerDay?: number } = {},
  ): Promise<ForecastOneResult & { response?: ForecastResponse }> {
    const history = await this.data.forecastHistory(commodityId, asOf);
    // a commodity that was just added has no stock or imports yet: "0 days left" would be a false alarm
    if (!history.some((h) => h.stockT > 0 || h.pipelineT > 0)) return { commodityId, ok: false, error: 'no history' };
    const response = await this.ai.forecast({
      commodityId,
      history,
      horizonDays: ForecastJob.HORIZON_DAYS,
      scenario: options.scenario ?? 'normal',
      pipelineLostT: options.pipelineLostT,
      pipelineLostPct: options.pipelineLostPct,
      newOrdersLostTPerDay: options.newOrdersLostTPerDay,
    });
    if (!response) return { commodityId, ok: false, error: 'AI service unavailable (previous forecast kept)' };
    const forecastId = await this.save(response);
    return {
      commodityId,
      ok: true,
      forecastId,
      gapDate: response.gapDate,
      currentDaysOfSupply: response.currentDaysOfSupply,
      modelVersion: response.modelVersion,
      response,
    };
  }

  /** forecasts (1 row) + forecast_points (1 row per day), in one transaction. */
  private save(r: ForecastResponse): Promise<number> {
    return this.db.transaction(async (client) => {
      const mape = r.mape == null ? null : Math.min(Math.max(r.mape, 0), 9.9999); // fits NUMERIC(5,4)
      const head = await client.query(
        `INSERT INTO forecasts (horizon_days, gap_date, mape, model_version, scenario, commodity_id, division_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING forecast_id`,
        [r.horizonDays, r.gapDate, mape, r.modelVersion.slice(0, 30), r.scenario, r.commodityId, r.divisionId],
      );
      const id = Number(head.rows[0].forecast_id);
      const p = r.daysOfSupply;
      await client.query(
        `INSERT INTO forecast_points (forecast_id, target_date, days_of_supply, lower_bound, upper_bound)
         SELECT $1, t.d::date, t.v, t.l, t.u
           FROM unnest($2::text[], $3::numeric[], $4::numeric[], $5::numeric[]) AS t(d, v, l, u)`,
        [id, p.map((x) => x.date), p.map((x) => x.value), p.map((x) => x.lower), p.map((x) => x.upper)],
      );
      return id;
    });
  }
}
