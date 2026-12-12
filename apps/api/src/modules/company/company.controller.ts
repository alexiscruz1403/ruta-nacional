import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { type Company, updateCompanySchema } from '@boleteria/shared';
import { createZodDto } from 'nestjs-zod';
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

  @Put()
  @Roles('ADMIN')
  update(@Body() body: UpdateCompanyDto): Promise<Company> {
    return this.company.update(body);
  }
}
