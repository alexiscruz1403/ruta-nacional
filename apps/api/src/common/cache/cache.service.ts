import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { type Env } from '../../config/env';

export type CacheStatus = 'ok' | 'down' | 'off';

const PREFIX = 'boleteria';
/** Redis runs on the same machine: when it takes longer than this, Postgres is the better call. */
const COMMAND_TIMEOUT_MS = 250;

/**
 * What is cached and for how long, in seconds. Never seats, search prices, holds, purchases,
 * trips, the dashboard or the lists of the back office: those are always read from Postgres.
 */
const TTL = {
  /** Public company data. */
  company: 5 * 60,
  /** Public stops and lines, and the stops the search shows. */
  network: 5 * 60,
  /** Kind of service of each seat layout. */
  layouts: 5 * 60,
  reports: 60,
  /** Road between two coordinates: only the map data can change it. */
  osrm: 7 * 24 * 3600,
} as const;

export type CacheGroup = keyof typeof TTL;

/** Groups filled from the database; `osrm` survives a restart. */
const FROM_DATABASE = ['company', 'network', 'layouts', 'reports'] as const;

/**
 * Read cache in Redis. Optional: without `REDIS_URL`, or when Redis does not answer, everything
 * is read from its source.
 *
 * Each group has a version that is part of the key. A write changes it, which leaves everything
 * saved before out of use. The version is read before the data, so a read that crosses a write is
 * saved under the old version and never served. It is a random value and not a counter, so it
 * does not repeat if Redis evicts it.
 *
 * Every connection starts with new versions: a deploy never serves data with an old shape, and
 * writes made while Redis was away cannot leave stale data behind.
 */
@Injectable()
export class CacheService implements OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
  private readonly redis: Redis | null;
  /** Connected, and with the versions renewed. */
  private live = false;
  private warned = false;

  constructor(config: ConfigService<Env, true>) {
    const url = config.get('REDIS_URL', { infer: true });
    if (!url) {
      this.redis = null;
      return;
    }
    this.redis = new Redis(url, {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      connectTimeout: 2_000,
      commandTimeout: COMMAND_TIMEOUT_MS,
      retryStrategy: (times) => Math.min(times * 500, 10_000),
    });
    this.redis.on('ready', () => void this.renew());
    this.redis.on('close', () => (this.live = false));
    this.redis.on('error', (error) => this.warn(error));
  }

  /**
   * Returns what is saved, or runs `load` and saves its result, which must be plain JSON. With
   * `fresh` the saved copy is ignored and replaced.
   */
  async wrap<T>(
    group: CacheGroup,
    key: string,
    load: () => Promise<T>,
    { fresh = false } = {},
  ): Promise<T> {
    if (!this.redis || !this.live) return load();

    let fullKey: string;
    try {
      fullKey = `${PREFIX}:${group}:${await this.version(this.redis, group)}:${key}`;
      const hit = fresh ? null : await this.redis.get(fullKey);
      if (hit !== null) return JSON.parse(hit) as T;
    } catch (error) {
      this.warn(error);
      return load();
    }

    const value = await load();
    try {
      await this.redis.set(fullKey, JSON.stringify(value), 'EX', TTL[group]);
    } catch (error) {
      this.warn(error);
    }
    return value;
  }

  /** Drops everything saved in the group. Call it once the write is committed. */
  async invalidate(group: CacheGroup): Promise<void> {
    if (!this.redis) return;
    try {
      await this.redis.set(versionKey(group), randomUUID());
    } catch (error) {
      this.warn(error);
      // The old copies would still be valid: a new connection renews every version.
      if (this.live) {
        this.live = false;
        this.redis.disconnect(true);
      }
    }
  }

  /** Drops everything read from the database (it was replaced). */
  async invalidateAll(): Promise<void> {
    for (const group of FROM_DATABASE) await this.invalidate(group);
  }

  async status(): Promise<CacheStatus> {
    if (!this.redis) return 'off';
    try {
      await this.redis.ping();
      return this.live ? 'ok' : 'down';
    } catch {
      return 'down';
    }
  }

  onModuleDestroy(): void {
    this.redis?.disconnect();
  }

  private async renew(): Promise<void> {
    try {
      await this.redis!.mset(
        Object.fromEntries(FROM_DATABASE.map((g) => [versionKey(g), randomUUID()])),
      );
      this.live = true;
      this.warned = false;
      this.logger.log('Cache connected');
    } catch (error) {
      this.warn(error);
      // A new connection tries again.
      this.redis!.disconnect(true);
    }
  }

  private async version(redis: Redis, group: CacheGroup): Promise<string> {
    const key = versionKey(group);
    const current = await redis.get(key);
    if (current) return current;
    const created = randomUUID();
    // If another read created it meanwhile, the saved one wins.
    return (await redis.set(key, created, 'NX')) ? created : ((await redis.get(key)) ?? created);
  }

  /** One warning per outage, not one per request. */
  private warn(error: unknown): void {
    if (this.warned) return;
    this.warned = true;
    const reason = error instanceof Error ? error.message : String(error);
    this.logger.warn(`Cache not available, reading from the source: ${reason}`);
  }
}

const versionKey = (group: CacheGroup) => `${PREFIX}:${group}:version`;
