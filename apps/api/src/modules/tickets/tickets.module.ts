import { Module } from '@nestjs/common';
import { BookingModule } from '../booking/booking.module';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';

@Module({
  imports: [BookingModule],
  controllers: [TicketsController],
  providers: [TicketsService],
})
export class TicketsModule {}
