import { type StopAction, type TripStatus, nextStopAction } from '@boleteria/shared';
import { type TripPlan } from '../trip-plan';

export interface StepStop {
  stopOrder: number;
  actualArrival: Date | null;
  actualDeparture: Date | null;
  skipped: boolean;
}

export interface TripStep {
  kind: Exclude<StopAction['kind'], 'none'>;
  /** The stop the bus leaves, arrives at, or finishes in. */
  stopOrder: number;
  at: Date;
}

/** The stop the bus is at or left last; the first one before starting. */
export function currentStop(stops: readonly StepStop[]): StepStop {
  return stops.findLast((s) => s.actualArrival ?? s.actualDeparture) ?? stops[0]!;
}

/**
 * How far behind its plan the trip runs, in ms. It only happens when a real driver took over:
 * what is left moves by the same amount, so the bus never arrives before it leaves.
 */
export function lateBy(plan: TripPlan, stops: readonly StepStop[]): number {
  const current = currentStop(stops);
  const planned = plan.stops.find((s) => s.stopOrder === current.stopOrder);
  if (!planned) return 0;
  if (current.actualDeparture && planned.departureAt) {
    return Math.max(0, +current.actualDeparture - +planned.departureAt);
  }
  return current.actualArrival ? Math.max(0, +current.actualArrival - +planned.arrivalAt) : 0;
}

/** What the driver does next and when, or null when the trip is over. */
export function nextStep(
  plan: TripPlan,
  status: TripStatus,
  stops: readonly StepStop[],
): TripStep | null {
  const action = nextStopAction(status, stops);
  const late = lateBy(plan, stops);
  const plannedAt = (order: number) => plan.stops.find((s) => s.stopOrder === order);
  switch (action.kind) {
    case 'none':
      return null;
    case 'start': {
      const first = plan.stops[0]!;
      return { kind: 'start', stopOrder: first.stopOrder, at: first.departureAt! };
    }
    case 'finish': {
      const at = new Date(+plan.finishedAt + late);
      return { kind: 'finish', stopOrder: currentStop(stops).stopOrder, at };
    }
    default: {
      const stop = plannedAt(action.stopOrder);
      const at = action.kind === 'depart' ? stop?.departureAt : stop?.arrivalAt;
      if (!at) return null;
      return { kind: action.kind, stopOrder: action.stopOrder, at: new Date(+at + late) };
    }
  }
}
