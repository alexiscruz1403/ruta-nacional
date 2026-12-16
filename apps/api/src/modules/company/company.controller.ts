import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { type Company, type PublicCompany, updateCompanySchema } from '@boleteria/shared';
import { createZodDto } from 'nestjs-zod';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CompanyService } from './company.service';

class UpdateCompanyDto extends createZodDto(updateCompanySchema) {}

@ApiTags('company')
@ApiBearerAuth()
@Controller('company')
export class CompanyController {
  constructor(private readonly company: CompanyService) {}

  @Get()
  @Roles('ADMIN', 'OPERATOR', 'SELLER')
  get(): Promise<Company> {
    return this.company.get();
  }

  /** What the public site shows: contact, hold minutes and cancellation policy. */
  @Public()
  @Get('public')
  getPublic(): Promise<PublicCompany> {
    return this.company.getPublic();
  }

  @Put()
  @Roles('ADMIN')
  update(@Body() body: UpdateCompanyDto): Promise<Company> {
    return this.company.update(body);
  }
}
