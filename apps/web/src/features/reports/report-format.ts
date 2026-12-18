import { toPercent } from '@boleteria/shared';
import { formatMoney } from '@/lib/format';

const compact = new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 });

/** Axis ticks: `$ 1,2 M`. */
export const formatMoneyAxis = (value: number): string => `$ ${compact.format(value)}`;

/** `46 %`. */
export const formatPercent = (ratio: number): string => `${toPercent(ratio)} %`;

/** `4,5 min`. */
export const formatMinutes = (minutes: number): string =>
  `${minutes.toLocaleString('es-AR', { maximumFractionDigits: 1 })} min`;

/** Money from the API (string with 2 decimals) for charts. */
export const moneyValue = (amount: string): number => Number(amount);

export { formatMoney };
