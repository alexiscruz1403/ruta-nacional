'use client';

import { ArrowLeft, LoaderCircle } from 'lucide-react';
import Link, { useLinkStatus } from 'next/link';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const STEPS = ['Viaje', 'Tramo y asientos', 'Pasajeros', 'Resumen y pago'] as const;

type Step = 1 | 2 | 3 | 4;

/**
 * Purchase steps (docs/DESIGN.md §5.4): numbered circles, done with a check, current filled.
 * A done step with an href is a link back to it; what the buyer entered is kept.
 */
export function PurchaseSteps({
  current,
  hrefs = {},
}: {
  current: Step;
  hrefs?: Partial<Record<Exclude<Step, 4>, string>>;
}) {
  return (
    <ol aria-label="Pasos de la compra" className="flex flex-wrap items-center gap-x-2 gap-y-2">
      {STEPS.map((label, i) => {
        const n = (i + 1) as Step;
        const done = n < current;
        const now = n === current;
        const href = done && n !== 4 ? hrefs[n as Exclude<Step, 4>] : undefined;
        const content = (
          <>
            <span
              className={cn(
                'grid size-7 shrink-0 place-items-center rounded-full border-2 font-display text-[15px] font-bold',
                now && 'border-act bg-act text-on-act',
                done && 'border-act text-act',
                done && href && 'group-hover:bg-act group-hover:text-on-act',
                !now && !done && 'border-rule-2 text-ink-3',
              )}
            >
              {done ? <Check /> : n}
            </span>
            <span
              className={cn(
                'font-semibold',
                now ? 'text-ink' : 'text-ink-3',
                href && 'text-act group-hover:underline',
                !now && 'max-sm:sr-only',
              )}
            >
              {label}
              {done ? <span className="sr-only"> (listo)</span> : null}
            </span>
          </>
        );
        return (
          <li
            key={label}
            aria-current={now ? 'step' : undefined}
            className="flex items-center gap-2 text-[13px]"
          >
            {i > 0 ? <span aria-hidden className="h-0.5 w-4 bg-rule-2 sm:w-8" /> : null}
            {href ? (
              <Link
                href={href}
                aria-label={`Volver a ${label}`}
                className="group flex items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-act"
              >
                {content}
              </Link>
            ) : (
              content
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** The steps and, when there is a previous step, the button back to it. */
export function StepsBar({
  current,
  hrefs,
  back,
}: {
  current: Step;
  hrefs?: Partial<Record<Exclude<Step, 4>, string>>;
  back?: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <PurchaseSteps current={current} hrefs={hrefs} />
      {back ? <StepBack href={back} /> : null}
    </div>
  );
}

/** "Volver al paso anterior": keeps what was entered (the hold and the passengers too). */
export function StepBack({ href, className }: { href: string; className?: string }) {
  return (
    <Button asChild variant="line" className={className}>
      <Link href={href}>
        <StepBackLabel />
      </Link>
    </Button>
  );
}

function StepBackLabel() {
  const { pending } = useLinkStatus();
  return (
    <>
      {pending ? (
        <LoaderCircle aria-hidden className="animate-spin !size-4" />
      ) : (
        <ArrowLeft aria-hidden />
      )}
      Volver al paso anterior
    </>
  );
}

function Check() {
  return (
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
  );
}
