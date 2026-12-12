import { type ExecutionContext, createParamDecorator } from '@nestjs/common';
import { type Request } from 'express';
import { type RequestUser } from '../auth/auth-user';

/** The signed in user (set by JwtAuthGuard). Undefined on public routes without a token. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): RequestUser | undefined =>
    ctx.switchToHttp().getRequest<Request & { user?: RequestUser }>().user,
);
