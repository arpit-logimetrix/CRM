/**
 * Simple in-memory per-user sliding-window rate limiter for AI endpoints.
 */
interface Bucket {
  minuteTimestamps: number[];
  dayTimestamps: number[];
}

const buckets = new Map<string, Bucket>();

const MINUTE_LIMIT = 20;
const DAY_LIMIT = 200;
const ONE_MINUTE_MS = 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export function checkAiRateLimit(userId: string): {
  allowed: boolean;
  retryAfterSec: number;
  remainingMinute: number;
  remainingDay: number;
  reason?: string;
} {
  const now = Date.now();
  let bucket = buckets.get(userId);
  if (!bucket) {
    bucket = { minuteTimestamps: [], dayTimestamps: [] };
    buckets.set(userId, bucket);
  }

  bucket.minuteTimestamps = bucket.minuteTimestamps.filter((t) => now - t < ONE_MINUTE_MS);
  bucket.dayTimestamps = bucket.dayTimestamps.filter((t) => now - t < ONE_DAY_MS);

  if (bucket.minuteTimestamps.length >= MINUTE_LIMIT) {
    const oldest = bucket.minuteTimestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((ONE_MINUTE_MS - (now - oldest)) / 1000));
    return {
      allowed: false,
      retryAfterSec,
      remainingMinute: 0,
      remainingDay: Math.max(0, DAY_LIMIT - bucket.dayTimestamps.length),
      reason: `Rate limit reached (${MINUTE_LIMIT} requests/minute). Please wait ${retryAfterSec}s.`,
    };
  }

  if (bucket.dayTimestamps.length >= DAY_LIMIT) {
    const oldest = bucket.dayTimestamps[0];
    const retryAfterSec = Math.max(60, Math.ceil((ONE_DAY_MS - (now - oldest)) / 1000));
    return {
      allowed: false,
      retryAfterSec,
      remainingMinute: Math.max(0, MINUTE_LIMIT - bucket.minuteTimestamps.length),
      remainingDay: 0,
      reason: `Daily AI quota reached (${DAY_LIMIT} requests/day). Please try again later.`,
    };
  }

  bucket.minuteTimestamps.push(now);
  bucket.dayTimestamps.push(now);

  return {
    allowed: true,
    retryAfterSec: 0,
    remainingMinute: MINUTE_LIMIT - bucket.minuteTimestamps.length,
    remainingDay: DAY_LIMIT - bucket.dayTimestamps.length,
  };
}
