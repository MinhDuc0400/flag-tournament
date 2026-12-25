import { useState } from 'react';
import type { ScoreTeam } from '@/api/contract';
import type { Side, Who } from '@/domain/types';
import { t } from '@/i18n/vi';
import { Button } from '@/ui/Button';
import { PlayerGrid } from '@/ui/PlayerGrid';
import { Segmented } from '@/ui/Segmented';
import { useTapGuard } from '@/ui/useTapGuard';
import { QuestionHeader } from './WhoStep';

export interface XpStepProps {
  side: Side;
  team: ScoreTeam;
  /** Set when the TD can still be made a run; `jersey` is the passer's, null if not known. */
  passer: { jersey: string | null } | null;
  onRunTd: () => void;
  onXp: (points: 0 | 1 | 2, r: Who) => void;
}

/** The extra point after a TD. One point is preselected. */
export function XpStep({ side, team, passer, onRunTd, onXp }: XpStepProps) {
  const [points, setPoints] = useState<1 | 2>(1);
  // The choice appears where the scorer's cell was.
  const guard = useTapGuard('xp');
  return (
    <>
      {/* The run button sits beside the question: a fifteen-player grid needs the height. */}
      <div className="flex shrink-0 items-center gap-2">
        <div className="min-w-0 flex-1">
          <QuestionHeader question={t.score.ask.xp} team={team} />
        </div>
        {passer && (
          <Button className="w-[132px] shrink-0 !px-2 !text-sm leading-tight" onClick={onRunTd}>
            {passer.jersey === null ? t.score.runTdUnknown : t.score.runTd(passer.jersey)}
          </Button>
        )}
      </div>
      <div className="shrink-0">
        <Segmented
          label={t.score.points1or2}
          value={points}
          options={[
            { value: 1, label: t.score.points(1) },
            { value: 2, label: t.score.points(2) },
          ]}
          onChange={(value) => guard(() => setPoints(value))()}
        />
      </div>
      <PlayerGrid
        players={team.players}
        side={side}
        color={team.color}
        question="xp"
        onPick={(id) => onXp(points, id)}
      />
      <div className="grid shrink-0 grid-cols-2 gap-1.5">
        <Button onClick={() => onXp(points, null)}>{t.score.xpUnknown}</Button>
        <Button variant="outline" onClick={() => onXp(0, null)}>
          {t.score.xpFailed}
        </Button>
      </div>
    </>
  );
}
