import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { type Env } from '../../config/env';
import { PaymentsService } from './payments.service';
import { RefundsService } from './refunds.service';

/**
 * Safety net for webhooks that never arrive (or local development without a tunnel): checks
 * open orders against Mercado Pago, catches late payments and retries failed refunds.
 */
@Injectable()
export class PaymentsReconcileJob {
  private readonly logger = new Logger(PaymentsReconcileJob.name);

  constructor(
    private readonly payments: PaymentsService,
    private readonly refunds: RefundsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Cron('*/2 * * * *', { name: 'payments-reconcile' })
  async handle(): Promise<void> {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    await this.run();
  }

  async run(): Promise<void> {
    const orders = await this.payments.reconcileOpen();
    const refunds = await this.refunds.retryPending();
    if (orders || refunds) this.logger.log(`Checked ${orders} orders and ${refunds} refunds`);
  }
}
