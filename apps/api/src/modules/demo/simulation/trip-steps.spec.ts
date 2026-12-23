import { describe, expect, it } from 'vitest';
import { planTrip } from '../trip-plan';
import { type StepStop, nextStep } from './trip-steps';

const MINUTE = 60_000;
const departureAt = new Date('2026-12-23T12:00:00Z');
const plan = planTrip({
  id: 'trip-1',
  departureAt,
  stops: [
    { stopOrder: 1, minutesFromStart: 0, dwellMinutes: 0 },
    { stopOrder: 2, minutesFromStart: 120, dwellMinutes: 10 },
    { stopOrder: 3, minutesFromStart: 300, dwellMinutes: 0 },
  ],
});
const fresh = (): StepStop[] =>
  [1, 2, 3].map((stopOrder) => ({
    stopOrder,
    actualArrival: null,
    actualDeparture: null,
    skipped: false,
  }));

describe('steps of a simulated trip', () => {
  it('goes from the start to the end at the times of the plan', () => {
    const stops = fresh();
    let status: 'SCHEDULED' | 'IN_PROGRESS' | 'FINISHED' = 'SCHEDULED';
    const done: string[] = [];
    let last = 0;
    for (let step = nextStep(plan, status, stops); step; step = nextStep(plan, status, stops)) {
      expect(+step.at).toBeGreaterThanOrEqual(last);
      last = +step.at;
      done.push(`${step.kind} ${step.stopOrder}`);
      const stop = stops.find((s) => s.stopOrder === step!.stopOrder)!;
      if (step.kind === 'start') {
        status = 'IN_PROGRESS';
        stop.actualArrival = step.at;
      }
      if (step.kind === 'finish') status = 'FINISHED';
      else if (step.kind === 'arrive') stop.actualArrival = step.at;
      else stop.actualDeparture = step.at;
    }
    expect(done).toEqual(['start 1', 'arrive 2', 'depart 2', 'arrive 3', 'finish 3']);
    expect(last).toBe(+plan.finishedAt);
  });

  it('moves what is left when a real driver left late', () => {
    const stops = fresh();
    const left = new Date(+plan.stops[0]!.departureAt! + 40 * MINUTE);
    stops[0]!.actualArrival = left;
    stops[0]!.actualDeparture = left;
    expect(nextStep(plan, 'IN_PROGRESS', stops)?.at).toEqual(
      new Date(+plan.stops[1]!.arrivalAt + 40 * MINUTE),
    );
  });

  it('keeps the plan when a real driver left early', () => {
    const stops = fresh();
    const left = new Date(+departureAt - 60 * MINUTE);
    stops[0]!.actualArrival = left;
    stops[0]!.actualDeparture = left;
    expect(nextStep(plan, 'IN_PROGRESS', stops)?.at).toEqual(plan.stops[1]!.arrivalAt);
  });

  it('has nothing to do in a trip that is over', () => {
    expect(nextStep(plan, 'FINISHED', fresh())).toBeNull();
    expect(nextStep(plan, 'CANCELLED', fresh())).toBeNull();
  });
});
