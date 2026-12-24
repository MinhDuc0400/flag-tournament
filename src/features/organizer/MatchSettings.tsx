/** Where and when a match is played, who referees it, and before the start what it records. */
import { useState } from 'react';
import type { OrganizerBundle, PatchMatchBody } from '@/api/contract';
import { effectiveClock, effectiveFlags, type MatchView } from '@/domain/bundle';
import { refConflicts } from '@/domain/schedule';
import { LEVEL_ORDER, LEVELS, levelOf } from '@/domain/statLevels';
import type { StatFlags, StatLevel } from '@/domain/types';
import { t } from '@/i18n/vi';
import { ClockFields } from '@/features/shared/ClockFields';
import { LevelHint } from '@/features/shared/LevelHint';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { NumberField } from '@/ui/NumberField';
import { Segmented } from '@/ui/Segmented';
import { refConflictText } from './refConflictText';

const levelName = (flags: StatFlags) => t.score.levels[levelOf(flags)];

export function MatchSettings({
  bundle,
  match,
  busy,
  onSave,
}: {
  bundle: OrganizerBundle;
  match: MatchView;
  busy: boolean;
  /** True when stored. */
  onSave: (changes: PatchMatchBody) => Promise<boolean>;
}) {
  // Only what was changed here, so a newer read shows through everywhere else.
  const [changes, setChanges] = useState<PatchMatchBody>({});
  const scheduled = match.status === 'scheduled';
  const { statsOverride: _stats, clockOverride: _clock, ...always } = changes;
  const sent: PatchMatchBody = scheduled ? changes : always;
  const next = { ...match, ...sent };
  const set = (change: PatchMatchBody) => setChanges((c) => ({ ...c, ...change }));
  const clashes = refConflicts(bundle.matches.map((m) => (m.id === match.id ? next : m))).filter((c) =>
    c.matchIds.includes(match.id),
  );

  const referee = (key: 'refMainId' | 'refSideId', label: string) => (
    <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold">
      {label}
      <select
        value={next[key] ?? ''}
        onChange={(e) => set({ [key]: e.target.value || null })}
        className="min-h-[46px] w-full rounded-[10px] border border-ink/30 bg-white px-2 text-base"
      >
        <option value="">{t.info.noRef}</option>
        {bundle.setup.referees.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </select>
    </label>
  );

  const save = async () => {
    if (!(await onSave(sent))) return;
    // What was edited again while this was on its way is still to be saved.
    setChanges(
      (now) =>
        Object.fromEntries(
          Object.entries(now).filter(([key, value]) => sent[key as keyof PatchMatchBody] !== value),
        ) as PatchMatchBody,
    );
  };

  return (
    <section className="flex flex-col gap-3 rounded-[10px] border border-ink/20 p-3">
      <h2 className="font-display text-2xl font-bold">{t.info.title}</h2>
      {(bundle.setup.fields === 2 || match.field === 2) && (
        <Segmented
          label={t.setup.schedule.fields}
          value={next.field}
          options={([1, 2] as const).map((n) => ({ value: n, label: t.day.field(n) }))}
          onChange={(field) => set({ field })}
        />
      )}
      <div className="grid grid-cols-2 items-start gap-2">
        <NumberField
          label={t.info.round}
          value={next.round}
          min={1}
          max={100}
          onChange={(round) => set({ round })}
        />
        <NumberField
          label={t.info.ord}
          value={next.ord}
          min={0}
          max={1000}
          onChange={(ord) => set({ ord })}
        />
      </div>
      <Field
        label={t.info.startTime}
        type="time"
        value={next.startTime}
        // A cleared time input is not a time to store.
        onChange={(e) => e.target.value && set({ startTime: e.target.value })}
      />
      <div className="grid grid-cols-2 gap-2">
        {referee('refMainId', t.info.refMain)}
        {(bundle.setup.refsPerMatch === 2 || next.refSideId) && referee('refSideId', t.info.refSide)}
      </div>
      {clashes.map((c) => (
        <p key={c.refId} className="rounded-[10px] bg-pick p-2 text-sm font-semibold">
          {refConflictText(bundle, c)}
        </p>
      ))}

      {scheduled ? (
        <>
          <div className="flex flex-col gap-1 text-sm">
            <span className="font-semibold">{t.score.level}</span>
            <Segmented<StatLevel | 'custom' | 'default'>
              label={t.score.level}
              value={next.statsOverride ? levelOf(next.statsOverride) : 'default'}
              options={[
                { value: 'default', label: t.info.byTournament },
                ...LEVEL_ORDER.map((value) => ({
                  value,
                  label: t.score.levels[value],
                })),
              ]}
              onChange={(level) => {
                if (level === 'default') set({ statsOverride: null });
                else if (level !== 'custom') set({ statsOverride: LEVELS[level] });
              }}
            />
            <LevelHint flags={next.statsOverride ?? bundle.setup.stats} />
          </div>
          <label className="flex min-h-[46px] items-center gap-2 font-semibold">
            <input
              type="checkbox"
              className="h-6 w-6"
              checked={next.clockOverride !== null}
              onChange={(e) => set({ clockOverride: e.target.checked ? bundle.setup.clock : null })}
            />
            {t.info.ownClock}
          </label>
          {next.clockOverride && (
            <ClockFields clock={next.clockOverride} onChange={(clock) => set({ clockOverride: clock })} />
          )}
        </>
      ) : (
        <div className="flex flex-col gap-1 text-sm">
          <p>{`${t.score.level}: ${levelName(effectiveFlags(bundle, match))}`}</p>
          <p>{`${t.score.clockRules}: ${clockText(bundle, match)}`}</p>
          <p className="text-ink/70">{t.info.lockedHint}</p>
        </div>
      )}
      <Button
        size="lg"
        variant="primary"
        disabled={busy || Object.keys(sent).length === 0}
        onClick={() => void save()}
      >
        {t.info.save}
      </Button>
    </section>
  );
}

function clockText(bundle: OrganizerBundle, match: MatchView): string {
  const clock = effectiveClock(bundle, match);
  return t.score.clockSummary(clock.periods, clock.periodMin, t.score.modes[clock.mode]);
}
