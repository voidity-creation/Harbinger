/**
 * Creates DEMO data so you can log in and use the stock ledger right away:
 *   - 3 sample businesses (holders)
 *   - 1 regulator + 3 trader logins (password for all: demo1234)
 *   - opening stock and a few movements for each business, 1 import shipment
 *
 * Safe to run more than once: existing demo rows are skipped.
 * Run from the backend folder:   npm run seed:demo
 * (Needs the database tables first: run the files in database/schema and database/seed.)
 */
import 'dotenv/config';
import { Client } from 'pg';
import * as bcrypt from 'bcryptjs';

const PASSWORD = 'demo1234';

const HOLDERS = [
  { key: 'h1', name: 'Shapla Cold Storage (sample)', licence: 'DEMO-CS-0457', type: 'cold_storage', district: 6 /* Munshiganj */, extra: { capacity_t: 5000 } },
  { key: 'h2', name: 'Sample Import House (sample)', licence: 'DEMO-IM-0101', type: 'importer', district: 14 /* Chattogram */, extra: { bin_no: 'DEMO-BIN-0101' } },
  { key: 'h3', name: 'Karwan Bazar Wholesale Arat (sample)', licence: 'DEMO-WS-0233', type: 'wholesaler', district: 1 /* Dhaka */, extra: { market_name: 'Karwan Bazar' } },
];

const USERS = [
  { name: 'Demo Regulator', email: 'regulator@bazaarpulse.demo', type: 'regulator', agency: 'Ministry of Commerce', designation: 'Market Monitoring Officer', holder: null },
  { name: 'Demo Trader One', email: 'trader1@bazaarpulse.demo', type: 'trader', holder: 'h1' },
  { name: 'Demo Trader Two', email: 'trader2@bazaarpulse.demo', type: 'trader', holder: 'h2' },
  { name: 'Demo Trader Three', email: 'trader3@bazaarpulse.demo', type: 'trader', holder: 'h3' },
];

// [holder, lot, direction, commodity, tonnes, party, date]
const MOVEMENTS: [string, string, 'in' | 'out', string, number, string, string][] = [
  ['h1', 'LOT-2611-4700', 'in', 'onion', 980, 'Opening balance', '2026-11-20'],
  ['h1', 'LOT-2611-4821', 'in', 'onion', 420, 'Pabna farmer cluster #12', '2026-11-28'],
  ['h1', 'LOT-2611-4790', 'out', 'onion', 160, 'Shyambazar wholesale', '2026-11-30'],
  ['h1', 'LOT-2611-0090', 'in', 'sugar', 250, 'Opening balance', '2026-11-20'],
  ['h1', 'LOT-2612-0113', 'in', 'sugar', 200, 'Chattogram port release', '2026-12-01'],
  ['h1', 'LOT-2612-0140', 'out', 'sugar', 70, 'Moulvibazar wholesale', '2026-12-02'],
  ['h2', 'LOT-2611-7001', 'in', 'oil', 2400, 'Opening balance', '2026-11-20'],
  ['h2', 'LOT-2611-7002', 'in', 'sugar', 1800, 'Opening balance', '2026-11-20'],
  ['h2', 'LOT-2612-7010', 'out', 'sugar', 300, 'Moulvibazar wholesale', '2026-12-05'],
  ['h3', 'LOT-2611-3001', 'in', 'onion', 300, 'Opening balance', '2026-11-20'],
  ['h3', 'LOT-2611-3002', 'in', 'oil', 120, 'Opening balance', '2026-11-20'],
];

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL missing in backend/.env');
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();
  try {
    await client.query('BEGIN');

    // 1) Businesses
    const holderId: Record<string, number> = {};
    for (const h of HOLDERS) {
      await client.query(
        `INSERT INTO holders (name, licence_no, holder_type, district_id, is_verified, capacity_t, bin_no, market_name)
         VALUES ($1, $2, $3, $4, TRUE, $5, $6, $7)
         ON CONFLICT (licence_no) DO NOTHING`,
        [h.name, h.licence, h.type, h.district, (h.extra as any).capacity_t ?? null, (h.extra as any).bin_no ?? null, (h.extra as any).market_name ?? null],
      );
      const r = await client.query('SELECT holder_id FROM holders WHERE licence_no = $1', [h.licence]);
      holderId[h.key] = Number(r.rows[0].holder_id);
    }

    // 2) Logins (passwords are stored only as bcrypt hashes)
    const hash = await bcrypt.hash(PASSWORD, 10);
    const userId: Record<string, number> = {};
    for (const u of USERS) {
      await client.query(
        `INSERT INTO users (full_name, email, password_hash, user_type, agency, designation, holder_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (email) DO NOTHING`,
        [u.name, u.email, hash, u.type, (u as any).agency ?? null, (u as any).designation ?? null, u.holder ? holderId[u.holder] : null],
      );
      const r = await client.query('SELECT user_id FROM users WHERE email = $1', [u.email]);
      userId[u.holder ?? 'reg'] = Number(r.rows[0].user_id);
    }

    // 3) Ledger history (only for demo businesses that have no movements yet)
    for (const key of Object.keys(holderId)) {
      const existing = await client.query('SELECT 1 FROM stock_movements WHERE holder_id = $1 LIMIT 1', [holderId[key]]);
      if (existing.rowCount) continue;
      for (const [h, lot, dir, commodity, qty, party, date] of MOVEMENTS.filter((m) => m[0] === key)) {
        await client.query(
          `INSERT INTO stock_movements (lot_code, direction, qty_t, party_name, created_at, holder_id, commodity_id, entered_by)
           VALUES ($1, $2, $3, $4, $5::date + time '10:00', $6, $7, $8)`,
          [lot, dir, qty, party, date, holderId[h], commodity, userId[h]],
        );
      }
    }

    // 4) One import on the way (counts as "pipeline" in days of supply)
    await client.query(
      `INSERT INTO import_shipments (lc_no, qty_t, origin_country, lc_opened_on, expected_arrival, status, importer_id, commodity_id)
       VALUES ('DEMO-LC-0001', 1200, 'Brazil', '2026-12-01', '2026-12-28', 'in_transit', $1, 'sugar')
       ON CONFLICT (lc_no) DO NOTHING`,
      [holderId.h2],
    );

    await client.query('COMMIT');
    console.log('Demo data ready. Log in with any of these (password: demo1234):');
    USERS.forEach((u) => console.log(`  ${u.type.padEnd(9)} ${u.email}`));
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Seeding failed:', err.message);
  process.exit(1);
});
