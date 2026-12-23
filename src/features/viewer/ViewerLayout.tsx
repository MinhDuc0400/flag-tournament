/** `/v/:slug`: one public read of the tournament, shared by the pages under it. No sign in. */
import { useCallback } from 'react';
import { Outlet, ScrollRestoration, useOutletContext, useParams } from 'react-router-dom';
import { z } from 'zod';
import { apiCall, ApiError } from '@/api/client';
import type { Bundle } from '@/api/contract';
import { UpdatedAt } from '@/features/shared/UpdatedAt';
import { useBundle } from '@/features/shared/useBundle';
import { t } from '@/i18n/vi';
import { Button } from '@/ui/Button';
import { useNoIndex, useTitle } from '@/ui/pageMeta';

const BundleShape = z.object({ rev: z.number(), setup: z.object({}), matches: z.array(z.unknown()) });

export const useViewerBundle = () => useOutletContext<Bundle>();

export function ViewerLayout() {
  const { slug = '' } = useParams();
  return <Viewer key={slug} slug={slug} />;
}

function Viewer({ slug }: { slug: string }) {
  // The browser's HTTP cache revalidates by ETag, so an unchanged tournament is cheap to read again.
  const load = useCallback(() => apiCall<Bundle>('publicBundle', { params: { slug } }, BundleShape), [slug]);
  const { bundle, error, loadedAt, reload } = useBundle<Bundle>(load);
  useNoIndex();
  useTitle(bundle?.setup.name.trim());

  const missing = error instanceof ApiError && error.status === 404;
  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 p-3 pb-8 sm:max-w-2xl">
      {missing || !bundle ? (
        <>
          <p className="text-lg font-semibold">
            {missing ? t.view.notFound : error ? t.view.loadFailed : t.home.loading}
          </p>
          {!missing && !!error && (
            <Button size="lg" variant="primary" onClick={() => void reload()}>
              {t.score.retry}
            </Button>
          )}
        </>
      ) : (
        <>
          <UpdatedAt error={error} loadedAt={loadedAt} />
          <Outlet context={bundle} />
        </>
      )}
      <ScrollRestoration />
    </main>
  );
}
