import {
  type RouteStop,
  type RouteStopIssue,
  type RouteStopRule,
  type Stop,
  reverseRouteStops,
  segmentFare,
  validateRouteStops,
} from '@boleteria/shared';

/** A row of the editor. Numbers stay as typed text until saved. */
export interface EditorRow {
  /** Stable key for dnd-kit (the stop is unique within a route). */
  key: string;
  stopId: string;
  stopName: string;
  city: string;
  isTerminal: boolean;
  minutesFromStart: string;
  dwellMinutes: string;
  fareFromStart: string;
  boardingAllowed: boolean;
  alightingAllowed: boolean;
}

export function rowsFromRoute(stops: readonly RouteStop[]): EditorRow[] {
  return stops.map((s) => ({
    key: s.stopId,
    stopId: s.stopId,
    stopName: s.stopName,
    city: s.city,
    isTerminal: s.isTerminal,
    minutesFromStart: String(s.minutesFromStart),
    dwellMinutes: String(s.dwellMinutes),
    fareFromStart: String(Number(s.fareFromStart)),
    boardingAllowed: s.boardingAllowed,
    alightingAllowed: s.alightingAllowed,
  }));
}

const num = (v: string) => (v.trim() === '' ? Number.NaN : Number(v.replace(',', '.')));

export function toRules(rows: readonly EditorRow[]): RouteStopRule[] {
  return rows.map((r) => ({
    stopId: r.stopId,
    minutesFromStart: num(r.minutesFromStart),
    dwellMinutes: r.dwellMinutes.trim() === '' ? 0 : num(r.dwellMinutes),
    fareFromStart: num(r.fareFromStart),
    boardingAllowed: r.boardingAllowed,
    alightingAllowed: r.alightingAllowed,
  }));
}

/** Shared ordering rules plus "the cell is a number" checks the API gets from Zod. */
export function editorIssues(rows: readonly EditorRow[]): RouteStopIssue[] {
  const rules = toRules(rows);
  const typed: RouteStopIssue[] = [];
  rules.forEach((r, i) => {
    if (!Number.isInteger(r.minutesFromStart) || r.minutesFromStart < 0) {
      typed.push({
        index: i,
        field: 'minutesFromStart',
        message: 'Ingresá los minutos desde el origen.',
      });
    }
    if (!Number.isFinite(Number(r.fareFromStart)) || Number(r.fareFromStart) < 0) {
      typed.push({ index: i, field: 'fareFromStart', message: 'Ingresá la tarifa acumulada.' });
    }
  });
  const bad = new Set(typed.map((t) => `${t.index}-${t.field}`));
  return [...typed, ...validateRouteStops(rules).filter((i) => !bad.has(`${i.index}-${i.field}`))];
}

export function toPayload(rows: readonly EditorRow[]) {
  return { stops: toRules(rows) };
}

/** A new stop goes last, one hour after leaving the previous one; the fare is left to fill. */
export function appendStop(rows: readonly EditorRow[], stop: Stop): EditorRow[] {
  const last = rows.at(-1);
  const minutes = last ? (num(last.minutesFromStart) || 0) + (num(last.dwellMinutes) || 0) + 60 : 0;
  return [
    ...rows,
    {
      key: stop.id,
      stopId: stop.id,
      stopName: stop.name,
      city: stop.city,
      isTerminal: stop.terminalId !== null,
      minutesFromStart: String(minutes),
      dwellMinutes: '0',
      fareFromStart: last ? '' : '0',
      boardingAllowed: true,
      alightingAllowed: true,
    },
  ];
}

/** "Generar vuelta invirtiendo la ida" over the saved outbound stops. */
export function reversedRows(outbound: readonly RouteStop[]): EditorRow[] {
  const byStop = new Map(rowsFromRoute(outbound).map((r) => [r.stopId, r]));
  const rules = reverseRouteStops(
    outbound.map((s) => ({ ...s, fareFromStart: Number(s.fareFromStart) })),
  );
  return rules.map((r) => ({
    ...byStop.get(r.stopId)!,
    minutesFromStart: String(r.minutesFromStart),
    dwellMinutes: String(r.dwellMinutes),
    fareFromStart: String(r.fareFromStart),
    boardingAllowed: r.boardingAllowed,
    alightingAllowed: r.alightingAllowed,
  }));
}

export interface FareCell {
  toKey: string;
  price: number | null;
}

/**
 * Price matrix by segment (docs/DESIGN.md §5.8): fare(to) − fare(from) for every stop where
 * one can board and a later stop where one can alight; null where it does not apply.
 */
export function fareMatrix(rows: readonly EditorRow[]): { fromKey: string; cells: FareCell[] }[] {
  return rows.slice(0, -1).map((from, i) => ({
    fromKey: from.key,
    cells: rows.slice(1).map((to, j) => {
      const applies = j + 1 > i && from.boardingAllowed && to.alightingAllowed;
      const a = num(from.fareFromStart);
      const b = num(to.fareFromStart);
      return {
        toKey: to.key,
        price: applies && Number.isFinite(a) && Number.isFinite(b) ? segmentFare(a, b) : null,
      };
    }),
  }));
}
