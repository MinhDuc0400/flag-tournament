/** Names and descriptions as the scorer's screens show them. */
import type { ScoreTeam } from '@/api/contract';
import { describePlay } from '@/domain/describe';
import { playerTitle } from '@/domain/player';
import type { ID, Play, Side } from '@/domain/types';
import { t } from '@/i18n/vi';

export type Teams = Record<Side, ScoreTeam>;

export const SIDES: Side[] = ['home', 'away'];

export function playerName(teams: Teams, id: ID): string {
  const player = [...teams.home.players, ...teams.away.players].find((p) => p.id === id);
  return player ? playerTitle(player) : t.play.unknown;
}

/** `periods`: regular periods of the match, to name a move into overtime. */
export function playText(play: Play, teams: Teams, periods?: number): string {
  if (play.type === 'period' && periods !== undefined && play.period >= periods) return t.score.overtime;
  return describePlay(
    play,
    (id) => playerName(teams, id),
    (side) => teams[side].name,
  );
}

export function periodName(period: number, periods: number): string {
  if (period <= periods) return t.score.period(period);
  return t.score.overtimeN(period - periods);
}

/** Both teams, or null while the pairing is not decided. */
export function teamsOf(ctx: { home: ScoreTeam | null; away: ScoreTeam | null }): Teams | null {
  return ctx.home && ctx.away ? { home: ctx.home, away: ctx.away } : null;
}
