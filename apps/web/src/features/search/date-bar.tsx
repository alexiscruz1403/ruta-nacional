'use client';

import { type SearchDay } from '@boleteria/shared';
import { formatDayShort, formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { SearchLink } from './search-navigation';

/** Six days with the lowest price, the current one filled (docs/DESIGN.md §5.5). */
export function DateBar({
  days,
  current,
  hrefs,
}: {
  days: SearchDay[];
  current: string;
  /** Search URL of each day, by date. */
  hrefs: Record<string, string>;
}) {
  return (
    <nav aria-label="Otras fechas" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-2 sm:grid sm:min-w-0 sm:grid-cols-6">
        {days.map((d) => {
          const href = hrefs[d.date] ?? '#';
          const active = d.date === current;
          return (
            <li key={d.date}>
              <SearchLink
                href={href}
                aria-current={d.date === current ? 'date' : undefined}
                className={cn(
                  'flex w-28 flex-col rounded-md border px-3 py-2 transition-colors duration-[var(--dur-1)] sm:w-auto',
                  active
                    ? 'border-act bg-act text-on-act'
                    : 'border-rule-2 bg-paper hover:border-ink-3',
                )}
              >
                <span className="font-semibold">{formatDayShort(d.date)}</span>
                <span className={cn('text-[13px]', active ? 'text-on-act' : 'text-ink-3')}>
                  {d.fromPrice ? `desde ${formatMoney(d.fromPrice)}` : 'Sin lugar'}
                </span>
              </SearchLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
