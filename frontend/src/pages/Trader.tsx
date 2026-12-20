import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { errorText, toBanglaDigits, useLang, type Txt } from '../i18n';
import { api } from '../api/endpoints';
import type { Commodity, CreatedMovement, Movement, StockItem, TraderProfile } from '../api/types';
import { Card, Tag } from '../components/Ui';
import Loading from '../components/Loading';
import ErrorBox from '../components/ErrorBox';
import { DISTRICT_BN } from '../districts';
import { useAuth } from '../auth/AuthContext';

const HOLDER_TYPE = {
  cold_storage: { en: 'Cold storage', bn: 'হিমাগার' },
  importer: { en: 'Importer', bn: 'আমদানিকারক' },
  wholesaler: { en: 'Wholesaler', bn: 'পাইকার' },
  retailer: { en: 'Retailer', bn: 'খুচরা বিক্রেতা' },
} as const;

export default function Trader() {
  const { t, n, lang } = useLang();
  const { user, logout } = useAuth();

  // data from the backend
  const [profile, setProfile] = useState<TraderProfile | null>(null);
  const [commodities, setCommodities] = useState<Commodity[]>([]);
  const [stock, setStock] = useState<StockItem[]>([]);
  const [ledger, setLedger] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // form state
  const [dir, setDir] = useState<'in' | 'out'>('in');
  const [commodity, setCommodity] = useState('onion');
  const [qty, setQty] = useState('');
  const [party, setParty] = useState('');
  const [lot, setLot] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<Txt | null>(null); // both languages, so it follows the language button
  const [receipt, setReceipt] = useState<CreatedMovement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [p, c, s, m] = await Promise.all([api.traderProfile(), api.commodities(), api.traderStock(), api.traderMovements()]);
      setProfile(p);
      setCommodities(c);
      setStock(s);
      setLedger(m);
      if (c.length && !c.some((x) => x.id === commodity)) setCommodity(c[0].id);
    } catch (err) {
      setLoadError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [commodity]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const name = (id: string) => {
    const c = commodities.find((x) => x.id === id);
    return c ? (lang === 'bn' ? c.nameBn : c.nameEn) : id;
  };
  const stockOf = (id: string) => stock.find((s) => s.commodityId === id)?.stockT ?? 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const q = Number(qty);
    if (!q || q <= 0) {
      setFormError({ en: 'Enter a quantity above 0.', bn: '০-এর বেশি পরিমাণ লিখুন।' });
      return;
    }
    if (dir === 'out' && q > stockOf(commodity)) {
      setFormError({
        en: `You only hold ${stockOf(commodity)} t of this item.`,
        bn: `আপনার কাছে এই পণ্যের মাত্র ${toBanglaDigits(String(stockOf(commodity)))} টন আছে।`,
      });
      return;
    }
    setSaving(true);
    try {
      const created = await api.createMovement({
        direction: dir,
        commodityId: commodity,
        qtyT: Math.round(q * 100) / 100,
        lotCode: lot.trim() || undefined,
        party: party.trim() || undefined,
      });
      setReceipt(created);
      setQty('');
      setParty('');
      setLot('');
      // refresh stock + ledger from the server so the screen shows the saved truth
      const [s, m] = await Promise.all([api.traderStock(), api.traderMovements()]);
      setStock(s);
      setLedger(m);
    } catch (err) {
      setFormError(errorText((err as Error).message));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="page"><Loading /></div>;
  if (loadError) return <div className="page"><ErrorBox message={loadError} onRetry={load} /></div>;

  const dateText = (iso: string) => new Date(iso).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

  return (
    <div className="page trader">
      <div className="page-head">
        <div>
          <div className="kicker">{t({ en: 'Trader portal · free for data contributors', bn: 'ব্যবসায়ী পোর্টাল · তথ্যদাতাদের জন্য বিনামূল্যে' })}</div>
          <h1 className="h1">{profile?.name}</h1>
          <div className="muted">
            {profile && t(HOLDER_TYPE[profile.holderType])} · {profile && t({ en: profile.district, bn: DISTRICT_BN[profile.district] ?? profile.district })}, {lang === 'bn' ? profile?.divisionBn : profile?.divisionEn} ·{' '}
            {t({ en: 'Licence', bn: 'লাইসেন্স' })} {profile?.licenceNo}
          </div>
        </div>
        <div className="head-right">
          {profile?.isVerified && <Tag tone="g">✓ {t({ en: 'Verified trader', bn: 'যাচাইকৃত ব্যবসায়ী' })}</Tag>}
          <span className="muted small">{user?.name}</span>
          <button className="btn ghost sm" onClick={logout}>{t({ en: 'Log out', bn: 'লগ আউট' })}</button>
        </div>
      </div>

      <div className="grid g3 mystock">
        {commodities.map((c) => {
          const s = stock.find((x) => x.commodityId === c.id);
          return (
            <Card key={c.id} className="mini-kpi">
              <div className="kpi-name">{name(c.id)}</div>
              <div className="kpi-val">
                {n(s?.stockT ?? 0, (s?.stockT ?? 0) % 1 ? 2 : 0)}
                <small> {t({ en: 't', bn: 'টন' })}</small>
              </div>
              <div className="kpi-sub">
                {s?.forecastDemandT14d != null
                  ? t({ en: `Likely sales in 14 days: ~${n(s.forecastDemandT14d)} t (from your last 4 weeks)`, bn: `১৪ দিনে সম্ভাব্য বিক্রি: প্রায় ${n(s.forecastDemandT14d)} টন (আপনার গত ৪ সপ্তাহের হিসাবে)` })
                  : s?.lastMovementAt
                    ? `${t({ en: 'Last movement', bn: 'শেষ চলাচল' })}: ${dateText(s.lastMovementAt)}`
                    : t({ en: 'No movements yet', bn: 'এখনো কোনো চলাচল নেই' })}
              </div>
            </Card>
          );
        })}
      </div>

      <div className="grid trader-main">
        <Card>
          <h3>{t({ en: 'Log a stock movement', bn: 'মজুদ চলাচল লিখুন' })}</h3>
          <form onSubmit={submit} className="form" autoComplete="off">
            <div className="seg">
              <button type="button" className={dir === 'in' ? 'on in' : ''} onClick={() => setDir('in')}>
                ↓ {t({ en: 'Stock in', bn: 'মজুদ প্রবেশ' })}
              </button>
              <button type="button" className={dir === 'out' ? 'on out' : ''} onClick={() => setDir('out')}>
                ↑ {t({ en: 'Stock out', bn: 'মজুদ বের' })}
              </button>
            </div>

            <label>
              {t({ en: 'Lot ID', bn: 'লট আইডি' })}
              <input value={lot} onChange={(e) => setLot(e.target.value)} autoComplete="off" placeholder={t({ en: 'Leave empty to auto-generate', bn: 'খালি রাখলে নিজে তৈরি হবে' })} />
            </label>

            <div className="row2">
              <label>
                {t({ en: 'Commodity', bn: 'পণ্য' })}
                <select value={commodity} onChange={(e) => setCommodity(e.target.value)}>
                  {commodities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {name(c.id)} ({t({ en: 'holding', bn: 'মজুদ' })} {n(stockOf(c.id))} {t({ en: 't', bn: 'টন' })})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t({ en: 'Quantity (tonnes)', bn: 'পরিমাণ (টন)' })}
                <input type="number" min="0" step="0.01" value={qty} onChange={(e) => setQty(e.target.value)} autoComplete="off" placeholder={n(0)} />
              </label>
            </div>

            <label>
              {dir === 'in' ? t({ en: 'Received from', bn: 'যার কাছ থেকে পেয়েছেন' }) : t({ en: 'Sold / sent to', bn: 'যার কাছে বিক্রি / পাঠিয়েছেন' })}
              <input value={party} onChange={(e) => setParty(e.target.value)} autoComplete="off" placeholder={t({ en: 'e.g. Pabna farmer cluster #12', bn: 'যেমন: পাবনা কৃষক ক্লাস্টার #১২' })} />
            </label>

            {formError && <div className="err" role="alert">{t(formError)}</div>}
            <button className="btn primary" type="submit" disabled={saving}>
              {saving ? t({ en: 'Saving…', bn: 'সংরক্ষণ হচ্ছে…' }) : t({ en: 'Save to ledger', bn: 'খতিয়ানে সংরক্ষণ' })}
            </button>
          </form>
        </Card>

        <Card className="receipt-card">
          {receipt ? (
            <div className="receipt">
              <Tag tone="g">{t({ en: 'Digital stock receipt', bn: 'ডিজিটাল মজুদ রসিদ' })}</Tag>
              <div className="rc-body">
                <div>
                  <div className="rc-lot">{receipt.lotCode}</div>
                  <div className="rc-line">
                    {receipt.direction === 'in' ? t({ en: 'Stock in', bn: 'মজুদ প্রবেশ' }) : t({ en: 'Stock out', bn: 'মজুদ বের' })} · {name(receipt.commodityId)} ·{' '}
                    {n(receipt.qtyT, receipt.qtyT % 1 ? 2 : 0)} {t({ en: 't', bn: 'টন' })}
                  </div>
                  <div className="rc-line muted">{receipt.party || t({ en: 'Party not specified', bn: 'পক্ষ উল্লেখ নেই' })}</div>
                  <div className="rc-line muted">
                    {t({ en: 'Stock now', bn: 'এখন মজুদ' })}: {n(receipt.stockAfterT, receipt.stockAfterT % 1 ? 2 : 0)} {t({ en: 't', bn: 'টন' })} · {dateText(receipt.createdAt)}
                  </div>
                </div>
              </div>
              <p className="muted small">
                {t({
                  en: `Saved as ledger entry #${receipt.id}. Entries can't be edited or deleted; a mistake is fixed with a new correcting entry.`,
                  bn: `খতিয়ান এন্ট্রি #${n(receipt.id)} হিসেবে সংরক্ষিত। এন্ট্রি বদলানো বা মোছা যায় না; ভুল হলে নতুন সংশোধনী এন্ট্রি দিন।`,
                })}
              </p>
            </div>
          ) : (
            <div className="why">
              <h3>{t({ en: 'Why traders log here', bn: 'ব্যবসায়ীরা কেন এখানে লেখেন' })}</h3>
              <ul className="clean">
                <li>{t({ en: 'Free digital stock receipts for every lot', bn: 'প্রতিটি লটের জন্য বিনামূল্যে ডিজিটাল মজুদ রসিদ' })}</li>
                <li>{t({ en: 'An estimate of what you will sell in the next 14 days', bn: 'আগামী ১৪ দিনে আপনার সম্ভাব্য বিক্রির হিসাব' })}</li>
                <li>{t({ en: '“Verified trader” badge visible to buyers', bn: 'ক্রেতাদের কাছে দৃশ্যমান “যাচাইকৃত ব্যবসায়ী” ব্যাজ' })}</li>
                <li>{t({ en: 'Proof you are not hoarding when prices move', bn: 'দাম ওঠানামায় আপনি মজুদদারি করছেন না তার প্রমাণ' })}</li>
              </ul>
            </div>
          )}
        </Card>
      </div>

      <Card className="ledger">
        <h3>{t({ en: 'Your stock ledger', bn: 'আপনার মজুদ খতিয়ান' })}</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>{t({ en: 'Lot', bn: 'লট' })}</th>
                <th>{t({ en: 'Date', bn: 'তারিখ' })}</th>
                <th>{t({ en: 'Type', bn: 'ধরন' })}</th>
                <th>{t({ en: 'Commodity', bn: 'পণ্য' })}</th>
                <th className="r">{t({ en: 'Tonnes', bn: 'টন' })}</th>
                <th>{t({ en: 'Party', bn: 'পক্ষ' })}</th>
              </tr>
            </thead>
            <tbody>
              {ledger.length === 0 && (
                <tr>
                  <td colSpan={7} className="muted">{t({ en: 'No entries yet.', bn: 'এখনো কোনো এন্ট্রি নেই।' })}</td>
                </tr>
              )}
              {ledger.map((m) => (
                <tr key={m.id}>
                  <td className="muted">{n(m.id)}</td>
                  <td className="mono">{m.lotCode}</td>
                  <td>{dateText(m.createdAt)}</td>
                  <td>
                    <span className={m.direction === 'in' ? 'c-g' : 'c-a'}>
                      {m.direction === 'in' ? `↓ ${t({ en: 'In', bn: 'প্রবেশ' })}` : `↑ ${t({ en: 'Out', bn: 'বের' })}`}
                    </span>
                  </td>
                  <td>{name(m.commodityId)}</td>
                  <td className="r">{n(m.qtyT, m.qtyT % 1 ? 2 : 0)}</td>
                  <td className="muted">{m.party || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
