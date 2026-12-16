import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  type SearchResult,
  type TripSeats,
  searchTripsQuerySchema,
  seatsQuerySchema,
} from '@boleteria/shared';
import { createZodDto } from 'nestjs-zod';
import { Public } from '../../common/decorators/public.decorator';
import { UuidPipe } from '../../common/dto/id-param';
import { SearchService } from './search.service';

class SearchTripsQueryDto extends createZodDto(searchTripsQuerySchema) {}
class SeatsQueryDto extends createZodDto(seatsQuerySchema) {}

/** Search is public and limited per IP (SPEC RNF06). */
const SEARCH_LIMIT = { default: { limit: 60, ttl: 60_000 } };

@ApiTags('search')
@Public()
@Throttle(SEARCH_LIMIT)
@Controller()
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get('search/trips')
  @ApiOperation({
    summary: 'Viajes que pasan por el origen antes que el destino, con precio y asientos libres',
  })
  trips(@Query() query: SearchTripsQueryDto): Promise<SearchResult> {
    return this.search.search(query);
  }

  @Get('trips/:id/seats')
  @ApiOperation({ summary: 'Plano del vehículo con el estado de cada asiento para el tramo' })
  seats(@Param('id', UuidPipe) id: string, @Query() query: SeatsQueryDto): Promise<TripSeats> {
    return this.search.seats(id, query);
  }
}
