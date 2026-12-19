import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type BeforeInstallPromptEvent,
  DISMISS_KEY,
  InstallStore,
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
    now = 50 * DAY;
  });
  afterEach(() => vi.restoreAllMocks());

  const make = () => new InstallStore(window, () => now);

  it('offers the install once the browser allows it, and hides the mini infobar', () => {
    const store = make();
    expect(store.getSnapshot()).toEqual({ mode: 'unavailable', dismissed: false });
    const onChange = vi.fn();
    store.subscribe(onChange);
    const { event } = promptEvent('accepted');
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(store.getSnapshot().mode).toBe('prompt');
    expect(onChange).toHaveBeenCalled();
  });

  it('is installed after the dialog is accepted', async () => {
    const store = make();
    const { event, prompt } = promptEvent('accepted');
    window.dispatchEvent(event);
    await expect(store.install()).resolves.toBe(true);
    expect(prompt).toHaveBeenCalledOnce();
    expect(store.getSnapshot().mode).toBe('installed');
  });

  it('does not offer it again after a refusal until the browser fires a new event', async () => {
    const store = make();
    window.dispatchEvent(promptEvent('dismissed').event);
    await expect(store.install()).resolves.toBe(false);
    expect(store.getSnapshot().mode).toBe('unavailable');
    await expect(store.install()).resolves.toBe(false);
  });

  it('is installed when the browser says so', () => {
    const store = make();
    window.dispatchEvent(promptEvent('accepted').event);
    window.dispatchEvent(new Event('appinstalled'));
    expect(store.getSnapshot().mode).toBe('installed');
  });

  it('starts installed in standalone display mode', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    expect(make().getSnapshot().mode).toBe('installed');
  });

  it('gives Safari on iPhone the manual steps', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1',
    );
    expect(make().getSnapshot().mode).toBe('ios');
  });

  it('remembers "Ahora no" for seven days', () => {
    const store = make();
    store.dismiss();
    expect(store.getSnapshot().dismissed).toBe(true);
    expect(localStorage.getItem(DISMISS_KEY)).toBe(String(now));
    now += 6 * DAY;
    expect(make().getSnapshot().dismissed).toBe(true);
    now += DAY;
    expect(make().getSnapshot().dismissed).toBe(false);
  });
});
