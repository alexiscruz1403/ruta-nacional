import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Paginated, type PurchaseListItem, listPurchasesQuerySchema } from '@boleteria/shared';
import { createZodDto } from 'nestjs-zod';
import { type RequestUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PurchasesListService } from './purchases-list.service';

class ListPurchasesQueryDto extends createZodDto(listPurchasesQuerySchema) {}

@ApiTags('purchases')
@ApiBearerAuth()
@Controller()
export class PurchasesListController {
  constructor(private readonly purchases: PurchasesListService) {}

  @Get('purchases')
  @Roles('ADMIN', 'OPERATOR', 'SELLER')
  @ApiOperation({ summary: 'Compras del backoffice (el vendedor ve solo su sucursal)' })
  list(
    @Query() query: ListPurchasesQueryDto,
    @CurrentUser() user: RequestUser,
  ): Promise<Paginated<PurchaseListItem>> {
    return this.purchases.list(query, user);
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
