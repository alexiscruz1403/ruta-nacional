import { cn } from '@/lib/utils';

export interface StripStop {
  key: string;
  name: string;
  /** Second line under the name: a time or an offset from the origin. */
  detail?: string;
  isTerminal?: boolean;
}

interface RouteStripProps {
  stops: StripStop[];
  label: string;
  /**
   * The passenger's segment, as indexes into `stops`. Without it the whole route is drawn
   * active (editor, trip detail).
   */
  segment?: { from: number; to: number };
  /** `mini`: no times, small dots and names; fits in a row or a card (docs/DESIGN.md §5.1). */
  variant?: 'full' | 'mini';
  /** Pick mode: every stop is a button. */
  onPick?(index: number): void;
  canPick?(index: number): boolean;
  className?: string;
}

/**
 * Route strip (docs/DESIGN.md §5.1): the route as a line with its stops in order and the
 * passenger's segment highlighted. In pick mode each stop is a button with `aria-pressed`.
 */
export function RouteStrip({
  stops,
  label,
  segment,
  variant = 'full',
  onPick,
  canPick,
  className,
}: RouteStripProps) {
  if (stops.length === 0) return null;
  const from = segment?.from ?? 0;
  const to = segment?.to ?? stops.length - 1;
  const mini = variant === 'mini';
  const pick = Boolean(onPick);

  return (
    <div
      role={pick ? 'group' : 'img'}
      aria-label={label}
      className={cn(!mini && 'overflow-x-auto pb-1', className)}
    >
      <ol className={cn('flex', mini ? 'w-full' : 'min-w-max')}>
        {stops.map((s, i) => {
          const first = i === 0;
          const last = i === stops.length - 1;
          const end = i === from || i === to;
          const inside = i >= from && i <= to;
          const filled = segment ? end : first || last || Boolean(s.isTerminal);
          const enabled = !pick || (canPick?.(i) ?? true);

          const content = (
            <>
              <div
                className={cn(
                  'relative flex w-full items-center justify-center',
                  mini ? 'h-3' : 'h-4',
                )}
              >
                {!first ? (
                  <span
                    aria-hidden
                    className={cn(
                      'absolute top-1/2 left-0 right-1/2 -translate-y-1/2 transition-colors duration-[var(--dur-3)]',
                      mini ? 'h-[3px]' : 'h-1',
                      i > from && i <= to ? 'bg-act' : 'bg-rule-2',
                    )}
                  />
                ) : null}
                {!last ? (
                  <span
                    aria-hidden
                    className={cn(
                      'absolute top-1/2 right-0 left-1/2 -translate-y-1/2 transition-colors duration-[var(--dur-3)]',
                      mini ? 'h-[3px]' : 'h-1',
                      i >= from && i < to ? 'bg-act' : 'bg-rule-2',
                    )}
                  />
                ) : null}
                <span
                  aria-hidden
                  className={cn(
                    'relative rounded-full transition-[background-color,border-color,transform] duration-[var(--dur-2)]',
                    mini ? 'size-3 border-2' : 'size-4 border-[3px]',
                    inside ? 'border-act' : 'border-rule-2',
                    filled ? 'bg-act' : 'bg-paper',
                    segment && end && 'scale-115',
                  )}
                />
              </div>
              <span
                className={cn(
                  'mt-1.5 px-1 leading-tight',
                  mini
                    ? 'w-full truncate text-[11.5px] font-medium'
                    : 'line-clamp-2 text-[13px] font-semibold',
                  inside ? 'text-ink' : 'text-ink-3',
                )}
              >
                {s.name}
              </span>
              {/* A real space, so the button is named "stop time" with its visible text. */}
              {s.detail && !mini ? ' ' : null}
              {s.detail && !mini ? (
                <span
                  className={cn(
                    'font-display text-[14px] tabular',
                    inside ? 'text-ink-2' : 'text-ink-3',
                  )}
                >
                  {s.detail}
                </span>
              ) : null}
            </>
          );

          return (
            <li
              key={s.key}
              className={cn(
                'flex flex-col items-center text-center',
                mini ? 'min-w-0 flex-1' : 'w-28 shrink-0',
              )}
            >
              {pick ? (
                <button
                  type="button"
                  aria-pressed={end}
                  disabled={!enabled}
                  onClick={() => onPick?.(i)}
                  className={cn(
                    'flex w-full flex-col items-center rounded-md py-1 transition-colors duration-[var(--dur-1)] enabled:hover:bg-act-tint disabled:cursor-not-allowed',
                    // An end of the segment keeps its look even when it cannot be touched now.
                    !end && 'disabled:opacity-50',
                  )}
                >
                  {content}
                </button>
              ) : (
                content
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
