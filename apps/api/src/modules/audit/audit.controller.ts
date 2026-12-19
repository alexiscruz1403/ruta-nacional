import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuditLogEntry, type Paginated, listAuditLogsQuerySchema } from '@boleteria/shared';
import { createZodDto } from 'nestjs-zod';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuditService } from './audit.service';

class ListAuditLogsQueryDto extends createZodDto(listAuditLogsQuerySchema) {}

@ApiTags('audit')
@ApiBearerAuth()
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Audit log of administrative actions, newest first' })
  list(@Query() q: ListAuditLogsQueryDto): Promise<Paginated<AuditLogEntry>> {
    return this.audit.list(q);
  }
}
