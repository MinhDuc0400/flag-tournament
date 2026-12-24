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
  /** Digests of what was sent but never answered: the server may hold any of them. */
  sent: string[];
  /** When it was written, to take the newest. */
  at: number;
}

const DraftSchema: z.ZodType<Draft> = z.object({
  rev: z.number(),
  base: SetupSchema,
  setup: SetupSchema,
  sent: z.array(z.string()),
  at: z.number(),
});

/** Each open page keeps its own draft, so that one tab never writes over another's. */
const prefix = (id: string) => `flagt.draft.${id}.`;
export const draftKey = (id: string, owner: string): string => prefix(id) + owner;

function readDraft(key: string): Draft | null {
  try {
    const text = localStorage.getItem(key);
    if (text === null) return null;
    const draft = DraftSchema.safeParse(JSON.parse(text));
    return draft.success ? draft.data : null;
  } catch (err) {
    console.warn('could not read a saved draft', err);
    return null;
  }
}

/** Every page's draft of this tournament, newest first. */
export function readDrafts(id: string): { key: string; draft: Draft }[] {
  let keys: string[];
  try {
    keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '');
  } catch (err) {
    console.warn('could not list the saved drafts', err);
    return [];
  }
  return keys
    .filter((key) => key.startsWith(prefix(id)))
    .flatMap((key) => {
      const draft = readDraft(key);
      return draft ? [{ key, draft }] : [];
    })
    .sort((a, b) => b.draft.at - a.draft.at);
}

/** Storage can be full or blocked; editing goes on, only the closed-tab safety net is lost. */
export function writeDraft(key: string, draft: Draft | null): boolean {
  try {
    if (draft) localStorage.setItem(key, JSON.stringify(draft));
    else localStorage.removeItem(key);
    return true;
  } catch (err) {
    console.warn('could not keep the draft on this device', err);
    return false;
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

/**
 * `incomplete` is left out where it only repeats `offense`, as in every setup from before the flag existed:
 * digests of what was sent then still match.
 */
function flagsOf(s: Setup) {
  const { incomplete, ...flags } = normalizeFlags(s.stats);
  return incomplete === flags.offense ? flags : { ...flags, incomplete };
}

/** As the server stores it, leaving out the person ids it hands out itself. */
const comparable = (s: Setup) => ({
  ...s,
  stats: flagsOf(s),
  teams: s.teams.map((team) => ({ ...team, players: team.players.map((p) => ({ ...p, personId: null })) })),
});

const sorted = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sorted);
  if (typeof value !== 'object' || value === null) return value;
  const object = value as Record<string, unknown>;
  return Object.fromEntries(
    Object.keys(object)
      .sort()
      .map((k) => [k, sorted(object[k])]),
  );
};

/** A short fingerprint (cyrb53) of a setup as the server would store it. */
export function digest(setup: Setup): string {
  const text = JSON.stringify(sorted(comparable(setup)));
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * Whether `server` holds nothing but what this device knew or sent, so saving over it loses nothing. The
 * revision also moves when a match is scored, which leaves the setup as it was.
 */
export function isOurs(server: Setup, base: Setup, sent: string[]): boolean {
  return equal(server, base) || sent.includes(digest(server));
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
