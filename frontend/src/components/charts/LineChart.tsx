import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useLang } from '../../i18n';
import './charts.css';

export interface Series {
  name: string;
  color: string; // validated pair for the dark card: #3987e5 and #d95926
  values: (number | null)[];
}

interface Props {
  series: Series[];
  labels: string[]; // one per point, already in the right language
  unit: string;
  ariaLabel: string;
  startLabel: string;
  endLabel: string;
  limit?: { value: number; label: string }; // dashed line, for example the 30-day safety line
  band?: { lower: (number | null)[]; upper: (number | null)[]; name: string }; // uncertainty
  fromZero?: boolean;
  decimals?: number;
}

const H = 190, LEFT = 38, RIGHT = 12, TOP = 20, BOTTOM = 24;

/** Small SVG line chart (no library): pointer or finger shows the exact numbers, and a table holds them all. */
export default function LineChart({ series, labels, unit, ariaLabel, startLabel, endLabel, limit, band, fromZero = false, decimals = 0 }: Props) {
  const { t, n } = useLang();
  const [at, setAt] = useState<number | null>(null);
  // drawn at the real width of the card, so the text is equally readable in narrow and wide cards
  const plot = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(360);
  useEffect(() => {
    if (!plot.current) return;
    const observer = new ResizeObserver(([entry]) => setW(Math.max(220, Math.round(entry.contentRect.width))));
    observer.observe(plot.current);
    return () => observer.disconnect();
  }, []);
  const count = labels.length;
  const known = [...series.flatMap((s) => s.values), ...(band ? [...band.lower, ...band.upper] : [])].filter((v): v is number => v !== null);
  if (!count || !known.length) return null;

  const all = limit ? [...known, limit.value] : known;
  const step = niceStep((Math.max(...all) - (fromZero ? 0 : Math.min(...all))) / 3);
  const min = fromZero ? 0 : Math.max(0, Math.floor(Math.min(...all) / step) * step);
  const max = Math.max(Math.ceil(Math.max(...all) / step) * step, min + step);
  const ticks: number[] = [];
  for (let v = min; v <= max + step / 100; v += step) ticks.push(v);

  const x = (i: number) => LEFT + (i * (W - LEFT - RIGHT)) / Math.max(count - 1, 1);
  const y = (v: number) => H - BOTTOM - ((v - min) * (H - TOP - BOTTOM)) / (max - min);
  const path = (values: (number | null)[]) => {
    let open = false; // a missing week leaves a gap, it is not drawn as zero
    return values.map((v, i) => {
      if (v === null) { open = false; return ''; }
      const cmd = `${open ? 'L' : 'M'}${x(i)},${y(v)}`;
      open = true;
      return cmd;
    }).join(' ');
  };
  const bandPoints = band && band.lower.every((v) => v !== null) && band.upper.every((v) => v !== null)
    ? [...band.upper.map((v, i) => `${x(i)},${y(v!)}`), ...band.lower.map((v, i) => `${x(i)},${y(v!)}`).reverse()].join(' ')
    : null;

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    setAt(Math.min(count - 1, Math.max(0, Math.round(((px - LEFT) / (W - LEFT - RIGHT)) * (count - 1)))));
  };
  const value = (v: number | null) => (v === null ? '—' : n(v, decimals));
  const every = Math.max(1, Math.round(count / 12)); // the table stays readable: at most about 12 rows

  return (
    <div className="ch">
      {(series.length > 1 || bandPoints) && (
        <div className="legend ch-legend">
          {series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}
          {bandPoints && <span><i className="ch-band-key" />{band!.name}</span>}
        </div>
      )}
      <div className="ch-plot" ref={plot}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={LEFT} x2={W - RIGHT} y1={y(v)} y2={y(v)} stroke="var(--line)" />
              <text x={LEFT - 7} y={y(v) + 4} textAnchor="end">{n(v, step < 1 ? 1 : 0)}</text>
            </g>
          ))}
          {bandPoints && <polygon points={bandPoints} className="ch-band" />}
          {limit && (
            <>
              <line x1={LEFT} x2={W - RIGHT} y1={y(limit.value)} y2={y(limit.value)} stroke="var(--r)" strokeDasharray="5 5" />
              <text x={LEFT + 4} y={y(limit.value) - 6}>{limit.label}</text>
            </>
          )}
          {series.map((s) => <path key={s.name} d={path(s.values)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />)}
          {at !== null && (
            <>
              <line x1={x(at)} x2={x(at)} y1={TOP} y2={H - BOTTOM} stroke="var(--dim)" />
              {series.map((s) => s.values[at] !== null && <circle key={s.name} cx={x(at)} cy={y(s.values[at]!)} r="4.5" fill={s.color} stroke="var(--card)" strokeWidth="2" />)}
            </>
          )}
          <text x={LEFT} y={H - 6}>{startLabel}</text>
          <text x={W - RIGHT} y={H - 6} textAnchor="end">{endLabel}</text>
        </svg>
        {at !== null && (
          <div className="ch-tip" style={x(at) > W / 2 ? { right: `${100 - (x(at) / W) * 100 + 3}%` } : { left: `${(x(at) / W) * 100 + 3}%` }}>
            <div className="muted">{labels[at]}</div>
            {series.map((s) => <div key={s.name}><i style={{ background: s.color }} /><b>{value(s.values[at])}</b> {series.length > 1 ? s.name : unit}</div>)}
            {bandPoints && <div className="muted">{value(band!.lower[at])}–{value(band!.upper[at])}</div>}
          </div>
        )}
      </div>
      <details className="ch-table">
        <summary>{t({ en: 'Show the numbers', bn: 'সংখ্যাগুলো দেখুন' })}</summary>
        <table>
          <thead><tr><th>{t({ en: 'Date', bn: 'তারিখ' })}</th>{series.map((s) => <th key={s.name} className="r">{s.name} ({unit})</th>)}</tr></thead>
          <tbody>
            {labels.map((l, i) => (i % every === 0 || i === count - 1) && (
              <tr key={i}><td>{l}</td>{series.map((s) => <td key={s.name} className="r">{value(s.values[i])}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

/** 1, 2, 5, 10, 20, 50 … so the axis shows round numbers. */
function niceStep(raw: number): number {
  if (!(raw > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw)!;
}
