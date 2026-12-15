/**
 * One function per backend endpoint (see docs/API_CONTRACT.md).
 * Pages call ONLY these functions. With VITE_USE_MOCK=true they use api/mock.ts instead of the network,
 * so switching from mock to the real backend changes nothing in the pages.
 */
import { request, USE_MOCK } from './client';
import { mock } from './mock';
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
};
