import { z } from 'zod';

/** Every date is stored in UTC and shown in Argentina (SPEC RNF16). */
export const TIME_ZONE = 'America/Argentina/Buenos_Aires';

const DAY_MS = 86_400_000;

/** Calendar day (YYYY-MM-DD) in Argentina for an instant. */
export function dateInBuenosAires(at: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(at);
}

/** Wall clock time (HH:MM, 24 h) in Argentina for an instant. */
export function timeInBuenosAires(at: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);
}

/** Whole days from `from` to `to`, both YYYY-MM-DD. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** `2026-12-31` + 1 → `2027-01-01`. */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** ISO weekday of a calendar day: Monday = 0 … Sunday = 6. */
export function weekdayOf(day: string): number {
  return (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/** `07:30` → 450. */
export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h! * 60 + m!;
}

/** 450 → `07:30`. Wraps past midnight. */
export function minutesToTime(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Offset of the zone at an instant, in minutes (Argentina: −180). */
function zoneOffsetMinutes(at: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(at));
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return Math.round((asUtc - Math.floor(at / 1000) * 1000) / 60_000);
}

/** Instant of a wall clock day and time in Argentina: (`2026-12-24`, `06:00`) → 09:00Z. */
export function zonedToUtc(day: string, time: string): Date {
  const guess = Date.parse(`${day}T${time}:00Z`);
  // Two passes so a zone with DST would also land on the right offset.
  let at = guess - zoneOffsetMinutes(guess) * 60_000;
  at = guess - zoneOffsetMinutes(at) * 60_000;
  return new Date(at);
}

export const dateSchema = (label: string) =>
  z.iso.date({ error: `Ingresá ${label} con el formato AAAA-MM-DD.` });

export const timeSchema = (label: string) =>
  z
    .string({ error: `Ingresá ${label}.` })
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, `Ingresá ${label} con el formato HH:MM.`);
