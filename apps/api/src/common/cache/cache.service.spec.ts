import { type ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Env } from '../../config/env';
import { CacheService } from './cache.service';

const withUrl = (url?: string) =>
  new CacheService({ get: () => url } as unknown as ConfigService<Env, true>);

describe('CacheService without Redis', () => {
  let cache: CacheService;
  afterEach(() => cache.onModuleDestroy());

  it('always reads from the source when REDIS_URL is not set', async () => {
    cache = withUrl();
    const load = vi.fn().mockResolvedValue([1]);
    expect(await cache.wrap('network', 'k', load)).toEqual([1]);
    expect(await cache.wrap('network', 'k', load)).toEqual([1]);
    expect(load).toHaveBeenCalledTimes(2);
    expect(await cache.status()).toBe('off');
  });

  it('answers the same, without delay, when Redis is down', async () => {
    cache = withUrl('redis://127.0.0.1:1');
    const load = vi.fn().mockResolvedValue({ ok: true });
    const start = Date.now();
    expect(await cache.wrap('network', 'k', load)).toEqual({ ok: true });
    await expect(cache.invalidate('network')).resolves.toBeUndefined();
    expect(await cache.status()).toBe('down');
    expect(load).toHaveBeenCalledTimes(1);
    expect(Date.now() - start).toBeLessThan(1_000);
  });

  it('passes on an error of the source without retrying', async () => {
    cache = withUrl();
    const load = vi.fn().mockRejectedValue(new Error('database down'));
    await expect(cache.wrap('network', 'k', load)).rejects.toThrow('database down');
    expect(load).toHaveBeenCalledTimes(1);
  });
});
