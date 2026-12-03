import { useState } from 'react';
import { useSim } from '../App';
import { useLang } from '../i18n';
import {
  ALERTS,
  COMMODITIES,
  DIVISIONS,
  DIVISION_COVER,
  SHOCK,
  STATUS_TEXT,
  SUGAR_PRICE_NORMAL,
  SUGAR_PRICE_SHOCKED,
  daysOfSupply,
  statusOf,
  type CommodityId,
} from '../data';
import { Card, STATUS_TONE, Sparkline, Tag, coverTone } from '../components/Ui';

export default function Dashboard() {
  const { t, n } = useLang();
  const { shocked, setShocked } = useSim();
  const [selected, setSelected] = useState<CommodityId>('sugar');
  const [sent, setSent] = useState<Record<string, boolean>>({});

  const current = COMMODITIES.find((c) => c.id === selected)!;
  const cover = shocked ? DIVISION_COVER[selected].shocked : DIVISION_COVER[selected].normal;
  const alerts = ALERTS.filter((a) => shocked || !a.shockOnly);

  return (
    <div className="page dash">
      <div className="page-head">
        <div>
          <div className="kicker">{t({ en: 'Ministry of Commerce · national view', bn: 'বাণিজ্য মন্ত্রণালয় · জাতীয় চিত্র' })}</div>
          <h1 className="h1">{t({ en: 'Regulator dashboard', bn: 'নিয়ন্ত্রক ড্যাশবোর্ড' })}</h1>
        </div>
        <div className="head-actions">
          {!shocked ? (
            <button className="btn warn" onClick={() => { setShocked(true); setSelected('sugar'); }}>
              ⚡ {t({ en: 'Simulate export ban (sugar)', bn: 'রপ্তানি নিষেধাজ্ঞা সিমুলেট করুন (চিনি)' })}
            </button>
          ) : (
            <button className="btn ghost" onClick={() => { setShocked(false); setSent({}); }}>
              ↺ {t({ en: 'Reset demo', bn: 'ডেমো রিসেট' })}
            </button>
          )}
        </div>
      </div>

      {shocked && (
        <div className="radar">
          <div className="radar-dot" />
          <div>
            <div className="radar-h">{t({ en: 'SHOCK RADAR · AI news monitor', bn: 'শক রাডার · এআই সংবাদ পর্যবেক্ষণ' })}</div>
            <div className="radar-q">{t(SHOCK.headline)}</div>
            <div className="radar-s">{t(SHOCK.source)} · {t({ en: 'Forecast re-run automatically', bn: 'পূর্বাভাস স্বয়ংক্রিয়ভাবে আবার চালানো হয়েছে' })}</div>
          </div>
        </div>
      )}

      <div className="grid g3 kpis">
        {COMMODITIES.map((c) => {
          const days = daysOfSupply(c, shocked);
          const st = statusOf(c, shocked);
          const tone = STATUS_TONE[st];
          const before = daysOfSupply(c, false);
          return (
            <button
              key={c.id}
              className={`card kpi ${selected === c.id ? 'sel' : ''}`}
              onClick={() => setSelected(c.id)}
            >
              <div className="kpi-top">
                <span className="kpi-name">{t(c.name)}</span>
                <Tag tone={tone}>{t(STATUS_TEXT[st])}</Tag>
              </div>
              <div className={`kpi-val c-${tone}`}>
                {n(days)}
                <small>{t({ en: ' days of supply', bn: ' দিনের সরবরাহ' })}</small>
              </div>
              {days !== before && (
                <div className="delta c-r">
                  ▼ {n(before - days)} {t({ en: 'days since shock', bn: 'দিন কমেছে শকের পর' })}
                </div>
              )}
              <div className="meter">
                <i className={`bg-${tone}`} style={{ width: `${Math.min(100, (days / 90) * 100)}%` }} />
              </div>
              <div className="kpi-sub">
                {t({ en: 'Stock', bn: 'মজুদ' })} {n(c.stockT)} {t({ en: 't', bn: 'টন' })} · {t({ en: 'Daily need', bn: 'দৈনিক চাহিদা' })} {n(c.dailyDemandT)} {t({ en: 't', bn: 'টন' })}
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid dash-main">
        <Card>
          <div className="card-h">
            <h3>
              {t(current.name)} · {t({ en: 'days of supply by division', bn: 'বিভাগভিত্তিক সরবরাহ (দিন)' })}
            </h3>
          </div>
          <div className="bars">
            {DIVISIONS.map((d, i) => {
              const v = cover[i];
              return (
                <div className="bar-row" key={d.en}>
                  <span>{t(d)}</span>
                  <div className="track">
                    <i className={`bg-${coverTone(v)}`} style={{ width: `${Math.min(100, (v / 95) * 100)}%` }} />
                  </div>
                  <b className={`c-${coverTone(v)}`}>{n(v)}</b>
                </div>
              );
            })}
          </div>
          <div className="legend">
            <span><i className="bg-g" /> ≥ 45</span>
            <span><i className="bg-a" /> 30–44</span>
            <span><i className="bg-r" /> &lt; 30 {t({ en: 'days', bn: 'দিন' })}</span>
          </div>
        </Card>

        <Card>
          <div className="card-h">
            <h3>{t({ en: 'Sugar wholesale price · last 12 weeks', bn: 'চিনির পাইকারি দাম · গত ১২ সপ্তাহ' })}</h3>
            <span className={`price-now ${shocked ? 'c-r' : 'c-g'}`}>
              {t({ en: 'Tk', bn: '৳' })} {n(shocked ? SUGAR_PRICE_SHOCKED[11] : SUGAR_PRICE_NORMAL[11])}/{t({ en: 'kg', bn: 'কেজি' })}
            </span>
          </div>
          <Sparkline values={shocked ? SUGAR_PRICE_SHOCKED : SUGAR_PRICE_NORMAL} highlightFrom={shocked ? 10 : undefined} />
          <div className="forecast">
            <div>
              <div className="f-l">{t({ en: 'AI supply-gap forecast', bn: 'এআই সরবরাহ-ঘাটতি পূর্বাভাস' })}</div>
              <div className="f-v">
                {shocked
                  ? t({ en: 'Chattogram short in ~3 weeks', bn: 'প্রায় ৩ সপ্তাহে চট্টগ্রামে ঘাটতি' })
                  : t({ en: 'No shortfall in next 60 days', bn: 'আগামী ৬০ দিনে কোনো ঘাটতি নেই' })}
              </div>
            </div>
            <div>
              <div className="f-l">{t({ en: 'Model', bn: 'মডেল' })}</div>
              <div className="f-v small">{t({ en: 'Time series · trained on stock, price, LC & season', bn: 'টাইম সিরিজ · মজুদ, দাম, এলসি ও মৌসুমের ডেটায়' })}</div>
            </div>
          </div>
        </Card>
      </div>

      <h2 className="h2 sm">
        {t({ en: 'Alerts', bn: 'সতর্কবার্তা' })} <span className="count">{n(alerts.length)}</span>
      </h2>
      <div className="grid g3 alerts">
        {alerts.map((a) => (
          <div key={a.id} className={`card alert al-${a.level}`}>
            <div className="al-h">
              {a.level === 'red' ? '⚠ ' : '● '}
              {t(a.title)}
            </div>
            <p>{t(a.body)}</p>
            <div className="al-foot">
              {a.confidence !== undefined && (
                <span className="conf">
                  {t({ en: 'AI confidence', bn: 'এআই নির্ভরযোগ্যতা' })} {n(a.confidence)}%
                </span>
              )}
              {sent[a.id] ? (
                <span className="done">✓ {t({ en: 'Sent (demo)', bn: 'পাঠানো হয়েছে (ডেমো)' })}</span>
              ) : (
                <button className="btn tiny" onClick={() => setSent({ ...sent, [a.id]: true })}>
                  {t(a.action)}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {!shocked && (
        <p className="hint">
          {t({
            en: 'Tip: press “Simulate export ban” to see how BazaarPulse reacts to a supply shock.',
            bn: 'টিপ: সরবরাহ-শকে বাজারপালস কী করে দেখতে “রপ্তানি নিষেধাজ্ঞা সিমুলেট করুন” চাপুন।',
          })}
        </p>
      )}
    </div>
  );
}
