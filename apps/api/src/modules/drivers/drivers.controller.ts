import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  type Driver,
  type DriversList,
  createDriverSchema,
  driverProfileSchema,
  listDriversQuerySchema,
} from '@boleteria/shared';
import { createZodDto } from 'nestjs-zod';
import { UuidPipe } from '../../common/dto/id-param';
import { Roles } from '../../common/decorators/roles.decorator';
import { DriversService } from './drivers.service';

class CreateDriverDto extends createZodDto(createDriverSchema) {}
class DriverProfileDto extends createZodDto(driverProfileSchema) {}
class ListDriversQueryDto extends createZodDto(listDriversQuerySchema) {}

/**
 * Drivers are users with the DRIVER role plus a license (SPEC §4: CRUD for admins and
 * operations). Deactivating the account stays in /users, which only admins manage.
 */
@ApiTags('drivers')
@ApiBearerAuth()
@Controller()
@Roles('ADMIN', 'OPERATOR')
export class DriversController {
  constructor(private readonly drivers: DriversService) {}

  @Get('drivers')
  list(@Query() query: ListDriversQueryDto): Promise<DriversList> {
    return this.drivers.list(query);
  }

  @Post('drivers')
  create(@Body() body: CreateDriverDto): Promise<Driver> {
    return this.drivers.create(body);
  }

  @Put('users/:id/driver-profile')
  upsertProfile(
    @Param('id', UuidPipe) id: string,
    @Body() body: DriverProfileDto,
  ): Promise<Driver> {
    return this.drivers.upsertProfile(id, body);
  }
}
