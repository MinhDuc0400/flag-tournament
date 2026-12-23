import type { Bundle, MatchView } from '@/domain/bundle';
import type { Teams } from '@/features/score/labels';
import { teamName } from '@/features/shared/labels';

/** The two teams as the play list takes them; null while one is not decided. */
export function teamsForLog(bundle: Bundle, match: MatchView): Teams | null {
  const side = (id: string | null) => {
    const team = bundle.setup.teams.find((x) => x.id === id);
    return team ? { ...team, name: teamName(bundle, team.id) } : null;
  };
  const home = side(match.homeId);
  const away = side(match.awayId);
  return home && away ? { home, away } : null;
}
