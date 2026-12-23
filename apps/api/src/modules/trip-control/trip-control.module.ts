import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module';
import { IncidentsService } from './incidents.service';
import { IncidentsController, TripControlController } from './trip-control.controller';
import { TripControlService } from './trip-control.service';

@Module({
  imports: [FilesModule],
  controllers: [TripControlController, IncidentsController],
  providers: [TripControlService, IncidentsService],
  exports: [TripControlService, IncidentsService],
})
export class TripControlModule {}
