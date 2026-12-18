import { Module } from '@nestjs/common';
import { CompanyModule } from '../company/company.module';
import { ReportsModule } from '../reports/reports.module';
import { BookingController } from './booking.controller';
import { BookingService } from './booking.service';
import { HoldExpirationJob } from './hold-expiration.job';
import { PurchasesListController } from './purchases-list.controller';
import { PurchasesListService } from './purchases-list.service';

@Module({
  imports: [CompanyModule, ReportsModule],
  controllers: [PurchasesListController, BookingController],
  providers: [BookingService, HoldExpirationJob, PurchasesListService],
  exports: [BookingService],
})
export class BookingModule {}
