/**
 * MOCK BACKEND (used when VITE_USE_MOCK=true).
 * Returns data in exactly the same shapes as the real API, kept in memory,
 * so the frontend can be built and tested before the backend exists.
 * Demo logins (same as the real seed script):  trader1@bazaarpulse.demo / demo1234,  regulator@bazaarpulse.demo / demo1234
 */
import type { Commodity, CreatedMovement, LoginResponse, Movement, NewMovement, OverviewItem, StockItem, TraderProfile, User } from './types';
import { ApiError, getToken } from './client';

const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));

const COMMODITIES: Commodity[] = [
  { id: 'oil', nameEn: 'Edible oil', nameBn: 'ভোজ্যতেল', dailyDemandT: 6300, fairPriceMin: 185, fairPriceMax: 195, priceUnit: 'litre' },
  { id: 'onion', nameEn: 'Onion', nameBn: 'পেঁয়াজ', dailyDemandT: 9860, fairPriceMin: 60, fairPriceMax: 75, priceUnit: 'kg' },
  { id: 'sugar', nameEn: 'Sugar', nameBn: 'চিনি', dailyDemandT: 5480, fairPriceMin: 120, fairPriceMax: 130, priceUnit: 'kg' },
];

const USERS: Record<string, User> = {
  'trader1@bazaarpulse.demo': { id: 2, name: 'Demo Trader One', role: 'trader', holderId: 1 },
  'regulator@bazaarpulse.demo': { id: 1, name: 'Demo Regulator', role: 'regulator', holderId: null },
};

const PROFILE: TraderProfile = {
  holderId: 1,
  name: 'Shapla Cold Storage (sample)',
  licenceNo: 'DEMO-CS-0457',
  holderType: 'cold_storage',
  isVerified: true,
  district: 'Munshiganj',
  divisionEn: 'Dhaka',
  divisionBn: 'ঢাকা',
};

let nextId = 7;
const ledger: Movement[] = [
  { id: 6, lotCode: 'LOT-2612-0140', direction: 'out', commodityId: 'sugar', qtyT: 70, party: 'Moulvibazar wholesale', createdAt: '2026-12-02T04:00:00Z' },
  { id: 5, lotCode: 'LOT-2612-0113', direction: 'in', commodityId: 'sugar', qtyT: 200, party: 'Chattogram port release', createdAt: '2026-12-01T04:00:00Z' },
  { id: 4, lotCode: 'LOT-2611-4790', direction: 'out', commodityId: 'onion', qtyT: 160, party: 'Shyambazar wholesale', createdAt: '2026-11-30T04:00:00Z' },
  { id: 3, lotCode: 'LOT-2611-4821', direction: 'in', commodityId: 'onion', qtyT: 420, party: 'Pabna farmer cluster #12', createdAt: '2026-11-28T04:00:00Z' },
  { id: 2, lotCode: 'LOT-2611-0090', direction: 'in', commodityId: 'sugar', qtyT: 250, party: 'Opening balance', createdAt: '2026-11-20T04:00:00Z' },
  { id: 1, lotCode: 'LOT-2611-4700', direction: 'in', commodityId: 'onion', qtyT: 980, party: 'Opening balance', createdAt: '2026-11-20T04:00:00Z' },
];

function stockOf(commodityId: string) {
  return ledger
    .filter((m) => m.commodityId === commodityId)
    .reduce((sum, m) => sum + (m.direction === 'in' ? m.qtyT : -m.qtyT), 0);
}

function lotCode() {
  return `LOT-2612-${Math.floor(1000 + Math.random() * 9000)}`;
}

export const mock = {
  async login(email: string, password: string): Promise<LoginResponse> {
    await wait();
    const user = USERS[email.toLowerCase()];
    if (!user || password !== 'demo1234') throw new ApiError('Wrong email or password', 401);
    return { token: `mock-token-${user.role}`, user };
  },
  async me(): Promise<User> {
    await wait(100);
    const token = getToken();
    if (token === 'mock-token-trader') return USERS['trader1@bazaarpulse.demo'];
    if (token === 'mock-token-regulator') return USERS['regulator@bazaarpulse.demo'];
    throw new ApiError('Please log in first', 401);
  },
  async commodities(): Promise<Commodity[]> {
    await wait();
    return COMMODITIES;
  },
  async traderProfile(): Promise<TraderProfile> {
    await wait();
    return PROFILE;
  },
  async traderStock(): Promise<StockItem[]> {
    await wait();
    return COMMODITIES.map((c) => ({
      commodityId: c.id,
      stockT: stockOf(c.id),
      lastMovementAt: ledger.find((m) => m.commodityId === c.id)?.createdAt ?? null,
      forecastDemandT14d: null,
    }));
  },
  async traderMovements(): Promise<Movement[]> {
    await wait();
    return [...ledger];
  },
  async createMovement(body: NewMovement): Promise<CreatedMovement> {
    await wait(350);
    const current = stockOf(body.commodityId);
    if (body.direction === 'out' && body.qtyT > current) {
      throw new ApiError(`Stock-out of ${body.qtyT.toFixed(2)} t exceeds current stock of ${current.toFixed(2)} t`, 400);
    }
    const m: Movement = {
      id: nextId++,
      lotCode: body.lotCode || lotCode(),
      direction: body.direction,
      commodityId: body.commodityId,
      qtyT: body.qtyT,
      party: body.party || null,
      createdAt: new Date().toISOString(),
    };
    ledger.unshift(m);
    return { ...m, stockAfterT: stockOf(body.commodityId) };
  },
  async overview(): Promise<OverviewItem[]> {
    await wait();
    return [
      { commodityId: 'oil', stockT: 180000, pipelineT: 59400, dailyDemandT: 6300, daysOfSupply: 38, status: 'watch' },
      { commodityId: 'onion', stockT: 729640, pipelineT: 0, dailyDemandT: 9860, daysOfSupply: 74, status: 'stable' },
      { commodityId: 'sugar', stockT: 224700, pipelineT: 93100, dailyDemandT: 5480, daysOfSupply: 58, status: 'stable' },
    ];
  },
};
