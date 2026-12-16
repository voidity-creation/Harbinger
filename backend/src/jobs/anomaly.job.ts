import { Injectable, Logger } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { AiClientService } from '../ai-client/ai-client.service';
import { AnomalyResult } from '../ai-client/ai.types';
import { AiDataService } from './ai-data.service';

export interface HoardingCommodityResult {
  commodityId: string;
  ok: boolean;
  holdersScored?: number;
  red?: number;
  amber?: number;
  newAlerts?: number;
  alreadyOpen?: number;
  error?: string;
}

/**
 * Hoarding job: for every commodity, send each holder's last 81 days to the AI
 * hoarding detector (POST /anomaly/score) and create a red 'hoarding' alert
 * (+ alert_reasons) for every holder the AI scores red (score >= 0.8).
 * A holder that already has an OPEN hoarding alert for that commodity gets no
 * duplicate. Once the regulator actions or dismisses it, a new one can be raised.
 */
@Injectable()
export class AnomalyJob {
  private readonly logger = new Logger(AnomalyJob.name);

  constructor(
    private readonly db: DbService,
    private readonly ai: AiClientService,
    private readonly data: AiDataService,
  ) {}

  async run(): Promise<{ asOf: string | null; results: HoardingCommodityResult[] }> {
    const asOf = await this.data.asOfDate();
    if (!asOf) return { asOf, results: [] };
    const results: HoardingCommodityResult[] = [];
    for (const c of await this.data.commodityIds()) {
      results.push(await this.checkCommodity(c, asOf));
    }
    const created = results.reduce((n, r) => n + (r.newAlerts ?? 0), 0);
    this.logger.log(`Hoarding job (as of ${asOf}): ${created} new alert(s)`);
    return { asOf, results };
  }

  private async checkCommodity(commodityId: string, asOf: string): Promise<HoardingCommodityResult> {
    const holders = await this.data.holderSeries(commodityId, asOf);
    if (!holders.length) return { commodityId, ok: true, holdersScored: 0, red: 0, amber: 0, newAlerts: 0, alreadyOpen: 0 };
    const priceChangePct = await this.data.priceChangePct(commodityId, asOf);
    const scores = await this.ai.scoreHoarding({ commodityId, holders, priceChangePct });
    if (!scores) return { commodityId, ok: false, error: 'AI service unavailable (skipped this round)' };

    const red = scores.filter((s) => s.level === 'red');
    const info = await this.data.holderInfo(red.map((s) => s.holderId));
    let newAlerts = 0;
    let alreadyOpen = 0;
    for (const s of red) {
      const holder = info.get(s.holderId);
      if (!holder) continue;
      (await this.createAlert(commodityId, s, holder)) ? newAlerts++ : alreadyOpen++;
    }
    return {
      commodityId,
      ok: true,
      holdersScored: scores.length,
      red: red.length,
      amber: scores.filter((s) => s.level === 'amber').length,
      newAlerts,
      alreadyOpen,
    };
  }

  /** Returns false if an open hoarding alert already exists for this holder + commodity. */
  private createAlert(
    commodityId: string,
    s: AnomalyResult,
    holder: { name: string; licenceNo: string; divisionId: number },
  ): Promise<boolean> {
    return this.db.transaction(async (client) => {
      // lock the holder row so two runs at the same moment can't both insert
      await client.query(`SELECT 1 FROM holders WHERE holder_id = $1 FOR UPDATE`, [s.holderId]);
      const open = await client.query(
        `SELECT 1 FROM alerts
          WHERE alert_type = 'hoarding' AND status = 'open' AND holder_id = $1 AND commodity_id = $2 LIMIT 1`,
        [s.holderId, commodityId],
      );
      if (open.rowCount) return false;

      const reasons = [...new Set(s.reasons.map((r) => r.trim().slice(0, 200)).filter(Boolean))];
      const title = `Hoarding signal · ${holder.name} (${holder.licenceNo})`.slice(0, 160);
      const body = reasons.length ? reasons.join('. ') + '.' : 'Unusual stock behaviour detected by the AI.';
      const row = await client.query(
        `INSERT INTO alerts (alert_type, level, title, body, confidence, commodity_id, holder_id, division_id)
         VALUES ('hoarding', 'red', $1, $2, $3, $4, $5, $6) RETURNING alert_id`,
        [title, body, Math.min(Math.max(s.score, 0), 1), commodityId, s.holderId, holder.divisionId],
      );
      if (reasons.length) {
        await client.query(
          `INSERT INTO alert_reasons (alert_id, reason) SELECT $1, unnest($2::text[])`,
          [row.rows[0].alert_id, reasons],
        );
      }
      return true;
    });
  }
}
