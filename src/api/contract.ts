/** API contract shared by server and client. */
import { z } from 'zod';
import type { Bundle, MatchView } from '@/domain/bundle';
import type { SlotRef } from '@/domain/schedule';
import type { Setup } from '@/domain/setup';
import { readFlags } from '@/domain/statLevels';
import type {
  ClockConfig,
  ID,
  LiveState,
  MatchStatus,
  Play,
  PlayRow,
  Side,
  Stage,
  StatFlags,
} from '@/domain/types';

export type { Bundle, MatchView };

export const SessionUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  image: z.string().optional(),
});
export type SessionUser = z.infer<typeof SessionUserSchema>;

export const MeResponseSchema = z.object({ user: SessionUserSchema });
export type MeResponse = z.infer<typeof MeResponseSchema>;

export const ApiErrorCodeSchema = z.enum([
  'unauthorized',
  'forbidden',
  'not-found',
  'bad-request',
  'too-large',
  'unsupported-media-type',
  'gone',
  'conflict',
  'taken',
  'closed',
  'stale',
  'locked',
  'tie',
  'invalid',
  /** The tournament is archived or deleted. */
  'read-only',
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

export const ApiErrorSchema = z.object({
  error: ApiErrorCodeSchema,
  message: z.string().optional(),
  /**
   * `locked`: the locked keys; `invalid` from makeSchedule: `SetupIssue[]`; `invalid` from scorePush and
   * editPlays over players on neither team: `UnknownPlayers`.
   */
  details: z.unknown().optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

// Tournament shapes. Text and list sizes are bounded; whether a setup is complete is `validateSetup`'s job.

/** Postgres cannot store U+0000. */
const text = (max: number, min = 0) =>
  z
    .string()
    .min(min)
    .max(max)
    .refine((v) => !v.includes('\u0000'), 'NUL is not allowed');
const IdSchema = text(64, 1);
const int = (min: number, max: number) => z.number().int().min(min).max(max);
const weight = z.number().finite().min(-1000).max(1000);

const MAX_TEAMS = 4;
const MAX_PLAYERS = 30;
const MAX_REFEREES = 50;
/** Most play rows a match holds, and so the most one request carries. */
export const MAX_PLAYS = 1000;

/**
 * Also reads flags from before `incomplete` existed (old devices and drafts). The assertion only hides that
 * the key may be missing on the way in.
 */
export const StatFlagsSchema = z
  .object({
    pull: z.boolean(),
    int: z.boolean(),
    sack: z.boolean(),
    offense: z.boolean(),
    incomplete: z.boolean().optional(),
    pbu: z.boolean(),
  })
  .strict()
  .transform(readFlags) as z.ZodType<StatFlags>;

export const ClockConfigSchema: z.ZodType<ClockConfig> = z
  .object({
    periods: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    periodMin: int(0, 1000),
    breakMin: int(0, 1000),
    mode: z.enum(['running', 'stopLate', 'stopEvery']),
    lateMin: int(0, 1000),
    timeouts: int(0, 100),
  })
  .strict();

export const SetupSchema: z.ZodType<Setup> = z
  .object({
    name: text(80),
    date: text(10),
    format: z.enum(['rr', 'rrFinal', 'semiFinal']),
    thirdPlace: z.boolean(),
    fields: z.union([z.literal(1), z.literal(2)]),
    startTime: text(5),
    slotMin: int(0, 1000),
    clock: ClockConfigSchema,
    refsPerMatch: z.union([z.literal(1), z.literal(2)]),
    stats: StatFlagsSchema,
    standingPoints: z.object({ win: int(-100, 100), draw: int(-100, 100), loss: int(-100, 100) }).strict(),
    mvp: z
      .object({
        passTd: weight,
        td: weight,
        point: weight,
        int: weight,
        sack: weight,
        pull: weight,
        pbu: weight,
      })
      .strict(),
    teams: z
      .array(
        z
          .object({
            id: IdSchema,
            name: text(80),
            color: text(16),
            players: z
              .array(
                z
                  .object({
                    id: IdSchema,
                    personId: IdSchema.nullable(),
                    name: text(80),
                    jersey: text(8),
                    isQb: z.boolean(),
                  })
                  .strict(),
              )
              .max(MAX_PLAYERS),
          })
          .strict(),
      )
      .max(MAX_TEAMS),
    referees: z.array(z.object({ id: IdSchema, name: text(80) }).strict()).max(MAX_REFEREES),
  })
  .strict();

const SideSchema = z.enum(['home', 'away']);
const WhoSchema = IdSchema.nullable();
const base = { side: SideSchema, period: int(1, 20) };
const play = <T extends string, S extends z.ZodRawShape>(type: T, shape: S) =>
  z.object({ ...base, type: z.literal(type), ...shape }).strict();

export const PlaySchema: z.ZodType<Play> = z.discriminatedUnion('type', [
  play('pull', { d: WhoSchema }),
  play('td', { r: WhoSchema, passer: WhoSchema }),
  play('xp', { points: z.union([z.literal(0), z.literal(1), z.literal(2)]), r: WhoSchema }),
  play('int', { d: WhoSchema, passer: WhoSchema }),
  play('sack', { d: WhoSchema }),
  play('catch', { r: WhoSchema, d: WhoSchema, passer: WhoSchema }),
  play('incomplete', { d: WhoSchema, passer: WhoSchema }),
  play('run', { r: WhoSchema, d: WhoSchema }),
  play('safety', { d: WhoSchema }),
  play('dtd', { d: WhoSchema, fromInt: z.boolean(), passer: WhoSchema }),
  play('adjust', { delta: int(-50, 50), reason: text(200) }),
  play('possession', {}),
  play('timeout', {}),
  play('qb', { r: IdSchema }),
  play('period', {}),
]);

export const PlayRowSchema: z.ZodType<PlayRow> = z
  .object({ id: IdSchema, ord: z.number().finite(), deleted: z.boolean(), data: PlaySchema })
  .strict();

export const LiveStateSchema: z.ZodType<LiveState> = z
  .object({
    first: SideSchema.nullable(),
    startQb: z.object({ home: WhoSchema, away: WhoSchema }).strict(),
    stats: StatFlagsSchema,
    clock: ClockConfigSchema,
    clockState: z
      .object({ runningSince: z.number().finite().nullable(), remainingMs: z.number().finite() })
      .strict(),
    breakUntil: z.number().finite().nullable(),
  })
  .strict();

const SlotRefSchema: z.ZodType<SlotRef> = z.union([
  z.object({ kind: z.literal('team'), teamId: IdSchema }),
  z.object({
    kind: z.literal('rank'),
    rank: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  }),
  z.object({ kind: z.enum(['winner', 'loser']), matchKey: z.string() }),
]);

const MatchStatusSchema = z.enum(['scheduled', 'live', 'review', 'final']);
const StageSchema = z.enum(['rr', 'semi', 'third', 'final']);
const FieldSchema = z.union([z.literal(1), z.literal(2)]);

export const MatchViewSchema: z.ZodType<MatchView> = z.object({
  id: IdSchema,
  key: z.string(),
  stage: StageSchema,
  round: z.number().int(),
  field: FieldSchema,
  ord: z.number().int(),
  startTime: z.string(),
  home: SlotRefSchema,
  away: SlotRefSchema,
  homeId: IdSchema.nullable(),
  awayId: IdSchema.nullable(),
  refMainId: IdSchema.nullable(),
  refSideId: IdSchema.nullable(),
  status: MatchStatusSchema,
  statsOverride: StatFlagsSchema.nullable(),
  clockOverride: ClockConfigSchema.nullable(),
  live: LiveStateSchema.nullable(),
  manual: z.object({ home: z.number(), away: z.number() }).nullable(),
  plays: z.array(PlayRowSchema),
  lastPushAt: z.string().nullable(),
});

const bundleShape = {
  id: IdSchema,
  rev: z.number().int(),
  setup: SetupSchema,
  picks: z.array(z.array(IdSchema)),
  matches: z.array(MatchViewSchema),
};
/** Also what `GET /api/public/:slug` returns, with every `personId` null. */
export const BundleSchema: z.ZodType<Bundle> = z.object(bundleShape);

export const TournamentStateSchema = z.enum(['active', 'archived', 'deleted']);
export type TournamentState = z.infer<typeof TournamentStateSchema>;

export interface OrganizerBundle extends Bundle {
  state: TournamentState;
  viewSlug: string;
  /** Match id to scorer token. */
  tokens: Record<ID, string>;
  /** Matches a scorer's device holds the right to write. */
  held: ID[];
}
export const OrganizerBundleSchema: z.ZodType<OrganizerBundle> = z.object({
  ...bundleShape,
  state: TournamentStateSchema,
  viewSlug: z.string(),
  tokens: z.record(z.string()),
  held: z.array(IdSchema),
});

export const TournamentItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  date: z.string(),
  started: z.boolean(),
  /** A schedule has been made. */
  scheduled: z.boolean(),
  finished: z.boolean(),
  state: TournamentStateSchema,
});
export type TournamentItem = z.infer<typeof TournamentItemSchema>;
export const TournamentListSchema = z.object({ items: z.array(TournamentItemSchema) });
export type TournamentList = z.infer<typeof TournamentListSchema>;

export const PeopleListSchema = z.object({
  items: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type PeopleList = z.infer<typeof PeopleListSchema>;

export const EmptyBodySchema = z.object({}).strict();
export const TournamentActionSchema = z.enum(['archive', 'unarchive', 'delete', 'restore']);
export type TournamentAction = z.infer<typeof TournamentActionSchema>;
export const SetStateBodySchema = z.object({ action: TournamentActionSchema }).strict();
export const SaveSetupBodySchema = z.object({ rev: z.number().int(), setup: SetupSchema }).strict();
export const MakeScheduleBodySchema = z.object({ rev: z.number().int() }).strict();
export const PatchMatchBodySchema = z
  .object({
    field: FieldSchema,
    round: int(1, 100),
    ord: int(0, 1000),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    refMainId: IdSchema.nullable(),
    refSideId: IdSchema.nullable(),
    statsOverride: StatFlagsSchema.nullable(),
    clockOverride: ClockConfigSchema.nullable(),
  })
  .partial()
  .strict();
export type PatchMatchBody = z.infer<typeof PatchMatchBodySchema>;

// Scoring a match. The scorer's link is the credential: these shapes carry no email, person id or token.

export interface ScoreTeam {
  id: ID;
  name: string;
  color: string;
  players: { id: ID; name: string; jersey: string; isQb: boolean }[];
}
export interface ScoreContext {
  tournamentName: string;
  matchId: ID;
  label: string;
  stage: Stage;
  field: 1 | 2;
  startTime: string;
  home: ScoreTeam | null;
  away: ScoreTeam | null;
  refMain: string | null;
  refSide: string | null;
  defaults: { stats: StatFlags; clock: ClockConfig };
}
export interface ScoreSnapshot {
  ctx: ScoreContext;
  status: MatchStatus;
  live: LiveState | null;
  plays: PlayRow[];
  lastPushAt: string | null;
  /** The organizer's typed result; it replaces the score from the plays. */
  manual: Record<Side, number> | null;
}
/** `GET /api/score/:token?w=<writerId>`. */
export type ScorePeek = ScoreSnapshot & { writer: 'none' | 'other' | 'you' };
export interface PushBody {
  writerId: ID;
  pushId: ID;
  /** Goes up with every new body from this device; the server ignores one not above the last it stored. */
  seq: number;
  status: MatchStatus;
  live: LiveState | null;
  /** Only the rows that changed. */
  plays: PlayRow[];
}
export interface PushOk {
  ctx: ScoreContext;
}

/** Who the plays or starting quarterbacks named that the client must replace before sending again. */
export const UnknownPlayersSchema = z.object({ unknownPlayers: z.array(IdSchema) });
export type UnknownPlayers = z.infer<typeof UnknownPlayersSchema>;

export const ClaimBodySchema = z.object({ writerId: IdSchema, force: z.boolean() }).strict();
/** Enough of a push to decide whether this device may write at all. */
export const PushEnvelopeSchema = z.object({ writerId: IdSchema, pushId: IdSchema });
export const PushBodySchema: z.ZodType<PushBody> = z
  .object({
    writerId: IdSchema,
    pushId: IdSchema,
    seq: int(0, 2_147_483_647),
    status: MatchStatusSchema,
    live: LiveStateSchema.nullable(),
    plays: z.array(PlayRowSchema).max(MAX_PLAYS),
  })
  .strict();

// Organizer corrections.

export const ManualBodySchema = z.object({ home: int(0, 200), away: int(0, 200) }).strict();
export const EditPlaysBodySchema = z
  .object({ rev: z.number().int(), plays: z.array(PlayRowSchema).max(MAX_PLAYS) })
  .strict();
export const PicksBodySchema = z.object({ order: z.array(IdSchema) }).strict();
