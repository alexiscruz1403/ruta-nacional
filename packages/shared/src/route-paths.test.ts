import { describe, expect, it } from 'vitest';
import {
  type LatLngTuple,
  consecutivePairs,
  replaceRoutePathSchema,
  simplifyPath,
  traceRoutePathSchema,
} from './route-paths';

const A = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const B = '16fd2706-8baf-433b-82eb-8c7fada847da';
const C = 'a3bb189e-8bf9-3888-9912-ace4e6543002';

describe('simplifyPath', () => {
  it('keeps the ends and drops points on a straight road', () => {
    const line: LatLngTuple[] = Array.from({ length: 50 }, (_, i) => [-34 + i * 0.001, -60]);
    expect(simplifyPath(line, 30)).toEqual([line[0], line[49]]);
  });

  it('keeps a bend wider than the tolerance and drops a smaller one', () => {
    // About 0.001° of longitude at -34° is 92 m.
    const bend: LatLngTuple[] = [
      [-34, -60],
      [-34.01, -60.001],
      [-34.02, -60],
    ];
    expect(simplifyPath(bend, 30)).toHaveLength(3);
    expect(simplifyPath(bend, 200)).toHaveLength(2);
  });

  it('handles short and long paths', () => {
    expect(simplifyPath([], 30)).toEqual([]);
    expect(simplifyPath([[-34, -60]], 30)).toEqual([[-34, -60]]);
    const zigzag: LatLngTuple[] = Array.from({ length: 2000 }, (_, i) => [
      -34 + i * 0.0001,
      -60 + (i % 2) * 0.01,
    ]);
    const simple = simplifyPath(zigzag, 30);
    expect(simple[0]).toEqual(zigzag[0]);
    expect(simple.at(-1)).toEqual(zigzag.at(-1));
    expect(simple.length).toBeGreaterThan(100);
  });
});

describe('route path schemas', () => {
  it('rounds coordinates to six decimals and checks their range', () => {
    const parsed = replaceRoutePathSchema.parse({
      legs: [{ fromStopId: A, toStopId: B, points: [[-34.12345678, -60.1]], source: 'AUTO' }],
    });
    expect(parsed.legs[0]!.points).toEqual([[-34.123457, -60.1]]);
    expect(
      replaceRoutePathSchema.safeParse({
        legs: [{ fromStopId: A, toStopId: B, points: [[-91, 0]], source: 'AUTO' }],
      }).success,
    ).toBe(false);
  });

  it('rejects a repeated leg', () => {
    const leg = { fromStopId: A, toStopId: B, points: [], source: 'MANUAL' };
    const result = replaceRoutePathSchema.safeParse({ legs: [leg, leg] });
    expect(result.error?.issues[0]?.message).toBe('Este tramo está repetido.');
  });

  it('traces one leg only with both stops', () => {
    expect(traceRoutePathSchema.safeParse({}).success).toBe(true);
    expect(traceRoutePathSchema.safeParse({ fromStopId: A, toStopId: B }).success).toBe(true);
    expect(traceRoutePathSchema.safeParse({ fromStopId: A }).success).toBe(false);
  });
});

describe('consecutivePairs', () => {
  it('pairs each stop with the next one', () => {
    const pairs = consecutivePairs([{ stopId: A }, { stopId: B }, { stopId: C }]);
    expect(pairs.map((p) => [p.from.stopId, p.to.stopId])).toEqual([
      [A, B],
      [B, C],
    ]);
  });
});
