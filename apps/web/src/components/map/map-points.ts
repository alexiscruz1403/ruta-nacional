import { type RouteStop } from '@boleteria/shared';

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
