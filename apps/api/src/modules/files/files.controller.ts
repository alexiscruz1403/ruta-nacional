import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { type UploadTicket, createUploadSchema } from '@boleteria/shared';
import { createZodDto } from 'nestjs-zod';
import { type RequestUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UuidPipe } from '../../common/dto/id-param';
import { Roles } from '../../common/decorators/roles.decorator';
import { FilesService } from './files.service';

class CreateUploadDto extends createZodDto(createUploadSchema) {}

@ApiTags('files')
@ApiBearerAuth()
@Controller('files')
@Roles('ADMIN', 'OPERATOR')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post('upload-url')
  @Roles('ADMIN', 'OPERATOR', 'DRIVER')
  createUpload(
    @CurrentUser() user: RequestUser,
    @Body() body: CreateUploadDto,
  ): Promise<UploadTicket> {
    return this.files.createUpload(user, body);
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @Roles('ADMIN', 'OPERATOR', 'DRIVER')
  confirm(@Param('id', UuidPipe) id: string): Promise<{ id: string; url: string | null }> {
    return this.files.confirm(id);
  }

  /** For now every file belongs to the back office; per owner rules arrive with tickets and incidents. */
  @Get(':id/url')
  url(@Param('id', UuidPipe) id: string): Promise<{ url: string }> {
    return this.files.url(id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', UuidPipe) id: string): Promise<void> {
    return this.files.remove(id);
  }
}
