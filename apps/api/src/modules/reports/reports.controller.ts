import { Controller, Get, Headers, Param, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type DashboardReport,
  type LineOccupancyRow,
  type Paginated,
  type PunctualityRow,
  type ReportRange,
  type SalesReport,
  type TripOccupancy,
  type TripOccupancyRow,
  occupancyLinesQuerySchema,
  occupancyTripsQuerySchema,
  punctualityQuerySchema,
  resolveRange,
  salesQuerySchema,
} from '@boleteria/shared';
import { type Request, type Response } from 'express';
import { createZodDto } from 'nestjs-zod';
import { type RequestUser } from '../../common/auth/auth-user';
import { CacheService } from '../../common/cache/cache.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UuidPipe } from '../../common/dto/id-param';
import { CsvExportService, sendCsv } from './csv-export.service';
import {
  assertCsvSize,
  lineOccupancyCsv,
  punctualityCsv,
  salesCsv,
  tripOccupancyCsv,
} from './report-csv';
import { ReportsService } from './reports.service';

class OccupancyTripsQueryDto extends createZodDto(occupancyTripsQuerySchema) {}
class OccupancyLinesQueryDto extends createZodDto(occupancyLinesQuerySchema) {}
class SalesQueryDto extends createZodDto(salesQuerySchema) {}
class PunctualityQueryDto extends createZodDto(punctualityQuerySchema) {}

/** Reports (SPEC §7). Sellers only reach the dashboard and the sales of their branch. */
@ApiTags('reports')
@ApiBearerAuth()
@Controller()
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly csv: CsvExportService,
    private readonly cache: CacheService,
  ) {}

  /**
   * Kept for a minute per range and filters. "Actualizar" sends `Cache-Control: no-cache`, which
   * reads the database and replaces the copy. The CSVs always read the database.
   */
  private report<T, Q extends { from?: string; to?: string }>(
    name: string,
    q: Q,
    cacheControl: string | undefined,
    load: () => Promise<T>,
  ): Promise<T> {
    const key = `${name}:${JSON.stringify({ ...q, ...resolveRange(q) })}`;
    return this.cache.wrap('reports', key, load, {
      fresh: cacheControl?.includes('no-cache') ?? false,
    });
  }

  @Get('reports/dashboard')
  @Roles('ADMIN', 'OPERATOR', 'SELLER')
  @ApiOperation({ summary: 'Cifras del día (el vendedor, solo las ventas de su sucursal)' })
  dashboard(@CurrentUser() user: RequestUser): Promise<DashboardReport> {
    return this.reports.dashboard(user);
  }

  @Get('reports/occupancy/trips')
  @Roles('ADMIN', 'OPERATOR')
  @ApiOperation({ summary: 'Ocupación por viaje: promedio por tramos y pico' })
  occupancyTrips(
    @Query() q: OccupancyTripsQueryDto,
    @Headers('cache-control') cacheControl?: string,
  ): Promise<Paginated<TripOccupancyRow> & ReportRange> {
    return this.report('occupancy-trips', q, cacheControl, () => this.reports.occupancyTrips(q));
  }

  @Get('reports/occupancy/trips/export.csv')
  @Roles('ADMIN', 'OPERATOR')
  @ApiOperation({ summary: 'Exportar la ocupación por viaje (CSV en R2, URL prefirmada)' })
  async exportOccupancyTrips(
    @Query() q: OccupancyTripsQueryDto,
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const report = await this.reports.occupancyTrips(q, true);
    assertCsvSize(report.data.length);
    sendCsv(
      req,
      res,
      await this.csv.deliver('ocupacion-viajes', tripOccupancyCsv(report.data), user),
    );
  }

  @Get('reports/occupancy/lines')
  @Roles('ADMIN', 'OPERATOR')
  @ApiOperation({ summary: 'Ocupación por línea en el período' })
  occupancyLines(
    @Query() q: OccupancyLinesQueryDto,
    @Headers('cache-control') cacheControl?: string,
  ): Promise<ReportRange & { rows: LineOccupancyRow[] }> {
    return this.report('occupancy-lines', q, cacheControl, () => this.reports.occupancyLines(q));
  }

  @Get('reports/occupancy/lines/export.csv')
  @Roles('ADMIN', 'OPERATOR')
  @ApiOperation({ summary: 'Exportar la ocupación por línea' })
  async exportOccupancyLines(
    @Query() q: OccupancyLinesQueryDto,
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const report = await this.reports.occupancyLines(q);
    sendCsv(
      req,
      res,
      await this.csv.deliver('ocupacion-lineas', lineOccupancyCsv(report.rows), user),
    );
  }

  @Get('reports/sales')
  @Roles('ADMIN', 'OPERATOR', 'SELLER')
  @ApiOperation({ summary: 'Ventas por día, línea, canal o sucursal (el vendedor, su sucursal)' })
  async sales(
    @Query() q: SalesQueryDto,
    @CurrentUser() user: RequestUser,
    @Headers('cache-control') cacheControl?: string,
  ): Promise<SalesReport> {
    // The branch a seller is limited to is read every time: it is part of the key.
    const scope = await this.reports.scopeOf(user);
    return this.report(`sales:${scope?.id ?? 'all'}`, q, cacheControl, () =>
      this.reports.sales(q, user),
    );
  }

  @Get('reports/sales/export.csv')
  @Roles('ADMIN', 'OPERATOR')
  @ApiOperation({ summary: 'Exportar las ventas' })
  async exportSales(
    @Query() q: SalesQueryDto,
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const report = await this.reports.sales(q, user);
    sendCsv(req, res, await this.csv.deliver('ventas', salesCsv(report), user));
  }

  @Get('reports/punctuality')
  @Roles('ADMIN', 'OPERATOR')
  @ApiOperation({ summary: 'Puntualidad por línea (demora promedio)' })
  punctuality(
    @Query() q: PunctualityQueryDto,
    @Headers('cache-control') cacheControl?: string,
  ): Promise<ReportRange & { rows: PunctualityRow[] }> {
    return this.report('punctuality', q, cacheControl, () => this.reports.punctuality(q));
  }

  @Get('reports/punctuality/export.csv')
  @Roles('ADMIN', 'OPERATOR')
  @ApiOperation({ summary: 'Exportar la puntualidad' })
  async exportPunctuality(
    @Query() q: PunctualityQueryDto,
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const report = await this.reports.punctuality(q);
    sendCsv(req, res, await this.csv.deliver('puntualidad', punctualityCsv(report.rows), user));
  }

  @Get('trips/:id/occupancy')
  @Roles('ADMIN', 'OPERATOR', 'SELLER')
  @ApiOperation({ summary: 'Pasajeros a bordo por tramo, ocupación promedio y pico del viaje' })
  tripOccupancy(@Param('id', UuidPipe) id: string): Promise<TripOccupancy> {
    return this.reports.tripOccupancy(id);
  }
}
