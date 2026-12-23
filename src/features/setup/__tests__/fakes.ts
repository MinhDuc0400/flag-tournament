/** An organizer API in memory with the server's rules for revisions, locks and person ids. */
import type { OrganizerBundle, TournamentAction, TournamentItem } from '@/api/contract';
import { ApiError, NetworkError } from '@/api/client';
import { usedPlayers } from '@/domain/bundle';
import { buildSchedule } from '@/domain/schedule';
import { defaultSetup, lockedChanges, type Setup, type SetupPlayer } from '@/domain/setup';
import type { MatchStatus, Play } from '@/domain/types';
import type { OrganizerApi } from '../../organizer/api';

let n = 0;
export const newId = () => `id${++n}`;

export const player = (jersey: string, name: string, more: Partial<SetupPlayer> = {}): SetupPlayer => ({
  id: newId(),
  personId: null,
  name,
  jersey,
  isQb: false,
  ...more,
});

/** A setup that passes `validateSetup`. */
export function fullSetup(): Setup {
  const base = defaultSetup(newId, '2026-12-24');
  return {
    ...base,
    name: 'Giải mùa đông',
    teams: base.teams.map((team, i) => ({
      ...team,
      name: `Đội ${i + 1}`,
      players: Array.from({ length: 5 }, (_, k) => player(String(k + 1), `Cầu thủ ${i}${k}`)),
    })),
  };
}

export class FakeOrganizer implements OrganizerApi {
  bundle: OrganizerBundle;
  offline = false;
  /** Reading works, saving does not. */
  failSaves = false;
  /** The next save is stored but its reply is lost. */
  dropReply = false;
  unauthorized = false;
  saves: { rev: number; setup: Setup }[] = [];
  scheduled: number[] = [];
  items: TournamentItem[] = [];
  persons: { id: string; name: string }[] = [];
  private gate: Promise<void> | null = null;

  constructor(setup: Setup = defaultSetup(newId, '2026-12-24')) {
    this.bundle = {
      id: 't1',
      rev: 1,
      state: 'active',
      setup,
      picks: [],
      matches: [],
      viewSlug: 'v',
      tokens: {},
      held: [],
    };
  }

  /** Holds saves until the returned function is called. */
  hold(): () => void {
    let release = () => {};
    this.gate = new Promise((resolve) => {
      release = () => {
        this.gate = null;
        resolve();
      };
    });
    return release;
  }

  private scheduleGate: Promise<void> | null = null;

  /** Holds the reply of `makeSchedule` until the returned function is called. */
  holdSchedule(): () => void {
    let release = () => {};
    this.scheduleGate = new Promise((resolve) => {
      release = resolve;
    });
    return release;
  }

  /** Someone else changes the setup. */
  edit(change: (s: Setup) => Setup): void {
    this.bundle = { ...this.bundle, rev: this.bundle.rev + 1, setup: change(this.bundle.setup) };
  }

  schedule(status: MatchStatus = 'scheduled', plays: Play[] = [], prefix = 'm'): void {
    const matches = buildSchedule(this.bundle.setup).map((seed, i) => ({
      ...seed,
      id: `${prefix}${i}`,
      homeId: null,
      awayId: null,
      refMainId: null,
      refSideId: null,
      status: i === 0 ? status : ('scheduled' as const),
      statsOverride: null,
      clockOverride: null,
      live: null,
      manual: null,
      plays: i === 0 ? plays.map((data, k) => ({ id: `p${k}`, ord: k, deleted: false, data })) : [],
      lastPushAt: null,
    }));
    this.bundle = { ...this.bundle, matches };
  }

  private check(): void {
    if (this.offline) throw new NetworkError();
    if (this.unauthorized) throw new ApiError('unauthorized', 401);
  }

  private copy(): OrganizerBundle {
    return structuredClone(this.bundle);
  }

  async get() {
    this.check();
    return this.copy();
  }

  async save(_id: string, rev: number, setup: Setup) {
    this.check();
    if (this.failSaves) throw new NetworkError();
    this.saves.push({ rev, setup: structuredClone(setup) });
    if (this.gate) await this.gate;
    this.check();
    if (rev !== this.bundle.rev) throw new ApiError('stale', 409);
    const current = this.bundle;
    if (current.matches.some((m) => m.status !== 'scheduled')) {
      const locked = lockedChanges(current.setup, setup, usedPlayers(current.matches));
      if (locked.length) throw new ApiError('locked', 409, locked);
    }
    const known = new Map(current.setup.teams.flatMap((t) => t.players.map((p) => [p.id, p.personId])));
    const stored = structuredClone(setup);
    for (const p of stored.teams.flatMap((t) => t.players)) {
      p.personId ??= known.get(p.id) ?? (p.name.trim() ? `person-${p.id}` : null);
    }
    this.bundle = { ...current, rev: current.rev + 1, setup: stored };
    if (this.dropReply) {
      this.dropReply = false;
      throw new NetworkError();
    }
    return this.copy();
  }

  async makeSchedule(_id: string, rev: number) {
    this.check();
    if (rev !== this.bundle.rev) throw new ApiError('stale', 409);
    this.scheduled.push(rev);
    this.bundle = { ...this.bundle, rev: rev + 1 };
    this.schedule();
    const reply = this.copy();
    await this.scheduleGate;
    return reply;
  }

  async list() {
    this.check();
    return { items: this.items };
  }

  async create() {
    this.check();
    return this.copy();
  }

  async setState(_id: string, action: TournamentAction) {
    this.check();
    const state = action === 'archive' ? 'archived' : action === 'delete' ? 'deleted' : 'active';
    this.bundle = { ...this.bundle, rev: this.bundle.rev + 1, state };
    return this.copy();
  }

  async people() {
    this.check();
    return { items: this.persons };
  }
}
