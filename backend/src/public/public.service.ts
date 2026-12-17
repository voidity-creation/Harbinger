import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { statusOf } from '../dashboard/dashboard.service';
import { SimulatorService } from '../shock/simulator.service';
import { SHOCK_MIN_DROP_DAYS, radarMinConfidence } from '../shock/shock.config';
import { CreateReportDto } from './dto/create-report.dto';

/** Reports and news older than this are not shown to citizens any more. */
export const REPORT_WINDOW_DAYS = 14;
const NEWS_WINDOW_DAYS = 45;
/** The barometer is the same for everyone, so many visitors at once share one database query. */
const CACHE_MS = 10_000;
/** A price this many times outside the fair range is a typing mistake (or a joke), not a report. */
const MAX_TIMES_OFF = 10;

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

export interface BarometerItem {
  commodityId: string;
  nameEn: string;
  nameBn: string;
  priceUnit: string;
  daysOfSupply: number | null; // null = nothing recorded for this commodity yet
  status: 'stable' | 'watch' | 'shock' | 'no_data';
  importsAtRisk: boolean; // true = imports that may not arrive are already left out of daysOfSupply
  fairPriceMin: number;
  fairPriceMax: number;
  retailToday: number | null; // national average on the newest day with prices
  priceDate: string | null; // which day that is
  overchargeReports: number; // citizen reports above the fair price, last 14 days
}

@Injectable()
export class PublicService {
  private cache: { at: number; data: Promise<BarometerItem[]> } | null = null;

  constructor(private readonly db: DbService, private readonly simulator: SimulatorService) {}

  barometer(): Promise<BarometerItem[]> {
    if (!this.cache || Date.now() - this.cache.at > CACHE_MS) {
      const entry = { at: Date.now(), data: this.loadBarometer() };
      this.cache = entry;
      entry.data.catch(() => {
        if (this.cache === entry) this.cache = null; // never remember a failure
      });
    }
    return this.cache.data;
  }

  /**
   * Same stock and imports as the regulator dashboard, with two differences:
   *  - a drill ("Simulate" button) is never shown to the public;
   *  - during a real shock the imports that may not arrive are left out, so people see the cautious number.
   */
  private async loadBarometer(): Promise<BarometerItem[]> {
    const rows = await this.db.query(
      `SELECT c.commodity_id, c.name_en, c.name_bn, c.price_unit, c.fair_price_min, c.fair_price_max,
              v.stock_t, v.pipeline_t, v.daily_demand_t,
              EXISTS (SELECT 1 FROM stock_movements m WHERE m.commodity_id = c.commodity_id) AS has_ledger,
              p.day::text AS price_date, p.retail,
              (SELECT COUNT(*) FROM v_citizen_reports r
                WHERE r.commodity_id = c.commodity_id AND r.over_by > 0
                  AND r.reported_at > now() - $1::int * interval '1 day') AS reports
         FROM commodities c
         JOIN v_national_supply v ON v.commodity_id = c.commodity_id
         LEFT JOIN LATERAL (
              SELECT observed_on AS day, AVG(retail_price) AS retail
                FROM price_observations
               WHERE commodity_id = c.commodity_id AND retail_price IS NOT NULL
               GROUP BY observed_on ORDER BY observed_on DESC LIMIT 1) p ON true
        ORDER BY c.name_en`,
      [REPORT_WINDOW_DAYS],
    );
    return Promise.all(
      rows.map(async (r) => {
        const hasData = r.has_ledger || Number(r.pipeline_t) > 0;
        const lostT = hasData ? await this.simulator.importsAtRiskT(r.commodity_id) : 0;
        const demand = Number(r.daily_demand_t);
        const pipeline = Math.max(Number(r.pipeline_t) - lostT, 0);
        const days = hasData ? r1((Number(r.stock_t) + pipeline) / demand) : null;
        return {
          commodityId: r.commodity_id,
          nameEn: r.name_en,
          nameBn: r.name_bn,
          priceUnit: r.price_unit,
          daysOfSupply: days,
          status: days === null ? 'no_data' : lostT / demand >= SHOCK_MIN_DROP_DAYS ? 'shock' : statusOf(days),
          importsAtRisk: lostT > 0,
          fairPriceMin: Number(r.fair_price_min),
          fairPriceMax: Number(r.fair_price_max),
          retailToday: r.retail === null ? null : r2(Number(r.retail)),
          priceDate: r.price_date,
          overchargeReports: Number(r.reports),
        } satisfies BarometerItem;
      }),
    );
  }

  async divisions() {
    const rows = await this.db.query(`SELECT division_id, name_en, name_bn FROM divisions ORDER BY division_id`);
    return rows.map((r) => ({ id: Number(r.division_id), nameEn: r.name_en as string, nameBn: r.name_bn as string }));
  }

  /**
   * "Will sugar run out?" → what the news radar knows + how much is really in stock.
   * Headlines the AI was unsure about stay out until a regulator confirms them, and a measure disappears
   * when the regulator closes its alert. So the page never spreads a rumour itself.
   */
  async rumour(commodityId: string) {
    const item = (await this.barometer()).find((b) => b.commodityId === commodityId);
    if (!item) throw new NotFoundException(`Commodity "${commodityId.slice(0, 40)}" not found`);
    const rows = await this.db.query(
      `SELECT e.headline, e.country, e.event_type, COALESCE(e.published_at, e.detected_at) AS reported_at
         FROM news_events e
        WHERE e.commodity_id = $1 AND e.event_type <> 'none'
          AND (e.confidence IS NULL OR e.confidence >= $2)
          AND (e.event_type = 'duty_hike' OR e.country IS DISTINCT FROM 'Bangladesh')
          AND COALESCE(e.published_at, e.detected_at) > now() - $3::int * interval '1 day'
          AND NOT EXISTS (
              SELECT 1 FROM alerts a JOIN news_events x ON x.event_id = a.news_event_id
               WHERE a.alert_type = 'import' AND a.status = 'dismissed' AND x.commodity_id = e.commodity_id
                 AND x.country IS NOT DISTINCT FROM e.country AND x.detected_at >= e.detected_at)
        ORDER BY (e.event_type = 'duty_hike'), reported_at DESC
        LIMIT 1`,
      [commodityId, radarMinConfidence(), NEWS_WINDOW_DAYS],
    );
    const e = rows[0];
    return {
      commodityId,
      daysOfSupply: item.daysOfSupply,
      status: item.status,
      officialEvent: e
        ? { eventType: e.event_type as string, country: e.country as string | null, headline: e.headline as string, reportedAt: new Date(e.reported_at).toISOString() }
        : null,
    };
  }

  /** Saves an anonymous price report. Nothing about the person is stored. */
  async report(dto: CreateReportDto) {
    const rows = await this.db.query(
      `SELECT c.fair_price_min, c.fair_price_max, d.division_id,
              (SELECT p.retail_price FROM price_observations p
                WHERE p.commodity_id = c.commodity_id AND p.division_id = d.division_id AND p.retail_price IS NOT NULL
                ORDER BY p.observed_on DESC LIMIT 1) AS typical
         FROM commodities c LEFT JOIN divisions d ON d.division_id = $2
        WHERE c.commodity_id = $1`,
      [dto.commodityId, dto.divisionId],
    );
    if (!rows.length) throw new BadRequestException(`Unknown commodity "${dto.commodityId}"`);
    if (rows[0].division_id === null) throw new BadRequestException(`Unknown division "${dto.divisionId}"`);
    const min = Number(rows[0].fair_price_min);
    const max = Number(rows[0].fair_price_max);
    if (dto.pricePaid < min / MAX_TIMES_OFF || dto.pricePaid > max * MAX_TIMES_OFF) {
      throw new BadRequestException('This price looks like a typing mistake. Enter the price for 1 kg or 1 litre.');
    }
    await this.db.query(`INSERT INTO citizen_reports (price_paid, commodity_id, division_id) VALUES ($1, $2, $3)`, [
      dto.pricePaid,
      dto.commodityId,
      dto.divisionId,
    ]);
    this.cache = null; // the visitor sees the new count at once
    return {
      accepted: true,
      overBy: r2(Math.max(dto.pricePaid - max, 0)),
      fairPriceMin: min,
      fairPriceMax: max,
      typicalInDivision: rows[0].typical === null ? null : Number(rows[0].typical),
    };
  }
}
