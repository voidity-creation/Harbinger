/**
 * SAMPLE DATA ONLY.
 * Round 1 is a static frontend prototype: every number below is illustrative,
 * hard-coded for the demo, and not connected to any backend or real feed.
 */
import type { Txt } from './i18n';

export type CommodityId = 'onion' | 'oil' | 'sugar';
export type Status = 'stable' | 'watch' | 'shock';

export type Commodity = {
  id: CommodityId;
  name: Txt;
  emoji: string;
  dailyDemandT: number; // national consumption, tonnes per day
  stockT: number; // stock visible on the ledger, tonnes
  pipelineT: number; // imports already contracted / on the way, tonnes
  fairPrice: [number, number]; // Tk per kg (oil: per litre)
  retailToday: number;
  priceUnit: Txt;
  note: Txt;
};

/** Normal state (before the demo shock). */
export const COMMODITIES: Commodity[] = [
  {
    id: 'onion',
    name: { en: 'Onion', bn: 'পেঁয়াজ' },
    emoji: '🧅',
    dailyDemandT: 9860,
    stockT: 729640,
    pipelineT: 0,
    fairPrice: [60, 75],
    retailToday: 70,
    priceUnit: { en: 'Tk/kg', bn: 'টাকা/কেজি' },
    note: { en: 'Domestic harvest covers demand. No import needed.', bn: 'দেশীয় উৎপাদনেই চাহিদা মিটছে। আমদানির প্রয়োজন নেই।' },
  },
  {
    id: 'oil',
    name: { en: 'Edible oil', bn: 'ভোজ্যতেল' },
    emoji: '🛢️',
    dailyDemandT: 6300,
    stockT: 180000,
    pipelineT: 59400,
    fairPrice: [185, 195],
    retailToday: 192,
    priceUnit: { en: 'Tk/litre', bn: 'টাকা/লিটার' },
    note: { en: 'New import LCs down 22% vs 4-week average. Watch.', bn: 'নতুন আমদানি এলসি ৪ সপ্তাহের গড়ের চেয়ে ২২% কম। নজরে রাখুন।' },
  },
  {
    id: 'sugar',
    name: { en: 'Sugar', bn: 'চিনি' },
    emoji: '🍚',
    dailyDemandT: 5480,
    stockT: 224700,
    pipelineT: 93100,
    fairPrice: [120, 130],
    retailToday: 126,
    priceUnit: { en: 'Tk/kg', bn: 'টাকা/কেজি' },
    note: { en: 'Supply normal. Imports arriving on schedule.', bn: 'সরবরাহ স্বাভাবিক। আমদানি সময়মতো আসছে।' },
  },
];

/** What changes in the demo scenario: a supplier country restricts sugar exports. */
export const SHOCK = {
  commodity: 'sugar' as CommodityId,
  pipelineLostT: 93100, // contracted imports that will no longer arrive
  retailAfter: 134,
  note: {
    en: 'Contracted imports cancelled. Chattogram falls short in ~3 weeks.',
    bn: 'চুক্তিবদ্ধ আমদানি বাতিল। প্রায় ৩ সপ্তাহে চট্টগ্রামে ঘাটতি।',
  },
  headline: {
    en: '“Supplier country restricts raw sugar exports with immediate effect”',
    bn: '“সরবরাহকারী দেশ তাৎক্ষণিকভাবে কাঁচা চিনি রপ্তানি সীমিত করেছে”',
  },
  source: { en: 'Shock radar · matched in 3 news sources · 2 min ago', bn: 'শক রাডার · ৩টি সংবাদ উৎসে মিলেছে · ২ মিনিট আগে' },
};

export function daysOfSupply(c: Commodity, shocked: boolean): number {
  const pipeline = shocked && c.id === SHOCK.commodity ? c.pipelineT - SHOCK.pipelineLostT : c.pipelineT;
  return Math.round((c.stockT + pipeline) / c.dailyDemandT);
}

export function statusOf(c: Commodity, shocked: boolean): Status {
  if (shocked && c.id === SHOCK.commodity) return 'shock';
  return daysOfSupply(c, shocked) >= 45 ? 'stable' : 'watch';
}

export const STATUS_TEXT: Record<Status, Txt> = {
  stable: { en: 'Stable', bn: 'স্থিতিশীল' },
  watch: { en: 'Watch', bn: 'নজরে রাখুন' },
  shock: { en: 'Shock detected', bn: 'শক শনাক্ত' },
};

export const DIVISIONS: Txt[] = [
  { en: 'Dhaka', bn: 'ঢাকা' },
  { en: 'Chattogram', bn: 'চট্টগ্রাম' },
  { en: 'Rajshahi', bn: 'রাজশাহী' },
  { en: 'Khulna', bn: 'খুলনা' },
  { en: 'Barishal', bn: 'বরিশাল' },
  { en: 'Sylhet', bn: 'সিলেট' },
  { en: 'Rangpur', bn: 'রংপুর' },
  { en: 'Mymensingh', bn: 'ময়মনসিংহ' },
];

/** Days of supply per division, same order as DIVISIONS. */
export const DIVISION_COVER: Record<CommodityId, { normal: number[]; shocked: number[] }> = {
  onion: { normal: [70, 66, 92, 81, 68, 62, 77, 73], shocked: [70, 66, 92, 81, 68, 62, 77, 73] },
  oil: { normal: [44, 31, 40, 36, 38, 33, 42, 39], shocked: [44, 31, 40, 36, 38, 33, 42, 39] },
  sugar: { normal: [70, 32, 60, 46, 50, 34, 55, 58], shocked: [52, 21, 44, 33, 37, 24, 40, 43] },
};

/** Weekly wholesale price, Tk/kg (sugar), last 12 weeks. Last 2 points change in the shock. */
export const SUGAR_PRICE_NORMAL = [118, 119, 118, 120, 121, 120, 121, 122, 121, 122, 123, 123];
export const SUGAR_PRICE_SHOCKED = [118, 119, 118, 120, 121, 120, 121, 122, 121, 122, 131, 139];

export type Alert = {
  id: string;
  level: 'red' | 'amber';
  title: Txt;
  body: Txt;
  confidence?: number;
  action: Txt;
  shockOnly?: boolean;
};

export const ALERTS: Alert[] = [
  {
    id: 'a-hoard',
    level: 'red',
    shockOnly: true,
    title: { en: 'Hoarding signal · Warehouse CTG-114', bn: 'মজুদদারির সংকেত · গুদাম CTG-114' },
    body: {
      en: 'Holds 860 t of sugar. Zero outflow for 21 days while wholesale price rose 18%. That is 3.4× slower than its own seasonal pattern.',
      bn: '৮৬০ টন চিনি মজুদ। পাইকারি দাম ১৮% বাড়লেও ২১ দিন কোনো চালান বের হয়নি, যা নিজের মৌসুমি ধারার চেয়ে ৩.৪ গুণ ধীর।',
    },
    confidence: 92,
    action: { en: 'Send to DNCRP', bn: 'ভোক্তা অধিদপ্তরে পাঠান' },
  },
  {
    id: 'a-release',
    level: 'amber',
    shockOnly: true,
    title: { en: 'Suggested release · Dhaka → Chattogram', bn: 'প্রস্তাবিত সরবরাহ · ঢাকা → চট্টগ্রাম' },
    body: {
      en: '3 Dhaka warehouses hold 2,450 t above their 60-day need. Moving 1,800 t lifts Chattogram cover from 21 to 31 days.',
      bn: 'ঢাকার ৩টি গুদামে ৬০ দিনের প্রয়োজনের চেয়ে ২,৪৫০ টন বেশি। ১,৮০০ টন সরালে চট্টগ্রামের মজুদ ২১ থেকে ৩১ দিনে উঠবে।',
    },
    action: { en: 'Approve release plan', bn: 'সরবরাহ পরিকল্পনা অনুমোদন' },
  },
  {
    id: 'a-oil',
    level: 'amber',
    title: { en: 'Import watch · Edible oil', bn: 'আমদানি নজরদারি · ভোজ্যতেল' },
    body: {
      en: 'New LC openings are 22% below the 4-week average. If this continues, national cover drops below 30 days in 5 weeks.',
      bn: 'নতুন এলসি খোলা ৪ সপ্তাহের গড়ের চেয়ে ২২% কম। এভাবে চললে ৫ সপ্তাহে জাতীয় মজুদ ৩০ দিনের নিচে নামবে।',
    },
    confidence: 78,
    action: { en: 'Notify Ministry of Commerce', bn: 'বাণিজ্য মন্ত্রণালয়কে জানান' },
  },
];

/** Sample trader account for the stock-entry screen. */
export const TRADER = {
  name: { en: 'Shapla Warehouse & Cold Storage', bn: 'শাপলা গুদাম ও হিমাগার' },
  place: { en: 'Munshiganj · Licence CS-0457 (sample)', bn: 'মুন্সীগঞ্জ · লাইসেন্স CS-0457 (নমুনা)' },
};

export type Movement = {
  lot: string;
  dir: 'in' | 'out';
  commodity: CommodityId;
  qtyT: number;
  date: string; // YYYY-MM-DD
  party: string;
};

export const TRADER_STOCK: Record<CommodityId, number> = { onion: 1240, oil: 0, sugar: 380 };

export const TRADER_LEDGER: Movement[] = [
  { lot: 'LOT-2611-4821', dir: 'in', commodity: 'onion', qtyT: 420, date: '2026-11-28', party: 'Pabna farmer cluster #12' },
  { lot: 'LOT-2611-4790', dir: 'out', commodity: 'onion', qtyT: 160, date: '2026-11-30', party: 'Shyambazar wholesale' },
  { lot: 'LOT-2612-0113', dir: 'in', commodity: 'sugar', qtyT: 200, date: '2026-12-01', party: 'Chattogram port release' },
  { lot: 'LOT-2612-0140', dir: 'out', commodity: 'sugar', qtyT: 70, date: '2026-12-02', party: 'Moulvibazar wholesale' },
];

/** Buyer demand forecast shown to the trader (sample), tonnes over the next 14 days. */
export const TRADER_FORECAST: Record<CommodityId, number> = { onion: 310, oil: 0, sugar: 145 };

/** Preset questions for the public rumour check. */
export const RUMOURS: { q: Txt; commodity: CommodityId; officialBan: boolean }[] = [
  { q: { en: 'Is onion export banned by India?', bn: 'ভারত কি পেঁয়াজ রপ্তানি বন্ধ করেছে?' }, commodity: 'onion', officialBan: false },
  { q: { en: 'Will sugar run out?', bn: 'চিনি কি শেষ হয়ে যাবে?' }, commodity: 'sugar', officialBan: false },
  { q: { en: 'Is there an oil shortage?', bn: 'তেলের কি সংকট আছে?' }, commodity: 'oil', officialBan: false },
];
