import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  type Incident,
  type IncidentList,
  type TripControlResult,
  type TripTimeline,
  createIncidentSchema,
  listIncidentsQuerySchema,
  tripControlSchema,
} from '@boleteria/shared';
import { createZodDto } from 'nestjs-zod';
import { type RequestUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UuidPipe } from '../../common/dto/id-param';
import { IncidentsService } from './incidents.service';
import { TripControlService } from './trip-control.service';

class CreateIncidentDto extends createZodDto(createIncidentSchema) {}
class ListIncidentsQueryDto extends createZodDto(listIncidentsQuerySchema) {}
class TripControlDto extends createZodDto(tripControlSchema) {}

/** Trip control (SPEC §7). Drivers only reach the trips assigned to them. */
@ApiTags('trip-control')
@ApiBearerAuth()
@Roles('ADMIN', 'OPERATOR', 'DRIVER')
@Controller('trips/:id')
export class TripControlController {
  constructor(
    private readonly control: TripControlService,
    private readonly incidents: IncidentsService,
  ) {}

  /** SCHEDULED → IN_PROGRESS: leaves the first stop. */
  @Post('start')
  start(
    @Param('id', UuidPipe) id: string,
    @Body() body: TripControlDto,
    @CurrentUser() user: RequestUser,
  ): Promise<TripControlResult> {
    return this.control.start(id, user, body.occurredAt);
  }

  @Post('stops/:routeStopId/arrive')
  arrive(
    @Param('id', UuidPipe) id: string,
    @Param('routeStopId', UuidPipe) routeStopId: string,
    @Body() body: TripControlDto,
    @CurrentUser() user: RequestUser,
  ): Promise<TripControlResult> {
    return this.control.arrive(id, routeStopId, user, body.occurredAt);
  }

  /** Pending passengers that get on at the stop become NO_SHOW. */
  @Post('stops/:routeStopId/depart')
  depart(
    @Param('id', UuidPipe) id: string,
    @Param('routeStopId', UuidPipe) routeStopId: string,
    @Body() body: TripControlDto,
    @CurrentUser() user: RequestUser,
  ): Promise<TripControlResult> {
    return this.control.depart(id, routeStopId, user, body.occurredAt);
  }

  /** IN_PROGRESS → FINISHED; every pending passenger becomes NO_SHOW. */
  @Post('finish')
  finish(
    @Param('id', UuidPipe) id: string,
    @Body() body: TripControlDto,
    @CurrentUser() user: RequestUser,
  ): Promise<TripControlResult> {
    return this.control.finish(id, user, body.occurredAt);
  }

  /** Estimated vs. actual times by stop, and the current delay. */
  @Get('timeline')
  timeline(
    @Param('id', UuidPipe) id: string,
    @CurrentUser() user: RequestUser,
  ): Promise<TripTimeline> {
    return this.control.timeline(id, user);
  }

  @Get('incidents')
  tripIncidents(
    @Param('id', UuidPipe) id: string,
    @CurrentUser() user: RequestUser,
  ): Promise<Incident[]> {
    return this.incidents.forTrip(id, user);
  }

  /** Type, description, delay, stop and photos uploaded with purpose INCIDENT_PHOTO. */
  @Post('incidents')
  report(
    @Param('id', UuidPipe) id: string,
    @Body() body: CreateIncidentDto,
    @CurrentUser() user: RequestUser,
  ): Promise<Incident> {
    return this.incidents.create(id, user, body);
  }
}

/** Incidents of every trip, for the back office. */
@ApiTags('trip-control')
@ApiBearerAuth()
@Roles('ADMIN', 'OPERATOR')
@Controller('incidents')
export class IncidentsController {
  constructor(private readonly incidents: IncidentsService) {}

  /** `?status=open|resolved&page&limit`, plus the open count for the rail badge. */
  @Get()
  list(@Query() query: ListIncidentsQueryDto): Promise<IncidentList> {
    return this.incidents.list(query);
  }

  @Patch(':id/resolve')
  resolve(@Param('id', UuidPipe) id: string, @CurrentUser() user: RequestUser): Promise<Incident> {
    return this.incidents.resolve(id, user);
  }
}
