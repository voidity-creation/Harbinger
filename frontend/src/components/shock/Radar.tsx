import { useState, type FormEvent } from 'react';
import { api } from '../../api/endpoints';
import type { Commodity, NewsEventType, RadarEvent, RadarImpact } from '../../api/types';
import { useLang } from '../../i18n';
import { Card, Tag } from '../Ui';
import { EVENT_TEXT, EVENT_TONE, countryText } from './text';

const EXAMPLES = ['Brazil halts raw sugar exports with immediate effect', 'ইন্দোনেশিয়া পাম তেল রপ্তানি বন্ধ করেছে', 'India lifts ban on onion exports'];
/** Typed headlines can be all lowercase: show "india" as "India". */
const asTitle = (headline: string, country: string | null) => {
  const h = headline.trim();
  if (country && h.toLowerCase() === country.toLowerCase()) return country;
  return h.charAt(0).toUpperCase() + h.slice(1);
};
/** Shock radar: type or paste a headline, the AI says what it means, the backend reacts. */
export default function Radar({ events, commodities, onImpact }: {
  events: RadarEvent[];
  commodities: Commodity[];
  onImpact: (impacts: RadarImpact[]) => Promise<void>;
}) {
  const { t, n, lang } = useLang();
  const [headline, setHeadline] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [answer, setAnswer] = useState<RadarImpact[] | null>(null);

  const run = async (work: () => Promise<RadarImpact[]>) => {
    setBusy(true);
    setError('');
    setAnswer(null);
    try {
      const impacts = await work();
      setAnswer(impacts);
      await onImpact(impacts);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const check = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(async () => (await api.checkHeadline(headline.trim())).impacts)) setHeadline('');
  };
  const confirm = (id: number, type: NewsEventType) => run(async () => [await api.confirmEvent(id, type)]);

  const commodityName = (id: string | null) => {
    const c = commodities.find((x) => x.id === id);
    return c ? t({ en: c.nameEn, bn: c.nameBn }) : t({ en: 'other product', bn: 'অন্য পণ্য' });
  };
  const when = (iso: string) => new Date(iso).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'short' });

  return (
    <Card>
      <div className="card-h"><h3>📡 {t({ en: 'Shock radar', bn: 'শক রাডার' })}</h3></div>
      <form onSubmit={check}>
        <label>
          <span className="f-l">{t({ en: 'Check a news headline (English or Bangla)', bn: 'সংবাদ শিরোনাম যাচাই করুন (বাংলা বা ইংরেজি)' })}</span>
          <span className="sk-row">
            <input className="sk-grow" value={headline} onChange={(e) => setHeadline(e.target.value)} minLength={5} maxLength={400} required disabled={busy} />
            <button className="btn primary" disabled={busy || headline.trim().length < 5}>
              {busy ? t({ en: 'Checking…', bn: 'যাচাই হচ্ছে…' }) : t({ en: 'Check', bn: 'যাচাই' })}
            </button>
          </span>
        </label>
        <div className="sk-chips">
          {EXAMPLES.map((x) => <button key={x} type="button" className="sk-chip" onClick={() => setHeadline(x)} disabled={busy}>{x}</button>)}
        </div>
      </form>
      {error && <div className="err" role="alert">{error}</div>}
      <div aria-live="polite">
        {answer?.map((i) => (
          <div className="sk-answer" key={i.event.id}>
            <div className="sk-tags">
              <Tag tone={EVENT_TONE[i.event.eventType]}>{t(EVENT_TEXT[i.event.eventType])}</Tag>
              {i.event.commodityId && <Tag tone="b">{commodityName(i.event.commodityId)}</Tag>}
              {i.event.country && <Tag tone="b">{t(countryText(i.event.country))}</Tag>}
              {i.event.confidence !== null && <span className="conf">{t({ en: 'AI confidence', bn: 'এআই নির্ভরযোগ্যতা' })} {n(i.event.confidence * 100)}%</span>}
            </div>
            <p className="small muted">{i.note}</p>
          </div>
        ))}
      </div>

      <div className="f-l" style={{ marginTop: 16 }}>{t({ en: 'Latest trade measures found', bn: 'সর্বশেষ শনাক্ত বাণিজ্য ব্যবস্থা' })}</div>
      {events.length === 0 && <p className="muted small">{t({ en: 'Nothing found yet.', bn: 'এখনও কিছু পাওয়া যায়নি।' })}</p>}
      <ul className="sk-feed">
        {events.map((e) => (
          <li key={e.id}>
            <div className="sk-feed-top">
              <span className="sk-headline">{e.url ? <a href={e.url} target="_blank" rel="noreferrer noopener">{asTitle(e.headline, e.country)}</a> : asTitle(e.headline, e.country)}</span>
              <span className="conf">{when(e.detectedAt)}</span>
            </div>
            <div className="sk-tags">
              <Tag tone={EVENT_TONE[e.eventType]}>{t(EVENT_TEXT[e.eventType])}</Tag>
              <span className="conf">
                {commodityName(e.commodityId)}{e.country ? ` · ${t(countryText(e.country))}` : ''}
                {e.alertCount > 0 && ` · ${n(e.alertCount)} ${t({ en: 'alert(s)', bn: 'টি সতর্কতা' })}`}
              </span>
            </div>
            {e.needsReview && (
              <div className="sk-review">
                <span>{t({ en: 'The AI is not sure. What is it?', bn: 'এআই নিশ্চিত নয়। এটি কী?' })}</span>
                {(['export_ban', 'export_restriction', 'duty_hike', 'none'] as const).map((k) => (
                  <button key={k} className="sk-chip" disabled={busy} onClick={() => confirm(e.id, k)}>{t(EVENT_TEXT[k])}</button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
