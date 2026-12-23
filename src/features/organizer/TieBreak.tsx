/** Teams the criteria cannot separate: the organizer says who is above whom. */
import { useId, useState } from 'react';
import { tableOf, type Bundle } from '@/domain/bundle';
import type { ID } from '@/domain/types';
import { t } from '@/i18n/vi';
import { teamName } from '@/features/shared/labels';
import { Button } from '@/ui/Button';

const RR_MATCHES = 6;
const sameTeams = (a: ID[], b: ID[]) => a.length === b.length && a.every((id) => b.includes(id));

interface Props {
  bundle: Bundle;
  busy: boolean;
  /** True when the order was stored. */
  onPick: (order: ID[]) => Promise<boolean>;
}

function Group({ bundle, teams, busy, onPick }: Props & { teams: ID[] }) {
  const titleId = useId();
  const [order, setOrder] = useState<ID[]>([]);
  const open = tableOf(bundle).unresolved.some((tied) => sameTeams(tied, teams));
  const [again, setAgain] = useState(false);
  const current = tableOf(bundle)
    .rows.filter((row) => teams.includes(row.teamId))
    .map((row) => teamName(bundle, row.teamId));

  if (!open && !again) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-[10px] bg-soft p-2">
        <p className="min-w-0 break-words text-sm font-semibold">{t.tie.picked(current.join(', '))}</p>
        <Button className="shrink-0 text-sm" onClick={() => setAgain(true)}>
          {t.tie.again}
        </Button>
      </div>
    );
  }

  const save = async () => {
    if (await onPick(order)) {
      setOrder([]);
      setAgain(false);
    }
  };
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2 rounded-[10px] bg-pick p-3">
      <h2 id={titleId} className="font-display text-2xl font-bold">
        {t.tie.title}
      </h2>
      <p className="text-sm">{t.tie.hint}</p>
      <ol>
        {order.map((id, i) => (
          <li key={id} className="break-words font-bold">
            {i + 1}. {teamName(bundle, id)}
          </li>
        ))}
      </ol>
      {teams
        .filter((id) => !order.includes(id))
        .map((id) => (
          <Button key={id} className="break-words bg-white" onClick={() => setOrder([...order, id])}>
            {teamName(bundle, id)}
          </Button>
        ))}
      <div className="grid grid-cols-2 gap-2">
        <Button className="bg-white" disabled={order.length === 0} onClick={() => setOrder([])}>
          {t.tie.reset}
        </Button>
        <Button variant="dark" disabled={busy || order.length !== teams.length} onClick={() => void save()}>
          {t.tie.save}
        </Button>
      </div>
    </section>
  );
}

/** Only once the round robin is complete: before that a tie may still break by itself. */
export function TieBreak(props: Props) {
  const rr = props.bundle.matches.filter((m) => m.stage === 'rr');
  if (rr.length !== RR_MATCHES || rr.some((m) => m.status !== 'final')) return null;
  return tableOf({ ...props.bundle, picks: [] }).unresolved.map((teams) => (
    <Group key={[...teams].sort().join()} {...props} teams={teams} />
  ));
}
