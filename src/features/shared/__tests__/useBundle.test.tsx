import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bundle } from '@/domain/bundle';
import { useBundle } from '../useBundle';
import { makeBundle, withMatch } from './fixtures';

let visibility: DocumentVisibilityState = 'visible';
beforeEach(() => {
  vi.useFakeTimers();
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const show = (state: DocumentVisibilityState) =>
  act(async () => {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
  });

const idle = (rev: number): Bundle => ({ ...makeBundle(), rev });
const running = (rev: number): Bundle => ({ ...withMatch(makeBundle(), 'rr1', { status: 'live' }), rev });

const setup = (load: (current: Bundle | null) => Promise<Bundle | null>) =>
  renderHook(() => useBundle(load, { liveMs: 10_000, idleMs: 60_000 }));

describe('useBundle', () => {
  it('reads every minute, every 10 seconds while a match is live or in review', async () => {
    let next = idle(1);
    const load = vi.fn(async () => next);
    setup(load);
    await tick(0);
    await tick(59_000);
    expect(load).toHaveBeenCalledTimes(1);
    next = running(2);
    await tick(1000);
    expect(load).toHaveBeenCalledTimes(2);
    await tick(10_000);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('reads only while visible, and at once on becoming visible or coming online', async () => {
    const load = vi.fn(async () => running(1));
    setup(load);
    await tick(0);
    await show('hidden');
    await tick(120_000);
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(load).toHaveBeenCalledTimes(1);
    await show('visible');
    expect(load).toHaveBeenCalledTimes(2);
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('runs one request at a time', async () => {
    let release: (b: Bundle) => void = () => {};
    const load = vi.fn(() => new Promise<Bundle>((resolve) => (release = resolve)));
    setup(load);
    await act(async () => void window.dispatchEvent(new Event('online')));
    await tick(200_000);
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => release(idle(1)));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('keeps the last bundle and its time when a read fails', async () => {
    let fail = false;
    const { result } = setup(async () => {
      if (fail) throw new Error('offline');
      return idle(1);
    });
    await tick(0);
    const at = result.current.loadedAt;
    fail = true;
    await tick(60_000);
    expect(result.current.bundle?.rev).toBe(1);
    expect(result.current.error).toBeInstanceOf(Error);
    expect(result.current.loadedAt).toBe(at);
  });

  it('never goes back to an older revision; takes a mutation reply at once', async () => {
    let next: Bundle | null = idle(5);
    const load = vi.fn(async () => next);
    const { result } = setup(load);
    await tick(0);
    act(() => result.current.put(idle(7)));
    expect(result.current.bundle?.rev).toBe(7);
    next = idle(6);
    await tick(60_000);
    expect(result.current.bundle?.rev).toBe(7);
    // "Not modified" keeps what is held.
    next = null;
    await tick(60_000);
    expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ rev: 7 }));
    expect(result.current.bundle?.rev).toBe(7);
  });
});
