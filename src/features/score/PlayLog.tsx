/** Every play of a match, editable. Props only, so the organizer's screen can use it on its own list. */
import { useEffect, useRef, useState } from 'react';
import { byOrd, scoreOf } from '@/domain/play';
import type { ID, LiveState, Play, PlayRow, StatFlags } from '@/domain/types';
import { t } from '@/i18n/vi';
import { Button } from '@/ui/Button';
import { ErrorBanner } from '@/ui/ErrorBanner';
import { playText, type Teams } from './labels';
import { PlayEditor } from './PlayEditor';

export type FormState = 'closed' | 'open' | 'typed';

export interface PlayLogProps {
  /** Rows of one match; deleted ones are left out. */
  plays: PlayRow[];
  flags: StatFlags;
  teams: Teams;
  /** Regular periods, to label overtime. */
  periods?: number;
  readOnly?: boolean;
  /** Latest play on top; each row keeps the score after it. */
  newestFirst?: boolean;
  /** Who started with the ball and at quarterback, for the defaults of a new play. */
  live?: Pick<LiveState, 'first' | 'startQb'>;
  onEdit?: (id: ID, play: Play) => void | Promise<void>;
  onRemove?: (id: ID) => void | Promise<void>;
  /** After the row `afterId`, or first when null. */
  onInsert?: (afterId: ID | null, play: Play) => void | Promise<void>;
  /** Told about a play's form: `typed` once it holds something not yet saved. */
  onForm?: (form: FormState) => void;
}

type Editing = { mode: 'edit'; id: ID } | { mode: 'insert'; afterId: ID | null };

/** The period of a play made right after `row`: a half marker carries the period it ends. */
const periodAfter = (row: PlayRow): number => row.data.period + (row.data.type === 'period' ? 1 : 0);

export function PlayLog({
  plays,
  flags,
  teams,
  periods,
  readOnly,
  newestFirst,
  live,
  onEdit,
  onRemove,
  onInsert,
  onForm,
}: PlayLogProps) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [failed, setFailed] = useState(false);
  const rows = plays.filter((r) => !r.deleted).sort(byOrd);
  const busy = useRef(false);
  const all = rows.map((r) => r.data);
  const [typed, setTyped] = useState(false);
  const form: FormState = editing === null ? 'closed' : typed ? 'typed' : 'open';
  useEffect(() => onForm?.(form), [form, onForm]);

  const apply = async (run: () => void | Promise<void> | undefined) => {
    // A second submit while the first is being written would add the play twice.
    if (busy.current) return;
    busy.current = true;
    try {
      await run();
      setFailed(false);
      setEditing(null);
    } catch (err) {
      console.error('could not change the plays', err);
      setFailed(true);
    } finally {
      busy.current = false;
    }
  };
  const error = failed && <ErrorBanner className="mb-2">{t.score.writeError}</ErrorBanner>;

  if (editing) {
    const at =
      editing.mode === 'edit'
        ? rows.findIndex((r) => r.id === editing.id)
        : rows.findIndex((r) => r.id === editing.afterId);
    const row = rows[at];
    // The row may have been removed elsewhere while it was open.
    const gone = !row && (editing.mode === 'edit' || editing.afterId !== null);
    if (!gone) {
      const isMarker = row?.data.type === 'period';
      const inserting = editing.mode === 'insert' || isMarker;
      // An insert point after a half marker is opened straight from the marker.
      const insertAfter = (afterId: ID | null) => setEditing({ mode: 'insert', afterId });
      const period = row
        ? editing.mode === 'insert'
          ? periodAfter(row)
          : row.data.period
        : (all[0]?.period ?? 1);
      if (editing.mode === 'edit' && isMarker) {
        return (
          <div className="flex flex-col gap-2">
            <p className="font-semibold">{playText(row.data, teams, periods)}</p>
            <Button size="lg" onClick={() => insertAfter(row.id)}>
              {t.score.insertAfter}
            </Button>
            <Button onClick={() => setEditing(null)}>{t.score.back}</Button>
          </div>
        );
      }
      return (
        <>
          {error}
          <h3 className="mb-2 font-display text-xl font-bold">
            {inserting ? t.score.insertTitle : t.score.editTitle}
          </h3>
          <PlayEditor
            key={`${editing.mode}:${row?.id ?? ''}`}
            play={editing.mode === 'edit' ? row!.data : null}
            period={period}
            before={all.slice(0, at + 1)}
            after={all.slice(at + 1)}
            flags={flags}
            live={live}
            teams={teams}
            onDirty={setTyped}
            onCancel={() => setEditing(null)}
            onSave={(play) =>
              void apply(() =>
                editing.mode === 'edit' ? onEdit?.(editing.id, play) : onInsert?.(editing.afterId, play),
              )
            }
            {...(editing.mode === 'edit' && {
              onRemove: () => void apply(() => onRemove?.(editing.id)),
              onInsertAfter: () => insertAfter(editing.id),
            })}
          />
        </>
      );
    }
  }

  const line = (row: PlayRow, i: number) => {
    const score = scoreOf(all.slice(0, i + 1));
    const period =
      periods !== undefined && row.data.period > periods
        ? t.score.overtimeShort
        : t.score.periodShort(row.data.period);
    return (
      <>
        <span className="w-7 shrink-0 text-sm text-ink/70">{period}</span>
        <span className="min-w-0 flex-1 text-left">{playText(row.data, teams, periods)}</span>
        <span className="shrink-0 font-display text-lg font-bold">
          {score.home}–{score.away}
        </span>
      </>
    );
  };

  const items = rows.map((row, i) => (
    <li key={row.id}>
      {readOnly ? (
        <div className="flex items-center gap-2 rounded-[10px] bg-soft px-2 py-1.5 text-sm font-semibold">
          {line(row, i)}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setEditing({ mode: 'edit', id: row.id })}
          className="flex min-h-[46px] w-full items-center gap-2 rounded-[10px] bg-soft px-2 py-1 text-sm font-semibold"
        >
          {line(row, i)}
        </button>
      )}
    </li>
  ));
  if (newestFirst) items.reverse();

  return (
    <>
      {error}
      {!readOnly && (
        <Button className="mb-1.5 w-full" onClick={() => setEditing({ mode: 'insert', afterId: null })}>
          {t.score.insertFirst}
        </Button>
      )}
      {rows.length === 0 && <p className="py-2 text-center">{t.score.noPlay}</p>}
      <ol className="flex flex-col gap-1">{items}</ol>
    </>
  );
}
