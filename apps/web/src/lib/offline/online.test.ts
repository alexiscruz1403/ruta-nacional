import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectionStore } from './online';

function setup(probe: () => Promise<void>, onLine = true) {
  const win = Object.assign(new EventTarget(), { navigator: { onLine } }) as unknown as Window;
  const store = new ConnectionStore(win, probe);
  const seen: boolean[] = [];
  store.subscribe(() => seen.push(store.online));
  return { win, store, seen };
}

describe('ConnectionStore', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('follows the browser events', () => {
    const { win, store, seen } = setup(vi.fn(), false);
    expect(store.online).toBe(false);
    win.dispatchEvent(new Event('online'));
    win.dispatchEvent(new Event('offline'));
    expect(seen).toEqual([true, false]);
  });

  it('is offline after a failed request and asks until the API answers', async () => {
    const probe = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new TypeError())
      .mockResolvedValue(undefined);
    const { store, seen } = setup(probe);
    store.failed();
    expect(store.online).toBe(false);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(probe).toHaveBeenCalledTimes(1);
    expect(store.online).toBe(false);
    // The wait doubles.
    await vi.advanceTimersByTimeAsync(3_900);
    expect(probe).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(store.online).toBe(true);
    expect(seen).toEqual([false, true]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(probe).toHaveBeenCalledTimes(2);
  });

  it('stops asking once any request is answered', async () => {
    const probe = vi.fn(() => Promise.resolve());
    const { store } = setup(probe);
    store.failed();
    store.answered();
    expect(store.online).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(probe).not.toHaveBeenCalled();
  });

  it('does not ask while the browser has no network', async () => {
    const probe = vi.fn(() => Promise.resolve());
    const { win, store } = setup(probe);
    store.failed();
    win.dispatchEvent(new Event('offline'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(probe).not.toHaveBeenCalled();
    expect(store.online).toBe(false);
  });
});
