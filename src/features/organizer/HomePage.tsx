/** `/`: the organizer's tournaments, or sign-in. */
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '@/api/client';
import type { TournamentItem } from '@/api/contract';
import { t } from '@/i18n/vi';
import { Button } from '@/ui/Button';
import { ErrorBanner } from '@/ui/ErrorBanner';
import { organizerApi, type OrganizerApi } from './api';
import { authActions, type AuthActions } from './auth';
import { SignIn } from './SignIn';

type View =
  | { kind: 'loading' }
  | { kind: 'signed-out' }
  | { kind: 'failed' }
  | { kind: 'list'; items: TournamentItem[] };

const day = (date: string): string => date.split('-').reverse().join('/');

/**
 * Once there are matches the tournament has its own page; until then it is still being set up. One put away
 * has no setup screens, only its page.
 */
const target = (item: TournamentItem): string =>
  item.started || item.scheduled || item.state !== 'active' ? `/t/${item.id}` : `/t/${item.id}/setup/info`;

const progressOf = (item: TournamentItem): string => {
  if (item.finished) return t.home.finished;
  if (item.started) return t.home.started;
  return item.scheduled ? t.home.scheduled : t.home.preparing;
};

function Items({ items }: { items: TournamentItem[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item) => (
        <li key={item.id}>
          <Link to={target(item)} className="flex min-h-[60px] flex-col rounded-[10px] bg-soft p-3">
            <span className="break-words text-lg font-bold">{item.name.trim() || t.home.unnamed}</span>
            <span className="text-sm text-ink/70">
              {day(item.date)} · {progressOf(item)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The active tournaments, then what was put away, folded. */
function Lists({ items }: { items: TournamentItem[] }) {
  const active = items.filter((item) => item.state === 'active');
  const away = (['archived', 'deleted'] as const).map((state) => ({
    state,
    title: state === 'archived' ? t.home.archivedSection : t.home.deletedSection,
    items: items.filter((item) => item.state === state),
  }));
  return (
    <>
      {active.length === 0 && <p>{t.home.empty}</p>}
      <Items items={active} />
      {away
        .filter((section) => section.items.length > 0)
        .map((section) => (
          <details key={section.state} className="rounded-[10px] border border-ink/20 px-3">
            <summary className="flex min-h-[46px] cursor-pointer items-center font-semibold">
              {section.title(section.items.length)}
            </summary>
            <div className="pb-3">
              <Items items={section.items} />
            </div>
          </details>
        ))}
    </>
  );
}

export function HomePage({
  api = organizerApi,
  auth = authActions,
}: {
  api?: OrganizerApi;
  auth?: AuthActions;
}) {
  const navigate = useNavigate();
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setView({ kind: 'loading' });
    try {
      setView({ kind: 'list', items: (await api.list()).items });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return setView({ kind: 'signed-out' });
      console.warn('could not list the tournaments', err);
      setView({ kind: 'failed' });
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (run: () => Promise<void>, message: string) => {
    setBusy(true);
    setError(null);
    try {
      await run();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setView({ kind: 'signed-out' });
      else {
        console.warn(message, err);
        setError(message);
      }
    }
    setBusy(false);
  };

  const create = () =>
    act(async () => {
      const made = await api.create();
      navigate(`/t/${made.id}/setup/info`);
    }, t.home.createFailed);

  const signOut = () =>
    act(async () => {
      await auth.signOut();
      setView({ kind: 'signed-out' });
    }, t.home.signOutFailed);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 p-3">
      <header className="flex items-center justify-between gap-2">
        <h1 className="min-w-0 font-display text-3xl font-bold text-turf">{t.app.name}</h1>
        {view.kind === 'list' && (
          <Button className="shrink-0 text-sm" disabled={busy} onClick={() => void signOut()}>
            {t.home.signOut}
          </Button>
        )}
      </header>
      {error && <ErrorBanner>{error}</ErrorBanner>}
      {view.kind === 'loading' && <p>{t.home.loading}</p>}
      {view.kind === 'failed' && (
        <>
          <p className="font-semibold">{t.home.loadFailed}</p>
          <Button size="lg" variant="primary" onClick={() => void load()}>
            {t.score.retry}
          </Button>
        </>
      )}
      {view.kind === 'signed-out' && (
        <>
          <p>{t.app.tagline}</p>
          <SignIn auth={auth} onSignedIn={() => void load()} />
        </>
      )}
      {view.kind === 'list' && (
        <>
          <Button size="lg" variant="primary" disabled={busy} onClick={() => void create()}>
            {t.home.create}
          </Button>
          <h2 className="font-display text-2xl font-bold">{t.home.title}</h2>
          <Lists items={view.items} />
        </>
      )}
    </main>
  );
}
