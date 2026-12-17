import { ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { AiClientService } from '../ai-client/ai-client.service';
import { NewsEventType, RadarResponse } from '../ai-client/ai.types';
import { AlertsService } from '../alerts/alerts.service';
import { CommoditiesService } from '../commodities/commodities.service';
import { SimulatorService } from './simulator.service';
import { bnCountry, bnNum } from '../common/bangla';
import { radarMinConfidence, restrictionLossPct } from './shock.config';
import { CheckHeadlineDto, ConfirmEventDto, SimulateShockDto } from './dto/shock.dto';

const HOME_COUNTRY = 'Bangladesh';

const SELECT_EVENTS = `
  SELECT e.event_id, e.headline, e.source_name, e.url, e.published_at, e.detected_at, e.country, e.event_type,
         e.confidence, e.commodity_id,
         (SELECT COUNT(*) FROM alerts a WHERE a.news_event_id = e.event_id) AS alert_count
    FROM news_events e`;

type Alert = Awaited<ReturnType<AlertsService['findOne']>>;
type Simulation = Awaited<ReturnType<SimulatorService['simulate']>>;

interface Impact {
  event: ReturnType<typeof toJson>;
  note: string; // what the radar did and why, in plain words
  noteBn: string;
  simulation: Simulation | null;
  newAlerts: Alert[];
  updatedAlerts: Alert[];
}

/**
 * Shock radar: news headline → AI (what happened, which product, which country) → saved in news_events
 * → for a ban or restriction the shock simulation runs with the real shipments → alerts are stored.
 */
@Injectable()
export class ShockService {
  private readonly logger = new Logger(ShockService.name);

  constructor(
    private readonly db: DbService,
    private readonly ai: AiClientService,
    private readonly alerts: AlertsService,
    private readonly commodities: CommoditiesService,
    private readonly simulator: SimulatorService,
  ) {}

  // ---------------------------------------------------------------- "Simulate" button

  simulate(dto: SimulateShockDto) {
    return this.simulator.simulate({
      commodityId: dto.commodityId,
      country: dto.country ?? null,
      lostPct: dto.pipelineLostPct ?? 100,
      simulated: true,
      saveAlerts: dto.saveAlerts ?? true,
    });
  }

  async resetSimulation() {
    return { removedAlerts: await this.alerts.clearSimulated() };
  }

  /** For the "which country?" menu: where are the contracted imports coming from? */
  async sources(commodityId: string) {
    if (!(await this.commodities.findAll()).some((c) => c.id === commodityId)) {
      throw new NotFoundException(`Commodity "${commodityId}" not found`);
    }
    return this.simulator.pipelineByCountry(commodityId);
  }

  // ---------------------------------------------------------------- radar

  /** Newest headlines first. onlyEvents = leave out headlines that mean nothing for supply. */
  async listEvents(limit: number, onlyEvents: boolean) {
    const rows = await this.db.query(
      `${SELECT_EVENTS}
        WHERE ($2::boolean = false OR e.event_type <> 'none')
        ORDER BY e.detected_at DESC, e.event_id DESC
        LIMIT $1`,
      [Math.min(Math.max(limit, 1), 100), onlyEvents],
    );
    return rows.map(toJson);
  }

  async checkHeadline(dto: CheckHeadlineDto & { publishedAt?: string }) {
    const known = await this.commodities.findAll();
    const result = await this.ai.classifyHeadline({
      headline: dto.headline,
      commodities: known.map((c) => ({ id: c.id, names: [c.nameEn, c.nameBn] })),
    });
    if (!result) {
      throw new ServiceUnavailableException('The AI service is not reachable, so the headline was not checked or saved. Try again in a minute.');
    }
    const tracked = result.commodityIds.filter((id) => known.some((c) => c.id === id));
    const { ids, duplicate } = await this.saveEvents(dto, result, tracked.length ? tracked : [null]);

    const impacts: Impact[] = [];
    for (const id of ids) impacts.push(await this.react(id, duplicate));
    const first = impacts[0];
    return {
      ...first.event, // contract: id, headline, commodityId, country, eventType, confidence, detectedAt
      reason: result.reason,
      duplicate,
      note: first.note,
      noteBn: first.noteBn,
      impacts, // one per commodity named in the headline
    };
  }

  /**
   * A regulator read the headline and confirms (or corrects) what it means. Then the radar reacts.
   * The AI confidence is cleared: from here on it is a human decision, not an AI guess.
   */
  async confirm(eventId: number, dto: ConfirmEventDto) {
    const event = await this.getEvent(eventId);
    if (event.alertCount > 0) throw new ConflictException(`Event ${eventId} already has alerts. Act on those instead.`);
    const commodityId = dto.commodityId ?? event.commodityId;
    if (commodityId && !(await this.commodities.findAll()).some((c) => c.id === commodityId)) {
      throw new NotFoundException(`Commodity "${commodityId}" not found`);
    }
    await this.db.query(
      `UPDATE news_events SET event_type = $2, commodity_id = $3, country = $4, confidence = NULL WHERE event_id = $1`,
      [eventId, dto.eventType, commodityId, dto.country ?? event.country],
    );
    return this.react(eventId, false);
  }

  // ---------------------------------------------------------------- internals

  private async getEvent(id: number) {
    const rows = await this.db.query(`${SELECT_EVENTS} WHERE e.event_id = $1`, [id]);
    if (!rows.length) throw new NotFoundException(`News event ${id} not found`);
    return toJson(rows[0]);
  }

  /** Saves one row per commodity. The same headline within 24 hours is not saved twice. */
  private saveEvents(dto: CheckHeadlineDto & { publishedAt?: string }, r: RadarResponse, commodityIds: (string | null)[]) {
    return this.db.transaction(async (client) => {
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`news:${dto.headline.toLowerCase()}`]);
      const old = await client.query(
        `SELECT event_id FROM news_events
          WHERE lower(headline) = lower($1) AND detected_at > now() - interval '24 hours' ORDER BY event_id`,
        [dto.headline],
      );
      if (old.rowCount) return { ids: old.rows.map((x) => Number(x.event_id)), duplicate: true };
      const ids: number[] = [];
      for (const c of commodityIds) {
        const row = await client.query(
          `INSERT INTO news_events (headline, source_name, url, published_at, country, event_type, confidence, commodity_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING event_id`,
          [dto.headline, dto.source || 'entered by regulator', dto.url ?? null, dto.publishedAt ?? null,
           r.country?.slice(0, 60) ?? null, r.eventType, r.confidence, c],
        );
        ids.push(Number(row.rows[0].event_id));
      }
      return { ids, duplicate: false };
    });
  }

  /** Decide what a saved event means and store the alerts. */
  private async react(eventId: number, duplicate: boolean): Promise<Impact> {
    const event = await this.getEvent(eventId);
    const done = async (note: string, noteBn: string, part: Partial<Impact> = {}): Promise<Impact> => ({
      event: await this.getEvent(eventId), // again: the alert count may have changed
      note,
      noteBn,
      simulation: null,
      newAlerts: [],
      updatedAlerts: [],
      ...part,
    });

    if (duplicate) return done('This headline was already checked in the last 24 hours. No new alerts.', 'এই শিরোনাম গত ২৪ ঘণ্টায় একবার যাচাই করা হয়েছে। নতুন সতর্কবার্তা নেই।');
    if (event.eventType === 'none') {
      const open = event.commodityId && event.country ? await this.activeAlert(event.commodityId, event.country) : null;
      return done(
        open
          ? `No new measure found. Alert #${open} about ${event.country} is still active: if this news means the measure is over, close that alert.`
          : 'No trade measure found. Saved, no alert needed.',
        open
          ? `নতুন কোনো ব্যবস্থা পাওয়া যায়নি। ${bnCountry(event.country!)} নিয়ে সতর্কবার্তা #${bnNum(open)} এখনও সক্রিয়: এই সংবাদের অর্থ যদি হয় ব্যবস্থাটি শেষ, তাহলে সেটি বন্ধ করুন।`
          : 'কোনো বাণিজ্য ব্যবস্থা পাওয়া যায়নি। সংরক্ষিত হয়েছে, সতর্কবার্তার প্রয়োজন নেই।',
      );
    }
    if (!event.commodityId) return done('A trade measure, but not about a commodity on the ledger. Saved, no alert.', 'এটি একটি বাণিজ্য ব্যবস্থা, তবে খতিয়ানের কোনো পণ্য নিয়ে নয়। সংরক্ষিত হয়েছে, সতর্কবার্তা নেই।');
    if (event.needsReview) {
      const pct = Math.round((event.confidence ?? 0) * 100);
      return done(
        `The AI is not sure (${pct}%). Please read the headline and confirm or correct it. No alert until then.`,
        `এআই নিশ্চিত নয় (${bnNum(pct)}%)। শিরোনামটি পড়ে নিশ্চিত বা সংশোধন করুন। তার আগে কোনো সতর্কবার্তা দেওয়া হবে না।`,
      );
    }
    if (event.eventType !== 'duty_hike' && event.country === HOME_COUNTRY) {
      return done("Bangladesh's own export measure keeps stock in the country. No import shock.", 'বাংলাদেশের নিজস্ব রপ্তানি ব্যবস্থায় পণ্য দেশেই থাকে। আমদানি শক নেই।');
    }

    const { nameEn: name, nameBn } = (await this.commodities.findAll()).find((c) => c.id === event.commodityId)!;
    const news: [string, string] = [`News: ${event.headline}`, `সংবাদ: ${event.headline}`];
    const base = {
      type: 'import' as const,
      level: 'amber' as const,
      commodityId: event.commodityId,
      newsEventId: event.id,
      confidence: event.confidence,
    };

    if (event.eventType === 'duty_hike') {
      const who = event.country ? ` (${event.country})` : '';
      const alert = await this.raise({
        ...base,
        title: `Duty change · ${name}${event.country ? ` · ${event.country}` : ''}`,
        titleBn: `শুল্ক পরিবর্তন · ${nameBn}${event.country ? ` · ${bnCountry(event.country)}` : ''}`,
        body: `A higher duty${who} makes ${name.toLowerCase()} imports more expensive. Shipments on order still arrive, so supply is unchanged for now. Watch prices and new orders.`,
        bodyBn: `শুল্ক বাড়ায়${event.country ? ` (${bnCountry(event.country)})` : ''} ${nameBn} আমদানির খরচ বাড়বে। অর্ডার করা চালান তবু আসবে, তাই আপাতত সরবরাহ অপরিবর্তিত। দাম ও নতুন অর্ডারের দিকে নজর রাখুন।`,
        reasons: [news],
      });
      return done('Duty increase: import watch alert stored. Shipments already on order are not affected.', 'শুল্ক বৃদ্ধি: আমদানি নজরদারির সতর্কবার্তা সংরক্ষিত। অর্ডার করা চালানে প্রভাব নেই।', alert);
    }
    if (!event.country) {
      const alert = await this.raise({
        ...base,
        title: `Import watch · ${name} · country unknown`,
        titleBn: `আমদানি নজরদারি · ${nameBn} · দেশ অজানা`,
        body: `The headline reports an export measure on ${name.toLowerCase()} but does not name the country. Check the source, then run the shock simulation for that country.`,
        bodyBn: `শিরোনামে ${nameBn} রপ্তানির ওপর ব্যবস্থার কথা আছে, কিন্তু দেশের নাম নেই। সূত্র যাচাই করুন, তারপর সেই দেশের জন্য শক সিমুলেশন চালান।`,
        reasons: [news],
      });
      return done('Country not named: alert stored, simulation not run because the affected shipments are unknown.', 'দেশের নাম নেই: সতর্কবার্তা সংরক্ষিত, তবে কোন চালান ক্ষতিগ্রস্ত তা অজানা বলে সিমুলেশন চালানো হয়নি।', alert);
    }

    const ban = event.eventType === 'export_ban';
    const simulation = await this.simulator.simulate({
      commodityId: event.commodityId,
      country: event.country,
      lostPct: ban ? 100 : restrictionLossPct(),
      simulated: false,
      saveAlerts: true,
      newsEventId: event.id,
      confidence: event.confidence ?? undefined,
      headline: event.headline,
      assumption: ban
        ? undefined
        : [`Assumption: a restriction stops ${restrictionLossPct()}% of shipments`, `অনুমান: সীমিতকরণে ${bnNum(restrictionLossPct())}% চালান আটকে যায়`],
    });
    this.logger.log(`Radar: ${event.eventType} ${event.country}/${event.commodityId}: ${simulation.newAlerts.length} new, ${simulation.updatedAlerts.length} updated alert(s)`);
    const { newAlerts, updatedAlerts } = simulation;
    return done(
      simulation.pipelineLostT > 0
        ? `${ban ? 'Export ban' : 'Export restriction'}: forecast re-run, ${newAlerts.length} new and ${updatedAlerts.length} updated alert(s).`
        : `${event.country} has no ${name.toLowerCase()} shipments on order for Bangladesh, so supply is unchanged. Watch alert stored.`,
      simulation.pipelineLostT > 0
        ? `${ban ? 'রপ্তানি নিষেধাজ্ঞা' : 'রপ্তানি সীমিতকরণ'}: পূর্বাভাস আবার চালানো হয়েছে, ${bnNum(newAlerts.length)}টি নতুন ও ${bnNum(updatedAlerts.length)}টি হালনাগাদ সতর্কবার্তা।`
        : `${bnCountry(event.country)} থেকে বাংলাদেশের জন্য ${nameBn} এর কোনো চালান অর্ডারে নেই, তাই সরবরাহ অপরিবর্তিত। নজরদারির সতর্কবার্তা সংরক্ষিত।`,
      { simulation, newAlerts, updatedAlerts },
    );
  }

  /** The active import alert of a real event for this commodity + country, if any. */
  private async activeAlert(commodityId: string, country: string): Promise<number | null> {
    const rows = await this.db.query(
      `SELECT a.alert_id FROM alerts a JOIN news_events e ON e.event_id = a.news_event_id
        WHERE a.commodity_id = $1 AND a.alert_type = 'import' AND a.status <> 'dismissed'
          AND e.country = $2 AND e.event_type IN ('export_ban', 'export_restriction')
          AND a.created_at > now() - interval '14 days'
        ORDER BY a.alert_id DESC LIMIT 1`,
      [commodityId, country],
    );
    return rows.length ? Number(rows[0].alert_id) : null;
  }

  private async raise(a: Parameters<AlertsService['raise']>[0]): Promise<Pick<Impact, 'newAlerts' | 'updatedAlerts'>> {
    const { id, created } = await this.alerts.raise(a);
    const alert = await this.alerts.findOne(id);
    return { newAlerts: created ? [alert] : [], updatedAlerts: created ? [] : [alert] };
  }
}

function toJson(r: any) {
  const confidence = r.confidence === null ? null : Number(r.confidence);
  const alertCount = Number(r.alert_count);
  return {
    id: Number(r.event_id),
    headline: r.headline as string,
    commodityId: r.commodity_id as string | null,
    country: r.country as string | null,
    eventType: r.event_type as NewsEventType,
    confidence,
    detectedAt: new Date(r.detected_at).toISOString(),
    publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
    source: r.source_name as string | null,
    url: r.url as string | null,
    alertCount,
    // an event the AI is unsure about waits for a person
    needsReview: r.event_type !== 'none' && r.commodity_id !== null && alertCount === 0 && confidence !== null && confidence < radarMinConfidence(),
  };
}
