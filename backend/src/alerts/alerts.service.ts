import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { AuthUser } from '../auth/auth.types';
import { ACTIONS_BY_TYPE, AlertAction } from './dto/alert-action.dto';

export interface AlertFilter {
  status?: string;
  type?: string;
  commodity?: string;
  limit?: number;
}

/** Alerts from the "Simulate" button start with this, so nobody can mistake a drill for a real event. */
export const SIMULATION_PREFIX = 'Simulation · ';

export interface NewAlert {
  type: 'release' | 'import' | 'shortage';
  level: 'red' | 'amber';
  title: string; // without the simulation prefix
  body: string;
  reasons?: string[];
  confidence?: number | null;
  commodityId: string;
  divisionId?: number | null;
  newsEventId?: number | null;
  simulated?: boolean;
}

const SELECT_ALERTS = `
  SELECT a.alert_id, a.alert_type, a.level, a.commodity_id, a.holder_id, h.name AS holder_name, h.licence_no,
         a.division_id, dv.name_en AS division_name_en, dv.name_bn AS division_name_bn,
         a.title, a.body, a.confidence, a.status, a.action, a.created_at, a.actioned_at,
         a.news_event_id, n.headline AS news_headline, u.full_name AS actioned_by_name,
         COALESCE(array_agg(r.reason) FILTER (WHERE r.reason IS NOT NULL), '{}') AS reasons
    FROM alerts a
    LEFT JOIN holders       h  ON h.holder_id    = a.holder_id
    LEFT JOIN divisions     dv ON dv.division_id = a.division_id
    LEFT JOIN news_events   n  ON n.event_id     = a.news_event_id
    LEFT JOIN users         u  ON u.user_id      = a.actioned_by
    LEFT JOIN alert_reasons r  ON r.alert_id     = a.alert_id`;

const GROUP_BY = 'GROUP BY a.alert_id, h.name, h.licence_no, dv.name_en, dv.name_bn, n.headline, u.full_name';

/** Alerts created by the hoarding job, the shock radar and the shock simulator. */
@Injectable()
export class AlertsService {
  constructor(private readonly db: DbService) {}

  async list(f: AlertFilter) {
    const rows = await this.db.query(
      `${SELECT_ALERTS}
        WHERE ($1::text IS NULL OR a.status = $1)
          AND ($2::text IS NULL OR a.alert_type = $2)
          AND ($3::text IS NULL OR a.commodity_id = $3)
        ${GROUP_BY}
        ORDER BY a.created_at DESC, a.alert_id DESC
        LIMIT $4`,
      [f.status ?? null, f.type ?? null, f.commodity ?? null, Math.min(Math.max(f.limit ?? 50, 1), 200)],
    );
    return rows.map(toJson);
  }

  async findOne(id: number) {
    const rows = await this.db.query(
      `${SELECT_ALERTS} WHERE a.alert_id = $1 ${GROUP_BY}`,
      [id],
    );
    if (!rows.length) throw new NotFoundException(`Alert ${id} not found`);
    return toJson(rows[0]);
  }

  /**
   * The regulator acts on an open alert: it becomes 'actioned' (or 'dismissed').
   * An import alert that was already actioned can still be dismissed later: that is how a shock is
   * closed when it is over. The first action, its time and the person are kept for the record.
   */
  async act(id: number, action: AlertAction, user: AuthUser) {
    const alert = await this.findOne(id); // 404 if it doesn't exist
    if (!alert.allowedActions.length) throw new ConflictException(`Alert ${id} is already ${alert.status}`);
    if (!alert.allowedActions.includes(action)) {
      if (alert.status === 'actioned') throw new ConflictException(`Alert ${id} is already actioned. It can only be closed (dismiss).`);
      throw new BadRequestException(`"${action}" does not fit a ${alert.type} alert. Use one of: ${alert.allowedActions.join(', ')}`);
    }
    const updated = await this.db.query(
      alert.status === 'actioned'
        ? `UPDATE alerts SET status = 'dismissed' WHERE alert_id = $1 AND status = 'actioned' AND $2::text = 'dismiss' AND $3::bigint IS NOT NULL
           RETURNING alert_id`
        : `UPDATE alerts
              SET status = CASE WHEN $2 = 'dismiss' THEN 'dismissed' ELSE 'actioned' END,
                  action = $2, actioned_at = now(), actioned_by = $3
            WHERE alert_id = $1 AND status = 'open'
           RETURNING alert_id`,
      [id, action, user.userId],
    );
    if (!updated.length) {
      const current = await this.findOne(id); // someone else was faster
      throw new ConflictException(`Alert ${id} is already ${current.status}`);
    }
    return this.findOne(id);
  }

  /**
   * Store an alert. If the same alert (type + commodity + title) is still open, it is updated with the
   * newest numbers instead of creating a duplicate.
   */
  async raise(a: NewAlert): Promise<{ id: number; created: boolean }> {
    const title = ((a.simulated ? SIMULATION_PREFIX : '') + a.title).slice(0, 160);
    const reasons = [...new Set((a.reasons ?? []).map((r) => r.trim().slice(0, 200)).filter(Boolean))];
    const confidence = a.confidence == null ? null : Math.min(Math.max(a.confidence, 0), 1);
    return this.db.transaction(async (client) => {
      // two requests at the same moment wait for each other here, so neither creates a duplicate
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`alert:${a.type}:${a.commodityId}:${title}`]);
      const open = await client.query(
        `SELECT alert_id FROM alerts
          WHERE status = 'open' AND alert_type = $1 AND commodity_id = $2 AND title = $3 LIMIT 1`,
        [a.type, a.commodityId, title],
      );
      let id: number;
      if (open.rowCount) {
        id = Number(open.rows[0].alert_id);
        await client.query(
          `UPDATE alerts SET level = $2, body = $3, confidence = $4, division_id = $5,
                             news_event_id = COALESCE($6, news_event_id)
            WHERE alert_id = $1`,
          [id, a.level, a.body, confidence, a.divisionId ?? null, a.newsEventId ?? null],
        );
        await client.query(`DELETE FROM alert_reasons WHERE alert_id = $1`, [id]);
      } else {
        const row = await client.query(
          `INSERT INTO alerts (alert_type, level, title, body, confidence, commodity_id, division_id, news_event_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING alert_id`,
          [a.type, a.level, title, a.body, confidence, a.commodityId, a.divisionId ?? null, a.newsEventId ?? null],
        );
        id = Number(row.rows[0].alert_id);
      }
      if (reasons.length) {
        await client.query(`INSERT INTO alert_reasons (alert_id, reason) SELECT $1, unnest($2::text[])`, [id, reasons]);
      }
      return { id, created: !open.rowCount };
    });
  }

  /** Remove all alerts made by the "Simulate" button (real alerts are never touched). */
  async clearSimulated(): Promise<number> {
    const rows = await this.db.query(`DELETE FROM alerts WHERE starts_with(title, $1) RETURNING alert_id`, [SIMULATION_PREFIX]);
    return rows.length;
  }
}

function allowedActions(type: string, status: string): AlertAction[] {
  if (status === 'open') return ACTIONS_BY_TYPE[type] ?? ['notify_ministry', 'dismiss'];
  return status === 'actioned' && type === 'import' ? ['dismiss'] : []; // close a shock that is over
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
    allowedActions: allowedActions(r.alert_type, r.status),
    actionedByName: r.actioned_by_name ?? null,
    simulated: String(r.title).startsWith(SIMULATION_PREFIX),
    newsEventId: r.news_event_id === null ? null : Number(r.news_event_id),
    newsHeadline: r.news_headline ?? null,
    createdAt: new Date(r.created_at).toISOString(),
    actionedAt: r.actioned_at ? new Date(r.actioned_at).toISOString() : null,
  };
}
