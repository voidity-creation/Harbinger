import { api } from '../../api/endpoints';
import type { Commodity } from '../../api/types';
import { errorText, useLang } from '../../i18n';
import Loading from '../Loading';
import { Card, coverTone } from '../Ui';
import { useCommodityData } from './useCommodityData';

/** Where is it short? Solid bar = stock in the division, pale bar = imports on the way. Shortest first. */
export default function DivisionCard({ commodity, refresh }: { commodity: Commodity; refresh: unknown }) {
  const { t, n } = useLang();
  const { data, error, loading } = useCommodityData(commodity.id, refresh, api.divisionSupply);
  const empty = !!data && data.every((d) => d.daysOfSupply === 0); // product was just added
  const rows = data && !empty ? [...data].sort((a, b) => a.daysOfSupply - b.daysOfSupply) : [];
  const max = Math.max(60, ...rows.map((d) => d.daysOfSupply));

  return (
    <Card>
      <h3>{t({ en: 'Days of supply by division', bn: 'বিভাগভিত্তিক সরবরাহের দিন' })} · {t({ en: commodity.nameEn, bn: commodity.nameBn })}</h3>
      {loading && <Loading />}
      {error && <div className="err" role="alert">{t(errorText(error))}</div>}
      {empty && <p className="muted small">{t({ en: 'No stock recorded yet.', bn: 'এখনও কোনো মজুদ লেখা হয়নি।' })}</p>}
      {rows.length > 0 && (
        <>
          <div className="bars">
            {rows.map((d) => {
              const tone = coverTone(d.daysOfSupply);
              return (
                <div className="bar-row ol-row" key={d.divisionId}
                  title={t({ en: `${d.nameEn}: ${n(d.stockDays, 1)} days in stock, ${n(d.daysOfSupply, 1)} with imports`, bn: `${d.nameBn}: মজুদ ${n(d.stockDays, 1)} দিন, আমদানিসহ ${n(d.daysOfSupply, 1)} দিন` })}>
                  <span>{t({ en: d.nameEn, bn: d.nameBn })}</span>
                  <div className="track ol-track">
                    <i className={`bg-${tone} ol-pale`} style={{ width: `${(d.daysOfSupply / max) * 100}%` }} />
                    <i className={`bg-${tone}`} style={{ width: `${(d.stockDays / max) * 100}%` }} />
                  </div>
                  <b>{n(d.daysOfSupply, 1)}</b>
                </div>
              );
            })}
          </div>
          <div className="legend ol-legend">
            <span><i className="ol-key" /> {t({ en: 'in stock', bn: 'মজুদ' })}</span>
            <span><i className="ol-key ol-pale" /> {t({ en: 'on the way', bn: 'আসার পথে' })}</span>
            <span><i className="bg-g" /> ≥ {n(45)}</span>
            <span><i className="bg-a" /> {n(30)}–{n(44)}</span>
            <span><i className="bg-r" /> &lt; {n(30)}</span>
          </div>
          <div className="src">{t({ en: 'Demand and imports are split by population.', bn: 'চাহিদা ও আমদানি জনসংখ্যা অনুযায়ী ভাগ করা হয়েছে।' })}</div>
        </>
      )}
    </Card>
  );
}
