'use client';

import { onlineManager } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

const HEALTH_URL = '/api/v1/health';
const PROBE_MIN_MS = 2_000;
const PROBE_MAX_MS = 30_000;

/** Resolves when the API answers anything at all; rejects when it cannot be reached. */
async function askHealth(): Promise<void> {
  await fetch(HEALTH_URL, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
}

/**
 * Whether the app can reach the API. The browser's events only know about the network card: a
 * request that fails without an answer (a wifi without internet) also counts as offline, and
 * from then on the API is probed until it answers.
 */
export class ConnectionStore {
  private browserOnline: boolean;
  private reachable = true;
  private attempts = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    win: Window,
    private readonly probe: () => Promise<void> = askHealth,
  ) {
    this.browserOnline = win.navigator.onLine;
    win.addEventListener('online', () => {
      this.browserOnline = true;
      this.setReachable(true);
    });
    win.addEventListener('offline', () => {
      this.browserOnline = false;
      this.setReachable(true);
    });
  }

  get online(): boolean {
    return this.browserOnline && this.reachable;
  }

  /** A request ended without an answer. */
  failed(): void {
    if (this.browserOnline && this.reachable) this.setReachable(false);
  }

  /** The API answered, whatever it said. */
  answered(): void {
    if (this.browserOnline && !this.reachable) this.setReachable(true);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private setReachable(reachable: boolean) {
    this.reachable = reachable;
    this.attempts = 0;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!reachable) this.schedule();
    for (const listener of this.listeners) listener();
  }

  private schedule() {
    const wait = Math.min(PROBE_MIN_MS * 2 ** this.attempts++, PROBE_MAX_MS);
    const timer = setTimeout(() => {
      this.probe().then(
        () => this.answered(),
        () => {
          // Unless something else settled it meanwhile.
          if (this.timer === timer) this.schedule();
        },
      );
    }, wait);
    this.timer = timer;
  }
}

let store: ConnectionStore | null = null;

/** The one of this window. It also tells React Query when to pause and resume its queries. */
export function connection(): ConnectionStore {
  if (!store) {
    const created = new ConnectionStore(window);
    store = created;
    onlineManager.setEventListener((setOnline) =>
      created.subscribe(() => setOnline(created.online)),
    );
    onlineManager.setOnline(created.online);
  }
  return store;
}

const subscribe = (onChange: () => void) => connection().subscribe(onChange);

/** Whether the app can reach the API right now. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => connection().online,
    () => true,
  );
}
