import { describe, expect, it } from 'vitest';
import {
  type RouteStopRule,
  replaceRouteStopsSchema,
  reverseRouteStops,
  segmentFare,
  validateRouteStops,
} from './routes';

const stop = (
  stopId: string,
  minutesFromStart: number,
  fareFromStart: number | string,
  extra: Partial<RouteStopRule> = {},
): RouteStopRule => ({
  stopId,
  minutesFromStart,
  dwellMinutes: 0,
  fareFromStart,
  boardingAllowed: true,
  alightingAllowed: true,
  ...extra,
});

const ok = [stop('a', 0, 0), stop('b', 60, 9500, { dwellMinutes: 10 }), stop('c', 180, 21000)];

describe('validateRouteStops', () => {
  it('accepts growing minutes and fares', () => {
    expect(validateRouteStops(ok)).toEqual([]);
  });

  it('needs at least two stops', () => {
    expect(validateRouteStops([stop('a', 0, 0)])).toEqual([
      expect.objectContaining({ index: -1, field: 'stops' }),
    ]);
  });

  it('starts at minute 0 with fare 0', () => {
    const issues = validateRouteStops([stop('a', 5, 100), stop('b', 60, 200)]);
    expect(issues.map((i) => [i.index, i.field])).toEqual([
      [0, 'minutesFromStart'],
      [0, 'fareFromStart'],
    ]);
  });

  it('arrives after leaving the previous stop, dwell included', () => {
    const issues = validateRouteStops([
      stop('a', 0, 0),
      stop('b', 60, 100, { dwellMinutes: 10 }),
      stop('c', 70, 200),
    ]);
    expect(issues).toEqual([expect.objectContaining({ index: 2, field: 'minutesFromStart' })]);
  });

  it('rejects fares that do not grow, also as strings', () => {
    const issues = validateRouteStops([
      stop('a', 0, '0.00'),
      stop('b', 60, '500.00'),
      stop('c', 90, '500.00'),
    ]);
    expect(issues).toEqual([expect.objectContaining({ index: 2, field: 'fareFromStart' })]);
  });

  it('rejects repeated stops', () => {
    const issues = validateRouteStops([stop('a', 0, 0), stop('b', 60, 100), stop('a', 90, 200)]);
    expect(issues).toEqual([expect.objectContaining({ index: 2, field: 'stopId' })]);
  });

  it('lets passengers board at the first stop and alight at the last one', () => {
    const issues = validateRouteStops([
      stop('a', 0, 0, { boardingAllowed: false }),
      stop('b', 60, 100, { alightingAllowed: false }),
    ]);
    expect(issues.map((i) => i.field)).toEqual(['boardingAllowed', 'alightingAllowed']);
  });
});

describe('replaceRouteStopsSchema', () => {
  const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

  it('reports issues with the row path', () => {
    const result = replaceRouteStopsSchema.safeParse({
      stops: [
        { stopId: id(1), minutesFromStart: 0, fareFromStart: 0 },
        { stopId: id(2), minutesFromStart: 60, fareFromStart: 0 },
      ],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['stops', 1, 'fareFromStart']);
  });

  it('rejects more than two decimals', () => {
    const result = replaceRouteStopsSchema.safeParse({
      stops: [
        { stopId: id(1), minutesFromStart: 0, fareFromStart: 0 },
        { stopId: id(2), minutesFromStart: 60, fareFromStart: 10.555 },
      ],
    });
    expect(result.success).toBe(false);
  });
});

describe('segmentFare', () => {
  it('is the difference of cumulative fares', () => {
    expect(segmentFare('9500.00', '21000.00')).toBe(11500);
    expect(segmentFare(0.1, 0.3)).toBe(0.2);
  });
});

describe('reverseRouteStops', () => {
  it('keeps travel times, measures fares from the new origin and swaps boarding', () => {
    const outbound = [
      stop('a', 0, 0, { alightingAllowed: false }),
      stop('b', 60, 9500, { dwellMinutes: 10, boardingAllowed: false }),
      stop('c', 180, 21000, { dwellMinutes: 15 }),
    ];
    const back = reverseRouteStops(outbound);
    expect(
      back.map((s) => [s.stopId, s.minutesFromStart, s.dwellMinutes, s.fareFromStart]),
    ).toEqual([
      ['c', 0, 0, 0],
      ['b', 110, 10, 11500],
      ['a', 180, 0, 21000],
    ]);
    expect(back[1]).toMatchObject({ boardingAllowed: true, alightingAllowed: false });
    expect(back[2]).toMatchObject({ boardingAllowed: false, alightingAllowed: true });
    expect(validateRouteStops(back)).toEqual([]);
  });

  it('handles an empty list', () => {
    expect(reverseRouteStops([])).toEqual([]);
  });
});
