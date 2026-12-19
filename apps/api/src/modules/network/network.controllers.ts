import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  type Line,
  type Paginated,
  type Role,
  type RouteDetail,
  type Stop,
  type TracedRoutePath,
  createLineSchema,
  createRouteSchema,
  createStopSchema,
  listLinesQuerySchema,
  listStopsQuerySchema,
  replaceRoutePathSchema,
  replaceRouteStopsSchema,
  traceRoutePathSchema,
  updateLineSchema,
  updateRouteSchema,
  updateStopSchema,
} from '@boleteria/shared';
import { createZodDto } from 'nestjs-zod';
import { type RequestUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UuidPipe } from '../../common/dto/id-param';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { LinesService } from './lines.service';
import { StopsService } from './stops.service';

class ReplaceRoutePathDto extends createZodDto(replaceRoutePathSchema) {}
class TraceRoutePathDto extends createZodDto(traceRoutePathSchema) {}
class CreateStopDto extends createZodDto(createStopSchema) {}
class UpdateStopDto extends createZodDto(updateStopSchema) {}
class ListStopsQueryDto extends createZodDto(listStopsQuerySchema) {}
class CreateLineDto extends createZodDto(createLineSchema) {}
class UpdateLineDto extends createZodDto(updateLineSchema) {}
class ListLinesQueryDto extends createZodDto(listLinesQuerySchema) {}
class CreateRouteDto extends createZodDto(createRouteSchema) {}
class UpdateRouteDto extends createZodDto(updateRouteSchema) {}
class ReplaceRouteStopsDto extends createZodDto(replaceRouteStopsSchema) {}

const NETWORK_MANAGERS: Role[] = ['ADMIN', 'OPERATOR'];
const managesNetwork = (user: RequestUser | undefined) =>
  user !== undefined && NETWORK_MANAGERS.includes(user.role);

@ApiTags('network')
@Controller('stops')
export class StopsController {
  constructor(private readonly stops: StopsService) {}

  /** Public autocomplete (`?q=`). Only admins and operations see retired stops. */
  @Public()
  @Get()
  list(
    @Query() query: ListStopsQueryDto,
    @CurrentUser() user: RequestUser | undefined,
  ): Promise<Paginated<Stop>> {
    return this.stops.list(query, !managesNetwork(user));
  }

  @Post()
  @ApiBearerAuth()
  @Roles('ADMIN', 'OPERATOR')
  create(@Body() body: CreateStopDto): Promise<Stop> {
    return this.stops.create(body);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @Roles('ADMIN', 'OPERATOR')
  update(@Param('id', UuidPipe) id: string, @Body() body: UpdateStopDto): Promise<Stop> {
    return this.stops.update(id, body);
  }

  @Delete(':id')
  @ApiBearerAuth()
  @Roles('ADMIN', 'OPERATOR')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', UuidPipe) id: string): Promise<void> {
    return this.stops.deactivate(id);
  }
}

@ApiTags('network')
@Controller('lines')
export class LinesController {
  constructor(private readonly lines: LinesService) {}

  @Public()
  @Get()
  list(
    @Query() query: ListLinesQueryDto,
    @CurrentUser() user: RequestUser | undefined,
  ): Promise<Paginated<Line>> {
    return this.lines.list(query, !managesNetwork(user));
  }

  @Post()
  @ApiBearerAuth()
  @Roles('ADMIN', 'OPERATOR')
  create(@Body() body: CreateLineDto): Promise<Line> {
    return this.lines.create(body);
  }

  /** Includes the routes. */
  @Get(':id')
  @ApiBearerAuth()
  @Roles('ADMIN', 'OPERATOR')
  get(@Param('id', UuidPipe) id: string): Promise<Line> {
    return this.lines.get(id);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @Roles('ADMIN', 'OPERATOR')
  update(@Param('id', UuidPipe) id: string, @Body() body: UpdateLineDto): Promise<Line> {
    return this.lines.update(id, body);
  }

  @Delete(':id')
  @ApiBearerAuth()
  @Roles('ADMIN', 'OPERATOR')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', UuidPipe) id: string): Promise<void> {
    return this.lines.deactivate(id);
  }

  @Post(':id/routes')
  @ApiBearerAuth()
  @Roles('ADMIN', 'OPERATOR')
  createRoute(
    @Param('id', UuidPipe) id: string,
    @Body() body: CreateRouteDto,
  ): Promise<RouteDetail> {
    return this.lines.createRoute(id, body);
  }
}

@ApiTags('network')
@ApiBearerAuth()
@Controller('routes')
@Roles('ADMIN', 'OPERATOR')
export class RoutesController {
  constructor(private readonly lines: LinesService) {}

  /** Includes the ordered stops. */
  @Get(':id')
  get(@Param('id', UuidPipe) id: string): Promise<RouteDetail> {
    return this.lines.getRoute(id);
  }

  @Patch(':id')
  update(@Param('id', UuidPipe) id: string, @Body() body: UpdateRouteDto): Promise<RouteDetail> {
    return this.lines.updateRoute(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', UuidPipe) id: string): Promise<void> {
    return this.lines.deactivateRoute(id);
  }

  /** Replaces the ordered list of stops with minutes and fares, in one transaction. */
  @Put(':id/stops')
  replaceStops(
    @Param('id', UuidPipe) id: string,
    @Body() body: ReplaceRouteStopsDto,
  ): Promise<RouteDetail> {
    return this.lines.replaceStops(id, body);
  }

  /** Replaces the waypoints of every leg; a leg left out is drawn straight. */
  @Put(':id/path')
  replacePath(
    @Param('id', UuidPipe) id: string,
    @Body() body: ReplaceRoutePathDto,
  ): Promise<RouteDetail> {
    return this.lines.replacePath(id, body);
  }

  /** Traces the road with OSRM (the whole route or one leg) without saving it. 502 if OSRM fails. */
  @Post(':id/path/trace')
  @HttpCode(HttpStatus.OK)
  tracePath(
    @Param('id', UuidPipe) id: string,
    @Body() body: TraceRoutePathDto,
  ): Promise<TracedRoutePath> {
    return this.lines.tracePath(id, body);
  }
}
