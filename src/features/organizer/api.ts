/** The organizer's calls. Screens take this as a prop so tests can stand in for the server. */
import { apiCall } from '@/api/client';
import {
  OrganizerBundleSchema,
  PeopleListSchema,
  TournamentListSchema,
  type OrganizerBundle,
  type PatchMatchBody,
  type PeopleList,
  type TournamentAction,
  type TournamentList,
} from '@/api/contract';
import type { Setup } from '@/domain/setup';
import type { ID, PlayRow } from '@/domain/types';

export interface OrganizerApi {
  list(): Promise<TournamentList>;
  create(): Promise<OrganizerBundle>;
  get(id: string): Promise<OrganizerBundle>;
  save(id: string, rev: number, setup: Setup): Promise<OrganizerBundle>;
  makeSchedule(id: string, rev: number): Promise<OrganizerBundle>;
  people(): Promise<PeopleList>;
  setState(id: ID, action: TournamentAction): Promise<OrganizerBundle>;
}

const bundleCall = (route: Parameters<typeof apiCall>[0], id: ID, body?: unknown) =>
  apiCall<OrganizerBundle>(route, { params: { id }, body }, OrganizerBundleSchema);

const setState = (id: ID, action: TournamentAction) => bundleCall('setTournamentState', id, { action });

export const organizerApi: OrganizerApi = {
  list: () => apiCall('listTournaments', {}, TournamentListSchema),
  create: () => apiCall('createTournament', { body: {} }, OrganizerBundleSchema),
  get: (id) => apiCall('getTournament', { params: { id } }, OrganizerBundleSchema),
  save: (id, rev, setup) =>
    apiCall('saveSetup', { params: { id }, body: { rev, setup } }, OrganizerBundleSchema),
  makeSchedule: (id, rev) =>
    apiCall('makeSchedule', { params: { id }, body: { rev } }, OrganizerBundleSchema),
  people: () => apiCall('listPeople', {}, PeopleListSchema),
  setState,
};

/** What the screens of the day itself call. */
export interface MatchDayApi {
  get(id: ID): Promise<OrganizerBundle>;
  /** The bundle of the tournament the match belongs to. */
  getMatch(matchId: ID): Promise<OrganizerBundle>;
  newToken(matchId: ID): Promise<OrganizerBundle>;
  patchMatch(matchId: ID, body: PatchMatchBody): Promise<OrganizerBundle>;
  setManual(matchId: ID, home: number, away: number): Promise<OrganizerBundle>;
  clearManual(matchId: ID): Promise<OrganizerBundle>;
  editPlays(matchId: ID, rev: number, plays: PlayRow[]): Promise<OrganizerBundle>;
  setPicks(tournamentId: ID, order: ID[]): Promise<OrganizerBundle>;
  setState(tournamentId: ID, action: TournamentAction): Promise<OrganizerBundle>;
}

export const matchDayApi: MatchDayApi = {
  get: (id) => bundleCall('getTournament', id),
  getMatch: (id) => bundleCall('getMatch', id),
  newToken: (id) => bundleCall('newToken', id, {}),
  patchMatch: (id, body) => bundleCall('patchMatch', id, body),
  setManual: (id, home, away) => bundleCall('setManual', id, { home, away }),
  clearManual: (id) => bundleCall('clearManual', id),
  editPlays: (id, rev, plays) => bundleCall('editPlays', id, { rev, plays }),
  setPicks: (id, order) => bundleCall('setPicks', id, { order }),
  setState,
};
