import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';

@Injectable()
export class CommoditiesService {
  constructor(private readonly db: DbService) {}

  /** All commodities, in the JSON shape from docs/API_CONTRACT.md. */
  async findAll() {
    const rows = await this.db.query(
      `SELECT commodity_id, name_en, name_bn, daily_demand_t, fair_price_min, fair_price_max, price_unit
         FROM commodities ORDER BY commodity_id`,
    );
    return rows.map((r) => ({
      id: r.commodity_id,
      nameEn: r.name_en,
      nameBn: r.name_bn,
      dailyDemandT: Number(r.daily_demand_t),
      fairPriceMin: Number(r.fair_price_min),
      fairPriceMax: Number(r.fair_price_max),
      priceUnit: r.price_unit,
    }));
  }
}
