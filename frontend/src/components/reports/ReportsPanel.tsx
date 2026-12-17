import { useEffect, useState } from 'react';
import { api } from '../../api/endpoints';
import type { Commodity, ReportSummary } from '../../api/types';
import { dayText, errorText, useLang } from '../../i18n';
import { Card, Tag } from '../Ui';
import './reports.css';

/** Where citizens report paying more than the fair price (sent from the public Bazaar Barometer). */
export default function ReportsPanel({ commodity, refresh }: { commodity: Commodity; refresh: unknown }) {
  const { t, n, lang } = useLang();
  const [data, setData] = useState<ReportSummary | null>(null);
  const [error, setError] = useState('');

  // `refresh` changes every time the dashboard reloads its data, so new reports appear by themselves
  useEffect(() => {
    let current = true; // ignore a slow answer for a commodity that is no longer selected
    api.reportSummary(commodity.id)
      .then((d) => {
        if (!current) return;
        setData(d);
        setError('');
      })
      .catch((e: Error) => current && setError(e.message));
    return () => { current = false; };
  }, [commodity.id, refresh]);

  const shown = data?.commodityId === commodity.id ? data : null;
  const total = shown?.divisions.reduce((s, d) => s + d.overcharged, 0) ?? 0;
  const max = Math.max(1, ...(shown?.divisions.map((d) => d.overcharged) ?? []));
  const unit = commodity.priceUnit === 'litre' ? t({ en: 'Tk/litre', bn: 'টাকা/লিটার' }) : t({ en: 'Tk/kg', bn: 'টাকা/কেজি' });
  const divisionName = (id: number) => {
    const d = shown?.divisions.find((x) => x.divisionId === id);
    return d ? t({ en: d.nameEn, bn: d.nameBn }) : '';
  };

  return (
    <Card className="rp">
      <div className="card-h">
        <h3>{t({ en: 'Citizen reports', bn: 'নাগরিকদের রিপোর্ট' })} · {t({ en: commodity.nameEn, bn: commodity.nameBn })}</h3>
        {shown && <span className="conf">{t({ en: `last ${shown.days} days`, bn: `গত ${n(shown.days)} দিন` })}</span>}
      </div>
      {error && <div className="err" role="alert">{t(errorText(error))}</div>}
      {shown && (
        <div className="rp-main">
          <div>
            <p className="muted small">
              {t({
                en: `${n(total)} people paid more than the fair price (up to ${n(commodity.fairPriceMax)} ${unit}).`,
                bn: `${n(total)} জন ন্যায্য দামের (সর্বোচ্চ ${n(commodity.fairPriceMax)} ${unit}) চেয়ে বেশি দিয়েছেন।`,
              })}
            </p>
            <div className="rp-rows">
              {shown.divisions.map((d) => {
                const change = d.overcharged - d.overchargedBefore;
                return (
                  <div className="rp-row" key={d.divisionId}>
                    <span>{t({ en: d.nameEn, bn: d.nameBn })}</span>
                    <div className="track"><i className="bg-a" style={{ width: `${(d.overcharged / max) * 100}%` }} /></div>
                    <b>{n(d.overcharged)}</b>
                    <span className="rp-info">
                      {d.avgOver !== null && t({ en: `avg +${n(d.avgOver)} Tk`, bn: `গড়ে +${n(d.avgOver)} টাকা` })}
                      {change !== 0 && <span className={change > 0 ? 'c-r' : 'c-g'}> {change > 0 ? '▲' : '▼'} {n(Math.abs(change))}</span>}
                      {d.openHoardingAlerts > 0 && <Tag tone="r">{t({ en: 'Hoarding alert', bn: 'মজুদদারি সতর্কতা' })}</Tag>}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="src">{t({ en: '▲▼ compared with the same number of days before. Anonymous and not verified: a signal, not proof.', bn: '▲▼ আগের সমান সংখ্যক দিনের তুলনায়। বেনামি ও যাচাই করা নয়: এটি ইঙ্গিত, প্রমাণ নয়।' })}</div>
          </div>
          <div>
            <div className="f-l">{t({ en: 'Newest reports', bn: 'সর্বশেষ রিপোর্ট' })}</div>
            {shown.latest.length === 0 && <p className="muted small">{t({ en: 'No reports yet.', bn: 'এখনও কোনো রিপোর্ট নেই।' })}</p>}
            <ul className="rp-latest">
              {shown.latest.map((r) => (
                <li key={r.id}>
                  <span>{divisionName(r.divisionId)} · {dayText(r.reportedAt, lang)}</span>
                  <b className={r.overBy > 0 ? 'c-a' : 'c-g'}>{n(r.pricePaid, r.pricePaid % 1 ? 2 : 0)} <small>{unit}</small></b>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Card>
  );
}
