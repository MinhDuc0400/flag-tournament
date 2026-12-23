import { afterEach, describe, expect, it, vi } from 'vitest';
import { keepAwake } from '../wakeLock';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function fakeWakeLock() {
  const locks: { released: boolean; release: () => Promise<void> }[] = [];
  const request = vi.fn(async () => {
    const lock = {
      released: false,
      release: vi.fn(async () => {
        lock.released = true;
      }),
    };
    locks.push(lock);
    return lock;
  });
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
  return { locks, request };
}

const visibility = (state: DocumentVisibilityState) => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  document.dispatchEvent(new Event('visibilitychange'));
};

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'wakeLock');
});

describe('keepAwake', () => {
  it('takes the lock again after the tab comes back, and lets go when stopped', async () => {
    const { locks, request } = fakeWakeLock();
    const stop = keepAwake();
    await settle();
    expect(request).toHaveBeenCalledTimes(1);
    // The browser drops the lock when the page is hidden.
    locks[0]!.released = true;
    visibility('hidden');
    visibility('visible');
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    stop();
    await settle();
    expect(locks[1]!.released).toBe(true);
    visibility('visible');
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('does nothing where the browser has no wake lock', () => {
    expect(() => keepAwake()()).not.toThrow();
  });
});
