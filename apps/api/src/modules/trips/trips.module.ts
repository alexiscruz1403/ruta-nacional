import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module';
import { AssignmentService } from './assignment.service';
import { DriverTripsController, TripsController } from './trips.controller';
import { TripsService } from './trips.service';

@Module({
  imports: [PaymentsModule],
  controllers: [TripsController, DriverTripsController],
  providers: [TripsService, AssignmentService],
  exports: [AssignmentService],
})
export class TripsModule {}
