import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  type AssignmentOptions,
  type DriverTrip,
  type Paginated,
  type TripDetail,
  type TripSales,
  type TripSummary,
  assignTripSchema,
  cancelTripSchema,
  createTripSchema,
  listTripsQuerySchema,
  type AuditLogEntry,
} from '@boleteria/shared';
import { createZodDto } from 'nestjs-zod';
import { type RequestUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UuidPipe } from '../../common/dto/id-param';
import { TripsService } from './trips.service';
import { AuditService } from '../audit/audit.service';

class ListTripsQueryDto extends createZodDto(listTripsQuerySchema) {}
class CreateTripDto extends createZodDto(createTripSchema) {}
class AssignTripDto extends createZodDto(assignTripSchema) {}
class CancelTripDto extends createZodDto(cancelTripSchema) {}

@ApiTags('trips')
@ApiBearerAuth()
@Controller('trips')
export class TripsController {
  constructor(
    private readonly audit: AuditService,
    private readonly trips: TripsService,
  ) {}

  /** Filters: service days, line, route, schedule, driver, status and unassigned. */
  @Get()
  @Roles('ADMIN', 'OPERATOR', 'SELLER')
  list(@Query() query: ListTripsQueryDto): Promise<Paginated<TripSummary>> {
    return this.trips.list(query);
  }

  /** Extra trip outside the schedules. */
  @Post()
  @Roles('ADMIN', 'OPERATOR')
  create(@Body() body: CreateTripDto): Promise<TripDetail> {
    return this.trips.create(body);
  }

  /** Route with estimated times, vehicle and driver. Drivers only see their own trips. */
  @Get(':id')
  @Roles('ADMIN', 'OPERATOR', 'SELLER', 'DRIVER')
  get(@Param('id', UuidPipe) id: string, @CurrentUser() user: RequestUser): Promise<TripDetail> {
    return this.trips.get(id, user);
  }

  /** History of the trip (audit log), oldest first. */
  @Get(':id/history')
  @Roles('ADMIN', 'OPERATOR', 'SELLER')
  async history(
    @Param('id', UuidPipe) id: string,
    @CurrentUser() user: RequestUser,
  ): Promise<AuditLogEntry[]> {
    await this.trips.get(id, user);
    return this.audit.history('trips', id);
  }

  /** Sold tickets and the total a cancellation would refund. */
  @Get(':id/sales')
  @Roles('ADMIN', 'OPERATOR')
  sales(@Param('id', UuidPipe) id: string): Promise<TripSales> {
    return this.trips.sales(id);
  }

  /** Vehicles and drivers with the reason they cannot take the trip, for live validation. */
  @Get(':id/assignment-options')
  @Roles('ADMIN', 'OPERATOR')
  assignmentOptions(@Param('id', UuidPipe) id: string): Promise<AssignmentOptions> {
    return this.trips.assignmentOptions(id);
  }

  /** `{vehicleId, driverId}`; null clears. Validates status, license and overlaps. */
  @Patch(':id/assignment')
  @Roles('ADMIN', 'OPERATOR')
  assign(@Param('id', UuidPipe) id: string, @Body() body: AssignTripDto): Promise<TripDetail> {
    return this.trips.assign(id, body);
  }

  @Post(':id/cancel')
  @Roles('ADMIN', 'OPERATOR')
  cancel(@Param('id', UuidPipe) id: string, @Body() body: CancelTripDto): Promise<TripDetail> {
    return this.trips.cancel(id, body);
  }
}

@ApiTags('trips')
@ApiBearerAuth()
@Controller('drivers/me/trips')
@Roles('DRIVER')
export class DriverTripsController {
  constructor(private readonly trips: TripsService) {}

  /** Trips assigned to the driver, today and the next days. */
  @Get()
  list(@CurrentUser() user: RequestUser): Promise<DriverTrip[]> {
    return this.trips.forDriver(user.id);
  }
}
