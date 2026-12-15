import { Module } from '@nestjs/common';
import { AssignmentService } from './assignment.service';
import { DriverTripsController, TripsController } from './trips.controller';
import { TripsService } from './trips.service';

@Module({
  controllers: [TripsController, DriverTripsController],
  providers: [TripsService, AssignmentService],
  exports: [AssignmentService],
})
export class TripsModule {}
