/** A score typed by the organizer, for a match the app did not (or could not) record. */
import { useState } from 'react';
import { matchScore, type MatchView } from '@/domain/bundle';
import { activePlays } from '@/domain/play';
import type { Side } from '@/domain/types';
import { t } from '@/i18n/vi';
import { SIDES } from '@/features/shared/labels';
import { Button } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { ErrorBanner } from '@/ui/ErrorBanner';
import { NumberField } from '@/ui/NumberField';

type Score = Record<Side, number>;
const shown = (s: Score) => `${s.home}–${s.away}`;

export function ManualResult({
  match,
  names,
  held,
  busy,
  onSave,
  onClear,
}: {
  match: MatchView;
  names: Record<Side, string>;
  /** A scorer's device has the right to write. */
  held: boolean;
  busy: boolean;
  onSave: (home: number, away: number) => void;
  onClear: () => void;
}) {
  const current = matchScore(match);
  // The fields follow the score until the organizer edits one; `from` is what it was then.
  const [typed, setTyped] = useState<{ score: Score; from: Score } | null>(null);
  const score = typed?.score ?? current;
  const touch = () => setTyped((was) => was ?? { score: current, from: current });
  const set = (side: Side, n: number) =>
    setTyped((was) => ({ from: was?.from ?? current, score: { ...(was?.score ?? current), [side]: n } }));
  const [asking, setAsking] = useState<'save' | 'clear' | null>(null);
  const [tied, setTied] = useState(false);

  if (!match.homeId || !match.awayId) return <p className="text-sm">{t.manual.noTeams}</p>;

  const beingScored =
    match.status === 'live' || match.status === 'review' || (match.status !== 'final' && held);
  const save = () => {
    setAsking(null);
    onSave(score.home, score.away);
  };
  const press = () => {
    const level = match.stage !== 'rr' && score.home === score.away;
    setTied(level);
    if (level) return;
    const moved = typed !== null && shown(typed.from) !== shown(current);
    if (beingScored || match.status === 'final' || moved) setAsking('save');
    else save();
  };

  return (
    <section className="flex flex-col gap-2 rounded-[10px] border border-ink/20 p-3">
      <h2 className="font-display text-2xl font-bold">{t.manual.title}</h2>
      <p className="text-sm">{t.manual.hint}</p>
      {/* Any input is an edit, also one that types the number already there. */}
      <div className="grid grid-cols-2 items-end gap-2" onChange={touch}>
        {SIDES.map((side) => (
          <NumberField
            key={side}
            label={t.manual.of(names[side])}
            value={score[side]}
            min={0}
            max={200}
            onChange={(n) => set(side, n)}
          />
        ))}
      </div>
      {tied && <ErrorBanner>{t.manual.tie}</ErrorBanner>}
      <Button size="lg" variant="primary" disabled={busy} onClick={press}>
        {t.manual.save}
      </Button>
      {match.manual && (
        <Button disabled={busy} onClick={() => setAsking('clear')}>
          {t.manual.clear}
        </Button>
      )}
      {asking && (
        <ConfirmSheet
          title={asking === 'save' ? t.manual.title : t.manual.clear}
          question={
            asking === 'save'
              ? `${t.manual.numbers(shown(current), shown(score))} ${
                  beingScored ? t.manual.busyAsk : t.manual.saveAsk
                }`
              : activePlays(match.plays).length > 0
                ? t.manual.clearToReview
                : t.manual.clearToScheduled
          }
          onConfirm={() => {
            if (asking === 'save') return save();
            setAsking(null);
            onClear();
          }}
          onClose={() => setAsking(null)}
        />
      )}
    </section>
  );
}
