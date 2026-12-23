import { describe, expect, it } from 'vitest';
import { ARGENTINE_PROVINCES, validateRouteStops } from '@boleteria/shared';
import { MAX_DELAY_MINUTES } from '../trip-plan';
import { loadPaths } from './assets';
import { type DemoData, buildDemo } from './build';
import { LINES, STOPS, TERMINALS } from './network-data';

const NOW = new Date('2026-12-23T18:20:00Z');
const demo: DemoData = buildDemo({ now: NOW, passwordHash: 'x', paths: loadPaths() });
const batches = [...demo.sales];
const data = {
  ...demo,
  purchases: batches.flatMap((b) => b.purchases),
  tickets: batches.flatMap((b) => b.tickets),
  payments: batches.flatMap((b) => b.payments),
  refunds: batches.flatMap((b) => b.refunds),
  auditLogs: [...demo.auditLogs, ...batches.flatMap((b) => b.auditLogs)],
};

function groupBy<T>(rows: readonly T[], key: (row: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(key(row));
    if (group) group.push(row);
    else groups.set(key(row), [row]);
  }
  return [...groups.values()];
}

/** Pairs of trips of the same unit that overlap, or whose bus is somewhere else. */
function conflicts(key: 'vehicleId' | 'driverId'): string[] {
  const direction = new Map(data.routes.map((r) => [r.id, r.direction]));
  const byUnit = groupBy(data.trips, (t) => t[key]!);
  const found: string[] = [];
  for (const trips of byUnit) {
    trips.sort((a, b) => +(a.departureAt as Date) - +(b.departureAt as Date));
    trips.slice(1).forEach((t, i) => {
      const previous = trips[i]!;
      if ((previous.arrivalAt as Date) >= (t.departureAt as Date)) found.push(`overlap ${t.id}`);
      if (direction.get(previous.routeId!) === direction.get(t.routeId!)) {
        found.push(`did not come back ${t.id}`);
      }
    });
  }
  return found;
}

describe('buildDemo', () => {
  it('has a terminal and a branch in every province', () => {
    const provinces = new Set(data.terminals.map((t) => t.province));
    expect([...provinces].sort()).toEqual([...ARGENTINE_PROVINCES].sort());
    expect(data.branches).toHaveLength(data.terminals.length);
    expect(data.terminals.every((t) => t.branchId)).toBe(true);
  });

  it('has an operator and a seller in every branch', () => {
    for (const role of ['OPERATOR', 'SELLER']) {
      const branches = data.users.filter((u) => u.role === role).map((u) => u.branchId);
      expect(new Set(branches).size).toBe(data.branches.length);
    }
    const emails = data.users.map((u) => u.email);
    expect(new Set(emails).size).toBe(emails.length);
  });

  it('links every terminal with a line, along roads and through valid stops', () => {
    const paths = loadPaths();
    const used = new Set(LINES.flatMap((l) => l.legs.map(([name]) => name)));
    for (const place of [...TERMINALS, ...STOPS]) expect(used, place.name).toContain(place.name);
    for (const line of LINES) {
      expect(line.legs.at(-1)![1], line.code).toBeLessThanOrEqual(20 * 60);
      line.legs.slice(1).forEach(([to], i) => {
        expect(paths.has(`${line.legs[i]![0]}>${to}`), `${line.code} to ${to}`).toBe(true);
      });
    }
    for (const route of data.routes) {
      const stops = data.routeStops
        .filter((s) => s.routeId === route.id)
        .map((s) => ({
          stopId: s.stopId!,
          minutesFromStart: s.minutesFromStart,
          dwellMinutes: s.dwellMinutes!,
          fareFromStart: Number(s.fareFromStart),
          boardingAllowed: true,
          alightingAllowed: true,
        }));
      expect(validateRouteStops(stops), route.name).toEqual([]);
    }
  });

  it('gives every trip a bus and a driver that are there, rested and free', () => {
    expect(data.trips.filter((t) => !t.vehicleId || !t.driverId)).toEqual([]);
    expect(conflicts('vehicleId')).toEqual([]);
    expect(conflicts('driverId')).toEqual([]);
  });

  it('covers every schedule for the last 7 days and the next 30', () => {
    const days = new Set(data.trips.map((t) => (t.serviceDate as Date).toISOString().slice(0, 10)));
    expect(days.size).toBe(37);
    const scheduled = new Set(data.trips.map((t) => t.scheduleId));
    expect(scheduled.size).toBe(data.schedules.length);
  });

  it('keeps one trip of the demo driver in progress or about to leave', () => {
    const driver = data.users.find((u) => u.email === 'conductor@demo.com')!;
    const own = data.trips.filter((t) => t.driverId === driver.id);
    const next = own.filter(
      (t) => t.status !== 'FINISHED' && +(t.departureAt as Date) < +NOW + 2 * 3_600_000,
    );
    expect(next.length).toBeGreaterThan(0);
  });

  it('never sells a seat twice on the same segment', () => {
    const bySeat = groupBy(
      data.tickets.filter((t) => t.status === 'CONFIRMED'),
      (t) => `${t.tripId}-${t.seatNumber}`,
    );
    const twice = bySeat.filter((tickets) => {
      tickets.sort((a, b) => a.fromOrder - b.fromOrder);
      return tickets.slice(1).some((t, i) => t.fromOrder < tickets[i]!.toOrder);
    });
    expect(twice).toEqual([]);
  });

  it('writes nothing in the future', () => {
    const dates = [
      ...data.purchases.map((p) => p.createdAt),
      ...data.payments.map((p) => p.createdAt),
      ...data.refunds.map((r) => r.createdAt),
      ...data.incidents.flatMap((i) => [i.createdAt, i.resolvedAt]),
      ...data.auditLogs.map((a) => a.createdAt),
      ...data.tickets.flatMap((t) => [t.boardedAt, t.alightedAt, t.cancelledAt]),
      ...data.tripStopEvents.flatMap((e) => [e.actualArrival, e.actualDeparture]),
    ];
    expect(dates.filter((d) => d && (d as Date) > NOW)).toEqual([]);
  });

  it('settles the passengers of finished trips and only those', () => {
    const status = new Map(data.trips.map((t) => [t.id, t.status ?? 'SCHEDULED']));
    const live = data.tickets.filter((t) => t.status === 'CONFIRMED');
    const pending = (s: string) =>
      live.filter(
        (t) =>
          status.get(t.tripId) === s && ['PENDING', 'BOARDED'].includes(t.boardingStatus ?? ''),
      );
    expect(pending('FINISHED')).toEqual([]);
    expect(pending('IN_PROGRESS').length).toBeGreaterThan(0);
    expect(live.filter((t) => status.get(t.tripId) === 'CANCELLED')).toEqual([]);
  });

  it('sells through both channels on each of the last 7 days', () => {
    for (let day = 0; day < 7; day++) {
      const from = +NOW - (day + 1) * 86_400_000;
      const sold = data.purchases.filter(
        (p) => p.paidAt && +(p.paidAt as Date) >= from && +(p.paidAt as Date) < from + 86_400_000,
      );
      for (const channel of ['ONLINE', 'BOX_OFFICE']) {
        expect(sold.filter((p) => p.channel === channel).length).toBeGreaterThan(20);
      }
    }
  });

  it('has delays, incidents, no shows and refunds, never longer than the rest of a bus', () => {
    const late = data.trips.map((t) =>
      t.actualArrivalAt ? (+(t.actualArrivalAt as Date) - +(t.arrivalAt as Date)) / 60_000 : 0,
    );
    expect(Math.max(...late)).toBeLessThanOrEqual(MAX_DELAY_MINUTES);
    expect(late.filter((m) => m > 5).length).toBeGreaterThan(20);
    expect(data.incidents.length).toBeGreaterThan(20);
    expect(data.refunds.length).toBeGreaterThan(20);
    expect(data.tickets.some((t) => t.boardingStatus === 'NO_SHOW')).toBe(true);
    expect(data.trips.filter((t) => t.status === 'CANCELLED').length).toBeGreaterThan(0);
  });
});
