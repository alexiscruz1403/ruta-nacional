import { z } from 'zod';
import { requiredText, uuidSchema } from './common';
import { type RouteLeg } from './route-paths';

export const ROUTE_DIRECTIONS = ['OUTBOUND', 'RETURN'] as const;
export const routeDirectionSchema = z.enum(ROUTE_DIRECTIONS, { error: 'Elegí el sentido.' });
export type RouteDirection = z.infer<typeof routeDirectionSchema>;

export const ROUTE_DIRECTION_LABELS: Record<RouteDirection, string> = {
  OUTBOUND: 'Ida',
  RETURN: 'Vuelta',
};

export const MAX_ROUTE_STOPS = 40;

export const createRouteSchema = z.object({
  direction: routeDirectionSchema,
  name: requiredText(150, 'El nombre'),
});
export type CreateRouteInput = z.infer<typeof createRouteSchema>;

export const updateRouteSchema = z.object({
  name: requiredText(150, 'El nombre').optional(),
  active: z.boolean().optional(),
});
export type UpdateRouteInput = z.infer<typeof updateRouteSchema>;

/** The fields of a route stop that the ordering rules look at. Fares may come as strings. */
export interface RouteStopRule {
  stopId: string;
  minutesFromStart: number;
  dwellMinutes: number;
  fareFromStart: number | string;
  boardingAllowed: boolean;
  alightingAllowed: boolean;
}

export interface RouteStopIssue {
  /** Row of the editor, or -1 for the whole list. */
  index: number;
  field:
    | 'stops'
    | 'stopId'
    | 'minutesFromStart'
    | 'fareFromStart'
    | 'boardingAllowed'
    | 'alightingAllowed';
  message: string;
}

/**
 * Ordering rules of a route (SPEC §5.2, docs/DESIGN.md §5.8): the first stop leaves at minute 0
 * with fare 0, every stop arrives after leaving the previous one and the cumulative fare grows.
 */
export function validateRouteStops(stops: readonly RouteStopRule[]): RouteStopIssue[] {
  const issues: RouteStopIssue[] = [];
  if (stops.length < 2) {
    issues.push({
      index: -1,
      field: 'stops',
      message: 'El recorrido necesita al menos dos paradas.',
    });
  }
  if (stops.length > MAX_ROUTE_STOPS) {
    issues.push({
      index: -1,
      field: 'stops',
      message: `El recorrido admite como máximo ${MAX_ROUTE_STOPS} paradas.`,
    });
  }
  const seen = new Set<string>();
  stops.forEach((s, i) => {
    if (seen.has(s.stopId)) {
      issues.push({ index: i, field: 'stopId', message: 'Esta parada ya está en el recorrido.' });
    }
    seen.add(s.stopId);
    const fare = Number(s.fareFromStart);
    if (i === 0) {
      if (s.minutesFromStart !== 0) {
        issues.push({
          index: i,
          field: 'minutesFromStart',
          message: 'La primera parada sale en el minuto 0.',
        });
      }
      if (fare !== 0) {
        issues.push({
          index: i,
          field: 'fareFromStart',
          message: 'La primera parada tiene tarifa $ 0.',
        });
      }
      return;
    }
    const prev = stops[i - 1]!;
    if (s.minutesFromStart <= prev.minutesFromStart + prev.dwellMinutes) {
      issues.push({
        index: i,
        field: 'minutesFromStart',
        message: 'Tiene que llegar después de salir de la parada anterior.',
      });
    }
    if (!(fare > Number(prev.fareFromStart))) {
      issues.push({
        index: i,
        field: 'fareFromStart',
        message: 'La tarifa acumulada tiene que ser mayor que la de la parada anterior.',
      });
    }
  });
  if (stops.length >= 2) {
    if (!stops[0]!.boardingAllowed) {
      issues.push({
        index: 0,
        field: 'boardingAllowed',
        message: 'En la primera parada tienen que poder subir.',
      });
    }
    const last = stops.length - 1;
    if (!stops[last]!.alightingAllowed) {
      issues.push({
        index: last,
        field: 'alightingAllowed',
        message: 'En la última parada tienen que poder bajar.',
      });
    }
  }
  return issues;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Price of the segment between two stops: fare(to) − fare(from). */
export function segmentFare(from: number | string, to: number | string): number {
  return round2(Number(to) - Number(from));
}

/**
 * "Generar vuelta invirtiendo la ida": same stops backwards, same travel time between each
 * pair, cumulative fare measured from the new origin. Who boards on the way out alights
 * on the way back. The ends have no dwell time.
 */
export function reverseRouteStops<T extends RouteStopRule>(stops: readonly T[]): T[] {
  const n = stops.length;
  if (n === 0) return [];
  const totalFare = Number(stops[n - 1]!.fareFromStart);
  const result: T[] = [];
  let minutes = 0;
  for (let j = 0; j < n; j++) {
    const i = n - 1 - j;
    const original = stops[i]!;
    const isEnd = j === 0 || j === n - 1;
    if (j > 0) {
      const prevOriginal = stops[i + 1]!;
      const departPrevious = minutes + result[j - 1]!.dwellMinutes;
      // Travel time from original stop i to i + 1, now driven the other way.
      const travel =
        prevOriginal.minutesFromStart - (original.minutesFromStart + original.dwellMinutes);
      minutes = departPrevious + travel;
    }
    result.push({
      ...original,
      minutesFromStart: minutes,
      dwellMinutes: isEnd ? 0 : original.dwellMinutes,
      fareFromStart: round2(totalFare - Number(original.fareFromStart)),
      boardingAllowed: original.alightingAllowed,
      alightingAllowed: original.boardingAllowed,
    });
  }
  return result;
}

const minutesSchema = (label: string, max: number) =>
  z.coerce
    .number({ error: `Ingresá ${label}.` })
    .int(`Ingresá ${label} en minutos enteros.`)
    .min(0, `${label[0]!.toUpperCase()}${label.slice(1)} no puede ser negativo.`)
    .max(max, `Como máximo ${max} minutos.`);

export const moneySchema = z.coerce
  .number({ error: 'Ingresá un monto.' })
  .min(0, 'El monto no puede ser negativo.')
  .max(9_999_999_999.99, 'El monto es demasiado grande.')
  .refine((v) => Math.round(v * 100) === v * 100, 'Usá como máximo dos decimales.');

export const routeStopInputSchema = z.object({
  stopId: uuidSchema,
  minutesFromStart: minutesSchema('los minutos desde el origen', 10_000),
  dwellMinutes: minutesSchema('la espera', 240).default(0),
  fareFromStart: moneySchema,
  boardingAllowed: z.boolean().default(true),
  alightingAllowed: z.boolean().default(true),
});
export type RouteStopInput = z.infer<typeof routeStopInputSchema>;

export const replaceRouteStopsSchema = z
  .object({ stops: z.array(routeStopInputSchema).max(MAX_ROUTE_STOPS) })
  .superRefine(({ stops }, ctx) => {
    for (const issue of validateRouteStops(stops)) {
      ctx.addIssue({
        code: 'custom',
        path: issue.index < 0 ? ['stops'] : ['stops', issue.index, issue.field],
        message: issue.message,
      });
    }
  });
export type ReplaceRouteStopsInput = z.infer<typeof replaceRouteStopsSchema>;

export interface RouteStop {
  id: string;
  stopId: string;
  stopName: string;
  city: string;
  province: string;
  isTerminal: boolean;
  /** numeric(9,6) as a string; null when the stop has no coordinates. */
  lat: string | null;
  lng: string | null;
  stopOrder: number;
  minutesFromStart: number;
  dwellMinutes: number;
  /** numeric(12,2) as a string, never a float. */
  fareFromStart: string;
  boardingAllowed: boolean;
  alightingAllowed: boolean;
}

export interface RouteSummary {
  id: string;
  lineId: string;
  name: string;
  direction: RouteDirection;
  active: boolean;
  stopCount: number;
  origin: string | null;
  destination: string | null;
  durationMinutes: number | null;
}

export interface RouteDetail extends RouteSummary {
  lineCode: string;
  lineName: string;
  stops: RouteStop[];
  /** Waypoints of the legs that have them, in stop order; the rest are drawn straight. */
  legs: RouteLeg[];
}
