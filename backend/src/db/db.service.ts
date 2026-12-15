import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Pool, PoolClient, QueryResultRow } from 'pg';

/**
 * The only place that talks to PostgreSQL.
 * Uses a connection pool from the `pg` (node-postgres) library and plain SQL.
 * Always pass user input as parameters ($1, $2 …), never by joining strings, to prevent SQL injection.
 */
@Injectable()
export class DbService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DbService.name);
  private pool!: Pool;

  async onModuleInit() {
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL is missing. Copy backend/.env.example to backend/.env and fill it in.');
    }
    this.pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
      max: 10,
    });
    await this.pool.query('SELECT 1'); // fail fast if the database is unreachable
    this.logger.log('Connected to PostgreSQL');
  }

  async onModuleDestroy() {
    await this.pool?.end();
  }

  /** Run one SQL statement and return the rows. */
  async query<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
    const result = await this.pool.query<T>(sql, params as any[]);
    return result.rows;
  }

  /** Run several statements in one transaction (all succeed or none do). */
  async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}
