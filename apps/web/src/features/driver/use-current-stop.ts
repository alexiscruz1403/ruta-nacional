'use client';

import { useCallback, useState } from 'react';

const key = (tripId: string) => `bl:driver-stop:${tripId}`;

interface Stored {
  stop: number;
  /** Stop the trip control reported when the driver picked this one. */
  base: number | null;
}

function read(tripId: string): Stored | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = JSON.parse(window.localStorage.getItem(key(tripId)) ?? 'null') as Stored | null;
    return value && Number.isInteger(value.stop) && value.stop > 0 ? value : null;
  } catch {
    return null;
  }
}

/**
 * Stop where the driver is standing, shared by the trip, Pasajeros and Escanear. Once the trip
 * is in progress it comes from the trip control (`serverStop`); the driver may still look at
 * another stop, and that choice is kept on the device until the bus moves on. Falls back to the
 * first stop.
 */
export function useCurrentStop(
  tripId: string,
  stopOrders: readonly number[],
  serverStop: number | null = null,
): [number | null, (stopOrder: number) => void] {
  const [stored, setStored] = useState(() => read(tripId));
  const set = useCallback(
    (stopOrder: number) => {
      const value: Stored = { stop: stopOrder, base: serverStop };
      window.localStorage.setItem(key(tripId), JSON.stringify(value));
      setStored(value);
    },
    [tripId, serverStop],
  );
  const picked =
    stored !== null && stopOrders.includes(stored.stop) && stored.base === serverStop
      ? stored.stop
      : null;
  const current = picked ?? serverStop ?? stopOrders[0] ?? null;
  return [current, set];
}
