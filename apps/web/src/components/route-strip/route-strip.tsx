import { cn } from '@/lib/utils';

export interface StripStop {
  key: string;
  name: string;
  /** Second line under the name: a time or an offset from the origin. */
  detail?: string;
  isTerminal?: boolean;
}

/**
 * Route strip, static mode (docs/DESIGN.md §5.1): the route as a line with its stops in order.
 * The pick mode with the passenger segment arrives with the purchase flow.
 */
export function RouteStrip({
  stops,
  label,
  className,
}: {
  stops: StripStop[];
  label: string;
  className?: string;
}) {
  if (stops.length === 0) return null;
  return (
    <div role="img" aria-label={label} className={cn('overflow-x-auto pb-1', className)}>
      <ol className="flex min-w-max">
        {stops.map((s, i) => {
          const first = i === 0;
          const last = i === stops.length - 1;
          return (
            <li key={s.key} className="flex w-28 shrink-0 flex-col items-center text-center">
              <div className="relative flex h-4 w-full items-center justify-center">
                <span
                  aria-hidden
                  className={cn(
                    'absolute top-1/2 h-1 -translate-y-1/2 bg-act',
                    first ? 'left-1/2 right-0' : last ? 'right-1/2 left-0' : 'inset-x-0',
                    stops.length === 1 && 'hidden',
                  )}
                />
                <span
                  aria-hidden
                  className={cn(
                    'relative size-4 rounded-full border-[3px] border-act',
                    first || last || s.isTerminal ? 'bg-act' : 'bg-paper',
                  )}
                />
              </div>
              <span className="mt-2 line-clamp-2 px-1 text-[13px] leading-tight font-semibold">
                {s.name}
              </span>
              {s.detail ? (
                <span className="font-display text-[14px] text-ink-2 tabular">{s.detail}</span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
