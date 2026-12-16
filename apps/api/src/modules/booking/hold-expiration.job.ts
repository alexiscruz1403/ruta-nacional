import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { type Env } from '../../config/env';
import { BookingService } from './booking.service';

/**
 * Every minute, expired holds free their seats and their purchases expire (SPEC §5.4).
 * Cancelling the Mercado Pago order of those purchases arrives with the payments (stage 5).
 */
@Injectable()
export class HoldExpirationJob {
  private readonly logger = new Logger(HoldExpirationJob.name);

  constructor(
    private readonly booking: BookingService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, { name: 'hold-expiration' })
  async handle(): Promise<void> {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    await this.run();
  }

  async run(): Promise<number> {
    const released = await this.booking.expireAll();
    if (released > 0) this.logger.log(`Released ${released} held seats`);
    return released;
  }
}
