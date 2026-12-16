import { type ReactNode } from 'react';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface AsideLine {
  label: ReactNode;
  value: ReactNode;
}

/**
 * Side summary (docs/DESIGN.md §3.3): detail lines and the total with a 2 px top border, then
 * the step's actions. `CheckoutGrid` places it and makes it sticky.
 */
export function PurchaseAside({
  title,
  lines,
  total,
  children,
  className,
}: {
  title: ReactNode;
  lines: AsideLine[];
  total: string | null;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <aside
      aria-label="Resumen de la compra"
      className={cn('flex flex-col gap-3 rounded-lg border border-rule bg-paper p-5', className)}
    >
      <div>{title}</div>
      {lines.length > 0 ? (
        <dl className="flex flex-col gap-2 text-[15px]">
          {lines.map((l, i) => (
            <div key={i} className="flex justify-between gap-4">
              <dt className="text-ink-2">{l.label}</dt>
              <dd className="text-right tabular">{l.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <div className="flex items-baseline justify-between gap-4 border-t-2 border-ink pt-3">
        <span className="font-semibold">Total</span>
        <span className="font-display text-[28px] font-bold tabular">
          {formatMoney(total ?? 0)}
        </span>
      </div>
      {children ? <div className="flex flex-col gap-2 pt-1">{children}</div> : null}
    </aside>
  );
}
