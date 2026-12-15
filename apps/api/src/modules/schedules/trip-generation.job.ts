import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { TIME_ZONE, addDays, dateInBuenosAires } from '@boleteria/shared';
import { type Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { TripGeneratorService } from './trip-generator.service';

/** Every night, generates the trips of the active schedules for the next N days (SPEC §9). */
@Injectable()
export class TripGenerationJob {
  private readonly logger = new Logger(TripGenerationJob.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly generator: TripGeneratorService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Cron('0 3 * * *', { name: 'trip-generation', timeZone: TIME_ZONE })
  async handle(): Promise<void> {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    await this.run();
  }

  async run(): Promise<void> {
    const schedules = await this.prisma.schedule.findMany({
      where: { active: true },
      select: { id: true },
    });
    if (schedules.length === 0) return;
    const from = dateInBuenosAires();
    const days = this.config.get('TRIP_GENERATION_DAYS', { infer: true });
    const result = await this.generator.generate({
      scheduleIds: schedules.map((s) => s.id),
      from,
      to: addDays(from, days - 1),
      dryRun: false,
    });
    this.logger.log(
      `Generated ${result.created} trips (${result.existing} existed, ${result.unassigned} unassigned) from ${result.from} to ${result.to}`,
    );
  }
}
