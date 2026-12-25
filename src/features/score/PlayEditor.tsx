/** Form for one play: an existing one, or a missed one to insert. */
import { useEffect, useState, type FormEvent, type SelectHTMLAttributes } from 'react';
import { pendingXp } from '@/domain/play';
import { playerTitle } from '@/domain/player';
import type { LiveState, Play, StatFlags } from '@/domain/types';
import { t } from '@/i18n/vi';
import { Button } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { Field } from '@/ui/Field';
import { Segmented } from '@/ui/Segmented';
import {
  changeOf,
  draftOf,
  guessQb,
  playerFields,
  playOf,
  shownSide,
  sideFor,
  storedSide,
  teamRole,
  typesFor,
  type Draft,
  type EditableType,
} from './draft';
import { SIDES, type Teams } from './labels';

export interface PlayEditorProps {
  /** Null for a new play. */
  play: Play | null;
  period: number;
  /** The plays up to this spot and those after it, to guess the quarterback. */
  before: Play[];
  after: Play[];
  flags: StatFlags;
  teams: Teams;
  live?: Pick<LiveState, 'first' | 'startQb'>;
  onSave: (play: Play) => void;
  onCancel: () => void;
  onRemove?: () => void;
  onInsertAfter?: () => void;
  /** Told whether the form holds something entered and not yet saved. */
  onDirty?: (dirty: boolean) => void;
}

function Select({ label, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      <select
        aria-label={label}
        className="min-h-[46px] w-full rounded-[10px] border border-ink/30 bg-white px-2 text-base text-ink"
        {...rest}
      />
    </label>
  );
}

export function PlayEditor(props: PlayEditorProps) {
  const { play, period, before, after, flags, teams, live, onSave, onCancel, onRemove, onInsertAfter } =
    props;
  const { onDirty } = props;
  // The plays before the one being edited, not counting it.
  const prior = play ? before.slice(0, -1) : before;
  const qb = (side: 'home' | 'away') => guessQb(before, after, teams, side, live?.startQb[side] ?? null);
  const [draft, setDraft] = useState<Draft>(() => draftOf(play, before, flags, qb, live?.first ?? null));
  const [removing, setRemoving] = useState(false);
  const [initial] = useState(() => JSON.stringify(draft));
  const dirty = JSON.stringify(draft) !== initial;
  useEffect(() => {
    onDirty?.(dirty);
    return () => onDirty?.(false);
  }, [dirty, onDirty]);
  const result = playOf(draft, period);
  const set = (change: Partial<Draft>) => setDraft((d) => ({ ...d, ...change }));

  const move = (type: EditableType, side: Draft['side']) =>
    setDraft((d) => changeOf(d, type, side, flags, qb));
  const changeType = (type: EditableType) => {
    // An extra point belongs to whoever is owed one, whatever the form showed before.
    const owed = type === 'xp' ? pendingXp(prior) : null;
    move(type, owed ?? sideFor(draft, type));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (result) onSave(result);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <Select
        label={t.score.field.type}
        value={draft.type}
        onChange={(e) => changeType(e.target.value as EditableType)}
      >
        {typesFor(flags, draft.type).map((type) => (
          <option key={type} value={type}>
            {t.score.types[type]}
          </option>
        ))}
      </Select>
      <div className="flex flex-col gap-1">
        <span className="text-sm font-semibold">{teamRole(draft.type)}</span>
        <Segmented
          label={teamRole(draft.type)}
          value={shownSide(draft)}
          options={SIDES.map((side) => ({ value: side, label: teams[side].name }))}
          onChange={(side) => move(draft.type, storedSide(draft.type, side))}
        />
      </div>
      {draft.type === 'xp' && (
        <Segmented
          label={t.score.points1or2}
          value={draft.points}
          options={[
            { value: 1, label: t.score.points(1) },
            { value: 2, label: t.score.points(2) },
            { value: 0, label: t.score.xpMissed },
          ]}
          onChange={(points) => set({ points })}
        />
      )}
      {playerFields(draft, flags).map(({ field, label, side, extra }) => (
        <Select
          key={`${field}-${side}`}
          label={label}
          value={draft[field]}
          onChange={(e) => set({ [field]: e.target.value })}
        >
          <option value="">{draft.type === 'qb' ? t.score.pickPlayer : t.score.unknownPlayer}</option>
          {extra && <option value={extra.value}>{extra.label}</option>}
          {teams[side].players.map((player) => (
            <option key={player.id} value={player.id}>
              {playerTitle(player)}
            </option>
          ))}
        </Select>
      ))}
      {draft.type === 'dtd' && (flags.int || draft.fromInt) && (
        <label className="flex min-h-[46px] items-center gap-2 font-semibold">
          <input
            type="checkbox"
            className="h-6 w-6"
            checked={draft.fromInt}
            onChange={(e) => set({ fromInt: e.target.checked })}
          />
          {t.score.field.fromInt}
        </label>
      )}
      {draft.type === 'adjust' && (
        <>
          <Field
            label={t.score.field.delta}
            type="number"
            value={draft.delta}
            onChange={(e) => set({ delta: e.target.value })}
          />
          <Field
            label={t.score.reason}
            value={draft.reason}
            maxLength={200}
            onChange={(e) => set({ reason: e.target.value })}
          />
        </>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button size="lg" onClick={onCancel}>
          {t.score.cancel}
        </Button>
        <Button type="submit" size="lg" variant="primary" disabled={!result}>
          {t.score.save}
        </Button>
      </div>
      {onInsertAfter && <Button onClick={onInsertAfter}>{t.score.insertAfter}</Button>}
      {onRemove && <Button onClick={() => setRemoving(true)}>{t.score.deletePlay}</Button>}
      {removing && onRemove && (
        <ConfirmSheet
          title={t.score.deletePlay}
          question={t.score.deleteAsk}
          danger={t.score.deletePlay}
          onConfirm={onRemove}
          onClose={() => setRemoving(false)}
        />
      )}
    </form>
  );
}
