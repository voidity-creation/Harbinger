import { Injectable, Logger } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { HistoryPoint, HolderPoint } from '../ai-client/ai.types';

/**
 * Builds the data the AI service needs, straight from the ledger.
 * Same SQL as ai-service/BACKEND_INTEGRATION.md, so the models see the same
 * kind of numbers they were trained on.
 *
 * Dates are Bangladesh calendar days and are returned as 'YYYY-MM-DD' text
 * (never JS Date objects, which shift by the server's time zone).
 */
@Injectable()
export class AiDataService {
  private readonly logger = new Logger(AiDataService.name);

  constructor(private readonly db: DbService) {}

  /**
   * Which day counts as "today" for the AI.
   * = the last day on which many holders (10%, at least 3) recorded movements.
   * Why not the calendar date? The synthetic data stops on the day it was generated; if "today" is
   * later, every holder looks as if it stopped trading and gets flagged. A few demo entries typed in
   * today don't move the date either. Override with AS_OF_DATE=YYYY-MM-DD in backend/.env.
   */
  async asOfDate(): Promise<string | null> {
    const fixed = process.env.AS_OF_DATE?.trim();
    if (fixed) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(fixed)) return fixed;
      this.logger.warn(`AS_OF_DATE "${fixed}" is not YYYY-MM-DD, ignoring it`);
    }
    const rows = await this.db.query<{ day: string }>(
      `SELECT day::text AS day
         FROM (SELECT (created_at AT TIME ZONE 'Asia/Dhaka')::date AS day, COUNT(DISTINCT holder_id) AS n
                 FROM stock_movements GROUP BY 1) per_day
        WHERE n >= GREATEST(3, (SELECT COUNT(*) FROM holders) * 0.10)
        ORDER BY day DESC
        LIMIT 1`,
    );
    if (rows.length) return rows[0].day;
    const any = await this.db.query<{ day: string | null }>(
      `SELECT (MAX(created_at) AT TIME ZONE 'Asia/Dhaka')::date::text AS day FROM stock_movements`,
    );
    return any[0]?.day ?? null;
  }

  async commodityIds(): Promise<string[]> {
    const rows = await this.db.query<{ commodity_id: string }>(`SELECT commodity_id FROM commodities ORDER BY commodity_id`);
    return rows.map((r) => r.commodity_id);
  }

  /** Daily national history for POST /forecast (default 90 days, oldest first). */
  async forecastHistory(commodityId: string, asOf: string, days = 90): Promise<HistoryPoint[]> {
    const rows = await this.db.query(
      `WITH days AS (
           SELECT generate_series($2::date - ($3::int - 1), $2::date, interval '1 day')::date AS day
       ), net AS (
           SELECT (created_at AT TIME ZONE 'Asia/Dhaka')::date AS day,
                  SUM(CASE WHEN direction = 'in' THEN qty_t ELSE -qty_t END) AS net_t
             FROM stock_movements
            WHERE commodity_id = $1
            GROUP BY 1
       )
       SELECT d.day::text AS date,
              (SELECT COALESCE(SUM(net_t), 0) FROM net WHERE net.day < $2::date - ($3::int - 1))
                + SUM(COALESCE(n.net_t, 0)) OVER (ORDER BY d.day)                       AS stock_t,
              c.daily_demand_t,
              (SELECT COALESCE(SUM(s.qty_t), 0) FROM import_shipments s
                WHERE s.commodity_id = $1 AND s.status <> 'cancelled'
                  AND s.lc_opened_on <= d.day AND s.expected_arrival > d.day)          AS pipeline_t,
              (SELECT AVG(p.retail_price) FROM price_observations p
                WHERE p.commodity_id = $1 AND p.observed_on = d.day)                   AS price
         FROM days d
         LEFT JOIN net n ON n.day = d.day
        CROSS JOIN (SELECT daily_demand_t FROM commodities WHERE commodity_id = $1) c
        ORDER BY d.day`,
      [commodityId, asOf, days],
    );
    return rows.map((r) => ({
      date: r.date,
      stockT: Math.max(Number(r.stock_t), 0),
      dailyDemandT: Number(r.daily_demand_t),
      pipelineT: Number(r.pipeline_t),
      price: r.price === null ? null : Number(r.price),
    }));
  }

  /** Daily stock + outflow per holder for POST /anomaly/score (default 81 days = 21 checked + 60 normal). */
  async holderSeries(commodityId: string, asOf: string, days = 81): Promise<{ holderId: number; series: HolderPoint[] }[]> {
    const rows = await this.db.query(
      `WITH days AS (
           SELECT generate_series($2::date - ($3::int - 1), $2::date, interval '1 day')::date AS day
       ), daily AS (
           SELECT holder_id, (created_at AT TIME ZONE 'Asia/Dhaka')::date AS day,
                  SUM(CASE WHEN direction = 'in' THEN qty_t ELSE -qty_t END) AS net_t,
                  SUM(CASE WHEN direction = 'out' THEN qty_t ELSE 0 END)     AS out_t
             FROM stock_movements
            WHERE commodity_id = $1
            GROUP BY 1, 2
       ), opening AS (
           SELECT holder_id, SUM(net_t) AS t FROM daily WHERE day < $2::date - ($3::int - 1) GROUP BY 1
       ), pairs AS (
           SELECT DISTINCT holder_id FROM daily WHERE day <= $2::date
       )
       SELECT p.holder_id, d.day::text AS date,
              COALESCE(o.t, 0) + SUM(COALESCE(x.net_t, 0)) OVER (PARTITION BY p.holder_id ORDER BY d.day) AS stock_t,
              COALESCE(x.out_t, 0) AS outflow_t
         FROM pairs p
        CROSS JOIN days d
         LEFT JOIN daily   x ON x.holder_id = p.holder_id AND x.day = d.day
         LEFT JOIN opening o ON o.holder_id = p.holder_id
        ORDER BY p.holder_id, d.day`,
      [commodityId, asOf, days],
    );
    const byHolder = new Map<number, HolderPoint[]>();
    for (const r of rows) {
      const id = Number(r.holder_id);
      if (!byHolder.has(id)) byHolder.set(id, []);
      byHolder.get(id)!.push({ date: r.date, stockT: Math.max(Number(r.stock_t), 0), outflowT: Number(r.outflow_t) });
    }
    // Leave out holders with nothing in the window (no stock and no sales): nothing to judge.
    return [...byHolder.entries()]
      .filter(([, s]) => s.some((p) => p.stockT > 0 || p.outflowT > 0))
      .map(([holderId, series]) => ({ holderId, series }));
  }

  /** % change of the national average retail price over the last 21 days (null if unknown). */
  async priceChangePct(commodityId: string, asOf: string): Promise<number | null> {
    const rows = await this.db.query<{ pct: string | null }>(
      `SELECT ROUND(( AVG(retail_price) FILTER (WHERE observed_on = $2::date)
                    / NULLIF(AVG(retail_price) FILTER (WHERE observed_on = $2::date - 21), 0) - 1) * 100, 1) AS pct
         FROM price_observations
        WHERE commodity_id = $1`,
      [commodityId, asOf],
    );
    return rows[0]?.pct == null ? null : Number(rows[0].pct);
  }

  /** Name, licence and division of some holders (for alert titles). */
  async holderInfo(ids: number[]): Promise<Map<number, { name: string; licenceNo: string; divisionId: number }>> {
    if (!ids.length) return new Map();
    const rows = await this.db.query(
      `SELECT h.holder_id, h.name, h.licence_no, d.division_id
         FROM holders h JOIN districts d ON d.district_id = h.district_id
        WHERE h.holder_id = ANY($1::bigint[])`,
      [ids],
    );
    return new Map(rows.map((r) => [Number(r.holder_id), { name: r.name, licenceNo: r.licence_no, divisionId: Number(r.division_id) }]));
  }
}
