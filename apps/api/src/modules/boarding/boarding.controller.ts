import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  type ScanResponse,
  type TripPassenger,
  type TripPassengers,
  passengersQuerySchema,
  scanTicketSchema,
  setBoardingSchema,
} from '@boleteria/shared';
import { createZodDto } from 'nestjs-zod';
import { type RequestUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UuidPipe } from '../../common/dto/id-param';
import { BoardingService } from './boarding.service';

class PassengersQueryDto extends createZodDto(passengersQuerySchema) {}
class ScanTicketDto extends createZodDto(scanTicketSchema) {}
class SetBoardingDto extends createZodDto(setBoardingSchema) {}

const TICKET_CODE = /^[A-Z0-9-]{3,12}$/;

/** Passenger list and QR scan of a trip (SPEC §7, Embarque). Drivers: only their trips. */
@ApiTags('boarding')
@ApiBearerAuth()
@Roles('ADMIN', 'OPERATOR', 'DRIVER')
@Controller()
export class BoardingController {
  constructor(private readonly boarding: BoardingService) {}

  /** Confirmed tickets with their segment and boarding state, and counts by stop. */
  @Get('trips/:id/passengers')
  passengers(
    @Param('id', UuidPipe) id: string,
    @Query() query: PassengersQueryDto,
    @CurrentUser() user: RequestUser,
  ): Promise<TripPassengers> {
    return this.boarding.passengers(id, user, query);
  }

  /** `{qr, stopOrder}`: verdict of the QR at that stop. Records the read; boards no one. */
  @Post('trips/:id/scan')
  scan(
    @Param('id', UuidPipe) id: string,
    @Body() body: ScanTicketDto,
    @CurrentUser() user: RequestUser,
  ): Promise<ScanResponse> {
    return this.boarding.scan(id, user, body);
  }

  /** `{status, stopOrder?}`: board, undo, alight or mark as no show. */
  @Patch('tickets/:code/boarding')
  setBoarding(
    @Param('code') code: string,
    @Body() body: SetBoardingDto,
    @CurrentUser() user: RequestUser,
  ): Promise<TripPassenger> {
    if (!TICKET_CODE.test(code)) throw new NotFoundException('No encontramos el boleto.');
    return this.boarding.setBoarding(code, user, body);
  }
}
