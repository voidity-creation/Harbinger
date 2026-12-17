import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../api/endpoints';
import type { BarometerItem, Division, ReportResult, RumourAnswer } from '../api/types';
import ErrorBox from '../components/ErrorBox';
import Loading from '../components/Loading';
import { Card, Tag } from '../components/Ui';
import { countryText } from '../components/shock/text';
import '../components/reports/reports.css';
import { dayText, errorText, toEnglishDigits, useLang, type Txt } from '../i18n';

const REFRESH_MS = 60_000;
const LOW_DAYS = 30; // same safety line as the regulator dashboard

// Calmer words than on the regulator dashboard: this page is for everyone.
const STATUS: Record<BarometerItem['status'], { tone: 'g' | 'a' | 'r' | 'b'; text: Txt }> = {
  stable: { tone: 'g', text: { en: 'Normal', bn: 'স্বাভাবিক' } },
  watch: { tone: 'a', text: { en: 'Being watched', bn: 'নজরে আছে' } },
  shock: { tone: 'r', text: { en: 'Imports disrupted', bn: 'আমদানিতে বিঘ্ন' } },
  no_data: { tone: 'b', text: { en: 'No data yet', bn: 'এখনও তথ্য নেই' } },
};

/** Public Bazaar Barometer with real numbers from the backend (shown when VITE_USE_MOCK=false). No login. */
export default function LiveBarometer() {
  const { t } = useLang();
  const [items, setItems] = useState<BarometerItem[] | null>(null);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [b, d] = await Promise.all([api.barometer(), api.divisions()]);
      setItems(b);
      setDivisions(d);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  if (!items) return <div className="page baro">{error ? <ErrorBox message={error} onRetry={load} /> : <Loading />}</div>;

  return (
    <div className="page baro">
      <div className="page-head">
        <div>
          <div className="kicker">{t({ en: 'For every citizen', bn: 'প্রত্যেক নাগরিকের জন্য' })}</div>
          <h1 className="h1">{t({ en: 'Bazaar Barometer', bn: 'বাজার ব্যারোমিটার' })}</h1>
          <div className="muted">
            {t({ en: 'How much is really in stock, and what is a fair price?', bn: 'আসলে কতটা মজুদ আছে, আর ন্যায্য দাম কত?' })}
          </div>
        </div>
      </div>
      {error && <div style={{ marginBottom: 18 }}><ErrorBox message={error} onRetry={load} /></div>}

      <div className="grid g3">{items.map((i) => <ItemCard key={i.commodityId} item={i} />)}</div>

      {items.length > 0 && divisions.length > 0 && (
        <div className="grid baro-main">
          <RumourCheck items={items} />
          <ReportForm items={items} divisions={divisions} onSent={load} />
        </div>
      )}
    </div>
  );
}

const unitText = (i: BarometerItem): Txt => (i.priceUnit === 'litre' ? { en: 'Tk/litre', bn: 'টাকা/লিটার' } : { en: 'Tk/kg', bn: 'টাকা/কেজি' });

function ItemCard({ item: i }: { item: BarometerItem }) {
  const { t, n, lang } = useLang();
  const status = STATUS[i.status];
  const retail = i.retailToday === null ? null : Math.round(i.retailToday);
  const unit = t(unitText(i));
  return (
    <Card className={`baro-card b-${status.tone}`}>
      <div className="kpi-top">
        <span className="kpi-name">{t({ en: i.nameEn, bn: i.nameBn })}</span>
        <Tag tone={status.tone}>{t(status.text)}</Tag>
      </div>
      {i.daysOfSupply === null ? (
        <p className="muted small">{t({ en: 'No stock has been recorded for this item yet.', bn: 'এই পণ্যের কোনো মজুদ এখনও লেখা হয়নি।' })}</p>
      ) : (
        <div className="baro-days">
          <span className={`c-${status.tone}`}>{n(Math.round(i.daysOfSupply))}</span>
          <small>{t({ en: 'days of supply, in stock and on the way', bn: 'দিনের সরবরাহ, মজুদ ও আসার পথে' })}</small>
        </div>
      )}
      <div className="fair">
        <div>
          <div className="f-l">{t({ en: 'Fair price', bn: 'ন্যায্য দাম' })}</div>
          <div className="f-v">{n(i.fairPriceMin)}–{n(i.fairPriceMax)} <small>{unit}</small></div>
        </div>
        <div>
          <div className="f-l">{t({ en: 'Average price', bn: 'গড় দাম' })}{i.priceDate && ` · ${dayText(i.priceDate, lang)}`}</div>
          <div className={`f-v ${retail !== null && retail > i.fairPriceMax ? 'c-r' : ''}`}>
            {retail === null ? t({ en: 'not known', bn: 'জানা নেই' }) : <>{n(retail)} <small>{unit}</small></>}
          </div>
        </div>
      </div>
      {i.importsAtRisk && (
        <p className="muted small">
          {t({ en: 'Imports that may not arrive are already left out of this number.', bn: 'যে আমদানি নাও আসতে পারে, তা এই সংখ্যা থেকে আগেই বাদ দেওয়া হয়েছে।' })}
        </p>
      )}
      <p className={i.overchargeReports ? 'lb-count' : 'muted small'}>
        {i.overchargeReports
          ? t({ en: `${n(i.overchargeReports)} citizen report(s) of overcharging in 14 days`, bn: `১৪ দিনে বেশি দাম নেওয়ার ${n(i.overchargeReports)}টি রিপোর্ট` })
          : t({ en: 'No reports of overcharging in 14 days', bn: '১৪ দিনে বেশি দাম নেওয়ার কোনো রিপোর্ট নেই' })}
      </p>
    </Card>
  );
}

function RumourCheck({ items }: { items: BarometerItem[] }) {
  const { t, n, lang } = useLang();
  const [selected, setSelected] = useState('');
  const [answer, setAnswer] = useState<RumourAnswer | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!selected) return;
    let current = true; // ignore a slow answer to an earlier question
    setAnswer(null);
    setError('');
    api.rumour(selected).then((a) => current && setAnswer(a)).catch((e: Error) => current && setError(e.message));
    return () => { current = false; };
  }, [selected]);

  const text = (a: RumourAnswer): string => {
    const item = items.find((i) => i.commodityId === a.commodityId);
    const name = { en: (item?.nameEn ?? a.commodityId).toLowerCase(), bn: item?.nameBn ?? a.commodityId };
    const e = a.officialEvent;
    const parts: string[] = [];
    if (!e) {
      parts.push(t({ en: 'We found no export ban or restriction in the news we check.', bn: 'আমরা যে সংবাদ যাচাই করি, তাতে রপ্তানি নিষেধাজ্ঞা বা সীমিতকরণের কোনো খবর পাওয়া যায়নি।' }));
    } else {
      const who = e.country ? countryText(e.country) : { en: 'A supplier country', bn: 'একটি সরবরাহকারী দেশ' };
      const date = dayText(e.reportedAt, lang);
      if (e.eventType === 'duty_hike') {
        parts.push(t({ en: `The news reported a higher duty on ${name.en} (${date}). Imports still arrive, but may cost more.`, bn: `${name.bn} এর শুল্ক বেড়েছে বলে খবর এসেছে (${date})। আমদানি আসছে, তবে খরচ বাড়তে পারে।` }));
      } else if (e.eventType === 'export_ban') {
        parts.push(t({ en: `Partly true. The news reported that ${who.en === 'A supplier country' ? 'a supplier country' : who.en} stopped ${name.en} exports (${date}).`, bn: `আংশিক সত্য। ${who.bn} ${name.bn} রপ্তানি বন্ধ করেছে বলে খবর এসেছে (${date})।` }));
      } else {
        parts.push(t({ en: `Partly true. The news reported that ${who.en === 'A supplier country' ? 'a supplier country' : who.en} limited ${name.en} exports (${date}).`, bn: `আংশিক সত্য। ${who.bn} ${name.bn} রপ্তানি সীমিত করেছে বলে খবর এসেছে (${date})।` }));
      }
    }
    if (a.daysOfSupply === null) {
      parts.push(t({ en: 'We have no stock figures for this item yet.', bn: 'এই পণ্যের মজুদের তথ্য আমাদের কাছে এখনও নেই।' }));
    } else {
      const days = Math.round(a.daysOfSupply);
      parts.push(
        a.daysOfSupply >= LOW_DAYS
          ? t({ en: `Bangladesh has about ${n(days)} days of ${name.en} in stock and on the way. There is no need to buy extra.`, bn: `দেশে মজুদ ও আসার পথে মিলিয়ে প্রায় ${n(days)} দিনের ${name.bn} আছে। বাড়তি কেনার দরকার নেই।` })
          : t({ en: `Supply is lower than usual: about ${n(days)} days of ${name.en}. Please buy only what you need, so there is enough for everyone.`, bn: `সরবরাহ স্বাভাবিকের চেয়ে কম: প্রায় ${n(days)} দিনের ${name.bn} আছে। শুধু যতটুকু দরকার ততটুকু কিনুন, যাতে সবাই পায়।` }),
      );
    }
    return parts.join(' ');
  };

  return (
    <Card>
      <h3>{t({ en: 'Rumour check', bn: 'গুজব যাচাই' })}</h3>
      <p className="muted small">{t({ en: 'Heard something? Check it before you rush to the bazaar.', bn: 'কিছু শুনেছেন? বাজারে ছোটার আগে যাচাই করুন।' })}</p>
      <div className="chips">
        {items.map((i) => (
          <button key={i.commodityId} className={`chip ${selected === i.commodityId ? 'on' : ''}`} aria-pressed={selected === i.commodityId} onClick={() => setSelected(i.commodityId)}>
            {t({ en: `Will ${i.nameEn.toLowerCase()} run out?`, bn: `${i.nameBn} কি শেষ হয়ে যাবে?` })}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {selected && !answer && !error && <p className="muted small">{t({ en: 'Checking…', bn: 'যাচাই হচ্ছে…' })}</p>}
        {error && <div className="err">{t(errorText(error))}</div>}
        {answer && (
          <div className={`answer ${answer.officialEvent || (answer.daysOfSupply ?? 0) < LOW_DAYS ? 'warn' : ''}`}>
            {text(answer)}
            {answer.officialEvent && <span className="lb-quote">{t({ en: 'Headline', bn: 'শিরোনাম' })}: “{answer.officialEvent.headline}”</span>}
          </div>
        )}
      </div>
    </Card>
  );
}

function ReportForm({ items, divisions, onSent }: { items: BarometerItem[]; divisions: Division[]; onSent: () => Promise<void> }) {
  const { t, n } = useLang();
  const [divisionId, setDivisionId] = useState(divisions[0].id);
  const [commodityId, setCommodityId] = useState(items[0].commodityId);
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Txt | null>(null);
  // kept as data, not as a sentence, so it follows the language button
  const [sent, setSent] = useState<{ result: ReportResult; division: Division; paid: number } | null>(null);

  const item = items.find((i) => i.commodityId === commodityId) ?? items[0];
  const unit = unitText(item);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSent(null);
    setError(null);
    const clean = toEnglishDigits(price).replace(/[\s,]/g, '');
    const paid = Number(clean);
    if (!/^\d+(\.\d{1,2})?$/.test(clean) || paid <= 0) {
      setError({ en: 'Enter the price you paid, for example 95 or 95.50.', bn: 'আপনি যে দাম দিয়েছেন তা লিখুন, যেমন ৯৫ বা ৯৫.৫০।' });
      return;
    }
    setBusy(true);
    try {
      const result = await api.sendReport({ divisionId, commodityId: item.commodityId, pricePaid: paid });
      setSent({ result, division: divisions.find((d) => d.id === divisionId)!, paid });
      setPrice('');
      await onSent();
    } catch (err) {
      setError(errorText((err as Error).message));
    } finally {
      setBusy(false);
    }
  };

  const money = (v: number) => n(v, v % 1 ? 2 : 0);

  return (
    <Card>
      <h3>{t({ en: 'Report overcharging', bn: 'বেশি দাম রিপোর্ট করুন' })}</h3>
      <form className="form" onSubmit={submit}>
        <div className="row2">
          <label>
            {t({ en: 'Your division', bn: 'আপনার বিভাগ' })}
            <select value={divisionId} onChange={(e) => setDivisionId(Number(e.target.value))}>
              {divisions.map((d) => <option key={d.id} value={d.id}>{t({ en: d.nameEn, bn: d.nameBn })}</option>)}
            </select>
          </label>
          <label>
            {t({ en: 'Item', bn: 'পণ্য' })}
            <select value={item.commodityId} onChange={(e) => { setCommodityId(e.target.value); setSent(null); }}>
              {items.map((i) => <option key={i.commodityId} value={i.commodityId}>{t({ en: i.nameEn, bn: i.nameBn })}</option>)}
            </select>
          </label>
        </div>
        <label>
          {t({ en: 'Price you paid', bn: 'আপনি যে দাম দিয়েছেন' })} ({t(unit)})
          <input type="text" inputMode="decimal" maxLength={12} autoComplete="off" value={price} onChange={(e) => setPrice(e.target.value)} placeholder={n(item.fairPriceMax)} />
        </label>
        {error && <div className="err" role="alert">{t(error)}</div>}
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? t({ en: 'Sending…', bn: 'পাঠানো হচ্ছে…' }) : t({ en: 'Check & report', bn: 'যাচাই ও রিপোর্ট' })}
        </button>
        <div className="muted small">{t({ en: 'Anonymous: we do not ask for or save your name, phone or address.', bn: 'বেনামি: আমরা আপনার নাম, ফোন বা ঠিকানা চাই না, রাখিও না।' })}</div>
        <div aria-live="polite">
          {sent && (
            <div className={`answer ${sent.result.overBy > 0 ? 'warn' : ''}`}>
              {sent.result.overBy > 0
                ? t({
                    en: `Tk ${money(sent.paid)} is Tk ${money(sent.result.overBy)} above the fair price. Your report for ${sent.division.nameEn} is saved, and regulators can see it on their dashboard.`,
                    bn: `${money(sent.paid)} টাকা ন্যায্য দামের চেয়ে ${money(sent.result.overBy)} টাকা বেশি। ${sent.division.nameBn} বিভাগের জন্য আপনার রিপোর্ট সংরক্ষিত হয়েছে, নিয়ন্ত্রকেরা তাদের ড্যাশবোর্ডে এটি দেখতে পাবেন।`,
                  })
                : t({ en: `Tk ${money(sent.paid)} is not above the fair price. Saved, thank you!`, bn: `${money(sent.paid)} টাকা ন্যায্য দামের চেয়ে বেশি নয়। সংরক্ষিত হয়েছে, ধন্যবাদ!` })}
              {sent.result.typicalInDivision !== null && (
                <span className="lb-quote">
                  {t({ en: `Latest market price in ${sent.division.nameEn}: Tk ${n(sent.result.typicalInDivision)}.`, bn: `${sent.division.nameBn} বিভাগে সর্বশেষ বাজারদর: ${n(sent.result.typicalInDivision)} টাকা।` })}
                </span>
              )}
            </div>
          )}
        </div>
      </form>
    </Card>
  );
}
