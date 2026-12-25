/** The two teams' scores, each on its team colour. */
import type { Side } from '@/domain/types';
import { t } from '@/i18n/vi';
import { SIDES, type Teams } from './labels';

export function ScoreTiles({ teams, score }: { teams: Teams; score: Record<Side, number> }) {
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {SIDES.map((side) => (
        <div
          key={side}
          aria-label={t.score.scoreLabel(teams[side].name, score[side])}
          role="group"
          style={{ backgroundColor: teams[side].color }}
          className="min-w-0 rounded-[10px] px-2 py-2 text-center text-white"
        >
          <p className="truncate font-semibold">{teams[side].name}</p>
          <p className="font-display text-6xl font-bold leading-none">{score[side]}</p>
        </div>
      ))}
    </div>
  );
}
