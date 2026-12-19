import { z } from 'zod';
import { uuidSchema } from './common';
import { MAX_ROUTE_STOPS } from './routes';

/**
 * Real path of a route (SPEC §5.2, Etapa 9): between each pair of consecutive stops, waypoints
 * that are neither stops nor terminals and only give the line the shape of the road. A pair
 * without waypoints is drawn straight.
 */

export const ROUTE_PATH_SOURCES = ['AUTO', 'MANUAL'] as const;
export type RoutePathSource = (typeof ROUTE_PATH_SOURCES)[number];

/** Waypoints per leg; a 1,000 km leg simplified to 30 m stays well under it. */
export const MAX_LEG_POINTS = 1000;

/** Tolerance of the automatic path: under it a bend is not visible at the zoom of a route. */
export const TRACE_TOLERANCE_METERS = 30;

/** [lat, lng] with six decimals (about 10 cm), the precision of the stops. */
export type LatLngTuple = [number, number];

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

export const latLngTupleSchema = z
  .tuple([
    z.number().min(-90, 'Latitud fuera de rango.').max(90, 'Latitud fuera de rango.'),
    z.number().min(-180, 'Longitud fuera de rango.').max(180, 'Longitud fuera de rango.'),
  ])
  .transform(([lat, lng]): LatLngTuple => [round6(lat), round6(lng)]);

export const routeLegInputSchema = z.object({
  fromStopId: uuidSchema,
  toStopId: uuidSchema,
  points: z
    .array(latLngTupleSchema)
    .max(MAX_LEG_POINTS, `Un tramo admite como máximo ${MAX_LEG_POINTS} puntos.`),
  source: z.enum(ROUTE_PATH_SOURCES),
});
export type RouteLegInput = z.infer<typeof routeLegInputSchema>;

/**
 * Every leg of the route at once; a leg left out (or with no points) is drawn straight. Whether
 * each pair is consecutive in the route is checked by the API, which knows the stops.
 */
export const replaceRoutePathSchema = z
  .object({ legs: z.array(routeLegInputSchema).max(MAX_ROUTE_STOPS) })
  .superRefine(({ legs }, ctx) => {
    const seen = new Set<string>();
    legs.forEach((leg, i) => {
      const key = legKey(leg);
      if (seen.has(key)) {
        ctx.addIssue({ code: 'custom', path: ['legs', i], message: 'Este tramo está repetido.' });
      }
      seen.add(key);
    });
  });
export type ReplaceRoutePathInput = z.infer<typeof replaceRoutePathSchema>;

/** Traces the whole route, or only the leg between two stops when both are given. */
export const traceRoutePathSchema = z
  .object({ fromStopId: uuidSchema.optional(), toStopId: uuidSchema.optional() })
  .refine((v) => (v.fromStopId === undefined) === (v.toStopId === undefined), {
    message: 'Indicá las dos paradas del tramo o ninguna.',
    path: ['toStopId'],
  });
export type TraceRoutePathInput = z.infer<typeof traceRoutePathSchema>;

export interface RouteLeg {
  fromStopId: string;
  toStopId: string;
  points: LatLngTuple[];
  source: RoutePathSource;
}

export interface TracedRoutePath {
  /** Computed, not saved: the editor shows them and saves with PUT /routes/:id/path. */
  legs: RouteLeg[];
  /** Legs left out because one of their stops has no coordinates, as "From → To". */
  skipped: string[];
}

export const legKey = (leg: { fromStopId: string; toStopId: string }) =>
  `${leg.fromStopId}>${leg.toStopId}`;

/** The consecutive pairs of an ordered list of stops. */
export function consecutivePairs<T extends { stopId: string }>(
  stops: readonly T[],
): { from: T; to: T }[] {
  return stops.slice(1).map((to, i) => ({ from: stops[i]!, to }));
}

const EARTH_RADIUS_M = 6_371_000;
const toRad = (deg: number) => (deg * Math.PI) / 180;

/**
 * Distance in meters from p to the segment a-b, on a local flat projection: exact enough
 * for the few kilometers between two points of a road.
 */
function distanceToSegment(p: LatLngTuple, a: LatLngTuple, b: LatLngTuple): number {
  const k = Math.cos(toRad((a[0] + b[0]) / 2));
  const xy = (q: LatLngTuple) => [toRad(q[1]) * k * EARTH_RADIUS_M, toRad(q[0]) * EARTH_RADIUS_M];
  const [px, py] = xy(p);
  const [ax, ay] = xy(a);
  const [bx, by] = xy(b);
  const dx = bx! - ax!;
  const dy = by! - ay!;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px! - ax!) * dx + (py! - ay!) * dy) / len2));
  return Math.hypot(px! - (ax! + t * dx), py! - (ay! + t * dy));
}

/**
 * Douglas-Peucker: drops the points that are less than `toleranceMeters` away from the line
 * the remaining ones draw. Keeps both ends. Iterative, so long roads do not overflow the stack.
 */
export function simplifyPath(
  points: readonly LatLngTuple[],
  toleranceMeters: number,
): LatLngTuple[] {
  if (points.length <= 2) return [...points];
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    let farthest = -1;
    let max = toleranceMeters;
    for (let i = first + 1; i < last; i++) {
      const d = distanceToSegment(points[i]!, points[first]!, points[last]!);
      if (d > max) {
        max = d;
        farthest = i;
      }
    }
    if (farthest >= 0) {
      keep[farthest] = 1;
      stack.push([first, farthest], [farthest, last]);
    }
  }
  return points.filter((_, i) => keep[i] === 1);
}
