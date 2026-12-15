import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';

@Injectable()
export class PricesService {
  constructor(private readonly db: DbService) {}

  /** Weekly national average prices: the last `weeks` calendar weeks (Mon-Sun) that have data, oldest first. */
  async weekly(commodityId: string, weeks: number) {
    const rows = await this.db.query(
      `WITH latest AS (SELECT MAX(observed_on) AS d FROM price_observations WHERE commodity_id = $1)
       SELECT date_trunc('week', p.observed_on)::date::text AS week_start,
              ROUND(AVG(p.wholesale_price), 2) AS wholesale,
              ROUND(AVG(p.retail_price), 2)    AS retail
         FROM price_observations p, latest
        WHERE p.commodity_id = $1
          AND p.observed_on >= date_trunc('week', latest.d)::date - (($2::int - 1) * 7)
        GROUP BY 1
        ORDER BY 1`,
      [commodityId, weeks],
    );
    return rows.map((r) => ({
      weekStart: r.week_start,
      wholesale: r.wholesale === null ? null : Number(r.wholesale),
      retail: r.retail === null ? null : Number(r.retail),
    }));
  }
}
