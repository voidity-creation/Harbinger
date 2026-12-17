import { ConflictException, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ShockService } from './shock.service';
import { DbService } from '../db/db.service';

/**
 * Optional: lets the radar read news by itself from RSS feeds (free, no API key).
 * OFF unless RADAR_FEEDS is filled in backend/.env, so nothing unexpected happens during a demo.
 * Only headlines about a tracked commodity or about exports/duties are sent to the AI.
 */
@Injectable()
export class RadarFeedService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(RadarFeedService.name);
  private readonly seen = new Set<string>();
  private timer?: NodeJS.Timeout;
  private running = false;

  static readonly MAX_ITEMS = 40; // per feed and round
  static readonly MAX_AGE_DAYS = 3; // older news is history, not a warning

  constructor(
    private readonly shock: ShockService,
    private readonly db: DbService,
  ) {}

  private get feeds(): string[] {
    return (process.env.RADAR_FEEDS ?? '').split(/[\s,]+/).filter((u) => /^https?:\/\//.test(u));
  }

  onApplicationBootstrap() {
    if (!this.feeds.length) return;
    const minutes = Math.max(5, Number(process.env.RADAR_INTERVAL_MINUTES ?? 30) || 30);
    this.timer = setInterval(() => void this.poll().catch((e) => this.logger.warn(e?.message ?? e)), minutes * 60_000);
    this.logger.log(`Radar reads ${this.feeds.length} news feed(s) every ${minutes} min`);
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }

  async poll() {
    if (this.running) throw new ConflictException('The radar is already reading the news feeds.');
    this.running = true;
    const out = { feeds: this.feeds.length, headlinesRead: 0, checked: 0, events: 0, newAlerts: 0, errors: [] as string[] };
    try {
      for (const url of this.feeds) {
        let items: FeedItem[];
        try {
          const res = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { 'User-Agent': 'BazaarPulse shock radar' } });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          items = parseRss(await res.text()).slice(0, RadarFeedService.MAX_ITEMS);
        } catch (err: any) {
          out.errors.push(`${new URL(url).host}: ${err?.message ?? err}`);
          continue;
        }
        out.headlinesRead += items.length;
        for (const item of items) {
          const key = item.title.toLowerCase();
          const tooOld = item.publishedAt && Date.now() - Date.parse(item.publishedAt) > RadarFeedService.MAX_AGE_DAYS * 86_400_000;
          if (this.seen.has(key) || tooOld || item.title.length < 5 || !LOOKS_RELEVANT.test(item.title)) continue;
          const old = await this.db.query(`SELECT 1 FROM news_events WHERE lower(headline) = lower($1) LIMIT 1`, [item.title]);
          if (old.length) {
            this.seen.add(key);
            continue;
          }
          try {
            const r = await this.shock.checkHeadline({ headline: item.title, source: item.source, url: item.url, publishedAt: item.publishedAt });
            this.seen.add(key); // only after success: if the AI was down, try again next round
            out.checked++;
            if (r.eventType !== 'none') out.events++;
            out.newAlerts += r.impacts.reduce((n, i) => n + i.newAlerts.length, 0);
          } catch (err: any) {
            out.errors.push(err?.message ?? String(err));
            return out; // AI down: no point in trying the other headlines now
          }
        }
        if (this.seen.size > 5000) this.seen.clear();
      }
      return out;
    } finally {
      this.running = false;
    }
  }
}

const LOOKS_RELEVANT = /export|shipment|embargo|\bban|duty|duties|tariff|levy|quota|রপ্তানি|রফতানি|নিষেধাজ্ঞা|শুল্ক/i;

export interface FeedItem {
  title: string;
  source?: string;
  url?: string;
  publishedAt?: string;
}

/** Small RSS 2.0 reader: titles, links, sources and dates are all we need, so no extra package. */
export function parseRss(xml: string): FeedItem[] {
  return [...xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/gi)].map(([, item]) => {
    const get = (tag: string) => {
      const m = item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
      return m ? decode(m[1]) : undefined;
    };
    const source = get('source')?.slice(0, 80);
    let title = (get('title') ?? '').replace(/\s+/g, ' ').trim();
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -source.length - 3); // Google News adds " - Source"
    const link = get('link');
    const time = Date.parse(get('pubDate') ?? '');
    return {
      title: title.slice(0, 400),
      source: source ?? 'news feed',
      url: link && /^https?:\/\//.test(link) && link.length <= 400 ? link : undefined,
      publishedAt: Number.isNaN(time) ? undefined : new Date(time).toISOString(),
    };
  });
}

function decode(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(x?)([0-9a-f]+);/gi, (m, hex, n) => {
      const code = parseInt(n, hex ? 16 : 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    })
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, '')
    .trim();
}
