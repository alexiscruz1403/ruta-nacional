import {
  type LatLngTuple,
  type RouteLeg,
  type RoutePathSource,
  type RouteStop,
  consecutivePairs,
  legKey,
} from '@boleteria/shared';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface RoutePoint extends LatLng {
  order: number;
  name: string;
  city: string;
}

/** Center of the network (pampas) when there is nothing to frame yet. */
export const ARGENTINA_CENTER: LatLng = { lat: -34.2, lng: -61.5 };

/** Parses one coordinate typed in a form; null when empty, not a number or out of range. */
export function parseCoordinate(value: string | null | undefined, max: number): number | null {
  if (value === null || value === undefined) return null;
  const text = value.trim().replace(',', '.');
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) && Math.abs(n) <= max ? n : null;
}

/** The point of a lat/lng pair, or null unless both are valid. */
export function pointOf(lat: string | null | undefined, lng: string | null | undefined) {
  const la = parseCoordinate(lat, 90);
  const ln = parseCoordinate(lng, 180);
  return la === null || ln === null ? null : { lat: la, lng: ln };
}

/** Six decimals (about 10 cm), the precision the database keeps. */
export const formatCoordinate = (n: number) => n.toFixed(6);

/**
 * Points of a route in stop order. Stops without coordinates are left out of the line and
 * counted, so the screen can say how many are missing.
 */
export function routePoints(stops: readonly RouteStop[]): {
  points: RoutePoint[];
  missing: string[];
} {
  const points: RoutePoint[] = [];
  const missing: string[] = [];
  for (const s of [...stops].sort((a, b) => a.stopOrder - b.stopOrder)) {
    const p = pointOf(s.lat, s.lng);
    if (p) points.push({ ...p, order: s.stopOrder, name: s.stopName, city: s.city });
    else missing.push(s.stopName);
  }
  return { points, missing };
}

/** One leg of the route path: two consecutive stops and the waypoints between them. */
export interface PathLeg {
  key: string;
  fromStopId: string;
  toStopId: string;
  fromName: string;
  toName: string;
  /** Null when that stop has no coordinates: the leg cannot be drawn. */
  from: LatLng | null;
  to: LatLng | null;
  points: LatLngTuple[];
  /** Null for a straight leg. */
  source: RoutePathSource | null;
}

/** The legs of a route in stop order, with the waypoints of `legs` (straight when absent). */
export function pathLegs(stops: readonly RouteStop[], legs: readonly RouteLeg[]): PathLeg[] {
  const byKey = new Map(legs.map((l) => [legKey(l), l]));
  const ordered = [...stops].sort((a, b) => a.stopOrder - b.stopOrder);
  return consecutivePairs(ordered).map(({ from, to }) => {
    const key = legKey({ fromStopId: from.stopId, toStopId: to.stopId });
    const leg = byKey.get(key);
    const points = leg?.points ?? [];
    return {
      key,
      fromStopId: from.stopId,
      toStopId: to.stopId,
      fromName: from.stopName,
      toName: to.stopName,
      from: pointOf(from.lat, from.lng),
      to: pointOf(to.lat, to.lng),
      points,
      source: points.length > 0 ? (leg?.source ?? 'MANUAL') : null,
    };
  });
}

const toLatLng = ([lat, lng]: LatLngTuple): LatLng => ({ lat, lng });

/** The whole line of a leg: its first stop, the waypoints and its last stop. */
export function legLine(leg: PathLeg): LatLng[] {
  if (!leg.from || !leg.to) return [];
  return [leg.from, ...leg.points.map(toLatLng), leg.to];
}

/**
 * The line of the whole route: the stops with coordinates joined through the waypoints of
 * their legs. A leg with a stop without coordinates is skipped, as on the stop markers.
 */
export function routePath(stops: readonly RouteStop[], legs: readonly RouteLeg[]): LatLng[] {
  const path: LatLng[] = [];
  const located = [...stops]
    .sort((a, b) => a.stopOrder - b.stopOrder)
    .filter((s) => pointOf(s.lat, s.lng) !== null);
  // Waypoints only count between stops that are next to each other in the route.
  const byKey = new Map(pathLegs(stops, legs).map((l) => [l.key, l]));
  located.forEach((s, i) => {
    if (i > 0) {
      const prev = located[i - 1]!;
      const leg = byKey.get(legKey({ fromStopId: prev.stopId, toStopId: s.stopId }));
      if (leg) path.push(...leg.points.map(toLatLng));
    }
    path.push(pointOf(s.lat, s.lng)!);
  });
  return path;
}

/**
 * Adds `at` to the waypoints of a leg, in the segment of its line closest to the click, so
 * the line bends there instead of jumping to the end.
 */
export function insertWaypoint(leg: PathLeg, at: LatLng): LatLngTuple[] {
  const line = legLine(leg);
  if (line.length < 2) return leg.points;
  const k = Math.cos((at.lat * Math.PI) / 180);
  const xy = (p: LatLng) => [p.lng * k, p.lat] as const;
  const [px, py] = xy(at);
  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = xy(line[i]!);
    const [bx, by] = xy(line[i + 1]!);
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
  }
  const round = (n: number) => Math.round(n * 1e6) / 1e6;
  const points = [...leg.points];
  // Segment i of the line ends at waypoint i (the line starts with the first stop).
  points.splice(best, 0, [round(at.lat), round(at.lng)]);
  return points;
}
