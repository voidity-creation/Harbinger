import { dayText, useLang } from '../../i18n';
import LineChart from './LineChart';

/** Days of supply for the coming 60 days with the 30-day safety line. Used by the everyday forecast and the shock simulator. */
export default function SupplyChart({ points }: { points: { date: string; value: number; lower: number | null; upper: number | null }[] }) {
  const { t, n, lang } = useLang();
  if (!points.length) return null;
  const first = n(points[0].value);
  const last = n(points[points.length - 1].value);
  return (
    <LineChart
      series={[{ name: t({ en: 'Days of supply', bn: 'সরবরাহের দিন' }), color: '#3987e5', values: points.map((p) => p.value) }]}
      labels={points.map((p) => dayText(p.date, lang))}
      unit={t({ en: 'days', bn: 'দিন' })}
      band={{ lower: points.map((p) => p.lower), upper: points.map((p) => p.upper), name: t({ en: 'likely range', bn: 'সম্ভাব্য সীমা' }) }}
      limit={{ value: 30, label: t({ en: '30-day safety line', bn: '৩০ দিনের নিরাপদ সীমা' }) }}
      startLabel={dayText(points[0].date, lang)}
      endLabel={dayText(points[points.length - 1].date, lang)}
      ariaLabel={t({ en: `From ${first} to ${last} days of supply in ${points.length} days`, bn: `${n(points.length)} দিনে ${first} থেকে ${last} দিনের সরবরাহ` })}
      fromZero
      decimals={1}
    />
  );
}
