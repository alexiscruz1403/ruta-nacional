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
  type Branch,
  type Paginated,
  createBranchSchema,
  listBranchesQuerySchema,
  updateBranchSchema,
} from '@boleteria/shared';
import { createZodDto } from 'nestjs-zod';
import { UuidPipe } from '../../common/dto/id-param';
import { Roles } from '../../common/decorators/roles.decorator';
import { BranchesService } from './branches.service';

class CreateBranchDto extends createZodDto(createBranchSchema) {}
class UpdateBranchDto extends createZodDto(updateBranchSchema) {}
class ListBranchesQueryDto extends createZodDto(listBranchesQuerySchema) {}

@ApiTags('branches')
@ApiBearerAuth()
@Controller('branches')
@Roles('ADMIN')
export class BranchesController {
  constructor(private readonly branches: BranchesService) {}

  @Get()
  @Roles('ADMIN', 'OPERATOR', 'SELLER')
  list(@Query() query: ListBranchesQueryDto): Promise<Paginated<Branch>> {
    return this.branches.list(query);
  }

  @Post()
  create(@Body() body: CreateBranchDto): Promise<Branch> {
    return this.branches.create(body);
  }

  @Get(':id')
  get(@Param('id', UuidPipe) id: string): Promise<Branch> {
    return this.branches.get(id);
  }

  @Patch(':id')
  update(@Param('id', UuidPipe) id: string, @Body() body: UpdateBranchDto): Promise<Branch> {
    return this.branches.update(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', UuidPipe) id: string): Promise<void> {
    return this.branches.deactivate(id);
  }
}
