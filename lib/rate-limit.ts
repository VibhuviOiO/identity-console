import "server-only";
import Redis from "ioredis";

type Bucket = { count: number; resetAt: number };
export type RateResult = { ok: true } | { ok: false; retryAfter: number };

const buckets = new Map<string, Bucket>();
let lastSweep = 0;

function memoryLimit(key: string, limit: number, windowMs: number): RateResult {
  const now = Date.now();
  if (now - lastSweep > 60_000) {
    lastSweep = now;
    sweepRateLimits();
  }
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true };
  }
  if (current.count >= limit) {
    return { ok: false, retryAfter: Math.max(1, Math.ceil((current.resetAt - now) / 1000)) };
  }
  current.count += 1;
  return { ok: true };
}

const globalRedis = globalThis as typeof globalThis & { __kcaccountRedis?: Redis; __kcaccountRedisTried?: boolean };

function redisClient(): Redis | null {
  const url = process.env.VALKEY_URL || process.env.REDIS_URL;
  if (!url) return null;
  if (!globalRedis.__kcaccountRedis && !globalRedis.__kcaccountRedisTried) {
    globalRedis.__kcaccountRedisTried = true;
    globalRedis.__kcaccountRedis = new Redis(url, {
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 500,
    });
    globalRedis.__kcaccountRedis.on("error", () => {});
  }
  return globalRedis.__kcaccountRedis || null;
}

const TOKEN_BUCKET = `
local key = KEYS[1]
local capacity = tonumber(ARGV[1])
local refill = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local ttl = tonumber(ARGV[4])
local data = redis.call('HMGET', key, 'tokens', 'ts')
local tokens = tonumber(data[1])
local ts = tonumber(data[2])
if not tokens then tokens = capacity end
if not ts then ts = now end
tokens = math.min(capacity, tokens + math.max(0, now - ts) * refill)
if tokens < 1 then
  return {0, math.ceil((1 - tokens) / refill)}
end
tokens = tokens - 1
redis.call('HMSET', key, 'tokens', tokens, 'ts', now)
redis.call('PEXPIRE', key, ttl)
return {1, 0}
`;

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<RateResult> {
  const redis = redisClient();
  if (!redis) return memoryLimit(key, limit, windowMs);
  try {
    if (redis.status === "wait" || redis.status === "end") await redis.connect();
    const refill = limit / windowMs;
    const result = (await redis.eval(
      TOKEN_BUCKET,
      1,
      `kcaccount:rl:${key}`,
      String(limit),
      String(refill),
      String(Date.now()),
      String(Math.max(windowMs * 2, 60_000)),
    )) as [number, number];
    if (Number(result[0]) === 1) return { ok: true };
    return { ok: false, retryAfter: Math.max(1, Number(result[1]) || 1) };
  } catch {
    return memoryLimit(key, limit, windowMs);
  }
}

export function sweepRateLimits(): void {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}
