import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EARLY_PROMPT_SCRIPT } from './install-apps';
import {
  type BeforeInstallPromptEvent,
  InstallStore,
  dismissKey,
  isDismissed,
  isIos,
} from './install';

const DAY = 86_400_000;

function promptEvent(outcome: 'accepted' | 'dismissed') {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as BeforeInstallPromptEvent;
  const prompt = vi.fn(async () => undefined);
  Object.assign(event, { prompt, userChoice: Promise.resolve({ outcome }) });
  return { event, prompt };
}

/** Links the manifest of a surface, like its layout does. */
function linkManifest(href: string) {
  document.head.innerHTML = `<link rel="manifest" href="${href}">`;
}

describe('isIos', () => {
  it('knows the iPhone and the iPad that reports itself as a Mac', () => {
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 'iPhone', 5)).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5)).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0)).toBe(false);
    expect(isIos('Mozilla/5.0 (Linux; Android 14)', 'Linux armv8l', 5)).toBe(false);
  });
});

describe('isDismissed', () => {
  it('lasts seven days', () => {
    const now = 100 * DAY;
    expect(isDismissed(null, now)).toBe(false);
    expect(isDismissed(String(now - 6 * DAY), now)).toBe(true);
    expect(isDismissed(String(now - 7 * DAY), now)).toBe(false);
    expect(isDismissed('garbage', now)).toBe(false);
  });
});

describe('InstallStore', () => {
  let now = 50 * DAY;
  beforeEach(() => {
    localStorage.clear();
    linkManifest('/driver.webmanifest');
    now = 50 * DAY;
  });
  afterEach(() => vi.restoreAllMocks());

  const make = () => new InstallStore(window, () => now);

  it('offers the install once the browser allows it, and hides the mini infobar', () => {
    const store = make();
    expect(store.getSnapshot('driver')).toEqual({ mode: 'unavailable', dismissed: false });
    const onChange = vi.fn();
    store.subscribe(onChange);
    const { event } = promptEvent('accepted');
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(store.getSnapshot('driver').mode).toBe('prompt');
    expect(onChange).toHaveBeenCalled();
  });

  it('keeps an offer that came before the app loaded', () => {
    window.eval(EARLY_PROMPT_SCRIPT);
    const { event } = promptEvent('accepted');
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    linkManifest('/app.webmanifest');
    const store = make();
    delete (window as { __earlyInstall?: unknown }).__earlyInstall;
    expect(store.getSnapshot('driver').mode).toBe('prompt');
    expect(store.getSnapshot('public').mode).toBe('unavailable');
  });

  it('is installed after the dialog is accepted', async () => {
    const store = make();
    const { event, prompt } = promptEvent('accepted');
    window.dispatchEvent(event);
    await expect(store.install('driver')).resolves.toBe(true);
    expect(prompt).toHaveBeenCalledOnce();
    expect(store.getSnapshot('driver').mode).toBe('installed');
  });

  it('does not offer it again after a refusal until the browser fires a new event', async () => {
    const store = make();
    window.dispatchEvent(promptEvent('dismissed').event);
    await expect(store.install('driver')).resolves.toBe(false);
    expect(store.getSnapshot('driver').mode).toBe('unavailable');
    await expect(store.install('driver')).resolves.toBe(false);
  });

  it('is installed when the browser says so', () => {
    const store = make();
    window.dispatchEvent(promptEvent('accepted').event);
    window.dispatchEvent(new Event('appinstalled'));
    expect(store.getSnapshot('driver').mode).toBe('installed');
  });

  it('starts installed in standalone display mode', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    expect(make().getSnapshot('driver').mode).toBe('installed');
  });

  it('gives Safari on iPhone the manual steps', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1',
    );
    expect(make().getSnapshot('driver').mode).toBe('ios');
  });

  it('remembers "Ahora no" for seven days', () => {
    const store = make();
    store.dismiss('driver');
    expect(store.getSnapshot('driver').dismissed).toBe(true);
    expect(localStorage.getItem(dismissKey('driver'))).toBe(String(now));
    now += 6 * DAY;
    expect(make().getSnapshot('driver').dismissed).toBe(true);
    now += DAY;
    expect(make().getSnapshot('driver').dismissed).toBe(false);
  });

  it('offers only the app of the linked manifest', async () => {
    linkManifest('/app.webmanifest');
    const store = make();
    const { event, prompt } = promptEvent('accepted');
    window.dispatchEvent(event);
    // On to /admin without a reload: the event still belongs to the public app.
    linkManifest('/admin.webmanifest');
    expect(store.getSnapshot('admin').mode).toBe('unavailable');
    await expect(store.install('admin')).resolves.toBe(false);
    expect(prompt).not.toHaveBeenCalled();
    expect(store.getSnapshot('public').mode).toBe('prompt');
  });

  it('keeps the installed state and "Ahora no" of each app apart', () => {
    const store = make();
    window.dispatchEvent(new Event('appinstalled'));
    store.dismiss('driver');
    expect(store.getSnapshot('driver')).toEqual({ mode: 'installed', dismissed: true });
    expect(store.getSnapshot('public')).toEqual({ mode: 'unavailable', dismissed: false });
  });

  it('returns the same snapshot until something changes', () => {
    const store = make();
    const before = store.getSnapshot('driver');
    expect(store.getSnapshot('driver')).toBe(before);
    window.dispatchEvent(promptEvent('accepted').event);
    expect(store.getSnapshot('driver')).not.toBe(before);
  });
});
