import type { PlayRow } from '@/domain/types';

/** Rows still in effect, in match order. */
export const byOrdRows = (rows: PlayRow[]): PlayRow[] =>
  rows.filter((r) => !r.deleted).sort((a, b) => a.ord - b.ord || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
