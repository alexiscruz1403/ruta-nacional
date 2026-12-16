/** Money is handled in cents so decimal strings never go through float math (SPEC RNF17). */
export const toCents = (amount: string | number): number => Math.round(Number(amount) * 100);

export const fromCents = (cents: number): string => (cents / 100).toFixed(2);

/** `percent` % of an amount, rounded to the cent. */
export function percentOf(amount: string | number, percent: number): string {
  return fromCents(Math.round((toCents(amount) * percent) / 100));
}

export function sumMoney(amounts: readonly (string | number)[]): string {
  return fromCents(amounts.reduce<number>((acc, a) => acc + toCents(a), 0));
}

/** Decimal string with up to two decimals, as typed in a form ("1500", "1500,5", "1500.50"). */
export const MONEY_PATTERN = /^\d{1,10}(?:[.,]\d{1,2})?$/;

export function parseMoney(value: string): string | null {
  const v = value.trim();
  return MONEY_PATTERN.test(v) ? fromCents(toCents(v.replace(',', '.'))) : null;
}
