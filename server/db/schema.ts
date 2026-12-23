import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type { Setup } from '../../src/domain/setup';
import type { SlotRef } from '../../src/domain/schedule';
import type { ClockConfig, ID, LiveState, MatchStatus, Play, Stage, StatFlags } from '../../src/domain/types';

const ts = (name: string) => timestamp(name, { withTimezone: true });

// Better Auth core tables (field names match the Drizzle adapter defaults).
export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const session = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: ts('expires_at').notNull(),
  token: text('token').notNull().unique(),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
});

export const account = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: ts('access_token_expires_at'),
  refreshTokenExpiresAt: ts('refresh_token_expires_at'),
  scope: text('scope'),
  password: text('password'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: ts('expires_at').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

// Tournament data. Every write under a tournament bumps `tournaments.rev` (see `touch`).

/** `Setup` without the parts that have their own tables. */
export type TournamentConfig = Omit<Setup, 'teams' | 'referees'> & { sport: 'flag-5v5' };

export const people = pgTable(
  'people',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
  },
  (t) => [index('people_owner_idx').on(t.ownerId)],
);

export const tournaments = pgTable(
  'tournaments',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    config: jsonb('config').$type<TournamentConfig>().notNull(),
    viewSlug: text('view_slug').notNull().unique(),
    picks: jsonb('picks').$type<ID[][]>().notNull().default([]),
    rev: integer('rev').notNull(),
    /** Read only, out of the main list. Kept when an archived tournament is deleted. */
    archivedAt: ts('archived_at'),
    /** Read only, and its links stop working. Rows are never removed. */
    deletedAt: ts('deleted_at'),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [index('tournaments_owner_idx').on(t.ownerId)],
);

const tournamentId = () =>
  text('tournament_id')
    .notNull()
    .references(() => tournaments.id, { onDelete: 'cascade' });

export const teams = pgTable(
  'teams',
  {
    id: text('id').primaryKey(),
    tournamentId: tournamentId(),
    seed: integer('seed').notNull(),
    name: text('name').notNull(),
    color: text('color').notNull(),
  },
  (t) => [index('teams_tournament_idx').on(t.tournamentId)],
);

export const roster = pgTable(
  'roster',
  {
    id: text('id').primaryKey(),
    teamId: text('team_id')
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    /** Null until the player has a name. */
    personId: text('person_id').references(() => people.id),
    name: text('name').notNull(),
    jersey: text('jersey').notNull(),
    isQb: boolean('is_qb').notNull(),
    pos: integer('pos').notNull(),
  },
  (t) => [index('roster_team_idx').on(t.teamId)],
);

export const referees = pgTable(
  'referees',
  {
    id: text('id').primaryKey(),
    tournamentId: tournamentId(),
    name: text('name').notNull(),
    pos: integer('pos').notNull(),
  },
  (t) => [index('referees_tournament_idx').on(t.tournamentId)],
);

export const matches = pgTable(
  'matches',
  {
    id: text('id').primaryKey(),
    tournamentId: tournamentId(),
    key: text('key').notNull(),
    stage: text('stage').$type<Stage>().notNull(),
    round: integer('round').notNull(),
    field: integer('field').$type<1 | 2>().notNull(),
    ord: integer('ord').notNull(),
    startTime: text('start_time').notNull(),
    home: jsonb('home').$type<SlotRef>().notNull(),
    away: jsonb('away').$type<SlotRef>().notNull(),
    // Team and referee ids are cleared by hand when the setup drops them.
    homeId: text('home_id'),
    awayId: text('away_id'),
    refMainId: text('ref_main_id'),
    refSideId: text('ref_side_id'),
    status: text('status').$type<MatchStatus>().notNull().default('scheduled'),
    statsOverride: jsonb('stats_override').$type<StatFlags>(),
    clockOverride: jsonb('clock_override').$type<ClockConfig>(),
    live: jsonb('live').$type<LiveState>(),
    manual: jsonb('manual').$type<{ home: number; away: number }>(),
    scorerToken: text('scorer_token').notNull().unique(),
    writerId: text('writer_id'),
    lastPushId: text('last_push_id'),
    lastPushSeq: integer('last_push_seq'),
    lastPushAt: ts('last_push_at'),
  },
  (t) => [index('matches_tournament_idx').on(t.tournamentId)],
);

export const plays = pgTable(
  'plays',
  {
    id: text('id').notNull(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    ord: doublePrecision('ord').notNull(),
    deleted: boolean('deleted').notNull().default(false),
    data: jsonb('data').$type<Play>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.id] })],
);
