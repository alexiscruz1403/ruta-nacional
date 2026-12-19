import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { type Request } from 'express';
import { Observable } from 'rxjs';
import { type RequestUser } from '../../common/auth/auth-user';
import { auditContext } from './audit-context';

/**
 * Keeps the signed in user and the client IP for the rest of the request, so services can
 * write audit entries without passing them along. Runs after the guards, which set `req.user`.
 */
@Injectable()
export class AuditContextInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (ctx.getType() !== 'http') return next.handle();
    const req = ctx.switchToHttp().getRequest<Request & { user?: RequestUser }>();
    const actor = { userId: req.user?.id ?? null, ip: req.ip ?? null };
    return new Observable((subscriber) =>
      auditContext.run(actor, () => next.handle().subscribe(subscriber)),
    );
  }
}
