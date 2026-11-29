import { InterpretError } from './interpret.ts';

export type RateLimitConfig = {
  minIntervalMs: number;
  dailyPerIp: number;
  dailyGlobal: number;
  maxConcurrentPerIp: number;
  maxConcurrentGlobal: number;
  activeTtlMs: number;
};

export const DEFAULT_RATE_LIMIT: RateLimitConfig = {
  minIntervalMs: 10_000,
  dailyPerIp: 20,
  dailyGlobal: 200,
  maxConcurrentPerIp: 2,
  maxConcurrentGlobal: 10,
  activeTtlMs: 900_000,
};

export type QuotaCounters = { ipCount: number; globalCount: number };
export type ActiveCounters = { ipActive: number; globalActive: number };

export interface QuotaStore {
  lastRequestAt(ipHash: string): Promise<number | null>;
  counters(day: string, ipHash: string): Promise<QuotaCounters>;
  /** Atomically checks the limits and, when allowed, records one request. */
  consume(day: string, ipHash: string, at: number, limits: Pick<RateLimitConfig, 'dailyPerIp' | 'dailyGlobal'>): Promise<{ allowed: boolean } & QuotaCounters>;
  /** Active (in-flight) job counts; entries older than ttlMs are ignored. */
  activeCount(day: string, ipHash: string, at: number, ttlMs: number): Promise<ActiveCounters>;
  /** Registers one in-flight job. */
  acquireActive(day: string, jobId: string, ipHash: string, at: number): Promise<void>;
  /** Marks a job finished or expired. */
  releaseJob(jobId: string): Promise<void>;
}

/**
 * Per-isolate memory store: best-effort fallback only. It protects a
 * single server instance and is lost on restart, so the daily quota is
 * not trustworthy across instances. The persistent store below (or a
 * database-backed one once provisioned) is required before the daily
 * quota can be enforced account-wide.
 */
export class MemoryQuotaStore implements QuotaStore {
  private days = new Map<string, { global: number; perIp: Map<string, number> }>();
  private lastAt = new Map<string, number>();
  private active = new Map<string, { ipHash: string; startedAt: number }>();

  async lastRequestAt(ipHash: string): Promise<number | null> {
    return this.lastAt.get(ipHash) ?? null;
  }

  async counters(day: string, ipHash: string): Promise<QuotaCounters> {
    const bucket = this.days.get(day);
    return { ipCount: bucket?.perIp.get(ipHash) ?? 0, globalCount: bucket?.global ?? 0 };
  }

  async consume(day: string, ipHash: string, at: number, limits: Pick<RateLimitConfig, 'dailyPerIp' | 'dailyGlobal'>) {
    let bucket = this.days.get(day);
    if (!bucket) {
      bucket = { global: 0, perIp: new Map() };
      this.days.set(day, bucket);
    }
    const ipCount = bucket.perIp.get(ipHash) ?? 0;
    if (ipCount + 1 > limits.dailyPerIp || bucket.global + 1 > limits.dailyGlobal) {
      return { allowed: false, ipCount, globalCount: bucket.global };
    }
    bucket.perIp.set(ipHash, ipCount + 1);
    bucket.global += 1;
    this.lastAt.set(ipHash, at);
    return { allowed: true, ipCount: ipCount + 1, globalCount: bucket.global };
  }

  async activeCount(_day: string, ipHash: string, at: number, ttlMs: number): Promise<ActiveCounters> {
    let ipActive = 0;
    let globalActive = 0;
    for (const [jobId, entry] of this.active) {
      if (at - entry.startedAt >= ttlMs) this.active.delete(jobId);
      else {
        globalActive += 1;
        if (entry.ipHash === ipHash) ipActive += 1;
      }
    }
    return { ipActive, globalActive };
  }

  async acquireActive(_day: string, jobId: string, ipHash: string, at: number): Promise<void> {
    this.active.set(jobId, { ipHash, startedAt: at });
  }

  async releaseJob(jobId: string): Promise<void> {
    this.active.delete(jobId);
  }
}

export async function clientIpHash(request: Request): Promise<string> {
  const forwarded = request.headers.get('x-forwarded-for') ?? '';
  const ip = forwarded.split(',')[0].trim() || request.headers.get('x-real-ip')?.trim() || 'unknown';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip));
  return Array.from(new Uint8Array(digest).slice(0, 8), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

type StorageAdapter = { get(path: string): Promise<any | null>; put(path: string, bytes: Uint8Array): Promise<unknown> };

type QuotaFile = { global: number; ips: Record<string, { count: number; lastAt: number }> };
type ActiveFile = Record<string, { ipHash: string; startedAt: number }>;
/** edit 结果中 file 为 null 表示只读、不回写。 */
type QuotaEdit<T> = { file: QuotaFile | null; result: T };
type ActiveEdit<T> = { file: ActiveFile | null; result: T };

const quotaPath = (day: string) => `quota/${day}.json`;
const ACTIVE_PATH = 'quota/active.json';
const encoder = new TextEncoder();

/**
 * Persistent quota store on top of the site Storage SDK (platform-injected
 * `./_qoder/storage.mjs` via storage-adapter). Survives restarts and is
 * shared across instances. Caveat: read-modify-write is not transactional,
 * so simultaneous accepts may lose a count — best-effort at this traffic
 * level; a transactional database-backed store remains the follow-up once
 * database capability is provisioned.
 *
 * Any storage failure falls back to the in-memory store, so quota keeps
 * working per-instance instead of blocking the read endpoint.
 */
export class StorageQuotaStore implements QuotaStore {
  private mem = new MemoryQuotaStore();
  private adapter: StorageAdapter | null | undefined;
  private clock: () => number;
  private adapterLoader: () => Promise<StorageAdapter | null>;

  constructor(
    adapter?: StorageAdapter,
    clock: () => number = () => Date.now(),
    adapterLoader: () => Promise<StorageAdapter | null> = async () => (await import('./storage-adapter.ts')) as StorageAdapter,
  ) {
    this.adapter = adapter;
    this.clock = clock;
    this.adapterLoader = adapterLoader;
  }

  private async adapterOrNull(): Promise<StorageAdapter | null> {
    if (this.adapter !== undefined) return this.adapter;
    try {
      this.adapter = await this.adapterLoader();
    } catch {
      this.adapter = null;
    }
    return this.adapter;
  }

  private async withQuotaFile<T>(day: string, edit: (file: QuotaFile) => QuotaEdit<T>, fallback: (mem: MemoryQuotaStore) => Promise<T> | T): Promise<T> {
    const adapter = await this.adapterOrNull();
    if (!adapter) return fallback(this.mem);
    try {
      const raw = await adapter.get(quotaPath(day));
      const file: QuotaFile = raw && typeof raw === 'object' && typeof (raw as QuotaFile).global === 'number'
        ? { global: (raw as QuotaFile).global, ips: (raw as QuotaFile).ips ?? {} }
        : { global: 0, ips: {} };
      const editOut = edit(file);
      if (editOut.file !== null) {
        await adapter.put(quotaPath(day), encoder.encode(JSON.stringify(editOut.file)));
      }
      return editOut.result;
    } catch {
      return fallback(this.mem);
    }
  }

  async lastRequestAt(ipHash: string): Promise<number | null> {
    const at = this.clock();
    const day = new Date(at).toISOString().slice(0, 10);
    return this.withQuotaFile<number | null>(
      day,
      (file) => ({ file: null, result: file.ips[ipHash]?.lastAt ?? null }),
      (mem) => mem.lastRequestAt(ipHash),
    );
  }

  async counters(day: string, ipHash: string): Promise<QuotaCounters> {
    const at = this.clock();
    const today = new Date(at).toISOString().slice(0, 10);
    const dayToRead = day || today;
    return this.withQuotaFile<QuotaCounters>(
      dayToRead,
      (file) => ({ file: null, result: { ipCount: file.ips[ipHash]?.count ?? 0, globalCount: file.global } }),
      (mem) => mem.counters(dayToRead, ipHash),
    );
  }

  async consume(day: string, ipHash: string, at: number, limits: Pick<RateLimitConfig, 'dailyPerIp' | 'dailyGlobal'>) {
    return this.withQuotaFile<{ allowed: boolean } & QuotaCounters>(
      day,
      (file) => {
        const count = file.ips[ipHash]?.count ?? 0;
        if (count + 1 > limits.dailyPerIp || file.global + 1 > limits.dailyGlobal) {
          return { file: null, result: { allowed: false, ipCount: count, globalCount: file.global } };
        }
        file.ips[ipHash] = { count: count + 1, lastAt: at };
        file.global += 1;
        return { file, result: { allowed: true, ipCount: count + 1, globalCount: file.global } };
      },
      (mem) => mem.consume(day, ipHash, at, limits),
    );
  }

  private async withActiveFile<T>(edit: (file: ActiveFile) => ActiveEdit<T>, fallback: (mem: MemoryQuotaStore) => Promise<T> | T): Promise<T> {
    const adapter = await this.adapterOrNull();
    if (!adapter) return fallback(this.mem);
    try {
      const raw = await adapter.get(ACTIVE_PATH);
      const file: ActiveFile = raw && typeof raw === 'object' ? raw : {};
      const editOut = edit(file);
      if (editOut.file !== null) {
        await adapter.put(ACTIVE_PATH, encoder.encode(JSON.stringify(editOut.file)));
      }
      return editOut.result;
    } catch {
      return fallback(this.mem);
    }
  }

  async activeCount(day: string, ipHash: string, at: number, ttlMs: number): Promise<ActiveCounters> {
    return this.withActiveFile<ActiveCounters>(
      (file) => {
        let ipActive = 0;
        let globalActive = 0;
        for (const [jobId, entry] of Object.entries(file)) {
          if (at - entry.startedAt >= ttlMs) delete file[jobId];
          else {
            globalActive += 1;
            if (entry.ipHash === ipHash) ipActive += 1;
          }
        }
        return { file, result: { ipActive, globalActive } };
      },
      (mem) => mem.activeCount(day, ipHash, at, ttlMs),
    );
  }

  async acquireActive(day: string, jobId: string, ipHash: string, at: number): Promise<void> {
    await this.withActiveFile<void>(
      (file) => {
        file[jobId] = { ipHash, startedAt: at };
        return { file, result: undefined };
      },
      (mem) => mem.acquireActive(day, jobId, ipHash, at),
    );
  }

  async releaseJob(jobId: string): Promise<void> {
    await this.withActiveFile<void>(
      (file) => {
        if (jobId in file) {
          delete file[jobId];
          return { file, result: undefined };
        }
        return { file: null, result: undefined };
      },
      () => this.mem.releaseJob(jobId),
    );
  }
}

export class RateLimiter {
  private store: QuotaStore;
  private config: RateLimitConfig;
  private now: () => number;

  constructor(store: QuotaStore, config: RateLimitConfig = DEFAULT_RATE_LIMIT, now: () => number = () => Date.now()) {
    this.store = store;
    this.config = config;
    this.now = now;
  }

  /**
   * Gate before accepting a job: enforces the min-interval rule, daily
   * quotas and in-flight concurrency without counting. Polling GETs
   * never call this.
   */
  async gate(request: Request): Promise<void> {
    const ipHash = await clientIpHash(request);
    const at = this.now();
    const day = new Date(at).toISOString().slice(0, 10);
    const last = await this.store.lastRequestAt(ipHash);
    if (last !== null && at - last < this.config.minIntervalMs) {
      throw new InterpretError('rate_limited', 429);
    }
    const { ipCount, globalCount } = await this.store.counters(day, ipHash);
    if (ipCount >= this.config.dailyPerIp || globalCount >= this.config.dailyGlobal) {
      throw new InterpretError('quota_exceeded', 429);
    }
    const { ipActive, globalActive } = await this.store.activeCount(day, ipHash, at, this.config.activeTtlMs);
    if (ipActive >= this.config.maxConcurrentPerIp || globalActive >= this.config.maxConcurrentGlobal) {
      throw new InterpretError('rate_limited', 429);
    }
  }

  /** Counts one accepted NEW job and registers it as in-flight.
   * Fingerprint-resumed submissions must not call this. */
  async record(request: Request, jobId?: string): Promise<void> {
    const ipHash = await clientIpHash(request);
    const at = this.now();
    const day = new Date(at).toISOString().slice(0, 10);
    const result = await this.store.consume(day, ipHash, at, this.config);
    if (!result.allowed) throw new InterpretError('quota_exceeded', 429);
    if (jobId) await this.store.acquireActive(day, jobId, ipHash, at);
  }

  /** gate + record in one step, for callers that accept a job unconditionally. */
  async check(request: Request, jobId?: string): Promise<void> {
    await this.gate(request);
    await this.record(request, jobId);
  }

  /** Marks a job finished (polled result or TTL cleanup). */
  async releaseJob(jobId: string): Promise<void> {
    await this.store.releaseJob(jobId);
  }

  /** Rejects exhausted quotas without counting; for resumed jobs. */
  async peek(request: Request): Promise<void> {
    const ipHash = await clientIpHash(request);
    const at = this.now();
    const day = new Date(at).toISOString().slice(0, 10);
    const { ipCount, globalCount } = await this.store.counters(day, ipHash);
    if (ipCount >= this.config.dailyPerIp || globalCount >= this.config.dailyGlobal) {
      throw new InterpretError('quota_exceeded', 429);
    }
  }
}

export function configFromEnv(
  env: (key: string) => string | undefined = (key) => (globalThis as { Deno?: { env?: { get(key: string): string | undefined } } }).Deno?.env?.get(key),
): RateLimitConfig {
  const num = (key: string, fallback: number) => {
    const raw = env(key);
    const value = raw === undefined || raw === '' ? NaN : Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : fallback;
  };
  return {
    minIntervalMs: num('RATE_MIN_INTERVAL_MS', DEFAULT_RATE_LIMIT.minIntervalMs),
    dailyPerIp: num('RATE_DAILY_PER_IP', DEFAULT_RATE_LIMIT.dailyPerIp),
    dailyGlobal: num('RATE_DAILY_GLOBAL', DEFAULT_RATE_LIMIT.dailyGlobal),
    maxConcurrentPerIp: num('RATE_MAX_CONCURRENT_PER_IP', DEFAULT_RATE_LIMIT.maxConcurrentPerIp),
    maxConcurrentGlobal: num('RATE_MAX_CONCURRENT_GLOBAL', DEFAULT_RATE_LIMIT.maxConcurrentGlobal),
    activeTtlMs: num('RATE_ACTIVE_TTL_MS', DEFAULT_RATE_LIMIT.activeTtlMs),
  };
}
