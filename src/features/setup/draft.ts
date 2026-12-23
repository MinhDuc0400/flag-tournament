/** The unsaved setup: kept on the device, compared with the server's, and merged with its replies. */
import { z } from 'zod';
import { SetupSchema, type OrganizerBundle } from '@/api/contract';
import { usedPlayers } from '@/domain/bundle';
import type { LockedChange, Setup, SetupTeam } from '@/domain/setup';
import { normalizeFlags } from '@/domain/statLevels';

export interface Draft {
  /** The revision the edits started from. */
  rev: number;
  /** The server's setup at that revision. */
  base: Setup;
  setup: Setup;
  /** Sent but never answered: the server may hold any of these. */
  sent: Setup[];
}

const DraftSchema: z.ZodType<Draft> = z.object({
  rev: z.number(),
  base: SetupSchema,
  setup: SetupSchema,
  sent: z.array(SetupSchema),
});

const key = (id: string) => `flagt.draft.${id}`;

export function readDraft(id: string): Draft | null {
  try {
    const text = localStorage.getItem(key(id));
    if (text === null) return null;
    const draft = DraftSchema.safeParse(JSON.parse(text));
    return draft.success ? draft.data : null;
  } catch (err) {
    console.warn('could not read the saved draft', err);
    return null;
  }
}

/** Storage can be full or blocked; editing goes on, only the closed-tab safety net is lost. */
export function writeDraft(id: string, draft: Draft | null): void {
  try {
    if (draft) localStorage.setItem(key(id), JSON.stringify(draft));
    else localStorage.removeItem(key(id));
  } catch (err) {
    console.warn('could not keep the draft on this device', err);
  }
}

/** Equal data, whatever the key order. */
function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((k) => equal(left[k], right[k]));
}

/** As the server stores it, leaving out the person ids it hands out itself. */
const comparable = (s: Setup) => ({
  ...s,
  stats: normalizeFlags(s.stats),
  teams: s.teams.map((team) => ({ ...team, players: team.players.map((p) => ({ ...p, personId: null })) })),
});

/**
 * Whether `server` holds nothing but what this device knew or sent, so saving over it loses nothing. The
 * revision also moves when a match is scored, which leaves the setup as it was.
 */
export function isOurs(server: Setup, base: Setup, sent: Setup[]): boolean {
  return equal(server, base) || sent.some((s) => equal(comparable(server), comparable(s)));
}

/** Takes the person ids the server assigned, and nothing else. */
export function mergePersonIds(local: Setup, server: Setup): Setup {
  const ids = new Map(server.teams.flatMap((team) => team.players.map((p) => [p.id, p.personId])));
  return {
    ...local,
    teams: local.teams.map((team) => ({
      ...team,
      players: team.players.map((p) => (p.personId === null ? { ...p, personId: ids.get(p.id) ?? null } : p)),
    })),
  };
}

/** Undoes only the refused parts of `local`, keeping every other edit. */
export function revertLocked(local: Setup, server: OrganizerBundle, keys: LockedChange[]): Setup {
  let next = { ...local };
  if (keys.includes('format')) next.format = server.setup.format;
  if (keys.includes('thirdPlace')) next.thirdPlace = server.setup.thirdPlace;
  if (keys.includes('fields')) next.fields = server.setup.fields;
  if (keys.includes('teams')) {
    const mine = new Map(next.teams.map((team) => [team.id, team]));
    next = { ...next, teams: server.setup.teams.map((team) => mine.get(team.id) ?? team) };
  }
  if (keys.includes('playerRemoved')) {
    const used = usedPlayers(server.matches);
    const back = new Map(
      server.setup.teams.map((team) => [team.id, team.players.filter((p) => used.has(p.id))]),
    );
    const owner = new Map([...back].flatMap(([teamId, list]) => list.map((p) => [p.id, teamId] as const)));
    next = {
      ...next,
      teams: next.teams.map((team): SetupTeam => {
        const players = team.players.filter((p) => (owner.get(p.id) ?? team.id) === team.id);
        const here = new Set(players.map((p) => p.id));
        const missing = (back.get(team.id) ?? []).filter((p) => !here.has(p.id));
        return { ...team, players: [...players, ...missing] };
      }),
    };
  }
  return next;
}
