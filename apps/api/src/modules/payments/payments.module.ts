import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type Env } from '../../config/env';
import { BookingModule } from '../booking/booking.module';
import { CompanyModule } from '../company/company.module';
import {
  DisabledMercadoPagoClient,
  HttpMercadoPagoClient,
  MERCADO_PAGO_CLIENT,
  type MercadoPagoClient,
  SimulatedMercadoPagoClient,
} from './mercado-pago.client';
import { PaymentsReconcileJob } from './payments-reconcile.job';
import { PaymentsController, PurchasePaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { RefundsService } from './refunds.service';

/** Live with a token; the simulator only outside production; production without a token is off. */
function mercadoPagoClient(config: ConfigService<Env, true>): MercadoPagoClient {
  const token = config.get('MP_ACCESS_TOKEN', { infer: true });
  if (token) return new HttpMercadoPagoClient(token);
  if (config.get('NODE_ENV', { infer: true }) === 'production') {
    new Logger('MercadoPago').warn('MP_ACCESS_TOKEN is not set: online payment is disabled');
    return new DisabledMercadoPagoClient();
  }
  const webUrl = config.get('PUBLIC_WEB_URL', { infer: true }).replace(/\/+$/, '');
  return new SimulatedMercadoPagoClient(webUrl);
}

@Module({
  imports: [BookingModule, CompanyModule],
  controllers: [PurchasePaymentsController, PaymentsController],
  providers: [
    { provide: MERCADO_PAGO_CLIENT, useFactory: mercadoPagoClient, inject: [ConfigService] },
    PaymentsService,
    RefundsService,
    PaymentsReconcileJob,
  ],
  exports: [PaymentsService, RefundsService],
})
export class PaymentsModule {}
