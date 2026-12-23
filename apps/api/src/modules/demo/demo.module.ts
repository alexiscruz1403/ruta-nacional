import { Module } from '@nestjs/common';
import { BoardingModule } from '../boarding/boarding.module';
import { BookingModule } from '../booking/booking.module';
import { PaymentsModule } from '../payments/payments.module';
import { TripControlModule } from '../trip-control/trip-control.module';
import { DemoResetService } from './reset/demo-reset.service';
import { ResetGate } from './reset/reset-gate';
import { SalesSimulator } from './simulation/sales.simulator';
import { SimulationService } from './simulation/simulation.service';
import { TripsSimulator } from './simulation/trips.simulator';

/** Public demo: simulated users and the daily reset. It does nothing without DEMO_MODE. */
@Module({
  imports: [BoardingModule, BookingModule, PaymentsModule, TripControlModule],
  providers: [ResetGate, DemoResetService, SalesSimulator, SimulationService, TripsSimulator],
  exports: [ResetGate],
})
export class DemoModule {}
