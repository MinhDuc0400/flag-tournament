import { useId } from 'react';
import { finalRanking } from '@/domain/bracket';
import { bracketOf, tableOf, type Bundle } from '@/domain/bundle';
import { t } from '@/i18n/vi';
import { teamName } from './labels';

/** Nothing until every match is finished. Teams level on first place are all named. */
export function Champion({ bundle }: { bundle: Bundle }) {
  const titleId = useId();
  const ranking = finalRanking(
    bracketOf(bundle),
    tableOf(bundle),
    bundle.setup.teams.map((team) => team.id),
  );
  if (!ranking) return null;
  const first = ranking.filter((r) => r.rank === 1);
  return (
    <section aria-labelledby={titleId} className="rounded-[10px] bg-turf p-3 text-white">
      <h2 id={titleId} className="text-sm font-semibold">
        {first.length > 1 ? t.champion.shared : t.champion.one}
      </h2>
      <p className="break-words font-display text-3xl font-bold">
        {first.map((r) => teamName(bundle, r.teamId)).join(', ')}
      </p>
      <ol aria-label={t.champion.ranking} className="mt-1">
        {ranking.map((r) => (
          <li key={r.teamId} className="break-words">
            {r.rank}. {teamName(bundle, r.teamId)}
          </li>
        ))}
      </ol>
    </section>
  );
}
