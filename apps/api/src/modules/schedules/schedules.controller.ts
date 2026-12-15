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
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  type GenerateTripsResult,
  type Paginated,
  type Schedule,
  createScheduleSchema,
  generateScheduleTripsSchema,
  generateTripsSchema,
  listSchedulesQuerySchema,
  updateScheduleSchema,
} from '@boleteria/shared';
import { createZodDto } from 'nestjs-zod';
import { Roles } from '../../common/decorators/roles.decorator';
import { UuidPipe } from '../../common/dto/id-param';
import { SchedulesService } from './schedules.service';

class ListSchedulesQueryDto extends createZodDto(listSchedulesQuerySchema) {}
class CreateScheduleDto extends createZodDto(createScheduleSchema) {}
class UpdateScheduleDto extends createZodDto(updateScheduleSchema) {}
class GenerateTripsDto extends createZodDto(generateTripsSchema) {}
class GenerateScheduleTripsDto extends createZodDto(generateScheduleTripsSchema) {}

@ApiTags('schedules')
@ApiBearerAuth()
@Controller('schedules')
@Roles('ADMIN', 'OPERATOR')
export class SchedulesController {
  constructor(private readonly schedules: SchedulesService) {}

  /** Filters: route, line, active. */
  @Get()
  list(@Query() query: ListSchedulesQueryDto): Promise<Paginated<Schedule>> {
    return this.schedules.list(query);
  }

  @Post()
  create(@Body() body: CreateScheduleDto): Promise<Schedule> {
    return this.schedules.create(body);
  }

  /** Trips for several schedules. With `dryRun` only counts (preview). Idempotent. */
  @Post('generate-trips')
  @HttpCode(HttpStatus.OK)
  generate(@Body() body: GenerateTripsDto): Promise<GenerateTripsResult> {
    return this.schedules.generate(body);
  }

  @Get(':id')
  get(@Param('id', UuidPipe) id: string): Promise<Schedule> {
    return this.schedules.get(id);
  }

  /** `applyToGeneratedTrips: true` also rebuilds the future trips already generated. */
  @Patch(':id')
  update(@Param('id', UuidPipe) id: string, @Body() body: UpdateScheduleDto): Promise<Schedule> {
    return this.schedules.update(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', UuidPipe) id: string): Promise<void> {
    return this.schedules.deactivate(id);
  }

  /** Body `{from, to}`; idempotent. */
  @Post(':id/generate-trips')
  @HttpCode(HttpStatus.OK)
  generateOne(
    @Param('id', UuidPipe) id: string,
    @Body() body: GenerateScheduleTripsDto,
  ): Promise<GenerateTripsResult> {
    return this.schedules.generateOne(id, body);
  }
}
