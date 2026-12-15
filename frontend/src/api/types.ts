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
}
