/**
 * JSON shapes of the AI service (Python, ai-service/), exactly as in
 * docs/API_CONTRACT.md → "AI service contract". Keep the two in step.
 */

export interface HistoryPoint {
  date: string; // YYYY-MM-DD
  stockT: number;
  dailyDemandT: number;
  pipelineT: number;
  price: number | null;
}

export interface ForecastRequest {
  commodityId: string;
  divisionId?: number;
  history: HistoryPoint[];
  horizonDays?: number;
  scenario?: 'normal' | 'shock';
  pipelineLostT?: number;
  pipelineLostPct?: number;
  gapThresholdDays?: number;
}

export interface ForecastPoint {
  date: string;
  value: number;
  lower: number;
  upper: number;
}

export interface ForecastResponse {
  commodityId: string;
  divisionId: number | null;
  scenario: 'normal' | 'shock';
  modelVersion: string;
  horizonDays: number;
  currentDaysOfSupply: number;
  daysOfSupply: ForecastPoint[];
  gapDate: string | null;
  gapThresholdDays: number;
  mape: number | null;
  usedFallback: boolean;
}

export interface HolderPoint {
  date: string;
  stockT: number;
  outflowT: number;
}

export interface AnomalyRequest {
  commodityId: string;
  holders: { holderId: number; series: HolderPoint[] }[];
  priceChangePct: number | null;
}

export interface AnomalyResult {
  holderId: number;
  score: number;
  level: 'red' | 'amber' | 'none';
  reasons: string[];
  reasonsBn: string[];
  signals: Record<string, number> | null;
}

export interface AiHealth {
  ok: boolean;
  service: string;
  version: string;
  models: Record<string, { loaded: boolean; version: string }>;
}
