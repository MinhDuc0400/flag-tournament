/** The four teams; tapping one opens its editor (`?team=`). Semi finals are seeded by their order. */
import { useSearchParams } from 'react-router-dom';
import type { SetupTeam } from '@/domain/setup';
import { t } from '@/i18n/vi';
import { Button } from '@/ui/Button';
import { TeamEditor, type PeopleSource } from './TeamEditor';
import { teamLabel, type StepProps } from './types';

export function StepTeams({ people, ...props }: StepProps & { people: PeopleSource }) {
  const { setup, update, issues, started } = props;
  const [search, setSearch] = useSearchParams();
  const open = setup.teams.findIndex((team) => team.id === search.get('team'));
  const team = setup.teams[open];
  const seeded = setup.format === 'semiFinal';

  if (team) {
    return (
      <>
        <Button className="self-start" onClick={() => setSearch({})}>
          {t.setup.team.allTeams}
        </Button>
        <TeamEditor key={team.id} {...props} team={team} people={people} />
      </>
    );
  }

  const move = (from: number, to: number) =>
    update((s) => {
      const teams = [...s.teams];
      teams.splice(to, 0, ...teams.splice(from, 1));
      return { ...s, teams };
    });

  const card = (item: SetupTeam, i: number) => {
    const count = issues.filter((issue) => issue.teamId === item.id).length;
    const name = teamLabel(setup, i, t.setup.teamN);
    return (
      <li key={item.id} className="flex items-stretch gap-1.5">
        <button
          type="button"
          onClick={() => setSearch({ team: item.id })}
          style={{ borderColor: item.color }}
          className="flex min-h-[72px] min-w-0 flex-1 flex-col justify-center rounded-[10px] border-l-[12px] bg-soft px-3 py-2 text-left"
        >
          {seeded && <span className="text-sm font-semibold text-ink/70">{t.setup.team.seed(i + 1)}</span>}
          <span className="w-full truncate text-lg font-bold">{name}</span>
          <span className="text-sm">
            {t.setup.team.players(item.players.length)}
            {count > 0 && (
              <span className="font-semibold text-[#b22a12]"> · {t.setup.team.issues(count)}</span>
            )}
          </span>
        </button>
        {seeded && (
          <div className="flex flex-col justify-center gap-1">
            <Button
              aria-label={t.setup.team.seedUp(name)}
              disabled={i === 0 || started}
              onClick={() => move(i, i - 1)}
              className="w-[46px]"
            >
              ↑
            </Button>
            <Button
              aria-label={t.setup.team.seedDown(name)}
              disabled={i === setup.teams.length - 1 || started}
              onClick={() => move(i, i + 1)}
              className="w-[46px]"
            >
              ↓
            </Button>
          </div>
        )}
      </li>
    );
  };

  return (
    <>
      {seeded && <p className="text-sm">{t.setup.team.seedHint}</p>}
      {seeded && started && <p className="text-sm font-semibold">{t.setup.lockedHint}</p>}
      <ul aria-label={t.setup.team.list} className="flex flex-col gap-2">
        {setup.teams.map(card)}
      </ul>
    </>
  );
}
