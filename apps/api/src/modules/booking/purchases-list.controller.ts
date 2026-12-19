import { Controller, Get, Param, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AuditLogEntry,
  type Paginated,
  type PurchaseListItem,
  listPurchasesQuerySchema,
} from '@boleteria/shared';
import { type Request, type Response } from 'express';
import { createZodDto } from 'nestjs-zod';
import { type RequestUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CsvExportService, sendCsv } from '../reports/csv-export.service';
import { assertCsvSize, purchasesCsv } from '../reports/report-csv';
import { AuditService } from '../audit/audit.service';
import { BookingService } from './booking.service';
import { PurchasesListService } from './purchases-list.service';

class ListPurchasesQueryDto extends createZodDto(listPurchasesQuerySchema) {}

@ApiTags('purchases')
@ApiBearerAuth()
@Controller()
export class PurchasesListController {
  constructor(
    private readonly purchases: PurchasesListService,
    private readonly csv: CsvExportService,
    private readonly booking: BookingService,
    private readonly audit: AuditService,
  ) {}

  @Get('purchases')
  @Roles('ADMIN', 'OPERATOR', 'SELLER')
  @ApiOperation({ summary: 'Compras del backoffice (el vendedor ve solo su sucursal)' })
  list(
    @Query() query: ListPurchasesQueryDto,
    @CurrentUser() user: RequestUser,
  ): Promise<Paginated<PurchaseListItem>> {
    return this.purchases.list(query, user);
  }

  // Declared before GET /purchases/:code (this controller is registered first) so the path
  // is not taken for a purchase code.
  @Get('purchases/export.csv')
  @Roles('ADMIN', 'OPERATOR', 'SELLER')
  @ApiOperation({ summary: 'Exportar las compras con los filtros del listado (CSV)' })
  async export(
    @Query() query: ListPurchasesQueryDto,
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const rows = await this.purchases.exportRows(query, user);
    assertCsvSize(rows.length);
    sendCsv(req, res, await this.csv.deliver('compras', purchasesCsv(rows), user));
  }

  /** History of the purchase in the back office (DESIGN §6.2): sellers, their branch only. */
  @Get('purchases/:code/history')
  @Roles('ADMIN', 'OPERATOR', 'SELLER')
  @ApiOperation({ summary: 'Historial de la compra (auditoría), del más viejo al más nuevo' })
  async history(
    @Param('code') code: string,
    @CurrentUser() user: RequestUser,
  ): Promise<AuditLogEntry[]> {
    const { purchase } = await this.booking.load(code, { user }, 'read');
    return this.audit.history('purchases', purchase.id);
  }

  @Get('me/purchases')
  // Every account buys online too, staff included.
  @Roles('ADMIN', 'OPERATOR', 'SELLER', 'DRIVER', 'CUSTOMER')
  @ApiOperation({ summary: 'Mis compras: las de la cuenta y las vinculadas por su email' })
  mine(
    @Query() query: ListPurchasesQueryDto,
    @CurrentUser() user: RequestUser,
  ): Promise<Paginated<PurchaseListItem>> {
    return this.purchases.mine(query, user);
  }
}
