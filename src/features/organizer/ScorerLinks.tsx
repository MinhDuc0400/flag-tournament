/** One row for each match still to be scored, to hand its link to its scorer. */
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import type { OrganizerBundle } from '@/api/contract';
import type { MatchView } from '@/domain/bundle';
import { t } from '@/i18n/vi';
import { inDayOrder, matchName, sideName } from '@/features/shared/labels';
import { canShare, copyText, shareLink } from '@/lib/share';
import { Button } from '@/ui/Button';

function Row({ bundle, match }: { bundle: OrganizerBundle; match: MatchView }) {
  // Said about one link: a new one has not been copied or sent.
  const [said, setSaid] = useState<{ url: string; text: string | null } | null>(null);
  const name = matchName(match);
  const sides = `${sideName(bundle, match, 'home')} - ${sideName(bundle, match, 'away')}`;
  const referees = [match.refMainId, match.refSideId]
    .flatMap((id) => bundle.setup.referees.find((ref) => ref.id === id)?.name ?? [])
    .join(', ');
  const url = `${location.origin}/g/${bundle.tokens[match.id] ?? ''}`;

  const copy = async () => setSaid({ url, text: (await copyText(url)) ? t.qr.copied : t.qr.copyInMatch });
  const share = async () => {
    const result = await shareLink({ title: name, text: `${name}, ${match.startTime}: ${sides}`, url });
    setSaid({ url, text: result === 'failed' ? t.qr.shareFailed : null });
  };

  return (
    <li className="flex flex-col border-t border-ink/15 pt-1">
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1 font-semibold">
          <span>{`${match.startTime} · `}</span>
          <Link to={`/m/${match.id}`} className="inline-flex min-h-[46px] items-center underline">
            {name}
          </Link>
        </div>
        <Button aria-label={t.qr.copyOf(name)} onClick={() => void copy()}>
          {t.qr.copyShort}
        </Button>
        {canShare() && (
          <Button variant="primary" aria-label={t.qr.shareOf(name)} onClick={() => void share()}>
            {t.qr.shareShort}
          </Button>
        )}
      </div>
      <p className="break-words text-sm font-semibold">{sides}</p>
      {referees && <p className="break-words text-sm text-ink/70">{referees}</p>}
      {said?.url === url && said.text && (
        <p role="status" className="text-sm font-semibold">
          {said.text}
        </p>
      )}
    </li>
  );
}

export function ScorerLinks({ bundle }: { bundle: OrganizerBundle }) {
  const titleId = useId();
  const open = inDayOrder(bundle.matches).filter((match) => match.status !== 'final');
  if (open.length === 0) return null;
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-2 rounded-[10px] border border-ink/20 p-3"
    >
      <h2 id={titleId} className="font-display text-2xl font-bold">
        {t.qr.scorer}
      </h2>
      <p className="text-sm">{t.qr.scorerHint}</p>
      <ul className="flex flex-col gap-2">
        {open.map((match) => (
          <Row key={match.id} bundle={bundle} match={match} />
        ))}
      </ul>
    </section>
  );
}
