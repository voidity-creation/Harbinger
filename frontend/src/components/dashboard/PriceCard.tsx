import { api } from '../../api/endpoints';
import type { Commodity } from '../../api/types';
import { dayText, errorText, useLang } from '../../i18n';
import LineChart from '../charts/LineChart';
import Loading from '../Loading';
import { Card } from '../Ui';
import { useCommodityData } from './useCommodityData';

/** Wholesale and retail price of the last 12 weeks against the highest fair price. */
export default function PriceCard({ commodity, refresh }: { commodity: Commodity; refresh: unknown }) {
  const { t, n, lang } = useLang();
  const { data, error, loading } = useCommodityData(commodity.id, refresh, api.weeklyPrices);
  const unit = commodity.priceUnit === 'litre' ? t({ en: 'Tk/litre', bn: 'টাকা/লিটার' }) : t({ en: 'Tk/kg', bn: 'টাকা/কেজি' });
  const retail = (data ?? []).map((w) => w.retail).filter((v): v is number => v !== null);
  const now = retail[retail.length - 1];
  const change = retail.length > 1 ? Math.round((now / retail[0] - 1) * 100) : 0;

  return (
    <Card>
      <h3>{t({ en: 'Prices, last 12 weeks', bn: 'দাম, গত ১২ সপ্তাহ' })} · {t({ en: commodity.nameEn, bn: commodity.nameBn })}</h3>
      {loading && <Loading />}
      {error && <div className="err" role="alert">{t(errorText(error))}</div>}
      {data && data.length === 0 && <p className="muted small">{t({ en: 'No prices recorded yet.', bn: 'এখনও কোনো দাম লেখা হয়নি।' })}</p>}
      {data && data.length > 0 && (
        <>
          {now !== undefined && (
            <div className={`f-v ${Math.round(now) > commodity.fairPriceMax ? 'c-r' : 'c-g'}`}>
              {t({ en: `Retail ${n(now)} ${unit}`, bn: `খুচরা ${n(now)} ${unit}` })}
              {change !== 0 && ` · ${change > 0 ? '▲' : '▼'} ${n(Math.abs(change))}%`}
            </div>
          )}
          <LineChart
            series={[
              { name: t({ en: 'Retail', bn: 'খুচরা' }), color: '#3987e5', values: data.map((w) => w.retail) },
              { name: t({ en: 'Wholesale', bn: 'পাইকারি' }), color: '#d95926', values: data.map((w) => w.wholesale) },
            ]}
            labels={data.map((w) => t({ en: `Week of ${dayText(w.weekStart, 'en')}`, bn: `${dayText(w.weekStart, 'bn')} এর সপ্তাহ` }))}
            unit={unit}
            limit={{ value: commodity.fairPriceMax, label: t({ en: 'highest fair price', bn: 'সর্বোচ্চ ন্যায্য দাম' }) }}
            startLabel={dayText(data[0].weekStart, lang)}
            endLabel={dayText(data[data.length - 1].weekStart, lang)}
            ariaLabel={t({ en: 'Weekly retail and wholesale price', bn: 'সাপ্তাহিক খুচরা ও পাইকারি দাম' })}
          />
        </>
      )}
    </Card>
  );
}
