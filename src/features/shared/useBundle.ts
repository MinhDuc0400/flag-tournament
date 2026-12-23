/** One tournament bundle, re-read while the page is on screen. */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { Bundle } from '@/domain/bundle';

/** Null: nothing has changed since `current`. */
export type BundleLoader<B> = (current: B | null) => Promise<B | null>;

export interface UseBundle<B> {
  bundle: B | null;
  /** Why the last read failed; the bundle held before stays. */
  error: unknown;
  /** When a read last succeeded. */
  loadedAt: number | null;
  /** A read that starts now or after the one under way. Null when it fails. */
  reload: () => Promise<B | null>;
  /** The bundle a mutation returned. */
  put: (bundle: B) => void;
}

export interface Intervals {
  liveMs?: number;
  idleMs?: number;
}

interface State<B> {
  bundle: B | null;
  error: unknown;
  loadedAt: number | null;
}

class Poller<B extends Bundle> {
  private state: State<B> = { bundle: null, error: null, loadedAt: null };
  private listeners = new Set<() => void>();
  private running: Promise<B | null> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private closed = true;

  constructor(
    public load: BundleLoader<B>,
    private readonly liveMs: number,
    private readonly idleMs: number,
  ) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  snapshot = (): State<B> => this.state;

  private set(change: Partial<State<B>>): void {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }

  start(): void {
    this.closed = false;
    window.addEventListener('online', this.wake);
    document.addEventListener('visibilitychange', this.wake);
    this.wake();
  }

  stop(): void {
    this.closed = true;
    clearTimeout(this.timer);
    window.removeEventListener('online', this.wake);
    document.removeEventListener('visibilitychange', this.wake);
  }

  private wake = (): void => {
    if (document.visibilityState === 'hidden') clearTimeout(this.timer);
    // A request already under way may have left before the network or the page came back.
    else void this.reload();
  };

  private refresh(): Promise<B | null> {
    this.running ??= this.read().finally(() => {
      this.running = null;
      this.schedule();
    });
    return this.running;
  }

  reload = async (): Promise<B | null> => {
    if (this.running) await this.running;
    return this.refresh();
  };

  private async read(): Promise<B | null> {
    clearTimeout(this.timer);
    try {
      const next = await this.load(this.state.bundle);
      this.set({ bundle: this.newer(next), error: null, loadedAt: Date.now() });
      return this.state.bundle;
    } catch (error) {
      this.set({ error });
      return null;
    }
  }

  /** A reply that set out before a change must not undo it. */
  private newer(next: B | null): B | null {
    const held = this.state.bundle;
    return next && (!held || next.rev >= held.rev) ? next : held;
  }

  put = (bundle: B): void => {
    this.set({ bundle: this.newer(bundle), error: null, loadedAt: Date.now() });
    if (!this.running) this.schedule();
  };

  private schedule(): void {
    clearTimeout(this.timer);
    if (this.closed || document.visibilityState === 'hidden') return;
    const busy = this.state.bundle?.matches.some((m) => m.status === 'live' || m.status === 'review');
    this.timer = setTimeout(() => void this.refresh(), busy ? this.liveMs : this.idleMs);
  }
}

/** One tournament per mount; key the component by what `load` reads. */
export function useBundle<B extends Bundle>(
  load: BundleLoader<B>,
  { liveMs = 10_000, idleMs = 60_000 }: Intervals = {},
): UseBundle<B> {
  const [poller] = useState(() => new Poller(load, liveMs, idleMs));
  useEffect(() => {
    poller.load = load;
  });
  const state = useSyncExternalStore(poller.subscribe, poller.snapshot);
  useEffect(() => {
    poller.start();
    return () => poller.stop();
  }, [poller]);
  const reload = useCallback(() => poller.reload(), [poller]);
  return { ...state, reload, put: poller.put };
}
