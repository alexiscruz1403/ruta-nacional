import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { type Request } from 'express';

/** Closed while the demo's data is being replaced. */
@Injectable()
export class ResetGate {
  closed = false;
}

/** Global guard: during the reset only the health check answers (it takes a few seconds). */
@Injectable()
export class ResetGuard implements CanActivate {
  constructor(private readonly gate: ResetGate) {}

  canActivate(context: ExecutionContext): boolean {
    if (!this.gate.closed || context.getType() !== 'http') return true;
    if (context.switchToHttp().getRequest<Request>().path.endsWith('/health')) return true;
    throw new ServiceUnavailableException(
      'Estamos reiniciando la demo. Probá de nuevo en un minuto.',
    );
  }
}
