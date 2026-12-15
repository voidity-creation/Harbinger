import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { AuthUser } from '../auth/auth.types';
import { AlertAction } from './dto/alert-action.dto';

export interface AlertFilter {
  status?: string;
  type?: string;
  commodity?: string;
  limit?: number;
}

const SELECT_ALERTS = `
  SELECT a.alert_id, a.alert_type, a.level, a.commodity_id, a.holder_id, h.name AS holder_name, h.licence_no,
         a.division_id, dv.name_en AS division_name_en, dv.name_bn AS division_name_bn,
         a.title, a.body, a.confidence, a.status, a.action, a.created_at, a.actioned_at,
         COALESCE(array_agg(r.reason) FILTER (WHERE r.reason IS NOT NULL), '{}') AS reasons
    FROM alerts a
    LEFT JOIN holders       h  ON h.holder_id    = a.holder_id
    LEFT JOIN divisions     dv ON dv.division_id = a.division_id
    LEFT JOIN alert_reasons r  ON r.alert_id     = a.alert_id`;

/** Alerts created by the AI jobs (hoarding now; shortage/import from the shock simulator later). */
@Injectable()
export class AlertsService {
  constructor(private readonly db: DbService) {}

  async list(f: AlertFilter) {
    const rows = await this.db.query(
      `${SELECT_ALERTS}
        WHERE ($1::text IS NULL OR a.status = $1)
          AND ($2::text IS NULL OR a.alert_type = $2)
          AND ($3::text IS NULL OR a.commodity_id = $3)
        GROUP BY a.alert_id, h.name, h.licence_no, dv.name_en, dv.name_bn
        ORDER BY a.created_at DESC, a.alert_id DESC
        LIMIT $4`,
      [f.status ?? null, f.type ?? null, f.commodity ?? null, Math.min(Math.max(f.limit ?? 50, 1), 200)],
    );
    return rows.map(toJson);
  }

  async findOne(id: number) {
    const rows = await this.db.query(
      `${SELECT_ALERTS} WHERE a.alert_id = $1 GROUP BY a.alert_id, h.name, h.licence_no, dv.name_en, dv.name_bn`,
      [id],
    );
    if (!rows.length) throw new NotFoundException(`Alert ${id} not found`);
    return toJson(rows[0]);
  }

  /** The regulator acts on an open alert: it becomes 'actioned' (or 'dismissed'). */
  async act(id: number, action: AlertAction, user: AuthUser) {
    const updated = await this.db.query(
      `UPDATE alerts
          SET status = CASE WHEN $2 = 'dismiss' THEN 'dismissed' ELSE 'actioned' END,
              action = $2, actioned_at = now(), actioned_by = $3
        WHERE alert_id = $1 AND status = 'open'
        RETURNING alert_id`,
      [id, action, user.userId],
    );
    if (!updated.length) {
      const current = await this.findOne(id); // throws 404 if it doesn't exist
      throw new ConflictException(`Alert ${id} is already ${current.status}`);
    }
    return this.findOne(id);
  }
}

function toJson(r: any) {
  return {
    id: Number(r.alert_id),
    type: r.alert_type,
    level: r.level,
    commodityId: r.commodity_id,
    holderId: r.holder_id === null ? null : Number(r.holder_id),
    holderName: r.holder_name ?? null,
    licenceNo: r.licence_no ?? null,
    divisionId: r.division_id === null ? null : Number(r.division_id),
    divisionNameEn: r.division_name_en ?? null,
    divisionNameBn: r.division_name_bn ?? null,
    title: r.title,
    body: r.body,
    confidence: r.confidence === null ? null : Number(r.confidence),
    reasons: r.reasons as string[],
    status: r.status,
    action: r.action,
    createdAt: new Date(r.created_at).toISOString(),
    actionedAt: r.actioned_at ? new Date(r.actioned_at).toISOString() : null,
  };
}
