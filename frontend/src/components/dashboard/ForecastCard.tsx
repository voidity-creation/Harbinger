import { api } from '../../api/endpoints';
import type { Commodity } from '../../api/types';
import { dayText, errorText, useLang } from '../../i18n';
import SupplyChart from '../charts/SupplyChart';
import Loading from '../Loading';
import { Card } from '../Ui';
import { useCommodityData } from './useCommodityData';

/** The AI forecast that the hourly job stores. No button needed. */
export default function ForecastCard({ commodity, shocked, refresh }: { commodity: Commodity; shocked: boolean; refresh: unknown }) {
  const { t, n, lang } = useLang();
  const { data: f, error, status, loading } = useCommodityData(commodity.id, refresh, api.latestForecast);
  const gapIn = f?.gapDate ? f.points.findIndex((p) => p.date === f.gapDate) + 1 : 0;
  const shortNow = !!f && f.points.length > 0 && f.points[0].value < 30;

  return (
    <Card>
      <h3>{t({ en: 'AI forecast, next 60 days', bn: 'এআই পূর্বাভাস, আগামী ৬০ দিন' })} · {t({ en: commodity.nameEn, bn: commodity.nameBn })}</h3>
      {loading && <Loading />}
      {error && (status === 404
        ? <p className="muted small">{t({ en: 'No forecast yet. The AI makes one every hour.', bn: 'এখনও পূর্বাভাস নেই। এআই প্রতি ঘণ্টায় একটি তৈরি করে।' })}</p>
        : <div className="err" role="alert">{t(errorText(error))}</div>)}
      {f && (
        <>
          <div className={`f-v ${f.gapDate || shortNow ? 'c-r' : 'c-g'}`}>
            {shortNow
              ? t({ en: 'Already below the 30-day safety line', bn: 'ইতিমধ্যে ৩০ দিনের নিরাপদ সীমার নিচে' })
              : f.gapDate
                ? t({ en: `Falls below 30 days on ${dayText(f.gapDate, lang)} (in ${gapIn} days)`, bn: `${dayText(f.gapDate, lang)} তারিখে ৩০ দিনের নিচে নামবে (${n(gapIn)} দিনের মধ্যে)` })
                : t({ en: 'Stays above 30 days', bn: '৩০ দিনের উপরে থাকবে' })}
          </div>
          {shocked && (
            <p className="sk-note">
              {t({ en: 'This forecast does not include the active shock. See the shortage alert for the forecast with the shock.', bn: 'এই পূর্বাভাসে সক্রিয় শক ধরা হয়নি। শকসহ পূর্বাভাসের জন্য ঘাটতির সতর্কবার্তা দেখুন।' })}
            </p>
          )}
          <SupplyChart points={f.points} />
          <div className="src">
            {f.mape !== null && `${t({ en: `Typically ${n(f.mape * 100, 1)}% off in tests.`, bn: `পরীক্ষায় সাধারণত ${n(f.mape * 100, 1)}% কমবেশি হয়েছে।` })} `}
            {t({ en: `Calculated ${dayText(f.createdAt, lang)}.`, bn: `হিসাবের তারিখ: ${dayText(f.createdAt, lang)}।` })}
          </div>
        </>
      )}
    </Card>
  );
}
