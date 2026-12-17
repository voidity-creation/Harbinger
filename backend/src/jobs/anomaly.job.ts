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
 * Title, text and reasons are stored in English and Bangla (the AI sends both).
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
        `SELECT alert_id, title_bn FROM alerts
          WHERE alert_type = 'hoarding' AND status = 'open' AND holder_id = $1 AND commodity_id = $2 LIMIT 1`,
        [s.holderId, commodityId],
      );
      // an open alert from before Dec 18 has no Bangla text: replace it once with today's version
      const outdated = open.rowCount ? open.rows[0].title_bn === null : false;
      if (open.rowCount && !outdated) return false;

      const bnOf = new Map(s.reasons.map((r, i) => [r.trim().slice(0, 200), (s.reasonsBn?.[i] ?? r).trim().slice(0, 600)] as const).filter(([en]) => en));
      const reasons = [...bnOf.keys()];
      const reasonsBn = [...bnOf.values()];
      const title = `Hoarding signal · ${holder.name} (${holder.licenceNo})`.slice(0, 160);
      const body = reasons.length ? reasons.join('. ') + '.' : 'Unusual stock behaviour detected by the AI.';
      const titleBn = `মজুদদারির সংকেত · ${holder.name} (${holder.licenceNo})`.slice(0, 200);
      const bodyBn = reasonsBn.length ? reasonsBn.join('। ') + '।' : 'এআই অস্বাভাবিক মজুদ আচরণ শনাক্ত করেছে।';
      const confidence = Math.min(Math.max(s.score, 0), 1);
      let alertId: number;
      if (outdated) {
        alertId = open.rows[0].alert_id;
        await client.query(`UPDATE alerts SET body = $2, title_bn = $3, body_bn = $4, confidence = $5 WHERE alert_id = $1`, [alertId, body, titleBn, bodyBn, confidence]);
        await client.query(`DELETE FROM alert_reasons WHERE alert_id = $1`, [alertId]);
      } else {
        const row = await client.query(
          `INSERT INTO alerts (alert_type, level, title, body, confidence, commodity_id, holder_id, division_id, title_bn, body_bn)
           VALUES ('hoarding', 'red', $1, $2, $3, $4, $5, $6, $7, $8) RETURNING alert_id`,
          [title, body, confidence, commodityId, s.holderId, holder.divisionId, titleBn, bodyBn],
        );
        alertId = row.rows[0].alert_id;
      }
      if (reasons.length) {
        await client.query(
          `INSERT INTO alert_reasons (alert_id, reason, reason_bn) SELECT $1, t.en, t.bn FROM unnest($2::text[], $3::text[]) AS t(en, bn)`,
          [alertId, reasons, reasonsBn],
        );
      }
      return !outdated;
    });
  }
}
