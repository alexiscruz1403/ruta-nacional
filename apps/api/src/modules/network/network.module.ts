import { Module } from '@nestjs/common';
import { LinesService } from './lines.service';
import { LinesController, RoutesController, StopsController } from './network.controllers';
import { OsrmService } from './osrm.service';
import { StopsService } from './stops.service';

@Module({
  controllers: [StopsController, LinesController, RoutesController],
  providers: [StopsService, LinesService, OsrmService],
})
export class NetworkModule {}
