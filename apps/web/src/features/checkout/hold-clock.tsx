'use client';

import { Clock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatCountdown } from '@/lib/format';
import { cn } from '@/lib/utils';

const ANNOUNCE_AT = [300, 120, 60] as const;

function secondsLeft(expiresAt: string): number {
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 1000));
}

/**
 * Hold clock (docs/DESIGN.md §5.3): counts from the server's `expiresAt`. Yellow under two
 * minutes; announced at 5, 2 and 1 minutes; calls `onExpire` once at zero.
 */
export function HoldClock({ expiresAt, onExpire }: { expiresAt: string; onExpire(): void }) {
  const [left, setLeft] = useState(() => secondsLeft(expiresAt));
  const [announcement, setAnnouncement] = useState('');
  const expired = useRef(false);
  const onExpireRef = useRef(onExpire);
  useEffect(() => {
    onExpireRef.current = onExpire;
  });

  // A new hold restarts the count (adjusted while rendering).
  const [counting, setCounting] = useState(expiresAt);
  if (counting !== expiresAt) {
    setCounting(expiresAt);
    setLeft(secondsLeft(expiresAt));
  }

  useEffect(() => {
    expired.current = false;
    let previous = secondsLeft(expiresAt);
    const tick = () => {
      const now = secondsLeft(expiresAt);
      const crossed = ANNOUNCE_AT.find((mark) => previous > mark && now <= mark);
      if (crossed) {
        const minutes = crossed / 60;
        setAnnouncement(
          `Te ${minutes === 1 ? 'queda 1 minuto' : `quedan ${minutes} minutos`} de reserva.`,
        );
      }
      previous = now;
      setLeft(now);
      if (now === 0 && !expired.current) {
        expired.current = true;
        onExpireRef.current();
      }
    };
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [expiresAt]);

  const urgent = left < 120;
  return (
    <div className="flex items-center gap-3 rounded-lg bg-shell px-4 py-3 text-on-shell">
      <Clock aria-hidden className={cn('size-6 shrink-0', urgent && 'text-signal')} />
      <div
        role="timer"
        aria-label={`Reserva: quedan ${formatCountdown(left)} minutos`}
        className={cn(
          'font-display text-[30px] font-bold leading-none tabular',
          urgent && 'text-signal',
        )}
      >
        {formatCountdown(left)}
      </div>
      <p className="text-[13px] leading-tight text-on-shell-2">tus asientos quedan reservados</p>
      <p aria-live="assertive" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
