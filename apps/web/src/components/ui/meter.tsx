import { toPercent } from '@boleteria/shared';
import { cn } from '@/lib/utils';

/**
 * Occupancy meter (docs/DESIGN.md §4.4): a 72 px bar and `NN %`, in the first series; full
 * switches to the second series, in both themes.
 */
export function Meter({
  value,
  label,
  className,
}: {
  /** Ratio 0..1. */
  value: number;
  /** Accessible name, like "Ocupación". */
  label: string;
  className?: string;
}) {
  const percent = toPercent(value);
  const width = Math.min(100, Math.max(0, percent));
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <span
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`${percent} %`}
        className="relative h-2 w-[72px] shrink-0 overflow-hidden rounded-sm bg-paper-2"
      >
        <span
          className={cn(
            'absolute inset-y-0 left-0 rounded-sm',
            percent >= 100 ? 'bg-series-2' : 'bg-series-1',
          )}
          style={{ width: `${width}%` }}
        />
      </span>
      <span className="tabular w-11 text-right text-[13px] font-semibold text-ink-2">
        {percent} %
      </span>
    </span>
  );
}
