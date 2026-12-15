import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module';
import { SeatLayoutsController, VehiclesController } from './fleet.controllers';
import { SeatLayoutsService } from './seat-layouts.service';
import { VehiclesService } from './vehicles.service';

@Module({
  imports: [FilesModule],
  controllers: [SeatLayoutsController, VehiclesController],
  providers: [SeatLayoutsService, VehiclesService],
})
export class FleetModule {}
