import { TIME_ZONE } from '@boleteria/shared';

export type CsvCell = string | number | null | undefined;

const SEPARATOR = ';';
const NEEDS_QUOTES = /[";\r\n]/;
/** Spreadsheets run cells that start like a formula; text from users must never do that. */
const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value: CsvCell): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value).replace('.', ',');
  let text = FORMULA_START.test(value) ? `'${value}` : value;
  if (NEEDS_QUOTES.test(text)) text = `"${text.replaceAll('"', '""')}"`;
  return text;
}

/**
 * CSV for Excel in Spanish (Argentina): UTF-8 with BOM, `;` between cells, decimal comma
 * and CRLF line ends.
 */
export function toCsv(headers: readonly string[], rows: readonly CsvCell[][]): Buffer {
  const lines = [headers, ...rows].map((r) => r.map(cell).join(SEPARATOR));
  return Buffer.from(`\uFEFF${lines.join('\r\n')}\r\n`, 'utf8');
}

/** `52300.5` or `"52300.50"` → `52300,50`: a number cell, without thousands separator. */
export function csvMoney(amount: string | number): string {
  return Number(amount).toFixed(2).replace('.', ',');
}

/** Ratio as a whole percent number (0.456 → 46). */
export const csvPercent = (ratio: number): number => Math.round(ratio * 100);

const dateTime = new Intl.DateTimeFormat('es-AR', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Instant shown in Argentina: `24/12/2026 06:00`. */
export function csvDateTime(at: Date | string): string {
  return dateTime.format(new Date(at)).replace(',', '');
}

/** `2026-12-24` → `24/12/2026`. */
export function csvDate(day: string): string {
  const [y, m, d] = day.split('-');
  return `${d}/${m}/${y}`;
}
