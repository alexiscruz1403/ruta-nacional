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
  type Paginated,
  type SeatLayout,
  type SeatLayoutSummary,
  type Vehicle,
  createVehicleSchema,
  listSeatLayoutsQuerySchema,
  listVehiclesQuerySchema,
  seatLayoutInputSchema,
  updateVehicleSchema,
} from '@boleteria/shared';
import { createZodDto } from 'nestjs-zod';
import { UuidPipe } from '../../common/dto/id-param';
import { Roles } from '../../common/decorators/roles.decorator';
import { SeatLayoutsService } from './seat-layouts.service';
import { VehiclesService } from './vehicles.service';

class SeatLayoutDto extends createZodDto(seatLayoutInputSchema) {}
class ListSeatLayoutsQueryDto extends createZodDto(listSeatLayoutsQuerySchema) {}
class CreateVehicleDto extends createZodDto(createVehicleSchema) {}
class UpdateVehicleDto extends createZodDto(updateVehicleSchema) {}
class ListVehiclesQueryDto extends createZodDto(listVehiclesQuerySchema) {}

@ApiTags('fleet')
@ApiBearerAuth()
@Controller('seat-layouts')
@Roles('ADMIN', 'OPERATOR')
export class SeatLayoutsController {
  constructor(private readonly layouts: SeatLayoutsService) {}

  @Get()
  list(@Query() query: ListSeatLayoutsQueryDto): Promise<Paginated<SeatLayoutSummary>> {
    return this.layouts.list(query);
  }

  /** The body carries the painted cells; the server numbers the seats. */
  @Post()
  create(@Body() body: SeatLayoutDto): Promise<SeatLayout> {
    return this.layouts.create(body);
  }

  @Get(':id')
  get(@Param('id', UuidPipe) id: string): Promise<SeatLayout> {
    return this.layouts.get(id);
  }

  @Put(':id')
  update(@Param('id', UuidPipe) id: string, @Body() body: SeatLayoutDto): Promise<SeatLayout> {
    return this.layouts.update(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', UuidPipe) id: string): Promise<void> {
    return this.layouts.remove(id);
  }
}

@ApiTags('fleet')
@ApiBearerAuth()
@Controller('vehicles')
@Roles('ADMIN', 'OPERATOR')
export class VehiclesController {
  constructor(private readonly vehicles: VehiclesService) {}

  /** Sellers read the fleet (SPEC §4). */
  @Get()
  @Roles('ADMIN', 'OPERATOR', 'SELLER')
  list(@Query() query: ListVehiclesQueryDto): Promise<Paginated<Vehicle>> {
    return this.vehicles.list(query);
  }

  @Post()
  create(@Body() body: CreateVehicleDto): Promise<Vehicle> {
    return this.vehicles.create(body);
  }

  @Get(':id')
  @Roles('ADMIN', 'OPERATOR', 'SELLER')
  get(@Param('id', UuidPipe) id: string): Promise<Vehicle> {
    return this.vehicles.get(id);
  }

  @Patch(':id')
  update(@Param('id', UuidPipe) id: string, @Body() body: UpdateVehicleDto): Promise<Vehicle> {
    return this.vehicles.update(id, body);
  }

  /** Soft delete: the vehicle goes out of service. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', UuidPipe) id: string): Promise<void> {
    return this.vehicles.deactivate(id);
  }
}
