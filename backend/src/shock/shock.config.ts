/** Numbers the shock simulator and radar use. All in one place so they are easy to explain and change. */

function percent(name: string, fallback: number, max: number): number {
  const raw = process.env[name]?.trim();
  const n = raw ? Number(raw) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= max ? n : fallback;
}

/** Below this AI confidence the radar raises no alert by itself: a regulator must confirm the headline first. */
export const radarMinConfidence = () => percent('RADAR_MIN_CONFIDENCE', 0.5, 1);

/** An export BAN stops all contracted shipments from that country. A quota/licence/minimum price stops only part
 *  of them. How much is an assumption (nobody knows on day one), so it is shown as one in the alert. */
export const restrictionLossPct = () => percent('RADAR_RESTRICTION_LOSS_PCT', 50, 100);

/** A loss smaller than this is not called a "shock". */
export const SHOCK_MIN_DROP_DAYS = 3;
/** Same line as the AI forecaster's gap: fewer days of supply than this is a shortage. */
export const GAP_DAYS = 30;
/** A suggested stock transfer smaller than this is not worth a truck convoy. */
export const MIN_TRANSFER_T = 100;

/**
 * Share of national demand per division = share of population (2022 census, rounded).
 * Assumption: people eat about the same everywhere. A division missing here gets an equal share.
 */
export const DIVISION_DEMAND_SHARE: Record<number, number> = {
  1: 0.268, // Dhaka
  2: 0.201, // Chattogram
  3: 0.123, // Rajshahi
  4: 0.105, // Khulna
  5: 0.055, // Barishal
  6: 0.067, // Sylhet
  7: 0.107, // Rangpur
  8: 0.074, // Mymensingh
};
