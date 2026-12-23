import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { DEMO_PASSWORD, TIME_ZONE, dateInBuenosAires } from '@boleteria/shared';
import { hash } from 'argon2';
import { CacheService } from '../../../common/cache/cache.service';
import { type Env } from '../../../config/env';
import { PrismaService } from '../../../prisma/prisma.service';
import { SessionActivityService } from '../../auth/session-activity.service';
import { StorageService } from '../../storage/storage.service';
import { loadPaths, photoNames, readPhoto } from '../seed/assets';
import { type DemoData, buildDemo } from '../seed/build';
import { SEED_TRANSACTION, type SeedPhoto, insertDemo, truncateAll } from '../seed/insert';
import { SimulationService } from '../simulation/simulation.service';
import { ResetGate } from './reset-gate';

/** Files uploaded or deleted at the same time. */
const PARALLEL = 5;

/**
 * Every midnight in Argentina the demo starts over: all the data and all the files are deleted
 * and seeded again. The database is replaced in one transaction, so a failure leaves the data of
 * the day before in place and the next hour tries again.
 */
@Injectable()
export class DemoResetService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DemoResetService.name);
  private readonly enabled: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly cache: CacheService,
    private readonly sessions: SessionActivityService,
    private readonly simulation: SimulationService,
    private readonly gate: ResetGate,
    config: ConfigService<Env, true>,
  ) {
    this.enabled =
      config.get('DEMO_MODE', { infer: true }) &&
      config.get('NODE_ENV', { infer: true }) !== 'test';
  }

  /** Catches up with a midnight the server slept through. The API starts answering meanwhile. */
  async onApplicationBootstrap(): Promise<void> {
    if (!this.enabled) return;
    const state = await this.prisma.demoState.findUnique({ where: { id: 1 } });
    if (state) this.sessions.closeAllBefore(state.resetAt);
    void this.runIfDue();
  }

  /** At midnight, and every hour in case that one failed. */
  @Cron('0 * * * *', { name: 'demo-reset', timeZone: TIME_ZONE })
  async handle(): Promise<void> {
    if (this.enabled) await this.runIfDue();
  }

  /** Resets the demo unless it was already done today. Returns whether it did. */
  async runIfDue(now = new Date()): Promise<boolean> {
    if (this.gate.closed) return false;
    try {
      const state = await this.prisma.demoState.findUnique({ where: { id: 1 } });
      if (state?.resetDay.toISOString().slice(0, 10) === dateInBuenosAires(now)) return false;
      await this.reset();
      return true;
    } catch (error) {
      this.logger.error(`Reset failed: ${(error as Error).stack}`);
      return false;
    }
  }

  async reset(): Promise<void> {
    if (this.gate.closed) return;
    const started = Date.now();
    this.gate.closed = true;
    try {
      await this.simulation.pause();
      const data = buildDemo({
        now: new Date(),
        passwordHash: await hash(DEMO_PASSWORD),
        paths: loadPaths(),
      });
      const photos = await this.uploadPhotos(data);
      const resetAt = new Date();
      try {
        await this.prisma.$transaction(async (tx) => {
          await truncateAll(tx);
          await insertDemo(tx, data, photos);
          const state = {
            resetDay: new Date(`${dateInBuenosAires(resetAt)}T00:00:00Z`),
            resetAt,
          };
          await tx.demoState.upsert({ where: { id: 1 }, create: state, update: state });
        }, SEED_TRANSACTION);
      } catch (error) {
        await this.deleteFiles(photos.map((p) => p.key));
        throw error;
      }
      this.sessions.closeAllBefore(resetAt);
      await this.cache.invalidateAll();
    } finally {
      this.simulation.resume();
      this.gate.closed = false;
    }
    this.logger.log(`Demo reset in ${Math.round((Date.now() - started) / 1000)} s`);
    await this.deleteOrphans();
  }

  /** One copy per vehicle, so changing the photo of one leaves the rest alone. */
  private async uploadPhotos(data: DemoData): Promise<SeedPhoto[]> {
    if (!this.storage.isConfigured) return [];
    const names = photoNames();
    if (names.length === 0) return [];
    // The photos are of long distance buses.
    const vehicles = data.vehicles.filter((v) => v.capacity > 20);
    const photos: SeedPhoto[] = [];
    try {
      await inBatches(vehicles, async (vehicle, i) => {
        const body = readPhoto(names[i % names.length]!);
        const key = await this.storage.putObject('public', ['vehicles'], body, 'image/webp');
        photos.push({
          id: randomUUID(),
          vehicleId: vehicle.id,
          key,
          visibility: 'PUBLIC',
          mimeType: 'image/webp',
          sizeBytes: body.length,
          status: 'UPLOADED',
        });
      });
    } catch (error) {
      // The demo works without photos.
      this.logger.error(`Could not upload the photos: ${(error as Error).message}`);
    }
    return photos;
  }

  /** Files of the days before: everything under the project's prefix the database does not know. */
  private async deleteOrphans(): Promise<void> {
    if (!this.storage.isConfigured) return;
    try {
      const keys = await this.storage.listKeys();
      const known = await this.prisma.storedFile.findMany({ select: { key: true } });
      const keep = new Set(known.map((f) => f.key));
      const deleted = await this.deleteFiles(keys.filter((k) => !keep.has(k)));
      if (deleted) this.logger.log(`Deleted ${deleted} old files`);
    } catch (error) {
      this.logger.error(`Could not clean the files: ${(error as Error).message}`);
    }
  }

  private async deleteFiles(keys: readonly string[]): Promise<number> {
    let deleted = 0;
    await inBatches(keys, async (key) => {
      try {
        await this.storage.deleteObject(key);
        deleted++;
      } catch (error) {
        this.logger.error(`Could not delete ${key}: ${(error as Error).message}`);
      }
    });
    return deleted;
  }
}

async function inBatches<T>(
  items: readonly T[],
  run: (item: T, index: number) => Promise<void>,
): Promise<void> {
  for (let i = 0; i < items.length; i += PARALLEL) {
    await Promise.all(items.slice(i, i + PARALLEL).map((item, n) => run(item, i + n)));
  }
}
