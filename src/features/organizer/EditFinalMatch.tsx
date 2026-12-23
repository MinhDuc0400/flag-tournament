/** The plays of a finished match, changed on this screen and sent only on Save. */
import { nanoid } from 'nanoid';
import { useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import { ApiError, NetworkError } from '@/api/client';
import { UnknownPlayersSchema, type OrganizerBundle } from '@/api/contract';
import { effectiveClock, effectiveFlags, type MatchView } from '@/domain/bundle';
import { activePlays, byOrd, ordBetween, scoreOf } from '@/domain/play';
import type { ID, Play, PlayRow } from '@/domain/types';
import { t } from '@/i18n/vi';
import { PlayLog, type FormState } from '@/features/score/PlayLog';
import { playerLabel } from '@/features/shared/labels';
import { Button } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { ErrorBanner } from '@/ui/ErrorBanner';
import type { MatchDayApi } from './api';
import { teamsForLog } from '@/features/shared/teamsForLog';

/** Each push by any scorer moves the revision on, so a save may have to be sent again. */
const ATTEMPTS = 5;

/** The same value however the server ordered keys and rows. */
function mark(value: unknown): string {
  return JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
}
const playsMark = (rows: PlayRow[]) => mark([...rows].sort(byOrd));
/** What an edit starts from: if any of it changes elsewhere, saving would undo that change. */
const matchMark = (m: MatchView) => mark([m.status, m.manual, playsMark(m.plays)]);

export function EditFinalMatch({
  bundle,
  matchId,
  api,
  reload,
  onSaved,
  onClose,
}: {
  bundle: OrganizerBundle;
  matchId: ID;
  api: MatchDayApi;
  reload: () => Promise<OrganizerBundle | null>;
  onSaved: (bundle: OrganizerBundle) => void;
  onClose: () => void;
}) {
  const match = bundle.matches.find((m) => m.id === matchId)!;
  const [base, setBase] = useState(match);
  const [draft, setDraft] = useState(match.plays);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>('closed');
  const [asking, setAsking] = useState<'cancel' | 'reload' | null>(null);
  /** Set just before closing, so that leaving is not held up. */
  const done = useRef(false);
  /** False once this editor is gone: nothing more may be sent for it. */
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const dirty = playsMark(draft) !== playsMark(base.plays);
  // A save whose reply was lost leaves the server holding exactly this draft: that is not a conflict.
  const changed = matchMark(match) !== matchMark(base) && playsMark(match.plays) !== playsMark(draft);

  const unsaved = dirty || form === 'typed';
  const blocker = useBlocker(() => unsaved && !done.current);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  const close = () => {
    done.current = true;
    onClose();
  };

  const explain = (err: unknown): string => {
    if (err instanceof NetworkError) return t.edit.offline;
    if (err instanceof ApiError && err.code === 'tie') return t.edit.tie;
    if (err instanceof ApiError && err.status === 401) return t.day.signedOut;
    const unknown = UnknownPlayersSchema.safeParse(err instanceof ApiError ? err.details : undefined);
    if (!unknown.success) return t.edit.failed;
    return t.edit.unknownPlayers(unknown.data.unknownPlayers.map((id) => playerLabel(bundle, id)).join(', '));
  };

  const send = async () => {
    let current = bundle;
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const now = current.matches.find((m) => m.id === matchId);
      if (!now) return setError(t.day.matchNotFound);
      if (matchMark(now) !== matchMark(base)) {
        // Already stored: only the reply went missing. Otherwise the warning is on screen by now.
        if (playsMark(now.plays) !== playsMark(draft)) return;
        done.current = true;
        return onSaved(current);
      }
      try {
        const reply = await api.editPlays(matchId, current.rev, draft);
        if (!alive.current) return;
        done.current = true;
        return onSaved(reply);
      } catch (err) {
        if (!alive.current) return;
        // Put away elsewhere: the reload tells the page, and the edits stay until given up.
        if (err instanceof ApiError && err.code === 'read-only') {
          setError(t.state.readOnly);
          await reload();
          return;
        }
        const moved = err instanceof ApiError && (err.code === 'stale' || err.code === 'locked');
        if (!moved) {
          console.warn('could not save the plays', err);
          return setError(explain(err));
        }
        const fresh = await reload();
        if (!alive.current) return;
        if (!fresh) return setError(t.edit.offline);
        current = fresh;
      }
    }
    setError(t.edit.busy);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    await send();
    setSaving(false);
  };

  const teams = teamsForLog(bundle, match);
  if (!teams) return null;
  const score = base.manual ?? scoreOf(activePlays(draft));
  const readOnly = bundle.state !== 'active';

  const insert = (afterId: ID | null, data: Play) =>
    setDraft((rows) => {
      const shown = rows.filter((r) => !r.deleted).sort(byOrd);
      const at = shown.findIndex((r) => r.id === afterId);
      const ord = ordBetween(shown[at]?.ord ?? null, shown[at + 1]?.ord ?? null);
      return [...rows, { id: nanoid(), ord, deleted: false, data }];
    });

  const reset = () => {
    setAsking(null);
    setError(null);
    if (match.status !== 'final') return close();
    setBase(match);
    setDraft(match.plays);
  };

  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-display text-2xl font-bold">{t.edit.title}</h2>
      <p className="text-sm">{base.manual ? t.edit.manualHint : t.edit.hint}</p>
      <p className="font-display text-2xl font-bold">{t.edit.draftScore(score.home, score.away)}</p>
      <PlayLog
        plays={draft}
        flags={effectiveFlags(bundle, base)}
        teams={teams}
        periods={effectiveClock(bundle, base).periods}
        live={base.live ?? undefined}
        readOnly={saving}
        onEdit={(id, data) => setDraft((rows) => rows.map((r) => (r.id === id ? { ...r, data } : r)))}
        onRemove={(id) => setDraft((rows) => rows.map((r) => (r.id === id ? { ...r, deleted: true } : r)))}
        onInsert={insert}
        onForm={setForm}
      />
      {/* No bar at all when it would be empty: a play's own form has its own buttons. */}
      {(form === 'closed' || readOnly || (changed && !saving) || (error && !changed)) && (
        <div className="sticky bottom-0 flex flex-col gap-2 bg-white py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          {changed && !saving && (
            <>
              <ErrorBanner>{t.edit.changed}</ErrorBanner>
              {form === 'closed' && (
                <Button onClick={() => (dirty ? setAsking('reload') : reset())}>{t.edit.reload}</Button>
              )}
            </>
          )}
          {error && !changed && !readOnly && <ErrorBanner>{error}</ErrorBanner>}
          {readOnly && <ErrorBanner>{t.state.readOnly}</ErrorBanner>}
          {form === 'closed' && (
            <div className="grid grid-cols-2 gap-2">
              <Button size="lg" disabled={saving} onClick={() => (dirty ? setAsking('cancel') : close())}>
                {t.edit.cancel}
              </Button>
              <Button
                size="lg"
                variant="primary"
                disabled={!dirty || saving || changed || readOnly}
                onClick={() => void save()}
              >
                {saving ? t.edit.saving : t.edit.save}
              </Button>
            </div>
          )}
        </div>
      )}
      {asking && (
        <ConfirmSheet
          title={t.edit.leaveTitle}
          question={t.edit.leaveAsk}
          onConfirm={asking === 'cancel' ? close : reset}
          onClose={() => setAsking(null)}
        />
      )}
      {blocker.state === 'blocked' && (
        <ConfirmSheet
          title={saving ? t.edit.leaveSavingTitle : t.edit.leaveTitle}
          question={saving ? t.edit.leaveSaving : t.edit.leaveAsk}
          onConfirm={() => blocker.proceed()}
          onClose={() => blocker.reset()}
        />
      )}
    </section>
  );
}
