/** `/t/:id/setup/:step`: eight screens over one saved draft. */
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { t } from '@/i18n/vi';
import { organizerApi, type OrganizerApi } from '@/features/organizer/api';
import { Button } from '@/ui/Button';
import { ErrorBanner } from '@/ui/ErrorBanner';
import { StepClock } from './StepClock';
import { StepFormat } from './StepFormat';
import { StepInfo } from './StepInfo';
import { StepPoints } from './StepPoints';
import { StepRefs } from './StepRefs';
import { StepReview } from './StepReview';
import { StepSchedule } from './StepSchedule';
import { StepTeams } from './StepTeams';
import type { StepProps } from './types';
import { useSetup, type Rejection, type UseSetup } from './useSetup';

const STEPS = ['info', 'teams', 'format', 'schedule', 'clock', 'points', 'refs', 'review'] as const;
type Step = (typeof STEPS)[number];

export function SetupPage({ api = organizerApi }: { api?: OrganizerApi }) {
  const { id = '', step } = useParams();
  if (!STEPS.includes(step as Step)) return <Navigate to={`/t/${id}/setup/info`} replace />;
  return <Editor key={id} id={id} step={step as Step} api={api} />;
}

function Shell({ aside, children }: { aside?: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col gap-3 p-3 pb-0">
      <div className="flex items-center justify-between gap-2">
        <Link to="/" className="inline-flex min-h-[46px] items-center font-semibold text-turf">
          ‹ {t.setup.list}
        </Link>
        {aside}
      </div>
      {children}
    </main>
  );
}

function rejection(rejected: Rejection): string {
  if (rejected.kind === 'locked') {
    return t.setup.rejectedLocked(rejected.keys.map((key) => t.setup.locked[key]).join(', '));
  }
  return rejected.kind === 'invalid' ? t.setup.rejectedInvalid : t.setup.rejectedFailed;
}

function status(state: UseSetup['saveState']): string {
  if (state === 'saved') return t.setup.saved;
  return state === 'saving' ? t.setup.saving : t.setup.unsaved;
}

function Editor({ id, step, api }: { id: string; step: Step; api: OrganizerApi }) {
  const { load, bundle, setup, update, saveState, rejected, issues, flush, retry, reload, ...session } =
    useSetup(id, api);
  const { makeSchedule, remove, refusedReadOnly } = session;
  const people = useCallback(() => api.people(), [api]);

  const navigate = useNavigate();
  /** False once setup has been left. */
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const removeAndLeave = async () => {
    await remove();
    if (here.current) navigate('/');
  };

  useEffect(() => {
    void flush();
    window.scrollTo?.(0, 0);
  }, [step, flush]);

  if (load === 'signed-out') return <Navigate to="/" replace />;
  if (load !== 'ready' || !bundle || !setup) {
    return (
      <Shell>
        <p className="text-lg font-semibold">
          {load === 'not-found'
            ? t.setup.notFound
            : load === 'offline'
              ? t.setup.loadFailed
              : t.setup.loading}
        </p>
        {load === 'offline' && (
          <Button size="lg" variant="primary" onClick={retry}>
            {t.score.retry}
          </Button>
        )}
      </Shell>
    );
  }

  // Archived or deleted: the tournament's page shows it, read only.
  if (bundle.state !== 'active') {
    return <Navigate to={`/t/${id}`} replace state={refusedReadOnly ? { readOnly: true } : null} />;
  }

  const index = STEPS.indexOf(step);
  const path = (i: number) => `/t/${id}/setup/${STEPS[i]}`;
  const props: StepProps = {
    setup,
    bundle,
    issues,
    update,
    started: bundle.matches.some((m) => m.status !== 'scheduled'),
  };
  const content: Record<Step, () => JSX.Element> = {
    info: () => <StepInfo {...props} />,
    teams: () => <StepTeams {...props} people={people} />,
    format: () => <StepFormat {...props} />,
    schedule: () => <StepSchedule {...props} />,
    clock: () => <StepClock {...props} />,
    points: () => <StepPoints {...props} />,
    refs: () => <StepRefs {...props} />,
    review: () => (
      <StepReview
        {...props}
        blocked={saveState === 'stale' || saveState === 'rejected'}
        makeSchedule={makeSchedule}
        remove={removeAndLeave}
      />
    ),
  };
  const nav = 'flex min-h-[46px] items-center justify-center rounded-[10px] font-semibold';

  return (
    <Shell
      aside={
        <p role="status" className="text-sm text-ink/70">
          {status(saveState)}
        </p>
      }
    >
      <header className="flex flex-col gap-1.5">
        <nav aria-label={t.setup.stepNav} className="grid grid-cols-8 gap-1">
          {STEPS.map((name, i) => (
            <Link
              key={name}
              to={path(i)}
              aria-label={t.setup.steps[name]}
              aria-current={name === step ? 'step' : undefined}
              className={`${nav} ${name === step ? 'bg-ink text-white' : 'bg-soft'}`}
            >
              {i + 1}
            </Link>
          ))}
        </nav>
        <h1 className="font-display text-2xl font-bold">
          {t.setup.step(index + 1, STEPS.length, t.setup.steps[step])}
        </h1>
      </header>

      {saveState === 'stale' && (
        <div className="flex flex-col gap-1.5 rounded-[10px] border-2 border-[#b22a12] p-3">
          <p role="alert" className="font-bold">
            {t.setup.stale}
          </p>
          <p className="text-sm">{t.setup.staleHint}</p>
          <Button variant="dark" onClick={reload}>
            {t.setup.reload}
          </Button>
        </div>
      )}
      {saveState === 'offline' && (
        <div className="flex flex-col gap-1.5">
          <ErrorBanner>{t.setup.offline}</ErrorBanner>
          <Button onClick={retry}>{t.score.retry}</Button>
        </div>
      )}
      {rejected && <ErrorBanner>{rejection(rejected)}</ErrorBanner>}

      <fieldset disabled={saveState === 'stale'} className="flex min-w-0 flex-col gap-3">
        {content[step]()}
      </fieldset>

      <div className="sticky bottom-0 mt-auto grid grid-cols-2 gap-2 bg-white py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {index > 0 ? (
          <Link to={path(index - 1)} className={`${nav} bg-soft`}>
            {t.setup.back}
          </Link>
        ) : (
          <span />
        )}
        {index < STEPS.length - 1 && (
          <Link to={path(index + 1)} className={`${nav} bg-turf text-white`}>
            {t.setup.next}
          </Link>
        )}
      </div>
    </Shell>
  );
}
