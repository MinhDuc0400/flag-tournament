/** The frame of the match day pages, and what they show before there is anything to show. */
import type { ReactNode } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ApiError } from '@/api/client';
import type { TournamentState } from '@/api/contract';
import { t } from '@/i18n/vi';
import { Button } from '@/ui/Button';

export function PageShell({ back, label, children }: { back: string; label: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 p-3 pb-8 sm:max-w-2xl">
      <Link to={back} className="inline-flex min-h-[46px] items-center self-start font-semibold text-turf">
        ‹ {label}
      </Link>
      {children}
    </main>
  );
}

/** Why nothing can be changed, with the way back when the page offers it. */
export function StateBanner({ state, children }: { state: TournamentState; children?: ReactNode }) {
  if (state === 'active') return null;
  return (
    <div role="status" className="flex flex-col gap-2 rounded-[10px] bg-pick p-3 font-semibold">
      <p>{t.state[state]}</p>
      {children}
    </div>
  );
}

export function NoBundle({
  error,
  notFound,
  retry,
}: {
  error: unknown;
  notFound: string;
  retry: () => void;
}) {
  if (error instanceof ApiError && error.status === 401) return <Navigate to="/" replace />;
  const missing = error instanceof ApiError && error.status === 404;
  return (
    <PageShell back="/" label={t.setup.list}>
      <p className="text-lg font-semibold">
        {missing ? notFound : error ? t.home.loadFailed : t.home.loading}
      </p>
      {!missing && !!error && (
        <Button size="lg" variant="primary" onClick={retry}>
          {t.score.retry}
        </Button>
      )}
    </PageShell>
  );
}
