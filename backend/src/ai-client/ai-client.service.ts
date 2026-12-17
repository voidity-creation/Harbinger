import { Injectable, Logger } from '@nestjs/common';
import { AiHealth, AnomalyRequest, AnomalyResult, ForecastRequest, ForecastResponse, RadarRequest, RadarResponse } from './ai.types';

/**
 * The only place that talks to the AI service (ai-service/, Python FastAPI).
 *
 * Rule: this never throws. If the AI service is down, slow or returns an error,
 * the method returns null and logs a warning. The caller then keeps the old
 * forecast / skips this round, so the API never crashes because of the AI.
 *
 * Settings (backend/.env):
 *   AI_SERVICE_URL   e.g. http://localhost:8000 (Render: https://<name>.onrender.com)
 *   AI_SERVICE_KEY   optional, must match the AI service's AI_SERVICE_KEY
 *   AI_TIMEOUT_MS    default 60000 (a sleeping free Render service needs ~30-60 s to wake up)
 */
@Injectable()
export class AiClientService {
  private readonly logger = new Logger(AiClientService.name);
  private lastOkAt: string | null = null;
  private lastError: string | null = null;

  private get baseUrl(): string {
    return (process.env.AI_SERVICE_URL ?? 'http://localhost:8000').replace(/\/+$/, '');
  }

  private get timeoutMs(): number {
    const ms = Number(process.env.AI_TIMEOUT_MS ?? 60000);
    return Number.isFinite(ms) && ms > 0 ? ms : 60000;
  }

  /** GET /health → which models are loaded. null = not reachable. */
  health(): Promise<AiHealth | null> {
    return this.call<AiHealth>('GET', '/health', undefined, Math.min(this.timeoutMs, 10000));
  }

  /** POST /forecast → days of supply for the next N days. null = AI unavailable. */
  forecast(body: ForecastRequest): Promise<ForecastResponse | null> {
    return this.call<ForecastResponse>('POST', '/forecast', body);
  }

  /** POST /anomaly/score → hoarding score + reasons per holder. null = AI unavailable. */
  scoreHoarding(body: AnomalyRequest): Promise<AnomalyResult[] | null> {
    return this.call<AnomalyResult[]>('POST', '/anomaly/score', body);
  }

  /** POST /radar/classify → what a news headline means for supply. null = AI unavailable. */
  classifyHeadline(body: RadarRequest): Promise<RadarResponse | null> {
    return this.call<RadarResponse>('POST', '/radar/classify', body);
  }

  /** For GET /api/jobs/status */
  status() {
    return { url: this.baseUrl, lastOkAt: this.lastOkAt, lastError: this.lastError };
  }

  private async call<T>(method: 'GET' | 'POST', path: string, body?: unknown, timeoutMs = this.timeoutMs): Promise<T | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const key = process.env.AI_SERVICE_KEY?.trim();
    if (key) headers['X-AI-Key'] = key;

    try {
      const res = await fetch(this.baseUrl + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = (await res.text()).slice(0, 300);
        return this.fail(`${method} ${path} → HTTP ${res.status}: ${text}`);
      }
      this.lastOkAt = new Date().toISOString();
      this.lastError = null;
      return (await res.json()) as T;
    } catch (err: any) {
      const why = err?.name === 'AbortError' ? `timed out after ${timeoutMs} ms` : (err?.cause?.code ?? err?.message ?? String(err));
      return this.fail(`${method} ${path} failed (${why}). Is the AI service running at ${this.baseUrl}?`);
    } finally {
      clearTimeout(timer);
    }
  }

  private fail(message: string): null {
    this.lastError = message;
    this.logger.warn(message);
    return null;
  }
}
