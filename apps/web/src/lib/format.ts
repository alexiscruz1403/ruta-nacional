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

/** "1 vehículo", "3 vehículos". Pass the plural when it is not singular + "s". */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}
