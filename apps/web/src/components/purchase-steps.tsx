import { cn } from '@/lib/utils';

const STEPS = ['Viaje', 'Tramo y asientos', 'Pasajeros', 'Resumen y pago'] as const;

/** Purchase steps (docs/DESIGN.md §5.4): numbered circles, done with a check, current filled. */
export function PurchaseSteps({ current }: { current: 1 | 2 | 3 | 4 }) {
  return (
    <ol aria-label="Pasos de la compra" className="flex flex-wrap items-center gap-x-2 gap-y-2">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const done = n < current;
        const now = n === current;
        return (
          <li
            key={label}
            aria-current={now ? 'step' : undefined}
            className="flex items-center gap-2 text-[13px]"
          >
            {i > 0 ? <span aria-hidden className="h-0.5 w-4 bg-rule-2 sm:w-8" /> : null}
            <span
              className={cn(
                'grid size-7 shrink-0 place-items-center rounded-full border-2 font-display text-[15px] font-bold',
                now && 'border-act bg-act text-on-act',
                done && 'border-act text-act',
                !now && !done && 'border-rule-2 text-ink-3',
              )}
            >
              {done ? (
                <svg aria-hidden viewBox="0 0 16 16" className="size-3.5">
                  <path
                    d="M3 8.5 6.5 12 13 4.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              ) : (
                n
              )}
            </span>
            <span
              className={cn(
                'font-semibold',
                now ? 'text-ink' : 'text-ink-3',
                !now && 'max-sm:sr-only',
              )}
            >
              {label}
              {done ? <span className="sr-only"> (listo)</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
