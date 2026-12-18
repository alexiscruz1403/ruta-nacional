import { describe, expect, it } from 'vitest';
import {
  type StopProgress,
  buildTimeline,
  createIncidentSchema,
  delayMinutes,
  nextStopAction,
} from './trip-control';

const at = (iso: string) => new Date(`2026-12-18T${iso}:00Z`);

function stops(...progress: [string | null, string | null, boolean?][]): StopProgress[] {
  return progress.map(([a, d, skipped], i) => ({
    stopOrder: i + 1,
    actualArrival: a ? at(a) : null,
    actualDeparture: d ? at(d) : null,
    skipped: skipped ?? false,
  }));
}

describe('nextStopAction', () => {
  it('starts a scheduled trip and does nothing once it is over', () => {
    expect(nextStopAction('SCHEDULED', stops([null, null]))).toEqual({ kind: 'start' });
    expect(nextStopAction('FINISHED', stops([null, null]))).toEqual({ kind: 'none' });
    expect(nextStopAction('CANCELLED', stops([null, null]))).toEqual({ kind: 'none' });
  });

  it('alternates arriving and leaving until the last stop', () => {
    const route = (p: [string | null, string | null][]) =>
      nextStopAction('IN_PROGRESS', stops(...p));
    expect(
      route([
        ['10:00', '10:00'],
        [null, null],
        [null, null],
      ]),
    ).toEqual({
      kind: 'arrive',
      stopOrder: 2,
    });
    expect(
      route([
        ['10:00', '10:00'],
        ['11:00', null],
        [null, null],
      ]),
    ).toEqual({
      kind: 'depart',
      stopOrder: 2,
    });
    expect(
      route([
        ['10:00', '10:00'],
        ['11:00', '11:05'],
        [null, null],
      ]),
    ).toEqual({
      kind: 'arrive',
      stopOrder: 3,
    });
    expect(
      route([
        ['10:00', '10:00'],
        ['11:00', '11:05'],
        ['12:00', null],
      ]),
    ).toEqual({
      kind: 'finish',
    });
  });

  it('skips the stops marked as skipped', () => {
    const progress = stops(['10:00', '10:00'], [null, null, true], [null, null]);
    expect(nextStopAction('IN_PROGRESS', progress)).toEqual({ kind: 'arrive', stopOrder: 3 });
  });
});

describe('delayMinutes', () => {
  it('is positive when late and negative when early', () => {
    expect(delayMinutes(at('10:00'), at('10:12'))).toBe(12);
    expect(delayMinutes(at('10:00'), at('09:57'))).toBe(-3);
  });
});

describe('buildTimeline', () => {
  const trip = {
    id: 't1',
    status: 'IN_PROGRESS' as const,
    actualDepartureAt: at('10:05'),
    actualArrivalAt: null,
  };
  const base = [
    { stopOrder: 1, scheduledArrival: at('10:00'), scheduledDeparture: at('10:00') },
    { stopOrder: 2, scheduledArrival: at('11:00'), scheduledDeparture: at('11:10') },
    { stopOrder: 3, scheduledArrival: at('12:00'), scheduledDeparture: at('12:00') },
  ].map((s) => ({
    ...s,
    routeStopId: `rs${s.stopOrder}`,
    name: `Parada ${s.stopOrder}`,
    city: 'X',
    actualArrival: null as Date | null,
    actualDeparture: null as Date | null,
    skipped: false,
  }));

  it('moves the next stops by the current delay', () => {
    const rows = base.map((s) =>
      s.stopOrder === 1 ? { ...s, actualArrival: at('10:05'), actualDeparture: at('10:05') } : s,
    );
    const t = buildTimeline(trip, rows, at('10:30'));
    expect(t.delayMinutes).toBe(5);
    expect(t.currentStopOrder).toBe(1);
    expect(t.atStop).toBe(false);
    expect(t.next).toEqual({ kind: 'arrive', stopOrder: 2 });
    expect(t.stops[0]!.delayMinutes).toBe(5);
    expect(t.stops[1]!.delayMinutes).toBeNull();
    expect(t.stops[1]!.estimatedArrival).toBe(at('11:05').toISOString());
  });

  it('measures the delay at a stop by its departure once the bus left', () => {
    const rows = base.map((s) =>
      s.stopOrder === 1
        ? { ...s, actualArrival: at('10:00'), actualDeparture: at('10:00') }
        : s.stopOrder === 2
          ? { ...s, actualArrival: at('11:02'), actualDeparture: at('11:20') }
          : s,
    );
    const t = buildTimeline(trip, rows, at('11:20'));
    expect(t.stops[1]!.delayMinutes).toBe(2);
    expect(t.delayMinutes).toBe(10);
    expect(t.stops[2]!.estimatedArrival).toBe(at('12:10').toISOString());
  });

  it('never estimates a pending stop in the past while the trip runs', () => {
    const rows = base.map((s) =>
      s.stopOrder === 1 ? { ...s, actualArrival: at('10:00'), actualDeparture: at('10:00') } : s,
    );
    const t = buildTimeline(trip, rows, at('11:30'));
    expect(t.stops[1]!.estimatedArrival).toBe(at('11:30').toISOString());
  });

  it('does not bring the next stops forward when early', () => {
    const rows = base.map((s) =>
      s.stopOrder === 1 ? { ...s, actualArrival: at('09:55'), actualDeparture: at('09:55') } : s,
    );
    const t = buildTimeline(trip, rows, at('10:00'));
    expect(t.delayMinutes).toBe(0);
    expect(t.stops[1]!.estimatedArrival).toBe(at('11:00').toISOString());
  });
});

describe('createIncidentSchema', () => {
  it('accepts an empty delay and stop', () => {
    const r = createIncidentSchema.parse({
      type: 'MECHANICAL',
      description: '  Pinchadura  ',
      delayMinutes: '',
      routeStopId: '',
    });
    expect(r).toEqual({ type: 'MECHANICAL', description: 'Pinchadura', fileIds: [] });
  });

  it('requires a description and a delay within range', () => {
    expect(createIncidentSchema.safeParse({ type: 'DELAY', description: ' ' }).success).toBe(false);
    const r = createIncidentSchema.safeParse({ type: 'DELAY', description: 'x', delayMinutes: -1 });
    expect(r.success).toBe(false);
  });
});
