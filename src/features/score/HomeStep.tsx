import { homeActions, type Action } from '@/domain/flow';
import { isPointsOnly } from '@/domain/statLevels';
import type { Side, StatFlags } from '@/domain/types';
import { t } from '@/i18n/vi';
import { Button } from '@/ui/Button';
import { SIDES, type Teams } from './labels';

export interface HomeStepProps {
  flags: StatFlags;
  teams: Teams;
  offense: Side;
  onAction: (action: Action) => void;
  onTd: (side: Side) => void;
}

/** What happened in the last play. */
export function HomeStep({ flags, teams, offense, onAction, onTd }: HomeStepProps) {
  if (isPointsOnly(flags)) {
    return (
      <>
        <h2 className="flex min-h-[46px] shrink-0 items-center font-display text-2xl font-bold">
          {t.score.homeQuestionPoints}
        </h2>
        <div className="grid min-h-0 flex-1 auto-rows-[minmax(46px,1fr)] gap-1.5">
          {SIDES.map((side) => (
            <button
              key={side}
              type="button"
              aria-label={t.score.tdFor(teams[side].name)}
              onClick={() => onTd(side)}
              style={{ backgroundColor: teams[side].color }}
              className="flex min-w-0 flex-col items-center justify-center rounded-[10px] px-2 text-white"
            >
              <span className="font-display text-4xl font-bold leading-none">{t.score.tdSix}</span>
              <span className="w-full truncate text-center text-lg font-semibold">{teams[side].name}</span>
            </button>
          ))}
        </div>
        <Button size="lg" onClick={() => onAction('more')}>
          {t.score.actions.more}
        </Button>
      </>
    );
  }

  const actions = homeActions(flags);
  return (
    <>
      <div className="flex min-h-[46px] shrink-0 flex-col justify-center">
        <h2 className="font-display text-2xl font-bold leading-tight">{t.score.homeQuestion}</h2>
        <p className="truncate text-sm font-semibold" style={{ color: teams[offense].color }}>
          {t.score.attacking(teams[offense].name)}
        </p>
      </div>
      <div className="grid min-h-0 flex-1 auto-rows-[minmax(46px,1fr)] grid-cols-2 gap-1.5">
        {actions.map((action, i) => (
          <Button
            key={action}
            variant={action === 'td' ? 'pick' : action === 'more' ? 'soft' : 'dark'}
            onClick={() => onAction(action)}
            // An odd count leaves one over: the commonest play takes the whole first row.
            className={`!min-h-0 font-display !text-[30px] font-bold leading-none ${
              i === 0 && actions.length % 2 === 1 ? 'col-span-2' : ''
            }`}
          >
            {t.score.actions[action]}
          </Button>
        ))}
      </div>
    </>
  );
}
