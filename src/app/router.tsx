import { createBrowserRouter, Link, Outlet, type RouteObject } from 'react-router-dom';
import { HomePage } from '@/features/organizer/HomePage';
import { MatchPage } from '@/features/organizer/MatchPage';
import { TournamentPage } from '@/features/organizer/TournamentPage';
import { ScorePage } from '@/features/score/ScorePage';
import { SetupPage } from '@/features/setup/SetupPage';
import { PlayerPage } from '@/features/viewer/PlayerPage';
import { ViewerLayout } from '@/features/viewer/ViewerLayout';
import { ViewerMatch } from '@/features/viewer/ViewerMatch';
import { ViewerPage } from '@/features/viewer/ViewerPage';
import { t } from '@/i18n/vi';
import { appUpdate } from './pwa';
import { UpdatePrompt } from './UpdatePrompt';

function NotFound() {
  return (
    <main className="mx-auto max-w-md p-4">
      <h1 className="font-display text-3xl font-bold">{t.app.notFound}</h1>
      <Link to="/" className="inline-flex min-h-[46px] items-center font-semibold text-turf underline">
        {t.app.home}
      </Link>
    </main>
  );
}

/** Around every page. */
function Root() {
  return (
    <>
      <UpdatePrompt update={appUpdate} />
      <Outlet />
    </>
  );
}

const pages: RouteObject[] = [
  { path: '/', element: <HomePage /> },
  { path: '/t/:id', element: <TournamentPage /> },
  { path: '/m/:id', element: <MatchPage /> },
  { path: '/t/:id/setup/:step', element: <SetupPage /> },
  { path: '/g/:token', element: <ScorePage /> },
  {
    path: '/v/:slug',
    element: <ViewerLayout />,
    children: [
      { index: true, element: <ViewerPage /> },
      { path: 'm/:matchId', element: <ViewerMatch /> },
      { path: 'p/:playerId', element: <PlayerPage /> },
    ],
  },
  { path: '*', element: <NotFound /> },
];

export const routes: RouteObject[] = [{ element: <Root />, children: pages }];

export const createAppRouter = () => createBrowserRouter(routes);
