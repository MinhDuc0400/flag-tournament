import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { t } from '@/i18n/vi';
import { routes } from '../router';

const at = (path: string) =>
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);

describe('router', () => {
  it('shows the home page at /', () => {
    at('/');
    expect(screen.getByRole('heading', { name: t.app.name })).toBeInTheDocument();
  });

  it('shows a not found page for an unknown path', () => {
    at('/nope');
    expect(screen.getByRole('heading', { name: t.app.notFound })).toBeInTheDocument();
  });
});
