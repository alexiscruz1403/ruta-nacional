import { type TimelineStop, type TripStatus, type TripTimeline } from '@boleteria/shared';
import { Clock, CircleCheck, Forward } from 'lucide-react';
import { StatusTag } from '@/components/ui/status-tag';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Up to this many minutes late still counts as on time. */
const ON_TIME_MINUTES = 5;

/** "En horario" or "12 min de demora" (icon + text, docs/DESIGN.md §4.3). */
export function DelayTag({ minutes }: { minutes: number }) {
  return minutes > ON_TIME_MINUTES ? (
    <StatusTag tone="warn" icon={Clock}>
      {`${minutes} min de demora`}
    </StatusTag>
  ) : (
    <StatusTag tone="ok" icon={CircleCheck}>
      En horario
    </StatusTag>
  );
}

function delayText(minutes: number): string {
  if (minutes > 0) return `+${minutes} min`;
  if (minutes < 0) return `${minutes} min`;
  return 'en hora';
}

/** Time column of a stop: actual time and delay once reached, else scheduled or estimated. */
export function StopTimes({ stop, status }: { stop: TimelineStop; status: TripStatus }) {
  if (stop.skipped) {
    return (
      <span className="flex items-center gap-1 text-[13px] text-ink-3">
        <Forward aria-hidden className="size-4" />
        Sin parar
      </span>
    );
  }
  if (stop.actualArrival) {
    const late = (stop.delayMinutes ?? 0) > ON_TIME_MINUTES;
    return (
      <span className="flex flex-col items-end">
        <b className="font-display text-[18px] font-bold tabular">
          {formatTime(stop.actualArrival)}
        </b>
        <span className={cn('text-[13px] tabular', late ? 'text-warn' : 'text-ink-3')}>
          {delayText(stop.delayMinutes ?? 0)}
        </span>
      </span>
    );
  }
  const moved = stop.estimatedArrival !== stop.scheduledArrival && status === 'IN_PROGRESS';
  return (
    <span className="flex flex-col items-end">
      <b className="font-display text-[18px] font-bold tabular">
        {formatTime(moved ? stop.estimatedArrival : stop.scheduledArrival)}
      </b>
      {moved ? (
        <span className="text-[13px] text-ink-3 tabular">
          estimada, era {formatTime(stop.scheduledArrival)}
        </span>
      ) : null}
    </span>
  );
}

/**
 * Estimated vs. actual table of the back office (Seguimiento tab): one row per stop with the
 * scheduled time, the actual arrival and departure and the delay.
 */
export function TimelineTable({ timeline }: { timeline: TripTimeline }) {
  return (
    <ol className="flex flex-col">
      {timeline.stops.map((s) => {
        const here = s.stopOrder === timeline.currentStopOrder;
        return (
          <li
            key={s.routeStopId}
            aria-current={here ? 'location' : undefined}
            className="grid grid-cols-[16px_1fr_auto] items-center gap-x-3 gap-y-1 border-t border-rule px-4 py-3 first:border-t-0 sm:grid-cols-[16px_1fr_repeat(3,minmax(88px,auto))]"
          >
            <span
              aria-hidden
              className={cn(
                'size-3 rounded-full border-2 border-act',
                (s.actualArrival || s.skipped) && 'bg-act',
                here && 'size-4 border-signal bg-signal',
              )}
            />
            <span className="min-w-0">
              <b className="block truncate">{s.name}</b>
              <span className="text-[13px] text-ink-3">{s.city}</span>
            </span>
            <span className="hidden text-right text-[13px] text-ink-3 sm:block">
              Programada
              <b className="block text-[15px] text-ink tabular">{formatTime(s.scheduledArrival)}</b>
            </span>
            <span className="hidden text-right text-[13px] text-ink-3 sm:block">
              Salió
              <b className="block text-[15px] text-ink tabular">
                {s.actualDeparture ? formatTime(s.actualDeparture) : '—'}
              </b>
            </span>
            <StopTimes stop={s} status={timeline.status} />
          </li>
        );
      })}
    </ol>
  );
}
