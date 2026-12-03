import { useState, type FormEvent } from 'react';
import { useSim } from '../App';
import { useLang } from '../i18n';
import { COMMODITIES, DIVISIONS, RUMOURS, SHOCK, STATUS_TEXT, daysOfSupply, statusOf, type CommodityId } from '../data';
import { Card, STATUS_TONE, Tag } from '../components/Ui';

export default function Barometer() {
  const { t, n } = useLang();
  const { shocked } = useSim();
  const [rumour, setRumour] = useState<number | null>(null);
  const [area, setArea] = useState(0);
  const [item, setItem] = useState<CommodityId>('onion');
  const [paid, setPaid] = useState('');
  // Store the outcome as data (not a sentence) so it re-renders in the current language.
  const [result, setResult] = useState<{ kind: 'empty' | 'over' | 'ok'; over: number; area: number } | null>(null);

  const retail = (id: CommodityId) => {
    const c = COMMODITIES.find((x) => x.id === id)!;
    return shocked && id === SHOCK.commodity ? SHOCK.retailAfter : c.retailToday;
  };

  const report = (e: FormEvent) => {
    e.preventDefault();
    const c = COMMODITIES.find((x) => x.id === item)!;
    const p = Number(paid);
    if (!p) {
      setResult({ kind: 'empty', over: 0, area });
      return;
    }
    const over = p - c.fairPrice[1];
    setResult({ kind: over > 0 ? 'over' : 'ok', over, area });
  };

  const resultText = () => {
    if (!result) return '';
    if (result.kind === 'empty') return t({ en: 'Enter the price you paid.', bn: 'আপনি কত দাম দিয়েছেন লিখুন।' });
    if (result.kind === 'ok')
      return t({ en: 'That price is within the fair range. Thank you for checking!', bn: 'এই দাম ন্যায্য সীমার মধ্যে। যাচাই করার জন্য ধন্যবাদ!' });
    const d = DIVISIONS[result.area];
    return t({
      en: `That is Tk ${result.over} above the fair range. Your report for ${d.en} has been sent to the hoarding detector and DNCRP (demo).`,
      bn: `এটি ন্যায্য সীমার চেয়ে ${n(result.over)} টাকা বেশি। ${d.bn} এলাকার আপনার রিপোর্ট মজুদদারি শনাক্তকারী ও ভোক্তা অধিদপ্তরে পাঠানো হয়েছে (ডেমো)।`,
    });
  };

  const answer = (i: number) => {
    const r = RUMOURS[i];
    const c = COMMODITIES.find((x) => x.id === r.commodity)!;
    const days = daysOfSupply(c, shocked);
    const shockedItem = shocked && r.commodity === SHOCK.commodity;
    if (shockedItem) {
      return t({
        en: `Partly true. A supplier country has restricted exports, but Bangladesh still has about ${days} days of sugar in stock. The government has been alerted. There is no need to panic-buy.`,
        bn: `আংশিক সত্য। একটি সরবরাহকারী দেশ রপ্তানি সীমিত করেছে, তবে দেশে এখনো প্রায় ${n(days)} দিনের চিনি মজুদ আছে। সরকারকে সতর্ক করা হয়েছে। আতঙ্কে বেশি কেনার দরকার নেই।`,
      });
    }
    return t({
      en: `No official ban or shortage found in monitored sources. The country has about ${days} days of ${c.name.en.toLowerCase()} in stock.`,
      bn: `পর্যবেক্ষণকৃত সূত্রে কোনো আনুষ্ঠানিক নিষেধাজ্ঞা বা সংকট পাওয়া যায়নি। দেশে প্রায় ${n(days)} দিনের ${c.name.bn} মজুদ আছে।`,
    });
  };

  return (
    <div className="page baro">
      <div className="page-head">
        <div>
          <div className="kicker">{t({ en: 'For every citizen', bn: 'প্রত্যেক নাগরিকের জন্য' })}</div>
          <h1 className="h1">{t({ en: 'Bazaar Barometer', bn: 'বাজার ব্যারোমিটার' })}</h1>
          <div className="muted">
            {t({
              en: 'Real supply and fair prices for essential goods, updated daily.',
              bn: 'নিত্যপণ্যের আসল সরবরাহ ও ন্যায্য দাম, প্রতিদিন হালনাগাদ।',
            })}
          </div>
        </div>
      </div>

      <div className="grid g3">
        {COMMODITIES.map((c) => {
          const days = daysOfSupply(c, shocked);
          const st = statusOf(c, shocked);
          const tone = STATUS_TONE[st];
          const r = retail(c.id);
          const above = r > c.fairPrice[1];
          return (
            <Card key={c.id} className={`baro-card b-${tone}`}>
              <div className="kpi-top">
                <span className="kpi-name">{t(c.name)}</span>
                <Tag tone={tone}>{t(STATUS_TEXT[st])}</Tag>
              </div>
              <div className="baro-days">
                <span className={`c-${tone}`}>{n(days)}</span>
                <small>{t({ en: 'days of supply in the country', bn: 'দিনের সরবরাহ দেশে আছে' })}</small>
              </div>
              <div className="fair">
                <div>
                  <div className="f-l">{t({ en: 'Fair price', bn: 'ন্যায্য দাম' })}</div>
                  <div className="f-v">
                    {n(c.fairPrice[0])}–{n(c.fairPrice[1])} <small>{t(c.priceUnit)}</small>
                  </div>
                </div>
                <div>
                  <div className="f-l">{t({ en: 'Typical today', bn: 'আজকের সাধারণ দাম' })}</div>
                  <div className={`f-v ${above ? 'c-r' : ''}`}>
                    {n(r)} <small>{t(c.priceUnit)}</small>
                  </div>
                </div>
              </div>
              <p className="muted small">{shocked && c.id === SHOCK.commodity ? t(SHOCK.note) : t(c.note)}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid baro-main">
        <Card>
          <h3>{t({ en: 'Rumour check', bn: 'গুজব যাচাই' })}</h3>
          <p className="muted small">{t({ en: 'Heard something? Check it before you rush to the bazaar.', bn: 'কিছু শুনেছেন? বাজারে ছোটার আগে যাচাই করুন।' })}</p>
          <div className="chips">
            {RUMOURS.map((r, i) => (
              <button key={i} className={`chip ${rumour === i ? 'on' : ''}`} onClick={() => setRumour(i)}>
                {t(r.q)}
              </button>
            ))}
          </div>
          {rumour !== null && <div className="answer">{answer(rumour)}</div>}
        </Card>

        <Card>
          <h3>{t({ en: 'Report overcharging', bn: 'বেশি দাম রিপোর্ট করুন' })}</h3>
          <form className="form" onSubmit={report}>
            <div className="row2">
              <label>
                {t({ en: 'Your division', bn: 'আপনার বিভাগ' })}
                <select value={area} onChange={(e) => setArea(Number(e.target.value))}>
                  {DIVISIONS.map((d, i) => (
                    <option key={d.en} value={i}>
                      {t(d)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t({ en: 'Item', bn: 'পণ্য' })}
                <select value={item} onChange={(e) => setItem(e.target.value as CommodityId)}>
                  {COMMODITIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {t(c.name)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              {t({ en: 'Price you paid', bn: 'আপনি যে দাম দিয়েছেন' })} ({t(COMMODITIES.find((c) => c.id === item)!.priceUnit)})
              <input type="number" min="0" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder="0" />
            </label>
            <button className="btn primary" type="submit">
              {t({ en: 'Check & report', bn: 'যাচাই ও রিপোর্ট' })}
            </button>
            {result && <div className="answer">{resultText()}</div>}
          </form>
        </Card>
      </div>
    </div>
  );
}
