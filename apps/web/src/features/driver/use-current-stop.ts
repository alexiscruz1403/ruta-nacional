'use client';

import { useCallback, useState } from 'react';

const key = (tripId: string) => `bl:driver-stop:${tripId}`;

function read(tripId: string): number | null {
  if (typeof window === 'undefined') return null;
  const value = Number(window.localStorage.getItem(key(tripId)));
  return Number.isInteger(value) && value > 0 ? value : null;
}

/**
 * Stop where the driver is standing, shared by Pasajeros and Escanear and kept per trip on the
 * device. Until trips can be started (stage 7) the driver picks it. Falls back to the first stop.
 */
export function useCurrentStop(
  tripId: string,
  stopOrders: readonly number[],
): [number | null, (stopOrder: number) => void] {
  const [stored, setStored] = useState(() => read(tripId));
  const set = useCallback(
    (stopOrder: number) => {
      window.localStorage.setItem(key(tripId), String(stopOrder));
      setStored(stopOrder);
    },
    [tripId],
  );
  const current = stored !== null && stopOrders.includes(stored) ? stored : (stopOrders[0] ?? null);
  return [current, set];
}
