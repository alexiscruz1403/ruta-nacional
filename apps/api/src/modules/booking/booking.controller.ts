import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  type HoldResult,
  type PurchaseDetail,
  createHoldSchema,
  passengersSchema,
} from '@boleteria/shared';
import { type Request, type Response } from 'express';
import { createZodDto } from 'nestjs-zod';
import { type RequestUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { UuidPipe } from '../../common/dto/id-param';
import { type Env } from '../../config/env';
import { type Actor } from './booking-rules';
import { BookingService } from './booking.service';
import {
  PURCHASE_COOKIE,
  clearPurchaseCookie,
  readPurchaseToken,
  setPurchaseCookie,
} from './purchase-cookie';

class CreateHoldDto extends createZodDto(createHoldSchema) {}
class PassengersDto extends createZodDto(passengersSchema) {}

/** Holds can be made without an account, so they are limited per IP (SPEC §8). */
const HOLD_LIMIT = { default: { limit: 10, ttl: 60_000 } };

/**
 * Purchase flow without an account (SPEC §5.4, §7). Every route is public: the purchase cookie,
 * the customer's session or a staff role authorizes each call in the service.
 */
@ApiTags('purchases')
@ApiCookieAuth(PURCHASE_COOKIE)
@Public()
@Controller()
export class BookingController {
  private readonly secure: boolean;

  constructor(
    private readonly booking: BookingService,
    config: ConfigService<Env, true>,
  ) {
    this.secure = config.get('NODE_ENV', { infer: true }) === 'production';
  }

  @Post('trips/:id/holds')
  @Throttle(HOLD_LIMIT)
  @ApiOperation({
    summary: 'Reservar asientos en un tramo: compra pendiente + boletos HELD (409 si se tomaron)',
  })
  async hold(
    @Param('id', UuidPipe) id: string,
    @Body() body: CreateHoldDto,
    @CurrentUser() user: RequestUser | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<HoldResult> {
    const { result, token } = await this.booking.hold(id, body, user);
    setPurchaseCookie(res, result.code, token, this.secure);
    return result;
  }

  @Get('purchases/:code')
  @ApiOperation({ summary: 'Estado de la compra, el tramo y los boletos' })
  get(
    @Param('code') code: string,
    @Req() req: Request,
    @CurrentUser() user: RequestUser | undefined,
  ): Promise<PurchaseDetail> {
    return this.booking.get(code, actorOf(req, user));
  }

  @Put('purchases/:code/passengers')
  @ApiOperation({ summary: 'Email del comprador y datos de un pasajero por boleto' })
  passengers(
    @Param('code') code: string,
    @Body() body: PassengersDto,
    @Req() req: Request,
    @CurrentUser() user: RequestUser | undefined,
  ): Promise<PurchaseDetail> {
    return this.booking.setPassengers(code, body, actorOf(req, user));
  }

  @Put('purchases/:code/holds')
  @Throttle(HOLD_LIMIT)
  @ApiOperation({
    summary: 'Cambiar asientos o tramo de la reserva, con el mismo vencimiento (409 si se tomaron)',
  })
  changeHolds(
    @Param('code') code: string,
    @Body() body: CreateHoldDto,
    @Req() req: Request,
    @CurrentUser() user: RequestUser | undefined,
  ): Promise<HoldResult> {
    return this.booking.changeHolds(code, body, actorOf(req, user));
  }

  @Delete('purchases/:code/holds')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Liberar los asientos reservados (abandonar la compra)' })
  async release(
    @Param('code') code: string,
    @Req() req: Request,
    @CurrentUser() user: RequestUser | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.booking.release(code, actorOf(req, user));
    clearPurchaseCookie(res, code);
  }
}

export function actorOf(req: Request, user: RequestUser | undefined): Actor {
  return { token: readPurchaseToken(req), user };
}
