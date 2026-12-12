import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  type Paginated,
  type User,
  createUserSchema,
  listUsersQuerySchema,
  updateUserSchema,
  userStatusSchema,
} from '@boleteria/shared';
import { createZodDto } from 'nestjs-zod';
import { type RequestUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UuidPipe } from '../../common/dto/id-param';
import { Roles } from '../../common/decorators/roles.decorator';
import { UsersService } from './users.service';

class CreateUserDto extends createZodDto(createUserSchema) {}
class UpdateUserDto extends createZodDto(updateUserSchema) {}
class UserStatusDto extends createZodDto(userStatusSchema) {}
class ListUsersQueryDto extends createZodDto(listUsersQuerySchema) {}

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
@Roles('ADMIN')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(@Query() query: ListUsersQueryDto): Promise<Paginated<User>> {
    return this.users.list(query);
  }

  @Post()
  create(@Body() body: CreateUserDto): Promise<User> {
    return this.users.create(body);
  }

  @Get(':id')
  get(@Param('id', UuidPipe) id: string): Promise<User> {
    return this.users.get(id);
  }

  @Patch(':id')
  update(
    @CurrentUser() actor: RequestUser,
    @Param('id', UuidPipe) id: string,
    @Body() body: UpdateUserDto,
  ): Promise<User> {
    return this.users.update(actor.id, id, body);
  }

  @Patch(':id/status')
  setStatus(
    @CurrentUser() actor: RequestUser,
    @Param('id', UuidPipe) id: string,
    @Body() body: UserStatusDto,
  ): Promise<User> {
    return this.users.setActive(actor.id, id, body.active);
  }
}
