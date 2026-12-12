import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  type Paginated,
  type Terminal,
  createTerminalSchema,
  listTerminalsQuerySchema,
  updateTerminalSchema,
} from '@boleteria/shared';
import { createZodDto } from 'nestjs-zod';
import { type RequestUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UuidPipe } from '../../common/dto/id-param';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { TerminalsService } from './terminals.service';

class CreateTerminalDto extends createZodDto(createTerminalSchema) {}
class UpdateTerminalDto extends createZodDto(updateTerminalSchema) {}
class ListTerminalsQueryDto extends createZodDto(listTerminalsQuerySchema) {}

@ApiTags('terminals')
@Controller('terminals')
export class TerminalsController {
  constructor(private readonly terminals: TerminalsService) {}

  /** Public: the search uses terminals. Only admins see the inactive ones. */
  @Public()
  @Get()
  list(
    @Query() query: ListTerminalsQueryDto,
    @CurrentUser() user: RequestUser | undefined,
  ): Promise<Paginated<Terminal>> {
    return this.terminals.list(query, user?.role !== 'ADMIN');
  }

  @Post()
  @ApiBearerAuth()
  @Roles('ADMIN')
  create(@Body() body: CreateTerminalDto): Promise<Terminal> {
    return this.terminals.create(body);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @Roles('ADMIN')
  update(@Param('id', UuidPipe) id: string, @Body() body: UpdateTerminalDto): Promise<Terminal> {
    return this.terminals.update(id, body);
  }

  @Delete(':id')
  @ApiBearerAuth()
  @Roles('ADMIN')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', UuidPipe) id: string): Promise<void> {
    return this.terminals.deactivate(id);
  }
}
