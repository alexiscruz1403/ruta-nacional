import { type Random } from './random';

/** The box office opens from 8 to 21. */
export const BOX_OFFICE_HOURS = { from: 8, to: 21 } as const;

/** How busy online sales are at each hour in Argentina: 1 at the busiest, never zero. */
const ONLINE_BY_HOUR = [
  0.25, 0.12, 0.08, 0.06, 0.06, 0.08, 0.15, 0.3, 0.5, 0.7, 0.85, 0.9, 0.8, 0.75, 0.75, 0.8, 0.85,
  0.9, 0.95, 1, 1, 0.95, 0.75, 0.45,
] as const;

/** Argentina is at UTC-3 all year. Intl would do, but the seed asks this a million times. */
export const hourInBuenosAires = (at: Date): number => (at.getUTCHours() + 21) % 24;

export const onlinePace = (at: Date): number => ONLINE_BY_HOUR[hourInBuenosAires(at)] ?? 0.5;

export function isBoxOfficeOpen(at: Date): boolean {
  const hour = hourInBuenosAires(at);
  return hour >= BOX_OFFICE_HOURS.from && hour < BOX_OFFICE_HOURS.to;
}

/** The furthest ahead anybody buys, in days. */
export const MAX_LEAD_DAYS = 25;

/**
 * How long before the departure a seat is sold: most people buy in the last days. The share of
 * a trip's sales already made `days` before it leaves is 1 - (days / 25)^(1/3).
 */
export const saleLeadMs = (random: Random): number => MAX_LEAD_DAYS * 86_400_000 * random() ** 3;

export const soldShare = (msToDeparture: number): number =>
  1 - Math.min(1, Math.max(0, msToDeparture) / (MAX_LEAD_DAYS * 86_400_000)) ** (1 / 3);
