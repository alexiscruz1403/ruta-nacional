import { Module } from '@nestjs/common';
import { LinesService } from './lines.service';
import { LinesController, RoutesController, StopsController } from './network.controllers';
import { StopsService } from './stops.service';

@Module({
  controllers: [StopsController, LinesController, RoutesController],
  providers: [StopsService, LinesService],
})
export class NetworkModule {}
