import { Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';

@Injectable()
export class ReportsService {
  constructor(private readonly db: DbService) {}

  /**
   * Where do people pay more than the fair price? One row per division, worst first, compared with the
   * period before. openHoardingAlerts puts two independent signals side by side: citizens who overpay
   * in a division and the AI that suspects a holder there.
   */
  async summary(commodityId: string, days: number) {
    const known = await this.db.query(`SELECT 1 FROM commodities WHERE commodity_id = $1`, [commodityId]);
    if (!known.length) throw new NotFoundException(`Commodity "${commodityId.slice(0, 40)}" not found`);
    const [divisions, latest] = await Promise.all([
      this.db.query(
        `SELECT d.division_id, d.name_en, d.name_bn,
                COUNT(r.report_id) FILTER (WHERE r.recent)                       AS reports,
                COUNT(r.report_id) FILTER (WHERE r.recent AND r.over_by > 0)     AS overcharged,
                COUNT(r.report_id) FILTER (WHERE NOT r.recent AND r.over_by > 0) AS overcharged_before,
                ROUND(AVG(r.over_by) FILTER (WHERE r.recent AND r.over_by > 0), 1) AS avg_over,
                (SELECT COUNT(*) FROM alerts a
                  WHERE a.alert_type = 'hoarding' AND a.status = 'open'
                    AND a.commodity_id = $1 AND a.division_id = d.division_id)   AS hoarding
           FROM divisions d
           LEFT JOIN (SELECT *, reported_at > now() - $2::int * interval '1 day' AS recent
                        FROM v_citizen_reports
                       WHERE commodity_id = $1 AND reported_at > now() - 2 * $2::int * interval '1 day') r
                  ON r.division_id = d.division_id
          GROUP BY d.division_id
          ORDER BY overcharged DESC, avg_over DESC NULLS LAST, d.division_id`,
        [commodityId, days],
      ),
      this.db.query(
        `SELECT report_id, price_paid, over_by, division_id, reported_at FROM v_citizen_reports
          WHERE commodity_id = $1 ORDER BY reported_at DESC, report_id DESC LIMIT 5`,
        [commodityId],
      ),
    ]);
    return {
      commodityId,
      days,
      divisions: divisions.map((r) => ({
        divisionId: Number(r.division_id),
        nameEn: r.name_en as string,
        nameBn: r.name_bn as string,
        reports: Number(r.reports),
        overcharged: Number(r.overcharged),
        overchargedBefore: Number(r.overcharged_before),
        avgOver: r.avg_over === null ? null : Number(r.avg_over),
        openHoardingAlerts: Number(r.hoarding),
      })),
      latest: latest.map((r) => ({
        id: Number(r.report_id),
        divisionId: Number(r.division_id),
        pricePaid: Number(r.price_paid),
        overBy: Number(r.over_by),
        reportedAt: new Date(r.reported_at).toISOString(),
      })),
    };
  }
}
