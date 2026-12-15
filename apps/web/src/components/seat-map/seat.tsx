import { type SeatType } from '@boleteria/shared';
import { type ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * Seat shape (docs/DESIGN.md §2.4, §5.2): backrest radius; cama is rounder, tinted and
 * carries a headrest bar on top so it reads apart from semicama even without color;
 * especial has a yellow bottom line. Used by the layout editor and, later, the seat map.
 */
export function seatClassName(type: SeatType | null, selected = false): string {
  return cn(
    'relative grid place-items-center font-display text-[15px] font-bold tabular select-none',
    'border transition-colors duration-[var(--dur-1)]',
    type === null
      ? 'rounded-sm border-dashed border-rule bg-transparent text-ink-3'
      : selected
        ? 'border-act bg-act text-on-act'
        : type === 'CAMA'
          ? 'border-seat-cama bg-seat-cama-t text-ink'
          : 'border-rule-2 bg-paper text-ink-2',
    type === 'CAMA' ? 'rounded-[12px_12px_6px_6px]' : type ? 'rounded-[8px_8px_5px_5px]' : '',
    type === 'CAMA' &&
      cn(
        'pt-[14%] before:absolute before:inset-x-[18%] before:top-[10%] before:h-[12%] before:rounded-[3px]',
        selected ? 'before:bg-on-act/40' : 'before:bg-seat-cama',
      ),
    type === 'ESPECIAL' &&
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
