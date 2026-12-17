/**
 * Shapes of the data the backend sends and receives.
 * These MUST match docs/API_CONTRACT.md. If the contract changes, change it here too.
 */
export type CommodityId = 'onion' | 'oil' | 'sugar' | string;
export type Role = 'regulator' | 'trader' | 'admin';

export interface User {
  id: number;
  name: string;
  role: Role;
  holderId: number | null;
}

export interface LoginResponse {
  token: string;
  user: User;
}

export interface Commodity {
  id: CommodityId;
  nameEn: string;
  nameBn: string;
  dailyDemandT: number;
  fairPriceMin: number;
  fairPriceMax: number;
  priceUnit: 'kg' | 'litre';
}

export interface TraderProfile {
  holderId: number;
  name: string;
  licenceNo: string;
  holderType: 'cold_storage' | 'importer' | 'wholesaler' | 'retailer';
  isVerified: boolean;
  district: string;
  divisionEn: string;
  divisionBn: string;
}

export interface StockItem {
  commodityId: CommodityId;
  stockT: number;
  lastMovementAt: string | null;
  forecastDemandT14d: number | null;
}

export interface Movement {
  id: number;
  lotCode: string;
  direction: 'in' | 'out';
  commodityId: CommodityId;
  qtyT: number;
  party: string | null;
  createdAt: string;
}

export interface CreatedMovement extends Movement {
  stockAfterT: number;
}

export interface NewMovement {
  lotCode?: string;
  direction: 'in' | 'out';
  commodityId: CommodityId;
  qtyT: number;
  party?: string;
}

export interface OverviewItem {
  commodityId: CommodityId;
  stockT: number;
  pipelineT: number;
  dailyDemandT: number;
  daysOfSupply: number;
  status: 'stable' | 'watch' | 'shock';
  // AI forecast and active shock (real backend only)
  forecastGapDays?: number | null;
  forecastGapDate?: string | null;
  activeShock?: { alertId: number; title: string; titleBn: string; body: string; bodyBn: string; simulated: boolean } | null;
}

/* ---------- alerts, shock radar and simulator (Dec 17) ---------- */
export type AlertAction = 'send_dncrp' | 'approve_release' | 'notify_ministry' | 'dismiss';

export interface AlertItem {
  id: number;
  type: 'hoarding' | 'release' | 'import' | 'shortage';
  level: 'red' | 'amber';
  commodityId: CommodityId;
  title: string;
  titleBn: string;
  body: string;
  bodyBn: string;
  confidence: number | null; // 0..1
  reasons: string[];
  reasonsBn: string[]; // same order as reasons
  status: 'open' | 'actioned' | 'dismissed';
  action: AlertAction | null;
  allowedActions: AlertAction[]; // the first one is the recommended action
  actionedByName: string | null;
  simulated: boolean;
  newsHeadline: string | null;
  createdAt: string;
  actionedAt: string | null;
}

export interface ImportSource {
  country: string;
  qtyT: number;
  shipments: number;
}

export interface SimulationResult {
  commodityId: CommodityId;
  country: string | null;
  pipelineLostPct: number;
  pipelineLostT: number;
  shipmentsAffected: number;
  daysLost: number;
  before: OverviewItem;
  after: OverviewItem;
  divisions: { divisionId: number; nameEn: string; nameBn: string; before: number; daysOfSupply: number }[];
  forecast: {
    ok: boolean;
    error?: string;
    gapDate: string | null;
    gapInDays: number | null;
    normalGapDate: string | null;
    points: { date: string; value: number; lower: number; upper: number }[];
  };
  newAlerts: AlertItem[];
  updatedAlerts: AlertItem[];
}

export type NewsEventType = 'export_ban' | 'export_restriction' | 'duty_hike' | 'none';

export interface RadarEvent {
  id: number;
  headline: string;
  commodityId: CommodityId | null;
  country: string | null;
  eventType: NewsEventType;
  confidence: number | null;
  detectedAt: string;
  source: string | null;
  url: string | null;
  alertCount: number;
  needsReview: boolean;
}

export interface RadarImpact {
  event: RadarEvent;
  note: string;
  noteBn: string;
  simulation: SimulationResult | null;
}

export interface RadarCheckResult extends RadarEvent {
  reason: string;
  duplicate: boolean;
  note: string;
  noteBn: string;
  impacts: RadarImpact[];
}

/* ---------- regulator dashboard: outlook ---------- */
export interface DivisionSupply {
  divisionId: number;
  nameEn: string;
  nameBn: string;
  stockT: number;
  stockDays: number; // only what is already in the division
  daysOfSupply: number; // + imports on the way
}

export interface LatestForecast {
  createdAt: string;
  horizonDays: number;
  gapDate: string | null;
  mape: number | null; // 0.05 = typically 5% off
  points: { date: string; value: number; lower: number | null; upper: number | null }[];
}

export interface WeeklyPrice {
  weekStart: string;
  wholesale: number | null;
  retail: number | null;
}

/* ---------- public barometer and citizen reports (Dec 18) ---------- */
export interface Division {
  id: number;
  nameEn: string;
  nameBn: string;
}

export interface BarometerItem {
  commodityId: CommodityId;
  nameEn: string;
  nameBn: string;
  priceUnit: 'kg' | 'litre';
  daysOfSupply: number | null; // null = nothing recorded yet
  status: 'stable' | 'watch' | 'shock' | 'no_data';
  importsAtRisk: boolean;
  fairPriceMin: number;
  fairPriceMax: number;
  retailToday: number | null;
  priceDate: string | null;
  overchargeReports: number; // last 14 days
}

export interface RumourAnswer {
  commodityId: CommodityId;
  daysOfSupply: number | null;
  status: BarometerItem['status'];
  officialEvent: { eventType: NewsEventType; country: string | null; headline: string; reportedAt: string } | null;
}

export interface NewReport {
  divisionId: number;
  commodityId: CommodityId;
  pricePaid: number;
}

export interface ReportResult {
  accepted: boolean;
  overBy: number;
  fairPriceMin: number;
  fairPriceMax: number;
  typicalInDivision: number | null;
}

export interface ReportSummary {
  commodityId: CommodityId;
  days: number;
  divisions: {
    divisionId: number;
    nameEn: string;
    nameBn: string;
    reports: number;
    overcharged: number;
    overchargedBefore: number;
    avgOver: number | null;
    openHoardingAlerts: number;
  }[];
  latest: { id: number; divisionId: number; pricePaid: number; overBy: number; reportedAt: string }[];
}
