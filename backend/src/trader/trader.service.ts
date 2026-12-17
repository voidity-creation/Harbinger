import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { AiDataService } from '../jobs/ai-data.service';
import { AuthUser } from '../auth/auth.types';
import { CreateMovementDto } from './dto/create-movement.dto';

/** The sales estimate looks back this far, and needs at least MIN_DAYS of history. */
const LOOK_BACK_DAYS = 28;
const MIN_DAYS = 14;

function newLotCode(): string {
  const now = new Date();
  const yymm = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}`;
  return `LOT-${yymm}-${Math.floor(1000 + Math.random() * 9000)}`;
}

function toMovement(r: any) {
  return {
    id: Number(r.movement_id),
    lotCode: r.lot_code,
    direction: r.direction as 'in' | 'out',
    commodityId: r.commodity_id,
    qtyT: Number(r.qty_t),
    party: r.party_name,
    createdAt: r.created_at,
  };
}

@Injectable()
export class TraderService {
  constructor(private readonly db: DbService, private readonly data: AiDataService) {}

  private holderOf(user: AuthUser): number {
    if (!user.holderId) throw new ForbiddenException('This account is not linked to a business');
    return user.holderId;
  }

  /** The trader's business: name, licence, type, district, division. */
  async profile(user: AuthUser) {
    const rows = await this.db.query(
      `SELECT h.holder_id, h.name, h.licence_no, h.holder_type, h.is_verified,
              d.name_en AS district, v.name_en AS division_en, v.name_bn AS division_bn
         FROM holders h
         JOIN districts d ON d.district_id = h.district_id
         JOIN divisions v ON v.division_id = d.division_id
        WHERE h.holder_id = $1`,
      [this.holderOf(user)],
    );
    if (!rows[0]) throw new NotFoundException('Business not found');
    const r = rows[0];
    return {
      holderId: Number(r.holder_id),
      name: r.name,
      licenceNo: r.licence_no,
      holderType: r.holder_type,
      isVerified: r.is_verified,
      district: r.district,
      divisionEn: r.division_en,
      divisionBn: r.division_bn,
    };
  }

  /**
   * Current stock of every commodity for this trader's business (0 if never traded), and how much
   * the business will probably sell in the next 14 days: its own average daily sales of the last 4 weeks x 14.
   * No AI on purpose. In a test on the demo ledger this simple rule was typically 11% off, and longer periods
   * were hardly better. null = too little history or no sales, then no number is shown.
   */
  async stock(user: AuthUser) {
    const asOf = await this.data.asOfDate();
    const rows = await this.db.query(
      `SELECT c.commodity_id, COALESCE(s.stock_t, 0) AS stock_t, s.last_movement_at, h.sold_t,
              LEAST($2::date - h.first_day + 1, $3::int) AS days
         FROM commodities c
         LEFT JOIN v_holder_stock s ON s.commodity_id = c.commodity_id AND s.holder_id = $1
         LEFT JOIN (SELECT commodity_id, MIN((created_at AT TIME ZONE 'Asia/Dhaka')::date) AS first_day,
                           SUM(qty_t) FILTER (WHERE direction = 'out'
                                                AND (created_at AT TIME ZONE 'Asia/Dhaka')::date >  $2::date - $3::int
                                                AND (created_at AT TIME ZONE 'Asia/Dhaka')::date <= $2::date) AS sold_t
                      FROM stock_movements WHERE holder_id = $1 GROUP BY commodity_id) h ON h.commodity_id = c.commodity_id
        ORDER BY c.commodity_id`,
      [this.holderOf(user), asOf, LOOK_BACK_DAYS],
    );
    return rows.map((r) => ({
      commodityId: r.commodity_id,
      stockT: Number(r.stock_t),
      lastMovementAt: r.last_movement_at,
      forecastDemandT14d: Number(r.sold_t) > 0 && Number(r.days) >= MIN_DAYS ? Math.round((Number(r.sold_t) / Number(r.days)) * 140) / 10 : null,
    }));
  }

  /** Latest movements of this trader's business, newest first. */
  async movements(user: AuthUser, limit = 50) {
    const rows = await this.db.query(
      `SELECT movement_id, lot_code, direction, commodity_id, qty_t, party_name, created_at
         FROM stock_movements
        WHERE holder_id = $1
        ORDER BY created_at DESC, movement_id DESC
        LIMIT $2`,
      [this.holderOf(user), Math.min(Math.max(limit, 1), 200)],
    );
    return rows.map(toMovement);
  }

  /**
   * Adds one stock movement to the append-only ledger.
   * The database trigger rejects a stock-out bigger than current stock; we turn that into a clear 400 error.
   */
  async createMovement(user: AuthUser, dto: CreateMovementDto) {
    const holderId = this.holderOf(user);
    try {
      const rows = await this.db.query(
        `INSERT INTO stock_movements (lot_code, direction, qty_t, party_name, holder_id, commodity_id, entered_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING movement_id, lot_code, direction, commodity_id, qty_t, party_name, created_at`,
        [dto.lotCode || newLotCode(), dto.direction, dto.qtyT, dto.party || null, holderId, dto.commodityId, user.userId],
      );
      const stockRows = await this.db.query(
        `SELECT COALESCE(stock_t, 0) AS stock_t FROM v_holder_stock WHERE holder_id = $1 AND commodity_id = $2`,
        [holderId, dto.commodityId],
      );
      return { ...toMovement(rows[0]), stockAfterT: Number(stockRows[0]?.stock_t ?? 0) };
    } catch (err: any) {
      if (typeof err?.message === 'string' && err.message.includes('exceeds current stock')) {
        throw new BadRequestException(err.message); // e.g. "Stock-out of 999.00 t exceeds current stock of 260.00 t"
      }
      if (err?.code === '23503') throw new BadRequestException(`Unknown commodity "${dto.commodityId}"`);
      throw err;
    }
  }
}
