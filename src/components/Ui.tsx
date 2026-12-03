import type { ReactNode } from 'react';
import type { Status } from '../data';

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#13203A" />
      <polyline
        points="6,34 20,34 26,22 32,46 38,14 44,34 58,34"
        fill="none"
        stroke="#2EE6A0"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PulseLine({ className = '' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 1280 200" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="pulse-grad" x1="0" x2="1">
          <stop offset="0" stopColor="#2EE6A0" stopOpacity="0" />
          <stop offset=".35" stopColor="#2EE6A0" stopOpacity=".9" />
          <stop offset=".72" stopColor="#FF5C6C" stopOpacity=".95" />
          <stop offset="1" stopColor="#FF5C6C" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polyline
        className="pulse-path"
        fill="none"
        stroke="url(#pulse-grad)"
        strokeWidth="3.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        points="0,120 200,120 220,100 240,140 260,120 450,120 470,60 490,170 510,120 700,120 720,104 740,132 760,120 850,120 870,18 895,182 920,120 1280,120"
      />
    </svg>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`card ${className}`}>{children}</div>;
}

export function Tag({ children, tone = 'g' }: { children: ReactNode; tone?: 'g' | 'a' | 'r' | 'b' }) {
  return <span className={`tag t-${tone}`}>{children}</span>;
}

export const STATUS_TONE: Record<Status, 'g' | 'a' | 'r'> = { stable: 'g', watch: 'a', shock: 'r' };

/** Colour for a "days of supply" value. */
export function coverTone(days: number): 'g' | 'a' | 'r' {
  if (days < 30) return 'r';
  if (days < 45) return 'a';
  return 'g';
}

/** Simple SVG line chart, no chart library needed. */
export function Sparkline({ values, highlightFrom }: { values: number[]; highlightFrom?: number }) {
  const w = 520;
  const h = 150;
  const pad = 14;
  const min = Math.min(...values) - 3;
  const max = Math.max(...values) + 3;
  const x = (i: number) => pad + (i * (w - pad * 2)) / (values.length - 1);
  const y = (v: number) => h - pad - ((v - min) * (h - pad * 2)) / (max - min);
  const pts = values.map((v, i) => `${x(i)},${y(v)}`);
  const split = highlightFrom ?? values.length;
  const normal = pts.slice(0, Math.min(split + 1, values.length)).join(' ');
  const spike = split < values.length ? pts.slice(split).join(' ') : '';

  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img">
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1={pad} x2={w - pad} y1={h * f} y2={h * f} stroke="#22304D" strokeDasharray="4 6" />
      ))}
      <polyline points={normal} fill="none" stroke="#2EE6A0" strokeWidth="3" strokeLinejoin="round" />
      {spike && <polyline points={spike} fill="none" stroke="#FF5C6C" strokeWidth="3.5" strokeLinejoin="round" />}
      {values.map((v, i) => (
        <circle key={i} cx={x(i)} cy={y(v)} r={i >= split ? 4.5 : 3} fill={i >= split ? '#FF5C6C' : '#2EE6A0'} />
      ))}
    </svg>
  );
}
