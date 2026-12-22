'use client';

import { type DeckSize, SEAT_TYPE_LABELS, type SeatState, type TripSeat } from '@boleteria/shared';
import { useMemo, useState } from 'react';
import { Segmented } from '@/components/ui/segmented';
import { useMediaQuery } from '@/lib/use-media-query';
import { TabFade } from '@/components/ui/tab-fade';
import { cn } from '@/lib/utils';
import { seatClassName } from './seat';
import { SeatGrid } from './seat-grid';

const STATE_WORDS: Record<SeatState, string> = {
  FREE: 'libre',
  HELD: 'en reserva',
  SOLD: 'vendido en este tramo',
};

interface SeatMapProps {
  decks: DeckSize[];
  seats: TripSeat[];
  selected: ReadonlySet<number>;
  onToggle?(seat: number): void;
  /** Seats that were just taken by someone else: they shake with a red border. */
  conflict?: ReadonlySet<number>;
  className?: string;
}

/**
 * Seat map for a segment (docs/DESIGN.md §5.2): horizontal on desktop (front on the left),
 * vertical up to 720 px. Each seat is a button with `aria-pressed`; held and sold seats are
 * announced and cannot be picked. Decks are chosen with a segmented control.
 */
export function SeatMap({ decks, seats, selected, onToggle, conflict, className }: SeatMapProps) {
  const vertical = useMediaQuery('(max-width: 720px)');
  const [deck, setDeck] = useState(1);
  const byPosition = useMemo(
    () => new Map(seats.map((s) => [`${s.deck}-${s.row}-${s.col}`, s])),
    [seats],
  );
  // Show the deck of a conflicting seat (adjusted while rendering, not in an effect).
  const [shownConflict, setShownConflict] = useState(conflict);
  if (conflict !== shownConflict) {
    setShownConflict(conflict);
    const first = seats.find((s) => conflict?.has(s.number));
    if (first) setDeck(first.deck);
  }
  const size = decks[deck - 1] ?? decks[0];
  if (!size) return null;

  return (
    <div className={cn('flex flex-col items-center gap-4', className)}>
      {decks.length > 1 ? (
        <Segmented
          label="Piso"
          value={String(deck)}
          onChange={(v) => setDeck(Number(v))}
          options={decks.map((_, i) => ({
            value: String(i + 1),
            label: i === 0 ? 'Planta baja' : 'Planta alta',
          }))}
        />
      ) : null}
      <TabFade value={String(deck)} className="max-w-full overflow-x-auto pb-2">
        <SeatGrid
          rows={size.rows}
          cols={size.cols}
          cell={42}
          orientation={vertical ? 'vertical' : 'horizontal'}
          renderCell={(row, col) => {
            const seat = byPosition.get(`${deck}-${row}-${col}`);
            if (!seat) return <span aria-hidden />;
            return (
              <SeatButton
                seat={seat}
                selected={selected.has(seat.number)}
                conflict={conflict?.has(seat.number) ?? false}
                onToggle={onToggle}
              />
            );
          }}
        />
      </TabFade>
      <SeatLegend choosing={!!onToggle} />
    </div>
  );
}

function SeatButton({
  seat,
  selected,
  conflict,
  onToggle,
}: {
  seat: TripSeat;
  selected: boolean;
  conflict: boolean;
  onToggle?(seat: number): void;
}) {
  const unavailable = seat.state !== 'FREE';
  const state = selected ? 'elegido' : STATE_WORDS[seat.state];
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-disabled={unavailable || !onToggle || undefined}
      aria-label={`Asiento ${seat.number}, ${SEAT_TYPE_LABELS[seat.type].toLowerCase()}, ${state}`}
      data-state={seat.state}
      onClick={() => {
        if (!unavailable) onToggle?.(seat.number);
      }}
      className={cn(
        seatClassName(seat.type, selected),
        'size-[42px] border-2',
        seat.state === 'FREE' &&
          !selected &&
          onToggle &&
          'hover:border-act hover:text-ink active:scale-95',
        seat.state === 'HELD' &&
          'cursor-not-allowed border-dashed border-rule-2 bg-paper text-ink-3',
        seat.state === 'SOLD' &&
          'cursor-not-allowed border-paper-2 bg-paper-2 text-transparent before:hidden',
        conflict && 'animate-[seat-conflict_900ms_var(--ease)]',
      )}
    >
      {seat.number}
      {seat.state === 'SOLD' ? (
        <span aria-hidden className="absolute inset-0 m-auto h-0.5 w-3.5 -rotate-45 bg-ink-3" />
      ) : null}
    </button>
  );
}

/** Always below the map (docs/DESIGN.md §5.2). A read-only map has no "Tu elección". */
export function SeatLegend({ choosing = true }: { choosing?: boolean }) {
  const item = 'inline-flex items-center gap-2';
  const box = 'relative inline-block size-4 rounded-[4px] border-2';
  return (
    <ul className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-[13px] text-ink-2">
      <li className={item}>
        <span aria-hidden className={cn(box, 'border-rule-2 bg-paper')} />
        Libre
      </li>
      {choosing ? (
        <li className={item}>
          <span aria-hidden className={cn(box, 'border-act bg-act')} />
          Tu elección
        </li>
      ) : null}
      <li className={item}>
        <span aria-hidden className={cn(box, 'border-dashed border-rule-2 bg-paper')} />
        En reserva
      </li>
      <li className={item}>
        <span aria-hidden className={cn(box, 'border-paper-2 bg-paper-2')}>
          <span className="absolute inset-0 m-auto h-0.5 w-2.5 -rotate-45 bg-ink-3" />
        </span>
        Vendido en este tramo
      </li>
    </ul>
  );
}
