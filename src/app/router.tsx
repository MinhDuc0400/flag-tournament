import { createBrowserRouter, Link, type RouteObject } from 'react-router-dom';
import { ScorePage } from '@/features/score/ScorePage';
import { t } from '@/i18n/vi';

function Home() {
  return (
    <main className="mx-auto max-w-md p-4">
      <h1 className="font-display text-4xl font-bold text-turf">{t.app.name}</h1>
      <p>{t.app.tagline}</p>
    </main>
  );
}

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

export const routes: RouteObject[] = [
  { path: '/', element: <Home /> },
  { path: '/g/:token', element: <ScorePage /> },
  { path: '*', element: <NotFound /> },
];

export const createAppRouter = () => createBrowserRouter(routes);
