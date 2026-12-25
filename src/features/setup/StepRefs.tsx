/** Referees and which stats are recorded. */
import { useState, type FormEvent } from 'react';
import { LEVEL_ORDER, LEVELS, levelOf } from '@/domain/statLevels';
import type { StatKind, StatLevel } from '@/domain/types';
import { t } from '@/i18n/vi';
import { LevelHint } from '@/features/shared/LevelHint';
import { Button } from '@/ui/Button';
import { Segmented } from '@/ui/Segmented';
import { inputClass, newId } from './inputs';
import type { StepProps } from './types';

const MAX_REFEREES = 50;
const KINDS: StatKind[] = ['pull', 'int', 'sack', 'offense', 'incomplete', 'pbu'];
/** The flag each of these is recorded together with. */
const NEEDS: Partial<Record<StatKind, StatKind>> = { incomplete: 'offense', pbu: 'incomplete' };

export function StepRefs({ setup, update }: StepProps) {
  const [name, setName] = useState('');
  const level = levelOf(setup.stats);

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || setup.referees.length >= MAX_REFEREES) return;
    update((s) => ({ ...s, referees: [...s.referees, { id: newId(), name: name.trim() }] }));
    setName('');
  };

  return (
    <>
      <div className="flex flex-col gap-1">
        <span className="text-sm font-semibold">{t.setup.refs.perMatch}</span>
        <Segmented
          label={t.setup.refs.perMatch}
          value={setup.refsPerMatch}
          options={([1, 2] as const).map((n) => ({ value: n, label: String(n) }))}
          onChange={(refsPerMatch) => update((s) => ({ ...s, refsPerMatch }))}
        />
      </div>

      <section className="flex flex-col gap-1.5">
        <h3 className="font-display text-xl font-bold">{t.setup.refs.list}</h3>
        <ul className="flex flex-col gap-1.5">
          {setup.referees.map((referee, i) => (
            <li key={referee.id} className="grid grid-cols-[minmax(0,1fr)_46px] gap-1.5">
              <input
                aria-label={t.setup.refs.nameOf(i + 1)}
                value={referee.name}
                maxLength={80}
                autoComplete="off"
                onChange={(e) =>
                  update((s) => ({
                    ...s,
                    referees: s.referees.map((r) =>
                      r.id === referee.id ? { ...r, name: e.target.value } : r,
                    ),
                  }))
                }
                className={inputClass}
              />
              <Button
                aria-label={t.setup.refs.remove(referee.name)}
                onClick={() =>
                  update((s) => ({ ...s, referees: s.referees.filter((r) => r.id !== referee.id) }))
                }
              >
                ✕
              </Button>
            </li>
          ))}
        </ul>
        <form onSubmit={add} className="grid grid-cols-[minmax(0,1fr)_auto] gap-1.5">
          <input
            aria-label={t.setup.refs.newName}
            placeholder={t.setup.refs.newName}
            value={name}
            maxLength={80}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
          <Button type="submit" variant="dark" disabled={!name.trim()}>
            {t.setup.refs.add}
          </Button>
        </form>
      </section>

      <section className="flex flex-col gap-1.5">
        <h3 className="font-display text-xl font-bold">{t.setup.refs.stats}</h3>
        <Segmented<StatLevel | 'custom'>
          label={t.setup.refs.stats}
          value={level}
          options={LEVEL_ORDER.map((value) => ({
            value,
            label: t.score.levels[value],
          }))}
          onChange={(next) => next !== 'custom' && update((s) => ({ ...s, stats: { ...LEVELS[next] } }))}
        />
        <LevelHint flags={setup.stats} />
        {level === 'custom' && (
          <p className="self-start rounded-md bg-ink px-2 py-1 text-white text-sm font-bold">
            {t.setup.refs.custom}
          </p>
        )}
        <p className="text-sm">{t.setup.refs.always}</p>
        {KINDS.map((kind) => {
          const needs = NEEDS[kind];
          return (
            <label key={kind} className="flex min-h-[46px] items-center gap-3 rounded-[10px] bg-soft px-3">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0 accent-ink"
                checked={setup.stats[kind]}
                disabled={needs !== undefined && !setup.stats[needs]}
                onChange={(e) => update((s) => ({ ...s, stats: { ...s.stats, [kind]: e.target.checked } }))}
              />
              <span className="min-w-0 py-1">{t.setup.refs.flags[kind]}</span>
            </label>
          );
        })}
      </section>
    </>
  );
}
