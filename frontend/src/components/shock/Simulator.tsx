import { useEffect, useState } from 'react';
import { api } from '../../api/endpoints';
import type { Commodity, ImportSource, SimulationResult } from '../../api/types';
import { errorText, useLang } from '../../i18n';
import { Card, Tag, coverTone } from '../Ui';
import { countryText } from './text';

/** "What if this country stops exporting?" The backend calculates it from the real shipments on order. */
export default function Simulator({
  commodity, result, onResult, onReset, hasSimulation,
}: {
  commodity: Commodity;
  result: SimulationResult | null;
  onResult: (r: SimulationResult) => void;
  onReset: () => Promise<void>;
  hasSimulation: boolean;
}) {
  const { t, n } = useLang();
  const [sources, setSources] = useState<ImportSource[] | null>(null);
  const [country, setCountry] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true; // ignore a slow answer for a commodity that is no longer selected
    setSources(null);
    setError('');
    api.importSources(commodity.id)
      .then((s) => {
        if (!current) return;
        setSources(s);
        setCountry(s[0]?.country ?? '');
      })
      .catch((e: Error) => current && setError(e.message));
    return () => { current = false; };
  }, [commodity.id]);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const simulate = () =>
    run(async () => onResult(await api.simulateShock({ commodityId: commodity.id, ...(country ? { country } : {}) })));

  const name = t({ en: commodity.nameEn, bn: commodity.nameBn });
  return (
    <Card>
      <div className="card-h"><h3>⚡ {t({ en: 'Shock simulator', bn: 'শক সিমুলেটর' })} · {name}</h3></div>
      {sources && sources.length === 0 ? (
        <p className="muted small">{t({ en: 'No imports on order for this commodity, so there is nothing to lose.', bn: 'এই পণ্যের কোনো আমদানি অর্ডারে নেই।' })}</p>
      ) : (
        <div className="sk-row">
          <label className="sk-grow">
            <span className="f-l">{t({ en: 'What if this country bans exports?', bn: 'এই দেশ রপ্তানি নিষিদ্ধ করলে কী হবে?' })}</span>
            <select value={country} onChange={(e) => setCountry(e.target.value)} disabled={!sources || busy}>
              {(sources ?? []).map((s) => (
                <option key={s.country} value={s.country}>
                  {t(countryText(s.country))} · {n(s.qtyT)} {t({ en: 't on order', bn: 'টন অর্ডারে' })}
                </option>
              ))}
              <option value="">{t({ en: 'All countries at once', bn: 'একসাথে সব দেশ' })}</option>
            </select>
          </label>
          <button className="btn warn" onClick={simulate} disabled={!sources || busy}>
            {busy ? t({ en: 'Calculating…', bn: 'হিসাব হচ্ছে…' }) : t({ en: 'Simulate', bn: 'সিমুলেট করুন' })}
          </button>
          {(hasSimulation || result) && (
            <button className="btn ghost" onClick={() => run(onReset)} disabled={busy}>↺ {t({ en: 'Reset', bn: 'রিসেট' })}</button>
          )}
        </div>
      )}
      {error && <div className="err" role="alert" style={{ marginTop: 10 }}>{t(errorText(error))}</div>}
      {result && <ResultView r={result} />}
    </Card>
  );
}

function ResultView({ r }: { r: SimulationResult }) {
  const { t, n, lang } = useLang();
  const f = r.forecast;
  const date = (d: string) =>
    new Date(`${d}T00:00:00`).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <div className="sk-result" aria-live="polite">
      <div className="sk-change">
        <div className="kpi-val">
          <span className={`c-${coverTone(r.before.daysOfSupply)}`}>{n(r.before.daysOfSupply, 1)}</span>
          <span className="muted"> → </span>
          <span className={`c-${coverTone(r.after.daysOfSupply)}`}>{n(r.after.daysOfSupply, 1)}</span>
          <small> {t({ en: 'days of supply', bn: 'দিনের সরবরাহ' })}</small>
        </div>
        {r.after.status === 'shock' && <Tag tone="r">{t({ en: 'Shock', bn: 'শক' })}</Tag>}
      </div>
      <p className="muted small">
        {t({
          en: `${n(r.pipelineLostT)} t on ${n(r.shipmentsAffected)} shipment(s) lost${r.country ? ` from ${r.country}` : ''}.`,
          bn: `${r.country ? `${countryText(r.country).bn} থেকে ` : ''}${n(r.shipmentsAffected)}টি চালানের ${n(r.pipelineLostT)} টন হারাবে।`,
        })}
      </p>

      {f.ok ? (
        <>
          <div className="f-l" style={{ marginTop: 14 }}>{t({ en: 'AI forecast after the shock, next 60 days', bn: 'শকের পর এআই পূর্বাভাস, আগামী ৬০ দিন' })}</div>
          <ForecastLine points={f.points} />
          <div className={`f-v ${f.gapDate ? 'c-r' : 'c-g'}`}>
            {f.gapDate
              ? t({
                  en: `Below 30 days on ${date(f.gapDate)} (in ${f.gapInDays} days)`,
                  bn: `${date(f.gapDate)} তারিখে ৩০ দিনের নিচে (${n(f.gapInDays ?? 0)} দিনের মধ্যে)`,
                })
              : t({ en: 'Stays above 30 days', bn: '৩০ দিনের উপরে থাকবে' })}
          </div>
          <div className="src">{t({ en: 'Assumes no other country replaces the lost orders.', bn: 'ধরে নেওয়া হয়েছে অন্য কোনো দেশ এই ঘাটতি পূরণ করবে না।' })}</div>
        </>
      ) : (
        <p className="err" style={{ marginTop: 10 }}>{t({ en: 'AI forecast not available right now. The numbers above come from stock and shipments.', bn: 'এআই পূর্বাভাস এখন পাওয়া যাচ্ছে না। উপরের সংখ্যা মজুদ ও চালান থেকে।' })}</p>
      )}

      <div className="f-l" style={{ marginTop: 14 }}>{t({ en: 'By division, after the shock (days)', bn: 'বিভাগভিত্তিক, শকের পর (দিন)' })}</div>
      <div className="bars">
        {r.divisions.map((d) => {
          const max = Math.max(60, ...r.divisions.map((x) => x.before));
          const tone = coverTone(d.daysOfSupply);
          return (
            <div className="bar-row" key={d.divisionId} title={`${t({ en: d.nameEn, bn: d.nameBn })}: ${n(d.before, 1)} → ${n(d.daysOfSupply, 1)}`}>
              <span>{t({ en: d.nameEn, bn: d.nameBn })}</span>
              <div className="track sk-track">
                <i className="sk-before" style={{ width: `${(d.before / max) * 100}%` }} />
                <i className={`bg-${tone}`} style={{ width: `${(d.daysOfSupply / max) * 100}%` }} />
              </div>
              <b className={`c-${tone}`}>{n(d.daysOfSupply)}</b>
            </div>
          );
        })}
      </div>
      <div className="legend">
        <span><i className="sk-before" /> {t({ en: 'before', bn: 'আগে' })}</span>
        <span><i className="bg-g" /> ≥ {n(45)}</span>
        <span><i className="bg-a" /> {n(30)}–{n(44)}</span>
        <span><i className="bg-r" /> &lt; {n(30)}</span>
      </div>
    </div>
  );
}

/** Days of supply for the next 60 days with the 30-day safety line. */
function ForecastLine({ points }: { points: { date: string; value: number }[] }) {
  const { t, n } = useLang();
  const w = 520, h = 170, left = 30, right = 10, top = 12, bottom = 22;
  const max = Math.ceil(Math.max(40, ...points.map((p) => p.value)) / 10) * 10;
  const x = (i: number) => left + (i * (w - left - right)) / Math.max(points.length - 1, 1);
  const y = (v: number) => h - bottom - (v * (h - top - bottom)) / max;
  const line = points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ');
  const first = points[0]?.value ?? 0;
  const last = points[points.length - 1]?.value ?? 0;
  return (
    <svg className="sk-chart" viewBox={`0 0 ${w} ${h}`} role="img"
      aria-label={t({ en: `From ${first.toFixed(0)} to ${last.toFixed(0)} days of supply in 60 days`, bn: `৬০ দিনে ${n(first)} থেকে ${n(last)} দিনের সরবরাহ` })}>
      {[0, max / 2, max].map((v) => (
        <g key={v}>
          <line x1={left} x2={w - right} y1={y(v)} y2={y(v)} stroke="var(--line)" />
          <text x={left - 6} y={y(v) + 4} textAnchor="end">{n(v)}</text>
        </g>
      ))}
      <line x1={left} x2={w - right} y1={y(30)} y2={y(30)} stroke="var(--r)" strokeDasharray="5 5" />
      <text x={w - right} y={y(30) - 5} textAnchor="end" className="sk-limit">{t({ en: '30-day safety line', bn: '৩০ দিনের নিরাপদ সীমা' })}</text>
      <polyline points={line} fill="none" stroke="var(--b)" strokeWidth="2.5" strokeLinejoin="round" />
      <text x={left} y={h - 5}>{t({ en: 'today', bn: 'আজ' })}</text>
      <text x={w - right} y={h - 5} textAnchor="end">{t({ en: '+60 days', bn: '+৬০ দিন' })}</text>
    </svg>
  );
}
