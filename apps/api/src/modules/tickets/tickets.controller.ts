import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type TicketVerification } from '@boleteria/shared';
import { type Request, type Response } from 'express';
import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { type RequestUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { type Env } from '../../config/env';
import { actorOf } from '../booking/booking.controller';
import { BookingService } from '../booking/booking.service';
import { PURCHASE_COOKIE, setPurchaseCookie } from '../booking/purchase-cookie';
import { TicketsService } from './tickets.service';

class AccessDto extends createZodDto(z.object({ t: z.string().min(1).max(64) })) {}

/** Tickets of a purchase and the email link (SPEC §7, Boletos). */
@ApiTags('purchases')
@ApiCookieAuth(PURCHASE_COOKIE)
@Public()
@Controller()
export class TicketsController {
  private readonly secure: boolean;

  constructor(
    private readonly tickets: TicketsService,
    private readonly booking: BookingService,
    config: ConfigService<Env, true>,
  ) {
    this.secure = config.get('NODE_ENV', { infer: true }) === 'production';
  }

  /**
   * Opens a purchase from the signed link of the email: the signature goes into the purchase
   * cookie, so the rest of the routes work as during the checkout.
   */
  @Post('purchases/:code/access')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Abrir la compra con el enlace firmado del email (deja la cookie)' })
  async access(
    @Param('code') code: string,
    @Body() body: AccessDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    if (!this.booking.isLinkToken(code, body.t)) {
      throw new NotFoundException('El enlace no es válido. Abrí el de tu email.');
    }
    await this.booking.load(code, { token: body.t }, 'read');
    setPurchaseCookie(res, code, body.t, this.secure);
  }

  @Get('purchases/:code/tickets/:ticketCode/pdf')
  @ApiOperation({ summary: 'PDF del boleto: redirige a una URL prefirmada de R2' })
  async pdf(
    @Param('code') code: string,
    @Param('ticketCode') ticketCode: string,
    @Req() req: Request,
    @CurrentUser() user: RequestUser | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const result = await this.tickets.pdf(code, ticketCode, actorOf(req, user));
    if ('url' in result) {
      // The web fetches with the access token (not a cookie), so it asks for the URL instead
      // of following a cross origin redirect.
      if (req.accepts(['application/pdf', 'application/json']) === 'application/json') {
        res.status(HttpStatus.OK).json({ url: result.url });
        return;
      }
      res.redirect(HttpStatus.FOUND, result.url);
      return;
    }
    res
      .status(HttpStatus.OK)
      .type('application/pdf')
      .setHeader('Content-Disposition', `inline; filename="${result.filename}"`)
      .send(result.file);
  }

  @Post('purchases/:code/resend')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @ApiOperation({ summary: 'Reenviar los boletos (siempre al email del comprador)' })
  resend(
    @Param('code') code: string,
    @Req() req: Request,
    @CurrentUser() user: RequestUser | undefined,
  ): Promise<{ to: string }> {
    return this.tickets.resend(code, actorOf(req, user));
  }

  @Get('public/tickets/verify/:payload')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Verificar un boleto por su QR (solo iniciales, tramo y asiento)' })
  verify(@Param('payload') payload: string): Promise<TicketVerification> {
    return this.tickets.verify(payload);
  }
}
