/** Offers the new version, except on a scorer link while that match is being scored. */
import { useLiveQuery } from 'dexie-react-hooks';
import { useSyncExternalStore } from 'react';
import { matchPath, useLocation } from 'react-router-dom';
import { t } from '@/i18n/vi';
import { db } from '@/score/db';
import { Button } from '@/ui/Button';
import type { AppUpdate } from './pwa';

/** False on `/g/*` until it is known that the match there is neither live nor in review. */
function useIdle(): boolean {
  const { pathname } = useLocation();
  const token = matchPath('/g/:token', pathname)?.params.token;
  const stored = useLiveQuery(
    async () => ({ token, status: token ? (await db.matches.get(token))?.status : undefined }),
    [token],
  );
  if (!token) return true;
  // The previous link's answer is still held right after the link changes.
  return stored?.token === token && stored.status !== 'live' && stored.status !== 'review';
}

export function UpdatePrompt({ update }: { update: AppUpdate }) {
  const ready = useSyncExternalStore(update.subscribe, update.ready);
  const idle = useIdle();
  if (!ready || !idle) return null;
  return (
    <div role="status" className="mx-auto flex max-w-md items-center gap-2 bg-pick p-2 text-ink">
      <p className="min-w-0 flex-1 font-semibold">{t.update.ready}</p>
      <Button variant="dark" onClick={() => update.apply()}>
        {t.update.apply}
      </Button>
    </div>
  );
}
