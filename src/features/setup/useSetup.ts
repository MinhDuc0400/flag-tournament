/**
 * The setup being edited: saved 600 ms after typing stops, one request at a time. What is typed here is never
 * replaced by a reply; a setup changed elsewhere is never written over.
 */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ApiError, NetworkError } from '@/api/client';
import type { OrganizerBundle } from '@/api/contract';
import { validateSetup, type LockedChange, type Setup, type SetupIssue } from '@/domain/setup';
import { normalizeFlags } from '@/domain/statLevels';
import { organizerApi, type OrganizerApi } from '@/features/organizer/api';
import { isOurs, mergePersonIds, readDraft, revertLocked, writeDraft } from './draft';

export const SAVE_DELAY_MS = 600;
export const RETRY_MS = 5000;

export type SaveState = 'saved' | 'saving' | 'offline' | 'stale' | 'rejected';
export type Rejection = { kind: 'locked'; keys: LockedChange[] } | { kind: 'invalid' } | { kind: 'failed' };
export type LoadState = 'loading' | 'ready' | 'offline' | 'not-found' | 'signed-out';

interface State {
  load: LoadState;
  bundle: OrganizerBundle | null;
  setup: Setup | null;
  saveState: SaveState;
  /** Why the server last refused a change. */
  rejected: Rejection | null;
}

const INITIAL: State = { load: 'loading', bundle: null, setup: null, saveState: 'saved', rejected: null };

/** No usable answer, so the request may or may not have happened. */
const isUnknown = (err: unknown): boolean =>
  err instanceof NetworkError || (err instanceof ApiError && (err.status >= 500 || err.code === 'unknown'));

/** The session allowed to write a tournament's draft: one left behind may still be finishing a save. */
const latest = new Map<string, SetupSession>();

class SetupSession {
  private state = INITIAL;
  private listeners = new Set<() => void>();
  /** Goes up on every edit; `saved` is the last one the server has. */
  private version = 0;
  private saved = 0;
  private sent: Setup[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<boolean> | null = null;
  private closed = false;

  constructor(
    private readonly id: string,
    private readonly api: OrganizerApi,
  ) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  snapshot = (): State => this.state;

  private set(change: Partial<State>): void {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }

  start(): void {
    this.closed = false;
    latest.set(this.id, this);
    window.addEventListener('online', this.retry);
    document.addEventListener('visibilitychange', this.onHidden);
    if (this.state.bundle) void this.flush();
    else void this.load();
  }

  /** Leaving the page: send what is left; the draft stays on the device if that fails. */
  close(): void {
    window.removeEventListener('online', this.retry);
    document.removeEventListener('visibilitychange', this.onHidden);
    void this.flush();
    this.closed = true;
    clearTimeout(this.timer);
  }

  private onHidden = (): void => {
    if (document.visibilityState === 'hidden') void this.flush();
  };

  retry = (): void => {
    if (this.state.load === 'offline') void this.load();
    else void this.flush();
  };

  private async load(): Promise<void> {
    this.set({ load: 'loading' });
    let bundle: OrganizerBundle;
    try {
      bundle = await this.api.get(this.id);
    } catch (err) {
      this.set({ load: this.loadFailure(err) });
      return;
    }
    const draft = readDraft(this.id);
    let setup = bundle.setup;
    let saveState: SaveState = 'saved';
    this.version = this.saved = 0;
    this.sent = [];
    if (draft) {
      if (draft.rev === bundle.rev || isOurs(bundle.setup, draft.base, draft.sent)) {
        setup = mergePersonIds(draft.setup, bundle.setup);
        this.sent = draft.sent;
        this.version = 1;
        saveState = 'saving';
      } else if (isOurs(bundle.setup, draft.setup, [draft.setup])) {
        writeDraft(this.id, null);
      } else {
        saveState = 'stale';
      }
    }
    this.set({ load: 'ready', bundle, setup, saveState, rejected: null });
    if (saveState === 'saving') this.schedule(SAVE_DELAY_MS);
  }

  private loadFailure(err: unknown): LoadState {
    if (err instanceof ApiError && err.status === 401) return 'signed-out';
    if (err instanceof ApiError && err.status === 404) return 'not-found';
    if (!isUnknown(err)) console.error('could not load the tournament', err);
    return 'offline';
  }

  /** Drops what this device has not saved and takes the server's setup. */
  reload = (): void => {
    clearTimeout(this.timer);
    writeDraft(this.id, null);
    void this.load();
  };

  update = (change: (setup: Setup) => Setup): void => {
    const { setup, bundle, saveState } = this.state;
    if (!setup || !bundle || saveState === 'stale') return;
    const next = change(setup);
    this.version++;
    this.set({
      setup: { ...next, stats: normalizeFlags(next.stats) },
      saveState: saveState === 'offline' ? 'offline' : 'saving',
      rejected: null,
    });
    this.keep();
    this.schedule(SAVE_DELAY_MS);
  };

  private keep(): void {
    const { bundle, setup } = this.state;
    if (!bundle || !setup || latest.get(this.id) !== this) return;
    const unsaved = this.version !== this.saved;
    writeDraft(this.id, unsaved ? { rev: bundle.rev, base: bundle.setup, setup, sent: this.sent } : null);
  }

  private schedule(delay: number): void {
    clearTimeout(this.timer);
    if (this.closed) return;
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  /** Saves until nothing is left or something stops it. True when the server has everything. */
  flush = (): Promise<boolean> => {
    clearTimeout(this.timer);
    this.running ??= this.drain().finally(() => {
      this.running = null;
    });
    return this.running;
  };

  private async drain(): Promise<boolean> {
    if (this.state.load !== 'ready') return false;
    while (this.version !== this.saved) {
      if (this.state.saveState === 'stale' || !(await this.send())) return false;
    }
    // A refused change stays on the screen, unsaved, until something else is edited.
    return this.state.saveState === 'saved';
  }

  /** One request. False stops the loop. */
  private async send(): Promise<boolean> {
    const { bundle, setup } = this.state;
    if (!bundle || !setup) return false;
    const version = this.version;
    this.sent = [...this.sent.slice(-4), setup];
    this.keep();
    if (this.state.saveState !== 'offline') this.set({ saveState: 'saving' });
    let reply: OrganizerBundle;
    try {
      reply = await this.api.save(this.id, bundle.rev, setup);
    } catch (err) {
      return this.refused(err, version);
    }
    this.saved = version;
    this.sent = [];
    const current = this.state.setup ?? setup;
    this.set({
      bundle: reply,
      setup: mergePersonIds(current, reply.setup),
      saveState: this.version === version ? 'saved' : 'saving',
    });
    this.keep();
    return true;
  }

  private async refused(err: unknown, version: number): Promise<boolean> {
    if (err instanceof ApiError && err.code === 'stale') return this.rebase();
    if (err instanceof ApiError && err.code === 'locked') {
      return this.revert((err.details ?? []) as LockedChange[], version);
    }
    if (isUnknown(err)) return this.wentOffline();
    // The server answered and did not take it, so it cannot be holding this one.
    this.sent = this.sent.slice(0, -1);
    if (err instanceof ApiError && err.status === 401) {
      this.set({ load: 'signed-out' });
      return false;
    }
    if (err instanceof ApiError && err.status === 404) {
      this.set({ load: 'not-found' });
      return false;
    }
    console.error('the setup was refused', err);
    // Not sent again until something changes.
    this.saved = version;
    const kind = err instanceof ApiError && err.code === 'invalid' ? 'invalid' : 'failed';
    this.set({ saveState: 'rejected', rejected: { kind } });
    return false;
  }

  private wentOffline(): false {
    this.set({ saveState: 'offline' });
    this.schedule(RETRY_MS);
    return false;
  }

  private async fetch(): Promise<OrganizerBundle | null> {
    try {
      return await this.api.get(this.id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) this.set({ load: 'signed-out' });
      else if (err instanceof ApiError && err.status === 404) this.set({ load: 'not-found' });
      else {
        if (!isUnknown(err)) console.error('could not fetch the tournament', err);
        this.wentOffline();
      }
      return null;
    }
  }

  /** The revision moved. Carry on if the setup there is still ours, otherwise stop. */
  private async rebase(): Promise<boolean> {
    const fresh = await this.fetch();
    const { bundle, setup } = this.state;
    if (!fresh || !bundle || !setup) return false;
    if (fresh.rev === bundle.rev || !isOurs(fresh.setup, bundle.setup, this.sent)) {
      this.set({ saveState: 'stale' });
      return false;
    }
    this.sent = [];
    this.set({ bundle: fresh, setup: mergePersonIds(setup, fresh.setup) });
    this.keep();
    return true;
  }

  /** A match has started: put back the locked parts and go on saving the rest. */
  private async revert(keys: LockedChange[], version: number): Promise<boolean> {
    this.sent = this.sent.slice(0, -1);
    const fresh = await this.fetch();
    const { bundle, setup } = this.state;
    if (!fresh || !bundle || !setup) return false;
    if (!isOurs(fresh.setup, bundle.setup, this.sent)) {
      this.set({ saveState: 'stale' });
      return false;
    }
    const next = revertLocked(setup, fresh, keys);
    // Nothing to put back would mean sending the same thing for ever.
    if (JSON.stringify(next) === JSON.stringify(setup)) this.saved = version;
    this.set({
      bundle: fresh,
      setup: next,
      rejected: { kind: 'locked', keys },
      saveState: this.saved === this.version ? 'rejected' : 'saving',
    });
    this.keep();
    return true;
  }

  /** Null on success, otherwise why not. */
  makeSchedule = async (): Promise<'failed' | null> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!(await this.flush()) || !this.state.bundle) return 'failed';
      try {
        const reply = await this.api.makeSchedule(this.id, this.state.bundle.rev);
        this.set({ bundle: reply });
        return null;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) this.set({ load: 'signed-out' });
        else if (err instanceof ApiError && err.code === 'stale') {
          if (await this.rebase()) continue;
        } else if (err instanceof ApiError && err.code === 'locked') {
          const fresh = await this.fetch();
          if (fresh) this.set({ bundle: fresh });
        } else console.error('could not make the schedule', err);
        return 'failed';
      }
    }
    return 'failed';
  };
}

export interface UseSetup {
  load: LoadState;
  bundle: OrganizerBundle | null;
  setup: Setup | null;
  update: (change: (setup: Setup) => Setup) => void;
  saveState: SaveState;
  rejected: Rejection | null;
  issues: SetupIssue[];
  flush: () => Promise<boolean>;
  retry: () => void;
  reload: () => void;
  makeSchedule: () => Promise<'failed' | null>;
}

/** One tournament; remount (key by id) to change it. */
export function useSetup(id: string, api: OrganizerApi = organizerApi): UseSetup {
  const [session] = useState(() => new SetupSession(id, api));
  const state = useSyncExternalStore(session.subscribe, session.snapshot);
  useEffect(() => {
    session.start();
    return () => session.close();
  }, [session]);
  const issues = useMemo(() => (state.setup ? validateSetup(state.setup) : []), [state.setup]);
  const retry = useCallback(() => session.retry(), [session]);
  return {
    ...state,
    issues,
    update: session.update,
    flush: session.flush,
    retry,
    reload: session.reload,
    makeSchedule: session.makeSchedule,
  };
}
