'use client';

import { WEEKDAYS, hasDay, toggleDay } from '@boleteria/shared';
import { cn } from '@/lib/utils';

/**
 * Seven toggle buttons `L M X J V S D` that keep a bit mask, Monday = bit 0
 * (docs/DESIGN.md §4.2).
 */
export function DaysPicker({
  value,
  onChange,
  invalid,
  describedBy,
}: {
  value: number;
  onChange(mask: number): void;
  invalid?: boolean;
  describedBy?: string;
}) {
  return (
    <div
      role="group"
      aria-label="Días de la semana"
      aria-describedby={describedBy}
      className="flex flex-wrap gap-1.5"
    >
      {WEEKDAYS.map((d, i) => {
        const on = hasDay(value, i);
        return (
          <button
            key={d.short}
            type="button"
            aria-pressed={on}
            aria-label={d.name}
            title={d.name}
            onClick={() => onChange(toggleDay(value, i))}
            className={cn(
              'size-10 rounded-md border font-display text-[16px] font-bold transition-colors duration-[var(--dur-1)]',
              on
                ? 'border-act bg-act text-on-act'
                : 'border-rule-2 bg-paper text-ink-2 hover:border-ink-3 hover:text-ink',
              invalid && !on && 'border-bad',
            )}
          >
            {d.short}
          </button>
        );
      })}
    </div>
  );
}
