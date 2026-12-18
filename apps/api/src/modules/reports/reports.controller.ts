import { Controller, Get, Param, Query, Req, Res } from '@nestjs/common';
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
  salesQuerySchema,
} from '@boleteria/shared';
import { type Request, type Response } from 'express';
import { createZodDto } from 'nestjs-zod';
import { type RequestUser } from '../../common/auth/auth-user';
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
  ) {}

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
  ): Promise<Paginated<TripOccupancyRow> & ReportRange> {
    return this.reports.occupancyTrips(q);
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
  ): Promise<ReportRange & { rows: LineOccupancyRow[] }> {
    return this.reports.occupancyLines(q);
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
  sales(@Query() q: SalesQueryDto, @CurrentUser() user: RequestUser): Promise<SalesReport> {
    return this.reports.sales(q, user);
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
  punctuality(@Query() q: PunctualityQueryDto): Promise<ReportRange & { rows: PunctualityRow[] }> {
    return this.reports.punctuality(q);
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
