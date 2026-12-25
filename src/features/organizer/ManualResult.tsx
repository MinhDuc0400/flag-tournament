/** A score typed by the organizer, for a match the app did not (or could not) record. */
import { useState } from 'react';
import type { MatchView } from '@/domain/bundle';
import { activePlays } from '@/domain/play';
import type { Side } from '@/domain/types';
import { t } from '@/i18n/vi';
import { shownScore, SIDES } from '@/features/shared/labels';
import { Button } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { ErrorBanner } from '@/ui/ErrorBanner';
import { Field } from '@/ui/Field';

type Score = Record<Side, number>;
const shown = (s: Score) => `${s.home}–${s.away}`;
const BLANK: Record<Side, string> = { home: '', away: '' };

/** Null unless the text is a whole number from 0 to 200. */
function points(text: string): number | null {
  const digits = text.trim();
  return /^\d{1,3}$/.test(digits) && Number(digits) <= 200 ? Number(digits) : null;
}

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
  const current = shownScore(match);
  // The fields follow the score until the organizer edits one; from then on both are theirs.
  const [typed, setTyped] = useState<Record<Side, string> | null>(null);
  const fields = typed ?? (current ? { home: String(current.home), away: String(current.away) } : BLANK);
  const [asking, setAsking] = useState<'save' | 'clear' | null>(null);
  const [problem, setProblem] = useState<'missing' | 'tie' | null>(null);

  if (!match.homeId || !match.awayId) return <p className="text-sm">{t.manual.noTeams}</p>;

  const home = points(fields.home);
  const away = points(fields.away);
  const next = home === null || away === null ? null : { home, away };
  const beingScored =
    match.status === 'live' || match.status === 'review' || (match.status !== 'final' && held);
  const type = (side: Side, text: string) => {
    setTyped((was) => ({ ...(was ?? fields), [side]: text }));
    setProblem(null);
  };
  const press = () => {
    if (!next) return setProblem('missing');
    if (match.stage !== 'rr' && next.home === next.away) return setProblem('tie');
    setAsking('save');
  };
  const question = (score: Score) => {
    const result = t.manual.result(names.home, score.home, score.away, names.away);
    const change = current ? ` ${t.manual.numbers(shown(current), shown(score))}` : '';
    return `${result}${change} ${beingScored ? t.manual.busyAsk : t.manual.saveAsk}`;
  };

  return (
    <section className="flex flex-col gap-2 rounded-[10px] border border-ink/20 p-3">
      <h2 className="font-display text-2xl font-bold">{t.manual.title}</h2>
      <p className="text-sm">{t.manual.hint}</p>
      <div className="grid grid-cols-2 items-end gap-2">
        {SIDES.map((side) => (
          <Field
            key={side}
            label={t.manual.of(names[side])}
            inputMode="numeric"
            value={fields[side]}
            onChange={(e) => type(side, e.target.value)}
          />
        ))}
      </div>
      {problem && <ErrorBanner>{problem === 'tie' ? t.manual.tie : t.manual.needBoth}</ErrorBanner>}
      <Button size="lg" variant="primary" disabled={busy} onClick={press}>
        {t.manual.save}
      </Button>
      {match.manual && (
        <Button disabled={busy} onClick={() => setAsking('clear')}>
          {t.manual.clear}
        </Button>
      )}
      {asking === 'save' && next && (
        <ConfirmSheet
          title={t.manual.title}
          question={question(next)}
          onConfirm={() => {
            setAsking(null);
            onSave(next.home, next.away);
          }}
          onClose={() => setAsking(null)}
        />
      )}
      {asking === 'clear' && (
        <ConfirmSheet
          title={t.manual.clear}
          question={activePlays(match.plays).length > 0 ? t.manual.clearToReview : t.manual.clearToScheduled}
          onConfirm={() => {
            setAsking(null);
            onClear();
          }}
          onClose={() => setAsking(null)}
        />
      )}
    </section>
  );
}
