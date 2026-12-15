import { useState, type FormEvent } from 'react';
import { useLang } from '../i18n';
import {
  COMMODITIES,
  TRADER,
  TRADER_FORECAST,
  TRADER_LEDGER,
  TRADER_STOCK,
  type CommodityId,
  type Movement,
} from '../data';
import { Card, Tag } from '../components/Ui';

function newLotId() {
  return `LOT-2612-${Math.floor(1000 + Math.random() * 9000)}`;
}

/** Decorative QR-style pattern generated from the lot ID (not a real QR code). */
function LotCode({ seed }: { seed: string }) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const cells: boolean[] = [];
  for (let i = 0; i < 81; i++) {
    h = (h * 1103515245 + 12345) >>> 0;
    cells.push(((h >> 16) & 1) === 1);
  }
  return (
    <svg className="lotcode" viewBox="0 0 9 9" aria-hidden="true">
      {cells.map((on, i) =>
        on ? <rect key={i} x={i % 9} y={Math.floor(i / 9)} width="1" height="1" fill="#0A1020" /> : null,
      )}
    </svg>
  );
}

export default function Trader() {
  const { t, n } = useLang();
  const [stock, setStock] = useState<Record<CommodityId, number>>(TRADER_STOCK);
  const [ledger, setLedger] = useState<Movement[]>(TRADER_LEDGER);
  const [dir, setDir] = useState<'in' | 'out'>('in');
  const [commodity, setCommodity] = useState<CommodityId>('onion');
  const [qty, setQty] = useState('');
  const [party, setParty] = useState('');
  const [lot, setLot] = useState('');
  const [error, setError] = useState<'' | 'qty' | 'over'>('');
  const [receipt, setReceipt] = useState<Movement | null>(null);

  const name = (id: CommodityId) => t(COMMODITIES.find((c) => c.id === id)!.name);
  const partyLabel = (m: Movement) =>
    m.party ||
    (m.dir === 'in'
      ? t({ en: 'Supplier (not specified)', bn: 'সরবরাহকারী (উল্লেখ নেই)' })
      : t({ en: 'Buyer (not specified)', bn: 'ক্রেতা (উল্লেখ নেই)' }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = Number(qty);
    if (!q || q <= 0) {
      setError('qty');
      return;
    }
    if (dir === 'out' && q > stock[commodity]) {
      setError('over');
      return;
    }
    const m: Movement = {
      lot: lot || newLotId(),
      dir,
      commodity,
      qtyT: q,
      date: '2026-12-03',
      party,
    };
    setStock({ ...stock, [commodity]: stock[commodity] + (dir === 'in' ? q : -q) });
    setLedger([m, ...ledger]);
    setReceipt(m);
    setQty('');
    setParty('');
    setLot('');
    setError('');
  };

  return (
    <div className="page trader">
      <div className="page-head">
        <div>
          <div className="kicker">{t({ en: 'Trader portal · free for data contributors', bn: 'ব্যবসায়ী পোর্টাল · তথ্যদাতাদের জন্য বিনামূল্যে' })}</div>
          <h1 className="h1">{t(TRADER.name)}</h1>
          <div className="muted">{t(TRADER.place)}</div>
        </div>
        <Tag tone="g">✓ {t({ en: 'Verified trader', bn: 'যাচাইকৃত ব্যবসায়ী' })}</Tag>
      </div>

      <div className="grid g3 mystock">
        {COMMODITIES.map((c) => (
          <Card key={c.id} className="mini-kpi">
            <div className="kpi-name">{t(c.name)}</div>
            <div className="kpi-val">
              {n(stock[c.id])}
              <small> {t({ en: 't', bn: 'টন' })}</small>
            </div>
            <div className="kpi-sub">
              {TRADER_FORECAST[c.id] > 0
                ? t({ en: `AI forecast: buyers need ~${TRADER_FORECAST[c.id]} t in 14 days`, bn: `এআই পূর্বাভাস: ১৪ দিনে ক্রেতাদের প্রায় ${n(TRADER_FORECAST[c.id])} টন লাগবে` })
                : t({ en: 'Not traded by this account', bn: 'এই অ্যাকাউন্টে লেনদেন হয় না' })}
            </div>
          </Card>
        ))}
      </div>

      <div className="grid trader-main">
        <Card>
          <h3>{t({ en: 'Log a stock movement', bn: 'মজুদ চলাচল লিখুন' })}</h3>
          <form onSubmit={submit} className="form">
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
              <div className="row">
                <input value={lot} onChange={(e) => setLot(e.target.value)} placeholder="LOT-2612-xxxx" />
                <button type="button" className="btn ghost sm" onClick={() => setLot(newLotId())}>
                  ⌗ {t({ en: 'Scan QR', bn: 'QR স্ক্যান' })}
                </button>
              </div>
            </label>

            <div className="row2">
              <label>
                {t({ en: 'Commodity', bn: 'পণ্য' })}
                <select value={commodity} onChange={(e) => setCommodity(e.target.value as CommodityId)}>
                  {COMMODITIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {t(c.name)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t({ en: 'Quantity (tonnes)', bn: 'পরিমাণ (টন)' })}
                <input type="number" min="0" step="0.1" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="0" />
              </label>
            </div>

            <label>
              {dir === 'in' ? t({ en: 'Received from', bn: 'যার কাছ থেকে পেয়েছেন' }) : t({ en: 'Sold / sent to', bn: 'যার কাছে বিক্রি / পাঠিয়েছেন' })}
              <input
                value={party}
                onChange={(e) => setParty(e.target.value)}
                placeholder={t({ en: 'e.g. Pabna farmer cluster #12', bn: 'যেমন: পাবনা কৃষক ক্লাস্টার #১২' })}
              />
            </label>

            {error && (
              <div className="err">
                {error === 'qty'
                  ? t({ en: 'Enter a quantity above 0.', bn: '০-এর বেশি পরিমাণ লিখুন।' })
                  : t({
                      en: `You only hold ${stock[commodity]} t of this item.`,
                      bn: `আপনার কাছে এই পণ্যের মাত্র ${n(stock[commodity])} টন আছে।`,
                    })}
              </div>
            )}
            <button className="btn primary" type="submit">
              {t({ en: 'Save to ledger', bn: 'খতিয়ানে সংরক্ষণ' })}
            </button>
          </form>
        </Card>

        <Card className="receipt-card">
          {receipt ? (
            <div className="receipt">
              <Tag tone="g">{t({ en: 'Digital stock receipt', bn: 'ডিজিটাল মজুদ রসিদ' })}</Tag>
              <div className="rc-body">
                <div className="code-box">
                  <LotCode seed={receipt.lot} />
                </div>
                <div>
                  <div className="rc-lot">{receipt.lot}</div>
                  <div className="rc-line">
                    {receipt.dir === 'in' ? t({ en: 'Stock in', bn: 'মজুদ প্রবেশ' }) : t({ en: 'Stock out', bn: 'মজুদ বের' })} ·{' '}
                    {name(receipt.commodity)} · {n(receipt.qtyT, receipt.qtyT % 1 ? 1 : 0)} {t({ en: 't', bn: 'টন' })}
                  </div>
                  <div className="rc-line muted">{partyLabel(receipt)}</div>
                  <div className="rc-line muted">{t(TRADER.name)} · 03 Dec 2026</div>
                </div>
              </div>
              <p className="muted small">
                {t({
                  en: 'Recorded on the append-only ledger. Usable as proof of stock for bank loans (planned).',
                  bn: 'পরিবর্তন-অযোগ্য খতিয়ানে সংরক্ষিত। ব্যাংক ঋণের জন্য মজুদের প্রমাণ হিসেবে ব্যবহারযোগ্য (পরিকল্পিত)।',
                })}
              </p>
            </div>
          ) : (
            <div className="why">
              <h3>{t({ en: 'Why traders log here', bn: 'ব্যবসায়ীরা কেন এখানে লেখেন' })}</h3>
              <ul className="clean">
                <li>{t({ en: 'Free digital stock receipts for every lot', bn: 'প্রতিটি লটের জন্য বিনামূল্যে ডিজিটাল মজুদ রসিদ' })}</li>
                <li>{t({ en: 'AI demand forecast from buyers in your area', bn: 'আপনার এলাকার ক্রেতাদের চাহিদার এআই পূর্বাভাস' })}</li>
                <li>{t({ en: '“Verified trader” badge visible to buyers', bn: 'ক্রেতাদের কাছে দৃশ্যমান “যাচাইকৃত ব্যবসায়ী” ব্যাজ' })}</li>
                <li>{t({ en: 'Proof you are not hoarding when prices move', bn: 'দাম ওঠানামায় আপনি মজুদদারি করছেন না তার প্রমাণ' })}</li>
              </ul>
            </div>
          )}
        </Card>
      </div>

      <Card className="ledger">
        <h3>{t({ en: 'Your recent movements', bn: 'আপনার সাম্প্রতিক চলাচল' })}</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t({ en: 'Lot', bn: 'লট' })}</th>
                <th>{t({ en: 'Date', bn: 'তারিখ' })}</th>
                <th>{t({ en: 'Type', bn: 'ধরন' })}</th>
                <th>{t({ en: 'Commodity', bn: 'পণ্য' })}</th>
                <th className="r">{t({ en: 'Tonnes', bn: 'টন' })}</th>
                <th>{t({ en: 'Party', bn: 'পক্ষ' })}</th>
              </tr>
            </thead>
            <tbody>
              {ledger.map((m) => (
                <tr key={m.lot + m.date + m.qtyT}>
                  <td className="mono">{m.lot}</td>
                  <td>{m.date}</td>
                  <td>
                    <span className={m.dir === 'in' ? 'c-g' : 'c-a'}>
                      {m.dir === 'in' ? `↓ ${t({ en: 'In', bn: 'প্রবেশ' })}` : `↑ ${t({ en: 'Out', bn: 'বের' })}`}
                    </span>
                  </td>
                  <td>{name(m.commodity)}</td>
                  <td className="r">{n(m.qtyT, m.qtyT % 1 ? 1 : 0)}</td>
                  <td className="muted">{partyLabel(m)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
