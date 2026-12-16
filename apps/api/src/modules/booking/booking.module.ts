import { Module } from '@nestjs/common';
import { CompanyModule } from '../company/company.module';
import { BookingController } from './booking.controller';
import { BookingService } from './booking.service';
import { HoldExpirationJob } from './hold-expiration.job';

@Module({
  imports: [CompanyModule],
  controllers: [BookingController],
  providers: [BookingService, HoldExpirationJob],
})
export class BookingModule {}
