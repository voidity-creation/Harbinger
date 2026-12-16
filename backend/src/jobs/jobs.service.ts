import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { ForecastJob } from './forecast.job';
import { AnomalyJob } from './anomaly.job';

type JobName = 'forecast' | 'hoarding';

interface LastRun {
  startedAt: string;
  finishedAt: string | null;
  ok: boolean | null;
  summary: unknown;
}

/**
 * Runs the two AI jobs, makes sure the same job never runs twice at the same time,
 * and remembers the last run of each (shown by GET /api/jobs/status).
 */
@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);
  private readonly running = new Set<JobName>();
  private readonly last: Record<JobName, LastRun | null> = { forecast: null, hoarding: null };

  constructor(
    private readonly forecastJob: ForecastJob,
    private readonly anomalyJob: AnomalyJob,
  ) {}

  runForecast() {
    return this.runLocked('forecast', () => this.forecastJob.run());
  }

  runHoarding() {
    return this.runLocked('hoarding', () => this.anomalyJob.run());
  }

  /** Scheduler use: run both, one after the other, never throwing. */
  async runAll(): Promise<void> {
    for (const run of [() => this.runForecast(), () => this.runHoarding()]) {
      try {
        await run();
      } catch (err: any) {
        if (!(err instanceof ConflictException)) this.logger.error(`AI job failed: ${err?.message ?? err}`);
      }
    }
  }

  lastRuns() {
    return { forecast: this.last.forecast, hoarding: this.last.hoarding, running: [...this.running] };
  }

  private async runLocked<T extends { results: { ok: boolean }[] }>(name: JobName, work: () => Promise<T>): Promise<T> {
    if (this.running.has(name)) throw new ConflictException(`The ${name} job is already running. Try again in a minute.`);
    this.running.add(name);
    const record: LastRun = { startedAt: new Date().toISOString(), finishedAt: null, ok: null, summary: null };
    this.last[name] = record;
    try {
      const result = await work();
      record.ok = result.results.every((r) => r.ok);
      record.summary = result;
      return result;
    } catch (err: any) {
      record.ok = false;
      record.summary = { error: err?.message ?? String(err) };
      throw err;
    } finally {
      record.finishedAt = new Date().toISOString();
      this.running.delete(name);
    }
  }
}
