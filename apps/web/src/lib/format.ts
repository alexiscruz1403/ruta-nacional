/** Dates are shown in Argentina's time zone (SPEC RNF16, docs/DESIGN.md §2.3). */
const TZ = 'America/Argentina/Buenos_Aires';

const dateTime = new Intl.DateTimeFormat('es-AR', {
  timeZone: TZ,
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** `08/12 07:30` */
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso)).replace(',', '');
}

const time = new Intl.DateTimeFormat('es-AR', {
  timeZone: TZ,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const dayOf = new Intl.DateTimeFormat('en-CA', { timeZone: TZ });

/** `07:30` (docs/DESIGN.md §2.3). */
export function formatTime(iso: string): string {
  return time.format(new Date(iso));
}

/**
 * `del 17/12/2026` when the arrival lands on a later day (in Argentina) than the departure,
 * shown in small type under the time; null on the same day.
 */
export function arrivalDayNote(departureIso: string, arrivalIso: string): string | null {
  const arrivalDay = dayOf.format(new Date(arrivalIso));
  return arrivalDay === dayOf.format(new Date(departureIso))
    ? null
    : `del ${formatDate(arrivalDay)}`;
}

/** Arrival for running text: `08:45` or `08:45 del 17/12/2026`. */
export function formatArrivalText(departureIso: string, arrivalIso: string): string {
  const note = arrivalDayNote(departureIso, arrivalIso);
  return note ? `${formatTime(arrivalIso)} ${note}` : formatTime(arrivalIso);
}

const WEEKDAY_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MONTH_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

/** `Sáb 12 dic`, for a calendar day (docs/DESIGN.md §2.3, lists). */
export function formatDayShort(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  return `${WEEKDAY_SHORT[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]}`;
}

/** `08/12`, for a calendar day in tables. */
export function formatDayMonth(day: string): string {
  const [, m, d] = day.split('-');
  return `${d}/${m}`;
}

/** Calendar day without time zone shift: `2027-01-31` → `31/01/2027` (license expiry). */
export function formatDate(day: string): string {
  const [y, m, d] = day.split('-');
  return `${d}/${m}/${y}`;
}

const money = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

/** `$ 52.300` (docs/DESIGN.md §2.3). Cents only when there are any. */
export function formatMoney(amount: number | string): string {
  return `$ ${money.format(Number(amount))}`;
}

/** `10 h`, `5 h 30`, `45 min` (docs/DESIGN.md §2.3). */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
}

const COUNT = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });

/** Whole counts with thousands separators: `4.243`. */
export function formatCount(count: number): string {
  return COUNT.format(count);
}

/** "1 vehículo", "3 vehículos". Pass the plural when it is not singular + "s". */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${formatCount(count)} ${count === 1 ? singular : pluralForm}`;
}

const WEEKDAY_LONG = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTH_LONG = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** `sábado 12 de diciembre`, for a calendar day. */
export function formatDayLong(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  return `${WEEKDAY_LONG[d.getUTCDay()]} ${d.getUTCDate()} de ${MONTH_LONG[d.getUTCMonth()]}`;
}

/** Calendar day in Argentina of an instant: `2026-12-12`. */
export function dayOfInstant(iso: string): string {
  return dayOf.format(new Date(iso));
}

/** `L1 del sáb 12 dic a las 07:30` (docs/DESIGN.md §1, no "·" separators). */
export function describeDeparture(lineCode: string, iso: string): string {
  const [weekday = '', day = '', month = ''] = formatDayShort(dayOfInstant(iso)).split(' ');
  return `${lineCode} del ${weekday.toLowerCase()} ${day} ${month} a las ${formatTime(iso)}`;
}

/** `M:SS` for the hold clock. */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
