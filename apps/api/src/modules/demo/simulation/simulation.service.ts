import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import { type Env } from '../../../config/env';
import { PrismaService } from '../../../prisma/prisma.service';
import { SessionActivityService } from '../../auth/session-activity.service';
import { IncidentsService } from '../../trip-control/incidents.service';
import { planResolution } from '../trip-plan';
import { actAs } from './act-as';
import { SalesSimulator } from './sales.simulator';
import { TripsSimulator } from './trips.simulator';

const TICK_MS = 15_000;

/**
 * The demo looks like a company at work: every 15 seconds, drivers, sellers, buyers and operators
 * do what is due. A user with an open session is left alone, and only that one: the rest go on.
 * Administrators do nothing by themselves, so their sessions change nothing.
 */
@Injectable()
export class SimulationService {
  private readonly logger = new Logger(SimulationService.name);
  private readonly enabled: boolean;
  private paused = false;
  private running: Promise<void> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionActivityService,
    private readonly trips: TripsSimulator,
    private readonly sales: SalesSimulator,
    private readonly incidents: IncidentsService,
    config: ConfigService<Env, true>,
  ) {
    this.enabled =
      config.get('DEMO_MODE', { infer: true }) &&
      config.get('NODE_ENV', { infer: true }) !== 'test';
  }

  @Interval('demo-simulation', TICK_MS)
  async handle(): Promise<void> {
    if (!this.enabled || this.paused || this.running) return;
    this.running = this.tick().catch((error: unknown) => {
      this.logger.error(`Simulation: ${(error as Error).message}`);
    });
    await this.running;
    this.running = null;
  }

  /** Stops, and waits for what is being done. */
  async pause(): Promise<void> {
    this.paused = true;
    await this.running;
  }

  /** Goes on with the data there is now. */
  resume(): void {
    this.sales.clear();
    this.paused = false;
  }

  async tick(now = new Date()): Promise<void> {
    const connected = await this.sessions.activeUserIds();
    await this.trips.tick(now, connected);
    await this.resolveIncidents(now, connected);
    await this.sales.tick(now, connected);
  }

  private async resolveIncidents(now: Date, connected: ReadonlySet<string>): Promise<void> {
    const open = await this.prisma.incident.findMany({
      where: { resolvedAt: null },
      select: { id: true, createdAt: true },
    });
    const due = open.filter((i) => planResolution(i).resolvedAt <= now);
    if (due.length === 0) return;
    // The same order the seed uses.
    const operators = await this.prisma.user.findMany({
      where: { role: 'OPERATOR', active: true },
      select: { id: true, email: true },
    });
    operators.sort((a, b) => (a.email < b.email ? -1 : 1));
    if (operators.length === 0) return;
    for (const incident of due) {
      const { id } = operators[planResolution(incident).operator % operators.length]!;
      if (connected.has(id)) continue;
      await actAs(id, () => this.incidents.resolve(incident.id, { id, role: 'OPERATOR' }));
    }
  }
}
