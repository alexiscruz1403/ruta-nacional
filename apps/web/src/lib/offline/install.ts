'use client';

import { useSyncExternalStore } from 'react';

/** The event Chromium fires when the page can be installed; not in the DOM typings yet. */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * - `prompt`: the browser lets us open its install dialog.
 * - `ios`: Safari on iPhone or iPad, which installs only from Share, "Add to Home Screen".
 * - `installed`: already running as the installed app.
 * - `unavailable`: anything else (desktop Firefox, already offered and refused, etc.).
 */
export type InstallMode = 'prompt' | 'ios' | 'installed' | 'unavailable';

export interface InstallSnapshot {
  mode: InstallMode;
  /** The banner was closed with "Ahora no" less than DISMISS_DAYS ago. */
  dismissed: boolean;
}

export const DISMISS_KEY = 'boleteria:install-dismissed';
export const DISMISS_DAYS = 7;
const DAY_MS = 86_400_000;

/** iPhone, iPod or iPad (iPadOS reports itself as a Mac with a touch screen). */
export function isIos(userAgent: string, platform: string, maxTouchPoints: number): boolean {
  return /iPad|iPhone|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);
}

/** Whether a stored dismissal (epoch ms as text) is still in force. */
export function isDismissed(stored: string | null, now: number): boolean {
  const at = Number(stored);
  return stored !== null && Number.isFinite(at) && now - at < DISMISS_DAYS * DAY_MS;
}

/** Install state of one window. One instance per page, built on first use. */
export class InstallStore {
  private deferred: BeforeInstallPromptEvent | null = null;
  private installed: boolean;
  private snapshot: InstallSnapshot;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly win: Window,
    private readonly now: () => number = Date.now,
  ) {
    const nav = win.navigator as Navigator & { standalone?: boolean };
    this.installed =
      win.matchMedia?.('(display-mode: standalone)').matches === true || nav.standalone === true;
    this.snapshot = this.compute();
    win.addEventListener('beforeinstallprompt', (e) => {
      // Keep the browser's own mini infobar away: the banner offers it instead.
      e.preventDefault();
      this.deferred = e as BeforeInstallPromptEvent;
      this.emit();
    });
    win.addEventListener('appinstalled', () => {
      this.deferred = null;
      this.installed = true;
      this.emit();
    });
  }

  subscribe = (onChange: () => void) => {
    this.listeners.add(onChange);
    return () => this.listeners.delete(onChange);
  };

  getSnapshot = () => this.snapshot;

  /** Opens the browser's install dialog. Resolves true when the driver accepted it. */
  install = async (): Promise<boolean> => {
    const event = this.deferred;
    if (!event) return false;
    // A prompt event can be used only once; the browser fires a new one if it is offered again.
    this.deferred = null;
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === 'accepted') this.installed = true;
    this.emit();
    return outcome === 'accepted';
  };

  dismiss = () => {
    try {
      this.win.localStorage.setItem(DISMISS_KEY, String(this.now()));
    } catch {
      // Private mode without storage: it stays closed until the next visit.
    }
    this.snapshot = { ...this.snapshot, dismissed: true };
    this.notify();
  };

  private compute(): InstallSnapshot {
    const nav = this.win.navigator;
    let stored: string | null = null;
    try {
      stored = this.win.localStorage.getItem(DISMISS_KEY);
    } catch {
      stored = null;
    }
    const mode: InstallMode = this.installed
      ? 'installed'
      : this.deferred
        ? 'prompt'
        : isIos(nav.userAgent, nav.platform, nav.maxTouchPoints)
          ? 'ios'
          : 'unavailable';
    return { mode, dismissed: isDismissed(stored, this.now()) };
  }

  private emit() {
    this.snapshot = this.compute();
    this.notify();
  }

  private notify() {
    for (const l of this.listeners) l();
  }
}

let store: InstallStore | null = null;

/** The page's store. Built when this module loads so no early beforeinstallprompt is missed. */
export function installStore(): InstallStore | null {
  if (typeof window === 'undefined') return null;
  store ??= new InstallStore(window);
  return store;
}
installStore();

const SERVER: InstallSnapshot = { mode: 'unavailable', dismissed: true };
const noop = () => () => undefined;

/** Install state for the driver app, plus the actions of the banner. */
export function useInstall() {
  const s = installStore();
  const snapshot = useSyncExternalStore(
    s?.subscribe ?? noop,
    s?.getSnapshot ?? (() => SERVER),
    () => SERVER,
  );
  return {
    ...snapshot,
    install: s?.install ?? (async () => false),
    dismiss: s?.dismiss ?? (() => undefined),
  };
}
