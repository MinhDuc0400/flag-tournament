/** The organizer's calls. Screens take this as a prop so tests can stand in for the server. */
import { apiCall } from '@/api/client';
import {
  OrganizerBundleSchema,
  PeopleListSchema,
  TournamentListSchema,
  type OrganizerBundle,
  type PeopleList,
  type TournamentList,
} from '@/api/contract';
import type { Setup } from '@/domain/setup';

export interface OrganizerApi {
  list(): Promise<TournamentList>;
  create(): Promise<OrganizerBundle>;
  get(id: string): Promise<OrganizerBundle>;
  save(id: string, rev: number, setup: Setup): Promise<OrganizerBundle>;
  makeSchedule(id: string, rev: number): Promise<OrganizerBundle>;
  people(): Promise<PeopleList>;
}

export const organizerApi: OrganizerApi = {
  list: () => apiCall('listTournaments', {}, TournamentListSchema),
  create: () => apiCall('createTournament', { body: {} }, OrganizerBundleSchema),
  get: (id) => apiCall('getTournament', { params: { id } }, OrganizerBundleSchema),
  save: (id, rev, setup) =>
    apiCall('saveSetup', { params: { id }, body: { rev, setup } }, OrganizerBundleSchema),
  makeSchedule: (id, rev) =>
    apiCall('makeSchedule', { params: { id }, body: { rev } }, OrganizerBundleSchema),
  people: () => apiCall('listPeople', {}, PeopleListSchema),
};
