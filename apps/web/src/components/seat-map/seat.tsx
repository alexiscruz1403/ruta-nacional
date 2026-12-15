import { type SeatType } from '@boleteria/shared';
import { type ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * Seat shape (docs/DESIGN.md §2.4, §5.2): backrest radius, cama more rounded,
 * ejecutivo with a yellow bottom line. Used by the layout editor and, later, the seat map.
 */
export function seatClassName(type: SeatType | null, selected = false): string {
  return cn(
    'relative grid place-items-center font-display text-[15px] font-bold tabular select-none',
    'border transition-colors duration-[var(--dur-1)]',
    type === null
      ? 'rounded-sm border-dashed border-rule bg-transparent text-ink-3'
      : selected
        ? 'border-act bg-act text-on-act'
        : 'border-rule-2 bg-paper text-ink-2',
    type === 'CAMA' ? 'rounded-[12px_12px_6px_6px]' : type ? 'rounded-[8px_8px_5px_5px]' : '',
    type === 'EJECUTIVO' &&
      'after:absolute after:inset-x-1.5 after:bottom-1 after:h-[3px] after:rounded-full after:bg-signal',
  );
}

export function SeatBox({
  type,
  number,
  className,
  ...props
}: { type: SeatType | null; number?: number } & ComponentProps<'span'>) {
  return (
    <span className={cn(seatClassName(type), 'size-[42px]', className)} {...props}>
      {number}
    </span>
  );
}
