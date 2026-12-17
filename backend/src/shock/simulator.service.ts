import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { AlertsService, NewAlert, SIMULATION_PREFIX } from '../alerts/alerts.service';
import { DashboardService, statusOf } from '../dashboard/dashboard.service';
import { ForecastJob } from '../jobs/forecast.job';
import { AiDataService } from '../jobs/ai-data.service';
import { bnCountry, bnDate, bnNum } from '../common/bangla';
import { DIVISION_DEMAND_SHARE, GAP_DAYS, MIN_TRANSFER_T, SHOCK_MIN_DROP_DAYS, restrictionLossPct } from './shock.config';

export interface ShockInput {
  commodityId: string;
  country: string | null; // null = every import source
  lostPct: number; // 0..100 of the contracted imports from there
  simulated: boolean; // true = "Simulate" button, false = real news event
  saveAlerts: boolean;
  newsEventId?: number;
  confidence?: number; // how sure the radar is
  headline?: string;
  assumption?: [en: string, bn: string]; // shown in the alert when lostPct is a guess
}

interface DivisionRow {
  divisionId: number;
  nameEn: string;
  nameBn: string;
  stockT: number;
  demandT: number;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const tonnes = (n: number) => Math.round(n).toLocaleString('en-IN');
const tonnesBn = (n: number) => bnNum(tonnes(n));

/**
 * The real shock simulation. Nothing is hard-coded: it takes the contracted and in-transit shipments
 * of the affected country from the database, removes them, and recalculates
 *   1. national days of supply, before and after
 *   2. days of supply per division
 *   3. the AI forecast (scenario "shock"): when does supply fall below 30 days, if the orders normally
 *      placed with that country stop too and nobody else fills the gap?
 * Other real shocks that are still active for the same commodity are counted in, so a second ban
 * starts from the situation the first one left behind.
 * Then it stores the alerts that follow from the result.
 * It never changes the stock ledger or the shipments themselves.
 */
@Injectable()
export class SimulatorService {
  constructor(
    private readonly db: DbService,
    private readonly alerts: AlertsService,
    private readonly dashboard: DashboardService,
    private readonly forecastJob: ForecastJob,
    private readonly data: AiDataService,
  ) {}

  /** Contracted + in-transit imports per country, largest first. */
  async pipelineByCountry(commodityId: string) {
    const rows = await this.db.query(
      `SELECT origin_country, SUM(qty_t) AS qty_t, COUNT(*) AS shipments
         FROM import_shipments
        WHERE commodity_id = $1 AND status IN ('contracted', 'in_transit')
        GROUP BY origin_country ORDER BY SUM(qty_t) DESC, origin_country`,
      [commodityId],
    );
    return rows.map((r) => ({ country: r.origin_country as string, qtyT: Number(r.qty_t), shipments: Number(r.shipments) }));
  }

  async simulate(input: ShockInput) {
    const ledger = (await this.dashboard.overview()).find((o) => o.commodityId === input.commodityId);
    if (!ledger) throw new NotFoundException(`Commodity "${input.commodityId}" not found`);
    const { name, nameBn } = await this.commodityName(input.commodityId);

    // start from today: imports already lost to other active shocks no longer count
    const all = await this.pipelineByCountry(input.commodityId);
    const same = (a: string, b: string | null) => a.toLowerCase() === b?.toLowerCase();
    const others = (await this.activeShocks(input.commodityId)).filter((s) => !same(s.country, input.country));
    const pipeline = all.map((p) => {
      const pct = others.find((s) => same(s.country, p.country))?.lostPct ?? 0;
      return { ...p, qtyT: p.qtyT * (1 - pct / 100), alreadyLostT: (p.qtyT * pct) / 100 };
    }).filter((p) => p.qtyT > 0 || p.alreadyLostT > 0);
    const alreadyLostT = pipeline.reduce((s, p) => s + p.alreadyLostT, 0);
    const startDays = r1((ledger.stockT + ledger.pipelineT - alreadyLostT) / ledger.dailyDemandT);
    const before = { ...ledger, pipelineT: r1(ledger.pipelineT - alreadyLostT), daysOfSupply: startDays };

    const affected = input.country ? pipeline.filter((p) => same(p.country, input.country)) : pipeline.filter((p) => p.qtyT > 0);
    if (input.simulated && !affected.length) {
      const list = pipeline.filter((p) => p.qtyT > 0).map((p) => p.country).join(', ') || 'none';
      throw new BadRequestException(
        `No contracted ${name.toLowerCase()} imports${input.country ? ` from ${input.country}` : ''} right now, so there is nothing to lose. Countries with shipments on the way: ${list}.`,
      );
    }
    const contractedT = affected.reduce((s, p) => s + p.qtyT, 0);
    const shipments = affected.reduce((s, p) => s + p.shipments, 0);
    const lostT = Math.min((contractedT * input.lostPct) / 100, before.pipelineT);

    // 1. national
    const afterDays = r1((before.stockT + before.pipelineT - lostT) / before.dailyDemandT);
    const drop = r1(before.daysOfSupply - afterDays);
    const after = {
      ...before,
      pipelineT: r1(before.pipelineT - lostT),
      daysOfSupply: afterDays,
      status: drop >= SHOCK_MIN_DROP_DAYS ? ('shock' as const) : statusOf(afterDays),
    };

    // 2. divisions
    const divisionRows = await this.divisionStock(input.commodityId, before.dailyDemandT);
    const importDaysBefore = before.pipelineT / before.dailyDemandT; // imports are shared out by demand
    const importDaysAfter = after.pipelineT / before.dailyDemandT;
    const divisions = divisionRows.map((d) => ({
      divisionId: d.divisionId,
      nameEn: d.nameEn,
      nameBn: d.nameBn,
      before: r1(d.stockT / d.demandT + importDaysBefore),
      daysOfSupply: r1(d.stockT / d.demandT + importDaysAfter),
    }));

    // 3. AI forecast with those imports removed (the arithmetic above works even if the AI is down)
    const forecast = await this.shockForecast(
      input.commodityId,
      lostT + alreadyLostT,
      await this.newOrdersLostPerDay(input.commodityId, [...others, { country: input.country, lostPct: input.lostPct }]),
      before.forecastGapDate,
    );

    const result = {
      commodityId: input.commodityId,
      country: input.country ? (affected[0]?.country ?? input.country) : null,
      pipelineLostPct: input.lostPct,
      pipelineLostT: r1(lostT),
      shipmentsAffected: shipments,
      daysLost: drop,
      otherActiveShocks: others, // already counted in "before"
      before,
      after,
      divisions,
      forecast,
      newAlerts: [] as Awaited<ReturnType<AlertsService['findOne']>>[],
      updatedAlerts: [] as Awaited<ReturnType<AlertsService['findOne']>>[],
    };
    if (input.saveAlerts) {
      for (const alert of this.buildAlerts(input, name, nameBn, result, divisionRows)) {
        const { id, created } = await this.alerts.raise(alert);
        (created ? result.newAlerts : result.updatedAlerts).push(await this.alerts.findOne(id));
      }
    }
    return result;
  }

  /** Tonnes on order that may not arrive because of real, still active shocks. Drills are not counted. (Public barometer, Dec 18.) */
  async importsAtRiskT(commodityId: string): Promise<number> {
    const shocks = await this.activeShocks(commodityId);
    if (!shocks.length) return 0;
    return (await this.pipelineByCountry(commodityId)).reduce((sum, p) => {
      const pct = shocks.find((s) => s.country.toLowerCase() === p.country.toLowerCase())?.lostPct ?? 0;
      return sum + (p.qtyT * pct) / 100;
    }, 0);
  }

  // ------------------------------------------------------------------------------------------------

  /** Real (not simulated) bans and restrictions from the last 14 days whose alert has not been dismissed. */
  private async activeShocks(commodityId: string): Promise<{ country: string; lostPct: number }[]> {
    const rows = await this.db.query(
      `SELECT e.country, bool_or(e.event_type = 'export_ban') AS ban
         FROM alerts a JOIN news_events e ON e.event_id = a.news_event_id
        WHERE a.commodity_id = $1 AND a.alert_type = 'import' AND a.status <> 'dismissed'
          AND a.created_at > now() - interval '14 days'
          AND e.event_type IN ('export_ban', 'export_restriction') AND e.country IS NOT NULL
          AND NOT starts_with(a.title, $2)
        GROUP BY e.country`,
      [commodityId, SIMULATION_PREFIX],
    );
    return rows.map((r) => ({ country: r.country as string, lostPct: r.ban ? 100 : restrictionLossPct() }));
  }

  /** Tonnes per day normally ordered from these countries (average of the last 90 days) that now stop. country null = all. */
  private async newOrdersLostPerDay(commodityId: string, shocks: { country: string | null; lostPct: number }[]): Promise<number> {
    const asOf = await this.data.asOfDate();
    const rows = await this.db.query(
      `SELECT origin_country, SUM(qty_t) / 90 AS t_per_day FROM import_shipments
        WHERE commodity_id = $1 AND status <> 'cancelled' AND lc_opened_on > $2::date - 90 AND lc_opened_on <= $2::date
        GROUP BY origin_country`,
      [commodityId, asOf],
    );
    return rows.reduce((sum, r) => {
      const pct = Math.max(0, ...shocks
        .filter((s) => s.country === null || s.country.toLowerCase() === String(r.origin_country).toLowerCase())
        .map((s) => s.lostPct));
      return sum + (Number(r.t_per_day) * pct) / 100;
    }, 0);
  }

  private async shockForecast(commodityId: string, lostT: number, newOrdersLostTPerDay: number, normalGapDate: string | null) {
    const none = { ok: false, gapDate: null, gapInDays: null, normalGapDate, points: [], modelVersion: null };
    const asOf = await this.data.asOfDate();
    if (!asOf) return { ...none, error: 'The stock ledger is empty' };
    const f = await this.forecastJob.forecastOne(commodityId, asOf, { scenario: 'shock', pipelineLostT: lostT, newOrdersLostTPerDay });
    if (!f.ok || !f.response) return { ...none, error: f.error ?? 'no forecast' };
    // simulations add a forecast each time: keep the table small
    await this.db.query(
      `DELETE FROM forecasts WHERE scenario = 'shock' AND created_at < now() - ($1::int * interval '1 day')`,
      [ForecastJob.KEEP_DAYS],
    );
    const points = f.response.daysOfSupply;
    const index = points.findIndex((p) => p.date === f.response!.gapDate);
    return {
      ok: true,
      gapDate: f.response.gapDate,
      gapInDays: index < 0 ? null : index + 1,
      normalGapDate,
      points,
      modelVersion: f.response.modelVersion,
    };
  }

  private buildAlerts(
    input: ShockInput,
    name: string,
    nameBn: string,
    r: {
      country: string | null;
      pipelineLostT: number;
      shipmentsAffected: number;
      daysLost: number;
      otherActiveShocks: { country: string; lostPct: number }[];
      before: { daysOfSupply: number };
      after: { daysOfSupply: number };
      forecast: { ok: boolean; gapDate: string | null; gapInDays: number | null; normalGapDate: string | null };
    },
    divisions: DivisionRow[],
  ): NewAlert[] {
    const common = {
      commodityId: input.commodityId,
      newsEventId: input.newsEventId ?? null,
      simulated: input.simulated,
    };
    const from = r.country ?? 'all import sources';
    const fromBn = r.country ? bnCountry(r.country) : 'সব আমদানি উৎস';
    const out: NewAlert[] = [];
    const isShock = r.daysLost >= SHOCK_MIN_DROP_DAYS;

    // a) the imports that are at risk
    const reasons: [string, string][] = [
      [`${r.shipmentsAffected} contracted shipment(s) from ${from} affected`, `${fromBn} থেকে চুক্তিবদ্ধ ${bnNum(r.shipmentsAffected)}টি চালান ক্ষতিগ্রস্ত`],
      [`${tonnes(r.pipelineLostT)} t of imports at risk (${input.lostPct}% of what is on order)`, `${tonnesBn(r.pipelineLostT)} টন আমদানি ঝুঁকিতে (অর্ডারের ${bnNum(input.lostPct)}%)`],
      ...(input.assumption ? [input.assumption] : []),
      ...(r.otherActiveShocks.length ? [[`On top of the active shock(s): ${r.otherActiveShocks.map((s) => s.country).join(', ')}`, `আগে থেকে সক্রিয় শকের সঙ্গে যোগ হয়েছে: ${r.otherActiveShocks.map((s) => bnCountry(s.country)).join(', ')}`] as [string, string]] : []),
      ...(input.headline ? [[`News: ${input.headline}`, `সংবাদ: ${input.headline}`] as [string, string]] : []),
    ];
    out.push({
      ...common,
      type: 'import',
      level: isShock ? 'red' : 'amber',
      title: `Import shock · ${name} · ${r.country ?? 'all sources'}`,
      titleBn: `আমদানি শক · ${nameBn} · ${r.country ? fromBn : 'সব উৎস'}`,
      body: r.pipelineLostT > 0
        ? `${tonnes(r.pipelineLostT)} t of contracted ${name.toLowerCase()} from ${from} may not arrive. National supply falls from ${r.before.daysOfSupply} to ${r.after.daysOfSupply} days.`
        : `${r.country} announced a measure on ${name.toLowerCase()} exports. No shipments from there are on order, so supply today is unchanged. Watch for panic buying and plan other sources.`,
      bodyBn: r.pipelineLostT > 0
        ? `${fromBn} থেকে চুক্তিবদ্ধ ${tonnesBn(r.pipelineLostT)} টন ${nameBn} নাও আসতে পারে। জাতীয় সরবরাহ ${bnNum(r.before.daysOfSupply)} দিন থেকে কমে ${bnNum(r.after.daysOfSupply)} দিনে নামবে।`
        : `${fromBn} ${nameBn} রপ্তানির ওপর ব্যবস্থা ঘোষণা করেছে। সেখান থেকে কোনো চালান অর্ডারে নেই, তাই আজকের সরবরাহ অপরিবর্তিত। আতঙ্কে কেনাকাটার দিকে নজর রাখুন এবং বিকল্প উৎস ভাবুন।`,
      reasons: r.pipelineLostT > 0 ? reasons : reasons.slice(2),
      confidence: input.confidence ?? null,
    });
    if (r.pipelineLostT <= 0) return out;

    // b) will there be a shortage, or a clearly worse one?
    const wasShort = r.before.daysOfSupply < GAP_DAYS;
    const isShort = r.after.daysOfSupply < GAP_DAYS;
    const newGap = !!r.forecast.gapDate && (!r.forecast.normalGapDate || r.forecast.gapDate < r.forecast.normalGapDate);
    if (wasShort ? isShock : isShort || newGap) {
      const body = wasShort
        ? `Supply was already below the ${GAP_DAYS}-day safety line (${r.before.daysOfSupply} days) and falls further to ${r.after.daysOfSupply} days.`
        : isShort
          ? `Supply falls below the ${GAP_DAYS}-day safety line at once: ${r.after.daysOfSupply} days left.`
          : `The AI forecast sees supply falling below ${GAP_DAYS} days on ${r.forecast.gapDate} (in ${r.forecast.gapInDays} days) if no other country fills the gap. ${
              r.forecast.normalGapDate ? `Without the shock: ${r.forecast.normalGapDate}.` : 'Without the shock, no shortage was expected in the next 60 days.'}`;
      const bodyBn = wasShort
        ? `সরবরাহ আগে থেকেই ${bnNum(GAP_DAYS)} দিনের নিরাপদ সীমার নিচে ছিল (${bnNum(r.before.daysOfSupply)} দিন), এখন আরও কমে ${bnNum(r.after.daysOfSupply)} দিন।`
        : isShort
          ? `সরবরাহ সঙ্গে সঙ্গে ${bnNum(GAP_DAYS)} দিনের নিরাপদ সীমার নিচে নামবে: বাকি ${bnNum(r.after.daysOfSupply)} দিন।`
          : `অন্য কোনো দেশ ঘাটতি পূরণ না করলে এআই পূর্বাভাস অনুযায়ী ${bnDate(r.forecast.gapDate!)} তারিখে (${bnNum(r.forecast.gapInDays ?? 0)} দিনের মধ্যে) সরবরাহ ${bnNum(GAP_DAYS)} দিনের নিচে নামবে। ${
              r.forecast.normalGapDate ? `শক না হলে: ${bnDate(r.forecast.normalGapDate)}।` : 'শক না হলে আগামী ৬০ দিনে কোনো ঘাটতির আশঙ্কা ছিল না।'}`;
      out.push({
        ...common,
        type: 'shortage',
        level: isShort || (r.forecast.gapInDays ?? 99) <= 14 ? 'red' : 'amber',
        title: `Shortage risk · ${name}`,
        titleBn: `ঘাটতির ঝুঁকি · ${nameBn}`,
        body,
        bodyBn,
        reasons: [
          [`${r.daysLost} days of supply lost`, `${bnNum(r.daysLost)} দিনের সরবরাহ হারাবে`],
          ...(r.forecast.ok ? [] : [['AI forecast not available: based on stock and imports only', 'এআই পূর্বাভাস পাওয়া যায়নি: শুধু মজুদ ও আমদানির ভিত্তিতে হিসাব'] as [string, string]]),
        ],
      });
    }

    // c) can stock be moved from a well-supplied division to the shortest one?
    const move = suggestTransfer(divisions);
    if (move && isShock) {
      out.push({
        ...common,
        type: 'release',
        level: 'amber',
        title: `Suggested release · ${name} · ${move.from.nameEn} → ${move.to.nameEn}`,
        titleBn: `প্রস্তাবিত সরবরাহ · ${nameBn} · ${move.from.nameBn} → ${move.to.nameBn}`,
        body: `Moving ${tonnes(move.qtyT)} t lifts stock in ${move.to.nameEn} from ${move.toBefore} to ${move.toAfter} days. ${move.from.nameEn} goes from ${move.fromBefore} to ${move.fromAfter} days.`,
        bodyBn: `${tonnesBn(move.qtyT)} টন সরালে ${move.to.nameBn} বিভাগের মজুদ ${bnNum(move.toBefore)} থেকে ${bnNum(move.toAfter)} দিনে উঠবে। ${move.from.nameBn} বিভাগের মজুদ ${bnNum(move.fromBefore)} থেকে ${bnNum(move.fromAfter)} দিনে নামবে।`,
        reasons: [
          [`${move.to.nameEn} has the lowest stock: ${move.toBefore} days`, `${move.to.nameBn} বিভাগে মজুদ সবচেয়ে কম: ${bnNum(move.toBefore)} দিন`],
          [`${move.from.nameEn} has the highest stock: ${move.fromBefore} days`, `${move.from.nameBn} বিভাগে মজুদ সবচেয়ে বেশি: ${bnNum(move.fromBefore)} দিন`],
          ['Only stock already in the country is counted, not imports', 'শুধু দেশে থাকা মজুদ ধরা হয়েছে, আমদানি নয়'],
        ],
        divisionId: move.to.divisionId,
      });
    }
    return out;
  }

  private async divisionStock(commodityId: string, nationalDemandT: number): Promise<DivisionRow[]> {
    const rows = await this.db.query(
      `SELECT d.division_id, d.name_en, d.name_bn, GREATEST(COALESCE(s.stock_t, 0), 0) AS stock_t
         FROM divisions d
         LEFT JOIN v_division_stock s ON s.division_id = d.division_id AND s.commodity_id = $1
        ORDER BY d.division_id`,
      [commodityId],
    );
    const share = (id: number) => DIVISION_DEMAND_SHARE[id] ?? 1 / rows.length;
    const total = rows.reduce((s, r) => s + share(Number(r.division_id)), 0);
    return rows.map((r) => ({
      divisionId: Number(r.division_id),
      nameEn: r.name_en,
      nameBn: r.name_bn,
      stockT: Number(r.stock_t),
      demandT: (nationalDemandT * share(Number(r.division_id))) / total,
    }));
  }

  private async commodityName(id: string): Promise<{ name: string; nameBn: string }> {
    const rows = await this.db.query(`SELECT name_en, name_bn FROM commodities WHERE commodity_id = $1`, [id]);
    return { name: rows[0]?.name_en ?? id, nameBn: rows[0]?.name_bn ?? id };
  }
}

/** Best-supplied division → worst-supplied one, without pushing the giver below the national average. */
export function suggestTransfer(divisions: DivisionRow[]) {
  if (divisions.length < 2) return null;
  const days = (d: DivisionRow) => d.stockT / d.demandT;
  const sorted = [...divisions].sort((a, b) => days(a) - days(b));
  const to = sorted[0];
  const from = sorted[sorted.length - 1];
  const average = divisions.reduce((s, d) => s + d.stockT, 0) / divisions.reduce((s, d) => s + d.demandT, 0);
  const spare = from.stockT - average * from.demandT;
  const needed = average * to.demandT - to.stockT;
  const qtyT = Math.floor(Math.min(spare, needed) / 10) * 10;
  if (days(to) >= GAP_DAYS || qtyT < MIN_TRANSFER_T) return null;
  return {
    from,
    to,
    qtyT,
    toBefore: r1(days(to)),
    toAfter: r1((to.stockT + qtyT) / to.demandT),
    fromBefore: r1(days(from)),
    fromAfter: r1((from.stockT - qtyT) / from.demandT),
  };
}
