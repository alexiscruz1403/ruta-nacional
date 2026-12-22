'use client';

import { useSyncExternalStore } from 'react';
import { INSTALL_APPS, type InstallApp } from './install-apps';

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

export const dismissKey = (app: InstallApp) => `boleteria:install-dismissed:${app}`;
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

interface DeferredPrompt {
  event: BeforeInstallPromptEvent;
  manifest: string | null;
}

/**
 * Install state of one window. One instance per page, built on first use. The browser offers
 * the app of the manifest linked at that moment, so everything is kept per app: moving from the
 * public site to /admin without a reload must not install the wrong one.
 */
export class InstallStore {
  private deferred: DeferredPrompt | null = null;
  /** Running as an installed app: nothing to offer on any screen. */
  private readonly standalone: boolean;
  /** Manifests of the apps installed during this visit. */
  private readonly installed = new Set<string | null>();
  private readonly dismissedNow = new Set<InstallApp>();
  private readonly snapshots = new Map<InstallApp, InstallSnapshot>();
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly win: Window,
    private readonly now: () => number = Date.now,
  ) {
    const nav = win.navigator as Navigator & { standalone?: boolean };
    this.standalone =
      win.matchMedia?.('(display-mode: standalone)').matches === true || nav.standalone === true;
    // Offered before this module loaded (EARLY_PROMPT_SCRIPT).
    this.deferred = (win as Window & { __earlyInstall?: DeferredPrompt }).__earlyInstall ?? null;
    win.addEventListener('beforeinstallprompt', (e) => {
      // Keep the browser's own mini infobar away: the banner offers it instead.
      e.preventDefault();
      this.deferred = { event: e as BeforeInstallPromptEvent, manifest: this.linkedManifest() };
      this.emit();
    });
    win.addEventListener('appinstalled', () => {
      this.deferred = null;
      this.installed.add(this.linkedManifest());
      this.emit();
    });
  }

  subscribe = (onChange: () => void) => {
    this.listeners.add(onChange);
    return () => this.listeners.delete(onChange);
  };

  /** Same object until something changes, as useSyncExternalStore needs. */
  getSnapshot = (app: InstallApp): InstallSnapshot => {
    const cached = this.snapshots.get(app);
    if (cached) return cached;
    const snapshot = this.compute(app);
    this.snapshots.set(app, snapshot);
    return snapshot;
  };

  /** Opens the browser's install dialog. Resolves true when the person accepted it. */
  install = async (app: InstallApp): Promise<boolean> => {
    const { manifest } = INSTALL_APPS[app];
    if (this.deferred?.manifest !== manifest) return false;
    const { event } = this.deferred;
    // A prompt event can be used only once; the browser fires a new one if it is offered again.
    this.deferred = null;
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === 'accepted') this.installed.add(manifest);
    this.emit();
    return outcome === 'accepted';
  };

  dismiss = (app: InstallApp) => {
    try {
      this.win.localStorage.setItem(dismissKey(app), String(this.now()));
    } catch {
      // Private mode without storage: it stays closed until the next visit.
    }
    this.dismissedNow.add(app);
    this.emit();
  };

  private linkedManifest(): string | null {
    return this.win.document.querySelector('link[rel="manifest"]')?.getAttribute('href') ?? null;
  }

  private compute(app: InstallApp): InstallSnapshot {
    const { manifest } = INSTALL_APPS[app];
    const nav = this.win.navigator;
    let stored: string | null = null;
    try {
      stored = this.win.localStorage.getItem(dismissKey(app));
    } catch {
      stored = null;
    }
    const mode: InstallMode =
      this.standalone || this.installed.has(manifest)
        ? 'installed'
        : this.deferred?.manifest === manifest
          ? 'prompt'
          : isIos(nav.userAgent, nav.platform, nav.maxTouchPoints)
            ? 'ios'
            : 'unavailable';
    return {
      mode,
      dismissed: this.dismissedNow.has(app) || isDismissed(stored, this.now()),
    };
  }

  private emit() {
    this.snapshots.clear();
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

/** Install state of an app, plus the actions of the banner. */
export function useInstall(app: InstallApp) {
  const s = installStore();
  const snapshot = useSyncExternalStore(
    s?.subscribe ?? noop,
    () => s?.getSnapshot(app) ?? SERVER,
    () => SERVER,
  );
  return {
    ...snapshot,
    install: async () => (await s?.install(app)) ?? false,
    dismiss: () => s?.dismiss(app),
  };
}
