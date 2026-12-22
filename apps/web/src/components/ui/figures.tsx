import { type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface Figure {
  label: string;
  value: ReactNode;
  /** One short line under the value. */
  note?: ReactNode;
}

/**
 * Figures of the day (docs/DESIGN.md §4.4): one band split in cells, never separate cards.
 * Two columns up to lg, then one row where each cell is at least as wide as its value.
 */
export function Figures({ items, className }: { items: Figure[]; className?: string }) {
  return (
    <dl
      style={{ '--figures': items.length } as CSSProperties}
      className={cn(
        'fade-in grid grid-cols-2 overflow-hidden rounded-lg border border-rule bg-paper lg:grid-cols-[repeat(var(--figures),minmax(min-content,1fr))]',
        className,
      )}
    >
      {items.map((f) => (
        <div
          key={f.label}
          className="flex min-w-0 flex-col gap-1 border-rule px-5 py-4 max-lg:border-b max-lg:odd:border-r lg:border-l lg:first:border-l-0"
        >
          <dt className="label-caps">{f.label}</dt>
          <dd className="tabular font-display text-[34px] leading-none font-bold whitespace-nowrap text-ink">
            {f.value}
          </dd>
          {f.note ? <dd className="text-[13px] text-ink-3">{f.note}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
