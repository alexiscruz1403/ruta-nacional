import { ForbiddenException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { describe, expect, it } from 'vitest';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { JwtAuthGuard } from './jwt-auth.guard';
import { SessionActivityService } from '../../modules/auth/session-activity.service';
import { type PrismaService } from '../../prisma/prisma.service';
import { RolesGuard } from './roles.guard';

const SECRET = 'x'.repeat(40);
const jwt = new JwtService({ secret: SECRET });

function context(req: Record<string, unknown>, metadata: Record<string, unknown> = {}) {
  const handler = () => undefined;
  for (const [key, value] of Object.entries(metadata)) Reflect.defineMetadata(key, value, handler);
  return {
    getType: () => 'http',
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

describe('JwtAuthGuard', () => {
  const sessions = new SessionActivityService({} as PrismaService);
  const guard = new JwtAuthGuard(new Reflector(), jwt, sessions);

  it('attaches the user from a valid token', async () => {
    const token = await jwt.signAsync({ sub: 'u1', role: 'SELLER' });
    const req: Record<string, unknown> = { headers: { authorization: `Bearer ${token}` } };
    await expect(guard.canActivate(context(req))).resolves.toBe(true);
    expect(req.user).toEqual({ id: 'u1', role: 'SELLER' });
  });

  it('rejects private routes without a token or with a bad one', async () => {
    await expect(guard.canActivate(context({ headers: {} }))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    const forged = await new JwtService({ secret: 'y'.repeat(40) }).signAsync({
      sub: 'u',
      role: 'ADMIN',
    });
    await expect(
      guard.canActivate(context({ headers: { authorization: `Bearer ${forged}` } })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects the tokens issued before the sessions were closed', async () => {
    const closed = new SessionActivityService({} as PrismaService);
    const strict = new JwtAuthGuard(new Reflector(), jwt, closed);
    const token = await jwt.signAsync({ sub: 'u1', role: 'SELLER' });
    const req = { headers: { authorization: `Bearer ${token}` } };
    await expect(strict.canActivate(context(req))).resolves.toBe(true);
    closed.closeAllBefore(new Date(Date.now() + 5_000));
    await expect(strict.canActivate(context(req))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('lets public routes through and ignores bad tokens there', async () => {
    const req: Record<string, unknown> = { headers: { authorization: 'Bearer junk' } };
    await expect(guard.canActivate(context(req, { [IS_PUBLIC_KEY]: true }))).resolves.toBe(true);
    expect(req.user).toBeUndefined();
  });
});

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());

  it('allows any signed in user when the route lists no roles', () => {
    expect(guard.canActivate(context({ user: { id: 'u', role: 'CUSTOMER' } }))).toBe(true);
  });

  it('checks the listed roles', () => {
    const meta = { [ROLES_KEY]: ['ADMIN', 'OPERATOR'] };
    expect(guard.canActivate(context({ user: { id: 'u', role: 'OPERATOR' } }, meta))).toBe(true);
    expect(() => guard.canActivate(context({ user: { id: 'u', role: 'SELLER' } }, meta))).toThrow(
      ForbiddenException,
    );
    expect(() => guard.canActivate(context({}, meta))).toThrow(ForbiddenException);
  });
});
