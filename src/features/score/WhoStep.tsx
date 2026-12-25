import type { ScoreTeam } from '@/api/contract';
import type { Ask } from '@/domain/flow';
import type { ID, Side } from '@/domain/types';
import { t } from '@/i18n/vi';
import { Button } from '@/ui/Button';
import { PlayerGrid } from '@/ui/PlayerGrid';
import { useTapGuard } from '@/ui/useTapGuard';

export function QuestionHeader({
  question,
  team,
  onBack,
}: {
  question: string;
  team?: ScoreTeam;
  onBack?: () => void;
}) {
  return (
    <div className="flex min-h-[46px] shrink-0 items-center gap-2">
      {onBack && <Button onClick={onBack}>{t.score.back}</Button>}
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-2xl font-bold leading-tight">{question}</h2>
        {team && (
          <p className="truncate text-sm font-semibold" style={{ color: team.color }}>
            {team.name}
          </p>
        )}
      </div>
    </div>
  );
}

export function questionText(ask: Extract<Ask, { kind: 'who' }>): string {
  const { field, draft } = ask;
  if (field === 'r') {
    return draft.type === 'td'
      ? t.score.ask.td
      : draft.type === 'catch'
        ? t.score.ask.catch
        : t.score.ask.run;
  }
  switch (draft.type) {
    case 'sack':
      return t.score.ask.sack;
    case 'int':
      return t.score.ask.int;
    case 'incomplete':
      return t.score.ask.incomplete;
    case 'safety':
      return t.score.ask.safety;
    case 'dtd':
      return t.score.ask.td;
    default:
      return t.score.ask.pull;
  }
}

export interface WhoStepProps {
  question: string;
  side: Side;
  team: ScoreTeam;
  /** The non-player answer besides "unknown". */
  none: 'unknown' | 'out' | 'nobody' | 'required';
  onPick: (value: ID | 'unknown' | 'out' | 'nobody') => void;
  onBack: () => void;
}

export function WhoStep({ question, side, team, none, onPick, onBack }: WhoStepProps) {
  const guard = useTapGuard(`${side}:${question}`);
  return (
    <>
      <QuestionHeader question={question} team={team} onBack={onBack} />
      <PlayerGrid players={team.players} side={side} color={team.color} question={question} onPick={onPick} />
      {none !== 'required' && (
        <div className="grid shrink-0 auto-cols-fr grid-flow-col gap-1.5">
          {(none === 'out' || none === 'nobody') && (
            <Button size="lg" variant="outline" onClick={guard(() => onPick(none))}>
              {none === 'out' ? t.score.out : t.score.nobody}
            </Button>
          )}
          <Button size="lg" onClick={guard(() => onPick('unknown'))}>
            {t.score.unknownPlayer}
          </Button>
        </div>
      )}
    </>
  );
}
