import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

/** Without requests for this long, a session no longer counts as someone using the account. */
export const SESSION_IDLE_MS = 30 * 60_000;

/**
 * Who is using the app right now. A user is active with a live refresh token and a request in
 * the last 30 minutes. Requests are kept in memory; after a restart, the date of the token (it
 * rotates every few minutes of use) stands in for them.
 */
@Injectable()
export class SessionActivityService {
  private readonly lastRequest = new Map<string, number>();
  private validFrom = 0;

  constructor(private readonly prisma: PrismaService) {}

  seen(userId: string, at = Date.now()): void {
    this.lastRequest.set(userId, at);
  }

  /** Signing out counts at once, unless the account is also open somewhere else. */
  left(userId: string): void {
    this.lastRequest.delete(userId);
  }

  async activeUserIds(now = Date.now()): Promise<Set<string>> {
    const since = now - SESSION_IDLE_MS;
    for (const [id, at] of this.lastRequest) if (at <= since) this.lastRequest.delete(id);
    const rows = await this.prisma.refreshToken.findMany({
      where: {
        revokedAt: null,
        replacedAt: null,
        expiresAt: { gt: new Date(now) },
        OR: [
          { createdAt: { gt: new Date(since) } },
          { userId: { in: [...this.lastRequest.keys()] } },
        ],
      },
      select: { userId: true },
      distinct: ['userId'],
    });
    return new Set(rows.map((r) => r.userId));
  }

  /** Access tokens issued before this moment stop working (the demo's reset replaces the users). */
  closeAllBefore(at: Date): void {
    // `iat` comes in whole seconds.
    this.validFrom = Math.floor(+at / 1000);
    this.lastRequest.clear();
  }

  accepts(issuedAt: number | undefined): boolean {
    return (issuedAt ?? 0) >= this.validFrom;
  }
}
