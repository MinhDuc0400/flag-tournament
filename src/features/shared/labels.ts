/** How teams, matches and slots are named, from the bundle alone. */
import { matchLabel, matchScore, type Bundle, type MatchView } from '@/domain/bundle';
import { playerTitle } from '@/domain/player';
import type { SlotRef } from '@/domain/schedule';
import type { ID, Side } from '@/domain/types';
import { t } from '@/i18n/vi';

export const SIDES: Side[] = ['home', 'away'];

/** The order of the day: by round, then as scheduled. */
export function inDayOrder(matches: MatchView[]): MatchView[] {
  return [...matches].sort((a, b) => a.round - b.round || a.ord - b.ord || a.field - b.field);
}

export function teamName(bundle: Bundle, id: ID): string {
  const index = bundle.setup.teams.findIndex((team) => team.id === id);
  return bundle.setup.teams[index]?.name.trim() || t.setup.teamN(index + 1);
}

export function teamColor(bundle: Bundle, id: ID | null): string {
  return bundle.setup.teams.find((team) => team.id === id)?.color || '#0c1712';
}

export function playerLabel(bundle: Bundle, id: ID): string {
  const player = bundle.setup.teams.flatMap((team) => team.players).find((p) => p.id === id);
  return player ? playerTitle(player) : t.play.unknown;
}

/** Like the domain's label, but the two semi finals are told apart. */
export function matchName(match: MatchView): string {
  return match.stage === 'semi' ? t.slot.semi(match.key.replace('sf', '')) : matchLabel(match);
}

export function slotLabel(bundle: Bundle, slot: SlotRef): string {
  if (slot.kind === 'team') return teamName(bundle, slot.teamId);
  if (slot.kind === 'rank') return t.slot.rank(slot.rank);
  const match = bundle.matches.find((m) => m.key === slot.matchKey);
  const name = match ? matchName(match).toLowerCase() : slot.matchKey;
  return t.slot[slot.kind](name);
}

export function sideName(bundle: Bundle, match: MatchView, side: Side): string {
  const id = side === 'home' ? match.homeId : match.awayId;
  return id ? teamName(bundle, id) : slotLabel(bundle, match[side]);
}

/** Null before the start: there is nothing to count yet. */
export function shownScore(match: MatchView): Record<Side, number> | null {
  return match.status === 'scheduled' && !match.manual ? null : matchScore(match);
}

/** Null until the match is final, and in a draw. */
export function winnerOf(match: MatchView): Side | null {
  if (match.status !== 'final') return null;
  const { home, away } = matchScore(match);
  if (home === away) return null;
  return home > away ? 'home' : 'away';
}

export function statusLabel(match: MatchView): string {
  const status = t.status[match.status];
  if (match.status === 'live' || match.status === 'review') return `${status} · ${t.status.unconfirmed}`;
  return match.manual ? `${status} · ${t.status.manual}` : status;
}
