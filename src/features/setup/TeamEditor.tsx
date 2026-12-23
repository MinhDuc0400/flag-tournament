/** One team: name, colour, players and the main quarterback. */
import { nanoid } from 'nanoid';
import { useState, type FormEvent } from 'react';
import type { PeopleList } from '@/api/contract';
import { usedPlayers } from '@/domain/bundle';
import { MAX_PLAYERS, TEAM_COLORS, type SetupPlayer, type SetupTeam } from '@/domain/setup';
import { t } from '@/i18n/vi';
import { Button } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { Field } from '@/ui/Field';
import { PasteRoster } from './PasteRoster';
import { PickPeople } from './PickPeople';
import { teamLabel, type StepProps } from './types';

export type PeopleSource = () => Promise<PeopleList>;

/** The most players a team can be saved with. */
const STORED_MAX = 30;

export const newId = (): string => nanoid();
export const digits = (text: string): string => text.replace(/\D/g, '').slice(0, 3);

const inputClass =
  'min-h-[46px] min-w-0 rounded-[10px] border border-ink/30 bg-white px-2 text-base aria-[invalid]:border-2 aria-[invalid]:border-[#b22a12]';

export function TeamEditor({
  team,
  people,
  setup,
  bundle,
  issues,
  update,
}: StepProps & { team: SetupTeam; people: PeopleSource }) {
  const [jersey, setJersey] = useState('');
  const [name, setName] = useState('');
  const [picking, setPicking] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [removing, setRemoving] = useState<SetupPlayer | null>(null);
  const used = usedPlayers(bundle.matches);
  const teamIssues = issues.filter((issue) => issue.teamId === team.id);
  const full = team.players.length >= MAX_PLAYERS;

  const change = (edit: (team: SetupTeam) => SetupTeam) =>
    update((s) => ({ ...s, teams: s.teams.map((x) => (x.id === team.id ? edit(x) : x)) }));
  const changePlayer = (id: string, fields: Partial<SetupPlayer>) =>
    change((x) => ({ ...x, players: x.players.map((p) => (p.id === id ? { ...p, ...fields } : p)) }));
  const add = (players: { jersey: string; name: string; personId?: string }[]) =>
    change((x) => ({
      ...x,
      players: [
        ...x.players,
        ...players.map((p) => ({
          id: newId(),
          personId: p.personId ?? null,
          name: p.name.slice(0, 80),
          jersey: p.jersey,
          isQb: false,
        })),
      ],
    }));

  const addOne = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || full) return;
    add([{ jersey, name: name.trim() }]);
    setJersey('');
    setName('');
  };

  const teamProblems = teamIssues.filter((issue) => !issue.playerId);

  return (
    <div className="flex flex-col gap-4">
      <Field
        label={t.setup.team.name}
        value={team.name}
        maxLength={80}
        autoComplete="off"
        onChange={(e) => change((x) => ({ ...x, name: e.target.value }))}
      />
      {teamProblems.map((issue) => (
        <p key={issue.code} className="-mt-2 text-sm font-semibold text-[#b22a12]">
          {t.setup.issues[issue.code]}
        </p>
      ))}

      <div className="flex flex-col gap-1">
        <span className="text-sm font-semibold">{t.setup.team.color}</span>
        <div role="group" aria-label={t.setup.team.color} className="grid grid-cols-4 gap-2">
          {TEAM_COLORS.map((color, i) => {
            const other = setup.teams.findIndex((x) => x.id !== team.id && x.color === color);
            const colorName = t.setup.team.colors[i] ?? color;
            const selected = team.color === color;
            return (
              <button
                key={color}
                type="button"
                aria-pressed={selected}
                aria-label={
                  other < 0
                    ? colorName
                    : t.setup.team.colorUsed(colorName, teamLabel(setup, other, t.setup.teamN))
                }
                onClick={() => change((x) => ({ ...x, color }))}
                style={{ backgroundColor: color }}
                className="min-h-[46px] rounded-[10px] text-sm font-bold text-white aria-pressed:outline aria-pressed:outline-[3px] aria-pressed:outline-offset-2 aria-pressed:outline-ink"
              >
                {selected && <span className="text-2xl">✓</span>}
                {!selected && other >= 0 && t.setup.teamN(other + 1)}
              </button>
            );
          })}
        </div>
      </div>

      <section className="flex flex-col gap-2">
        <h3 className="font-display text-xl font-bold">{t.setup.team.roster(team.players.length)}</h3>
        {team.players.some((p) => used.has(p.id)) && <p className="text-sm">{t.setup.team.usedHint}</p>}
        <ul className="flex flex-col gap-1.5">
          {team.players.map((p) => {
            const problems = teamIssues.filter((issue) => issue.playerId === p.id);
            const badJersey = problems.some((issue) => issue.code.startsWith('jersey'));
            const badName = problems.some((issue) => issue.code === 'playerNameEmpty');
            return (
              <li key={p.id} className="flex flex-col gap-0.5">
                <div className="grid grid-cols-[3.75rem_minmax(0,1fr)_46px] gap-1.5">
                  <input
                    aria-label={`${t.setup.team.jerseyOf} ${p.name}`}
                    aria-invalid={badJersey || undefined}
                    inputMode="numeric"
                    value={p.jersey}
                    onChange={(e) => changePlayer(p.id, { jersey: digits(e.target.value) })}
                    className={`${inputClass} text-center font-bold`}
                  />
                  <input
                    aria-label={t.setup.team.nameOf(p.jersey)}
                    aria-invalid={badName || undefined}
                    value={p.name}
                    maxLength={80}
                    autoComplete="off"
                    onChange={(e) => changePlayer(p.id, { name: e.target.value })}
                    className={inputClass}
                  />
                  <Button
                    aria-label={t.setup.team.remove(p.name)}
                    disabled={used.has(p.id)}
                    onClick={() => setRemoving(p)}
                  >
                    ✕
                  </Button>
                </div>
                {problems.map((issue) => (
                  <p key={issue.code} className="text-sm font-semibold text-[#b22a12]">
                    {t.setup.issues[issue.code]}
                  </p>
                ))}
              </li>
            );
          })}
        </ul>

        {full ? (
          <p className="text-sm font-semibold">{t.setup.team.full}</p>
        ) : (
          <form onSubmit={addOne} className="grid grid-cols-[3.75rem_minmax(0,1fr)_auto] gap-1.5">
            <input
              aria-label={t.setup.team.newJersey}
              placeholder={t.setup.team.jersey}
              inputMode="numeric"
              value={jersey}
              onChange={(e) => setJersey(digits(e.target.value))}
              className={`${inputClass} text-center`}
            />
            <input
              aria-label={t.setup.team.newName}
              placeholder={t.setup.team.playerName}
              value={name}
              maxLength={80}
              autoComplete="off"
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
            />
            <Button type="submit" variant="dark" disabled={!name.trim()}>
              {t.setup.team.add}
            </Button>
          </form>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          <Button disabled={full} onClick={() => setPicking(true)}>
            {t.setup.team.pickOld}
          </Button>
          <Button aria-expanded={pasting} onClick={() => setPasting((v) => !v)}>
            {t.setup.team.paste}
          </Button>
        </div>
        {pasting && <PasteRoster room={STORED_MAX - team.players.length} onAdd={add} />}
      </section>

      <label className="flex flex-col gap-1 text-sm font-semibold">
        {t.setup.team.qb}
        <select
          value={team.players.find((p) => p.isQb)?.id ?? ''}
          onChange={(e) =>
            change((x) => ({
              ...x,
              players: x.players.map((p) => ({ ...p, isQb: p.id === e.target.value })),
            }))
          }
          className="min-h-[46px] w-full rounded-[10px] border border-ink/30 bg-white px-2 text-base"
        >
          <option value="">{t.setup.team.noQb}</option>
          {team.players.map((p) => (
            <option key={p.id} value={p.id}>
              #{p.jersey} {p.name}
            </option>
          ))}
        </select>
      </label>

      {picking && (
        <PickPeople
          people={people}
          taken={setup.teams.flatMap((x) => x.players.flatMap((p) => (p.personId ? [p.personId] : [])))}
          jerseys={team.players.map((p) => p.jersey)}
          onPick={(person) => {
            add([person]);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
      {removing && (
        <ConfirmSheet
          title={t.setup.team.removeTitle}
          question={`${t.setup.team.remove(`#${removing.jersey} ${removing.name}`)}?`}
          onConfirm={() => {
            change((x) => ({ ...x, players: x.players.filter((p) => p.id !== removing.id) }));
            setRemoving(null);
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
}
