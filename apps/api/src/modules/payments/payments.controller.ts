import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiExcludeEndpoint,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  type BoxOfficePaymentInput,
  type CancelResult,
  type CheckoutResult,
  type PurchaseDetail,
  type SimulatedOrder,
  boxOfficePaymentSchema,
  cancelTicketsSchema,
  refundSchema,
} from '@boleteria/shared';
import { type Request } from 'express';
import { ZodValidationPipe, createZodDto } from 'nestjs-zod';
import { type RequestUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { actorOf } from '../booking/booking.controller';
import { PURCHASE_COOKIE } from '../booking/purchase-cookie';
import { PaymentsService } from './payments.service';
import { RefundsService } from './refunds.service';

class CancelTicketsDto extends createZodDto(cancelTicketsSchema) {}
class RefundDto extends createZodDto(refundSchema) {}

const SYNC_LIMIT = { default: { limit: 30, ttl: 60_000 } };

/** Payment and money back of a purchase (SPEC §7, Compra and Pagos). */
@ApiTags('purchases')
@ApiCookieAuth(PURCHASE_COOKIE)
@Controller('purchases/:code')
export class PurchasePaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly refunds: RefundsService,
  ) {}

  @Post('checkout')
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Crear la orden de Mercado Pago y devolver el enlace de pago' })
  checkout(
    @Param('code') code: string,
    @Req() req: Request,
    @CurrentUser() user: RequestUser | undefined,
  ): Promise<CheckoutResult> {
    return this.payments.checkout(code, actorOf(req, user));
  }

  @Post('payment-sync')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle(SYNC_LIMIT)
  @ApiOperation({
    summary: 'Consultar el pago en Mercado Pago (página de retorno) y devolver la compra',
  })
  sync(
    @Param('code') code: string,
    @Req() req: Request,
    @CurrentUser() user: RequestUser | undefined,
  ): Promise<PurchaseDetail> {
    return this.payments.sync(code, actorOf(req, user));
  }

  @Post('box-office-payment')
  @ApiBearerAuth()
  @Roles('SELLER', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cobrar en la ventanilla: efectivo con vuelto o tarjeta' })
  boxOffice(
    @Param('code') code: string,
    // A union (cash or card): validated with the schema directly.
    @Body(new ZodValidationPipe(boxOfficePaymentSchema)) body: BoxOfficePaymentInput,
    @Req() req: Request,
    @CurrentUser() user: RequestUser,
  ): Promise<PurchaseDetail> {
    return this.payments.boxOffice(code, body, actorOf(req, user));
  }

  @Post('cancel')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancelar boletos según la política, con su reintegro' })
  cancel(
    @Param('code') code: string,
    @Body() body: CancelTicketsDto,
    @Req() req: Request,
    @CurrentUser() user: RequestUser | undefined,
  ): Promise<CancelResult> {
    return this.refunds.cancelTickets(code, body, actorOf(req, user));
  }

  @Post('refund')
  @ApiBearerAuth()
  @Roles('ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reintegro manual por monto, con motivo' })
  refund(
    @Param('code') code: string,
    @Body() body: RefundDto,
    @Req() req: Request,
    @CurrentUser() user: RequestUser,
  ): Promise<PurchaseDetail> {
    return this.refunds.manualRefund(code, body, actorOf(req, user));
  }
}

/** Mercado Pago's notifications and the local simulator. */
@ApiTags('payments')
@Public()
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('webhooks/mercadopago')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Webhook de Mercado Pago (firma x-signature, idempotente)' })
  async webhook(
    @Req() req: Request,
    @Query() query: Record<string, unknown>,
    @Body() body: { type?: string; data?: { id?: string } } | undefined,
  ): Promise<{ ok: true }> {
    const queryId = query['data.id'];
    await this.payments.handleWebhook({
      signature: req.header('x-signature'),
      requestId: req.header('x-request-id'),
      dataId: typeof queryId === 'string' ? queryId : body?.data?.id,
      type: (typeof query.type === 'string' ? query.type : undefined) ?? body?.type,
    });
    return { ok: true };
  }

  @Get('simulator/:orderId')
  @ApiExcludeEndpoint()
  simulated(@Param('orderId') orderId: string): Promise<SimulatedOrder> {
    return this.payments.simulatedOrder(orderId);
  }

  @Post('simulator/:orderId/:outcome')
  @HttpCode(HttpStatus.OK)
  @ApiExcludeEndpoint()
  settle(
    @Param('orderId') orderId: string,
    @Param('outcome') outcome: string,
  ): Promise<SimulatedOrder> {
    return this.payments.settleSimulated(orderId, outcome === 'approve' ? 'approve' : 'reject');
  }
}
