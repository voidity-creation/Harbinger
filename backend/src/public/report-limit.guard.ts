import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';

const WINDOW_MS = 10 * 60_000;
const maxPerVisitor = () => Math.max(1, Number(process.env.REPORTS_PER_10_MIN) || 20);
/** All visitors together. Stops a flood that pretends to come from many addresses. */
const maxTotal = () => maxPerVisitor() * 25;

/**
 * Anyone can send a report without logging in, so one visitor must not be able to flood the table.
 * Kept in memory on purpose: no extra package, and IP addresses are never written to the database.
 * (People on the same Wi-Fi share one address, that is why the limit is not very low.)
 */
@Injectable()
export class ReportLimitGuard implements CanActivate {
  private windowStart = 0;
  private total = 0;
  private readonly perVisitor = new Map<string, number>();

  canActivate(context: ExecutionContext): boolean {
    const now = Date.now();
    if (now - this.windowStart >= WINDOW_MS) {
      this.windowStart = now;
      this.total = 0;
      this.perVisitor.clear();
    }
    const req = context.switchToHttp().getRequest();
    const key = visitorAddress(req);
    const used = this.perVisitor.get(key) ?? 0;
    if (used >= maxPerVisitor() || this.total >= maxTotal()) {
      throw new HttpException('Too many reports from this connection. Please try again in a few minutes.', HttpStatus.TOO_MANY_REQUESTS);
    }
    this.perVisitor.set(key, used + 1);
    this.total++;
    return true;
  }
}

/** On Render every request arrives through Render's proxy, and the visitor's address is in X-Forwarded-For. */
function visitorAddress(req: any): string {
  const forwarded = process.env.RENDER === 'true' ? String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() : '';
  return (forwarded || req.socket?.remoteAddress || 'unknown').slice(0, 60);
}
