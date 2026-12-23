import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { planPassenger, planTrip } from './trip-plan';

const departureAt = new Date('2026-12-23T10:00:00Z');
const stops = [
  { stopOrder: 1, minutesFromStart: 0, dwellMinutes: 0 },
  { stopOrder: 2, minutesFromStart: 120, dwellMinutes: 10 },
  { stopOrder: 3, minutesFromStart: 300, dwellMinutes: 5 },
  { stopOrder: 4, minutesFromStart: 600, dwellMinutes: 0 },
];
const plans = Array.from({ length: 2000 }, () =>
  planTrip({ id: randomUUID(), departureAt, stops }),
);

describe('planTrip', () => {
  it('gives the same plan to the same trip', () => {
    const id = randomUUID();
    expect(planTrip({ id, departureAt, stops })).toEqual(planTrip({ id, departureAt, stops }));
  });

  it('moves forward from stop to stop', () => {
    for (const plan of plans) {
      const times = plan.stops.flatMap((s) => [s.arrivalAt, s.departureAt ?? plan.finishedAt]);
      times.slice(1).forEach((t, i) => expect(+t).toBeGreaterThanOrEqual(+times[i]!));
      for (const i of plan.incidents) {
        expect(+i.reportedAt).toBeGreaterThan(+plan.stops[0]!.departureAt!);
        expect(+i.reportedAt).toBeLessThan(+plan.stops.at(-1)!.arrivalAt);
      }
    }
  });

  it('is on time about seven times out of ten', () => {
    const onTime = plans.filter((p) => p.finalDelay <= 5).length / plans.length;
    expect(onTime).toBeGreaterThan(0.64);
    expect(onTime).toBeLessThan(0.76);
  });
});

describe('planPassenger', () => {
  it('boards before the bus leaves the stop and gets off after it arrives', () => {
    const plan = plans[0]!;
    let missing = 0;
    for (let i = 0; i < 1000; i++) {
      const p = planPassenger(plan, { id: randomUUID(), fromOrder: 2, toOrder: 4 });
      if (!p.boardedAt || !p.alightedAt) {
        missing++;
        continue;
      }
      expect(+p.boardedAt).toBeGreaterThanOrEqual(+plan.stops[1]!.arrivalAt);
      expect(+p.boardedAt).toBeLessThan(+plan.stops[1]!.departureAt!);
      expect(+p.alightedAt).toBeGreaterThanOrEqual(+plan.stops[3]!.arrivalAt);
      expect(+p.alightedAt).toBeLessThan(+plan.finishedAt);
    }
    expect(missing).toBeGreaterThan(20);
    expect(missing).toBeLessThan(120);
  });
});
