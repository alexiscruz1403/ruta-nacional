/**
 * The purchase being checked out in this tab, so going back to the map (with the step buttons
 * or the browser's back button) finds the hold and shows its seats as the buyer's own.
 * sessionStorage: one tab, gone when it closes; the server still decides through the cookie.
 */
const KEY = 'boleteria:active-hold';

export interface ActiveHold {
  code: string;
  tripId: string;
}

export function readActiveHold(): ActiveHold | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<ActiveHold>;
    return typeof value.code === 'string' && typeof value.tripId === 'string'
      ? { code: value.code, tripId: value.tripId }
      : null;
  } catch {
    return null;
  }
}

export function saveActiveHold(hold: ActiveHold): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(hold));
  } catch {
    // Private mode or full storage: going back just starts without the hold.
  }
}

/** Forgets the hold, only if it is still the given one (another tab may have replaced it). */
export function clearActiveHold(code?: string): void {
  try {
    if (!code || readActiveHold()?.code === code) sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

const draftKey = (code: string) => `boleteria:passengers:${code}`;

/** What was typed on the passengers step and not saved yet, by purchase. */
export function readPassengersDraft<T>(code: string): T | null {
  try {
    const raw = sessionStorage.getItem(draftKey(code));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function savePassengersDraft(code: string, value: unknown): void {
  try {
    sessionStorage.setItem(draftKey(code), JSON.stringify(value));
  } catch {
    // Not kept: the saved passengers still come from the server.
  }
}

export function clearPassengersDraft(code: string): void {
  try {
    sessionStorage.removeItem(draftKey(code));
  } catch {
    // Nothing to clear.
  }
}
