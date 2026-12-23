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
  // Taken once: a running score must not move the numbers under the organizer's thumb.
  const [score, setScore] = useState(() => matchScore(match));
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
    if (beingScored) setAsking('save');
    else save();
  };

  return (
    <section className="flex flex-col gap-2 rounded-[10px] border border-ink/20 p-3">
      <h2 className="font-display text-2xl font-bold">{t.manual.title}</h2>
      <p className="text-sm">{t.manual.hint}</p>
      <div className="grid grid-cols-2 items-end gap-2">
        {SIDES.map((side) => (
          <NumberField
            key={side}
            label={t.manual.of(names[side])}
            value={score[side]}
            min={0}
            max={200}
            onChange={(n) => setScore((s) => ({ ...s, [side]: n }))}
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
              ? t.manual.busyAsk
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
