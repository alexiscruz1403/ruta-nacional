import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import {
  type AuthUser,
  type LoginInput,
  type RegisterInput,
  type ResetPasswordInput,
} from '@boleteria/shared';
import { hash, verify } from 'argon2';
import { type AccessTokenPayload } from '../../common/auth/auth-user';
import { isUniqueViolation } from '../../common/prisma/errors';
import { type Env } from '../../config/env';
import { type User } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { resetPasswordMessage, verifyEmailMessage } from '../mail/templates';
import { SessionActivityService } from './session-activity.service';
import { RESET_PASSWORD_TTL_MS, VERIFY_EMAIL_TTL_MS, generateToken, hashToken } from './tokens';

/** Emitted when an account confirms its email. Stage 5 links the purchases made with it. */
export const EMAIL_VERIFIED_EVENT = 'user.email-verified';
export interface EmailVerifiedEvent {
  userId: string;
  email: string;
}

export interface IssuedSession {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshExpiresAt: Date;
  user: AuthUser;
}

const INVALID_CREDENTIALS = 'El email o la contraseña no son correctos.';
const INVALID_LINK = 'El enlace no es válido o ya venció. Pedí uno nuevo.';

export function toAuthUser(user: User): AuthUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    branchId: user.branchId,
    emailVerified: user.emailVerifiedAt !== null,
  };
}

@Injectable()
export class AuthService {
  private readonly accessTtlSeconds: number;
  private readonly refreshTtlMs: number;
  private readonly webUrl: string;
  /** Verified against when the email does not exist, so both paths take about the same time. */
  private dummyHash: Promise<string> | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly mail: MailService,
    private readonly events: EventEmitter2,
    private readonly sessions: SessionActivityService,
    config: ConfigService<Env, true>,
  ) {
    this.accessTtlSeconds = config.get('JWT_ACCESS_TTL_MINUTES', { infer: true }) * 60;
    this.refreshTtlMs = config.get('REFRESH_TTL_DAYS', { infer: true }) * 24 * 60 * 60 * 1000;
    this.webUrl = config.get('PUBLIC_WEB_URL', { infer: true }).replace(/\/+$/, '');
  }

  async login(input: LoginInput): Promise<IssuedSession> {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (!user) {
      this.dummyHash ??= hash('dummy-password-for-timing');
      await verify(await this.dummyHash, input.password);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    const ok = await verify(user.passwordHash, input.password);
    if (!ok || !user.active) throw new UnauthorizedException(INVALID_CREDENTIALS);

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    return this.issueSession(updated, randomUUID());
  }

  /** Customer self sign up. Signs the user in and sends the confirmation email. */
  async register(input: RegisterInput): Promise<IssuedSession> {
    let user: User;
    try {
      user = await this.prisma.user.create({
        data: {
          email: input.email,
          fullName: input.fullName,
          passwordHash: await hash(input.password),
          role: 'CUSTOMER',
          lastLoginAt: new Date(),
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Ya existe una cuenta con ese email. Probá ingresar.');
      }
      throw error;
    }
    await this.sendVerification(user);
    return this.issueSession(user, randomUUID());
  }

  /**
   * Rotates the refresh token. A token that was already rotated or revoked means it leaked
   * (or two tabs raced): the whole family is revoked and the user signs in again.
   */
  async refresh(refreshToken: string | undefined): Promise<IssuedSession> {
    if (!refreshToken) throw new UnauthorizedException('Ingresá para continuar.');
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { user: true },
    });
    if (!stored) throw new UnauthorizedException('Tu sesión venció. Ingresá de nuevo.');

    if (stored.revokedAt || stored.replacedAt) {
      await this.revokeFamily(stored.familyId);
      throw new UnauthorizedException('Tu sesión se cerró por seguridad. Ingresá de nuevo.');
    }
    if (stored.expiresAt <= new Date() || !stored.user.active) {
      throw new UnauthorizedException('Tu sesión venció. Ingresá de nuevo.');
    }

    // Conditional update: if a concurrent request rotated it first, treat it as reuse.
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, replacedAt: null, revokedAt: null },
      data: { replacedAt: new Date() },
    });
    if (count === 0) {
      await this.revokeFamily(stored.familyId);
      throw new UnauthorizedException('Tu sesión se cerró por seguridad. Ingresá de nuevo.');
    }
    return this.issueSession(stored.user, stored.familyId);
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
    });
    if (!stored) return;
    await this.revokeFamily(stored.familyId);
    this.sessions.left(stored.userId);
  }

  async me(userId: string): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.active) throw new UnauthorizedException('Tu sesión venció. Ingresá de nuevo.');
    return toAuthUser(user);
  }

  async verifyEmail(token: string): Promise<void> {
    const record = await this.consumeToken(token, 'VERIFY_EMAIL');
    const user = await this.prisma.user.update({
      where: { id: record.userId },
      data: { emailVerifiedAt: new Date() },
    });
    const event: EmailVerifiedEvent = { userId: user.id, email: user.email };
    // Stage 5 listens to this to link the purchases made with this buyer_email.
    this.events.emit(EMAIL_VERIFIED_EVENT, event);
  }

  /** Always succeeds from the caller's point of view: it never reveals whether the email exists. */
  async forgotPassword(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user?.active) return;
    const token = await this.createToken(user.id, 'RESET_PASSWORD', RESET_PASSWORD_TTL_MS);
    await this.mail.send(
      resetPasswordMessage(user.email, user.fullName, `${this.webUrl}/restablecer/${token}`),
    );
  }

  async resetPassword(input: ResetPasswordInput): Promise<void> {
    const record = await this.consumeToken(input.token, 'RESET_PASSWORD');
    const passwordHash = await hash(input.password);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
      // A new password closes every open session.
      this.prisma.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
  }

  /** Closes every session of a user (deactivation, password change). */
  async revokeAllSessions(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async sendVerification(user: User): Promise<void> {
    const token = await this.createToken(user.id, 'VERIFY_EMAIL', VERIFY_EMAIL_TTL_MS);
    await this.mail.send(
      verifyEmailMessage(user.email, user.fullName, `${this.webUrl}/verificar-email/${token}`),
    );
  }

  private async createToken(
    userId: string,
    purpose: 'VERIFY_EMAIL' | 'RESET_PASSWORD',
    ttlMs: number,
  ): Promise<string> {
    const token = generateToken();
    await this.prisma.$transaction([
      // Only the latest link of each kind works.
      this.prisma.userToken.updateMany({
        where: { userId, purpose, usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.userToken.create({
        data: {
          userId,
          purpose,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + ttlMs),
        },
      }),
    ]);
    return token;
  }

  private async consumeToken(token: string, purpose: 'VERIFY_EMAIL' | 'RESET_PASSWORD') {
    const now = new Date();
    const record = await this.prisma.userToken.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!record || record.purpose !== purpose || record.usedAt || record.expiresAt <= now) {
      throw new UnauthorizedException(INVALID_LINK);
    }
    const { count } = await this.prisma.userToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: now },
    });
    if (count === 0) throw new UnauthorizedException(INVALID_LINK);
    return record;
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async issueSession(user: User, familyId: string): Promise<IssuedSession> {
    const payload: AccessTokenPayload = { sub: user.id, role: user.role };
    const accessToken = await this.jwt.signAsync(payload, { expiresIn: this.accessTtlSeconds });
    const refreshToken = generateToken();
    const refreshExpiresAt = new Date(Date.now() + this.refreshTtlMs);
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        familyId,
        tokenHash: hashToken(refreshToken),
        expiresAt: refreshExpiresAt,
      },
    });
    return {
      accessToken,
      expiresIn: this.accessTtlSeconds,
      refreshToken,
      refreshExpiresAt,
      user: toAuthUser(user),
    };
  }
}
