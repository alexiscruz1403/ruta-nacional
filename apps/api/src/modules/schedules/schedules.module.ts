import { Module } from '@nestjs/common';
import { TripsModule } from '../trips/trips.module';
import { SchedulesController } from './schedules.controller';
import { SchedulesService } from './schedules.service';
import { TripGenerationJob } from './trip-generation.job';
import { TripGeneratorService } from './trip-generator.service';

@Module({
  imports: [TripsModule],
  controllers: [SchedulesController],
  providers: [SchedulesService, TripGeneratorService, TripGenerationJob],
})
export class SchedulesModule {}
