/**
 * One function per backend endpoint (see docs/API_CONTRACT.md).
 * Pages call ONLY these functions. With VITE_USE_MOCK=true they use api/mock.ts instead of the network,
 * so switching from mock to the real backend changes nothing in the pages.
 */
import { request, USE_MOCK } from './client';
import { mock } from './mock';
import type {
  AlertAction,
  AlertItem,
  BarometerItem,
  Division,
  DivisionSupply,
  ImportSource,
  LatestForecast,
  NewReport,
  NewsEventType,
  RadarCheckResult,
  RadarEvent,
  RadarImpact,
  ReportResult,
  ReportSummary,
  RumourAnswer,
  WeeklyPrice,
  SimulationResult,
} from './types';
import type { Commodity, CreatedMovement, LoginResponse, Movement, NewMovement, OverviewItem, StockItem, TraderProfile, User } from './types';

export const api = {
  login: (email: string, password: string) =>
    USE_MOCK ? mock.login(email, password) : request<LoginResponse>('POST', '/auth/login', { email, password }),

  me: () => (USE_MOCK ? mock.me() : request<User>('GET', '/auth/me')),

  commodities: () => (USE_MOCK ? mock.commodities() : request<Commodity[]>('GET', '/commodities')),

  traderProfile: () => (USE_MOCK ? mock.traderProfile() : request<TraderProfile>('GET', '/trader/profile')),

  traderStock: () => (USE_MOCK ? mock.traderStock() : request<StockItem[]>('GET', '/trader/stock')),

  traderMovements: () => (USE_MOCK ? mock.traderMovements() : request<Movement[]>('GET', '/trader/movements')),

  createMovement: (body: NewMovement) =>
    USE_MOCK ? mock.createMovement(body) : request<CreatedMovement>('POST', '/trader/movements', body),

  overview: () => (USE_MOCK ? mock.overview() : request<OverviewItem[]>('GET', '/dashboard/overview')),

  // ---- dashboard outlook: division view, everyday forecast, prices. Real backend only, like the block below.
  divisionSupply: (commodityId: string) =>
    request<DivisionSupply[]>('GET', `/dashboard/divisions?commodity=${encodeURIComponent(commodityId)}`),

  latestForecast: (commodityId: string) =>
    request<LatestForecast>('GET', `/forecasts/latest?commodity=${encodeURIComponent(commodityId)}`),

  weeklyPrices: (commodityId: string) =>
    request<WeeklyPrice[]>('GET', `/prices?commodity=${encodeURIComponent(commodityId)}&weeks=12`),

  // ---- alerts, shock radar, simulator (Dec 17). Used only by LiveDashboard, which is shown only with the real
  //      backend, so there is no mock version. In mock mode the original demo Dashboard is shown instead.
  alerts: (status?: 'open' | 'actioned' | 'dismissed') =>
    request<AlertItem[]>('GET', `/alerts?limit=100${status ? `&status=${status}` : ''}`),

  actOnAlert: (id: number, action: AlertAction) => request<AlertItem>('POST', `/alerts/${id}/action`, { action }),

  importSources: (commodityId: string) =>
    request<ImportSource[]>('GET', `/shock/sources?commodity=${encodeURIComponent(commodityId)}`),

  simulateShock: (body: { commodityId: string; country?: string; pipelineLostPct?: number }) =>
    request<SimulationResult>('POST', '/shock/simulate', body),

  resetSimulation: () => request<{ removedAlerts: number }>('POST', '/shock/simulate/reset'),

  radarEvents: () => request<RadarEvent[]>('GET', '/shock/radar?limit=8&onlyEvents=true'),

  checkHeadline: (headline: string) => request<RadarCheckResult>('POST', '/shock/radar/check', { headline }),

  confirmEvent: (id: number, eventType: NewsEventType) =>
    request<RadarImpact>('POST', `/shock/radar/${id}/confirm`, { eventType }),

  // ---- public barometer, no login needed (Dec 18). Used only by LiveBarometer, shown only with the real backend.
  barometer: () => request<BarometerItem[]>('GET', '/public/barometer'),

  divisions: () => request<Division[]>('GET', '/public/divisions'),

  rumour: (commodityId: string) => request<RumourAnswer>('GET', `/public/rumour?commodity=${encodeURIComponent(commodityId)}`),

  sendReport: (body: NewReport) => request<ReportResult>('POST', '/public/reports', body),

  // ---- citizen reports for the regulator
  reportSummary: (commodityId: string) =>
    request<ReportSummary>('GET', `/reports/summary?commodity=${encodeURIComponent(commodityId)}`),
};
