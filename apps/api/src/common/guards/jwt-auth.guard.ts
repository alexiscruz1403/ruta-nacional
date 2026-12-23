import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { roleSchema } from '@boleteria/shared';
import { type Request } from 'express';
import { type AccessTokenPayload, type RequestUser } from '../auth/auth-user';
import { SessionActivityService } from '../../modules/auth/session-activity.service';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

/**
 * Global guard: every route needs a valid access token unless it is marked @Public().
 * On public routes a valid token is still read, so they can tell who is signed in.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly sessions: SessionActivityService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const req = context.switchToHttp().getRequest<Request & { user?: RequestUser }>();
    const token = bearerToken(req);

    if (!token) {
      if (isPublic) return true;
      throw new UnauthorizedException('Ingresá para continuar.');
    }

    try {
      const payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
      if (!this.sessions.accepts(payload.iat)) throw new UnauthorizedException();
      this.sessions.seen(payload.sub);
      req.user = { id: payload.sub, role: roleSchema.parse(payload.role) };
    } catch {
      if (isPublic) return true;
      throw new UnauthorizedException('Tu sesión venció. Ingresá de nuevo.');
    }
    return true;
  }
}

function bearerToken(req: Request): string | undefined {
  const [type, token] = req.headers.authorization?.split(' ') ?? [];
  return type === 'Bearer' && token ? token : undefined;
}
