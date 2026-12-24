import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '@/i18n/vi';
import { db } from '@/score/db';
import { context } from '@/score/__tests__/fakes';
import { createAppUpdate, type AppUpdate } from '../pwa';
import { UpdatePrompt } from '../UpdatePrompt';

class Worker extends EventTarget {
  state = 'installing';
  postMessage = vi.fn();
  become(state: string) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

class Registration extends EventTarget {
  active: Worker | null = null;
  waiting: Worker | null = null;
  installing: Worker | null = null;
}

function fakeContainer(reg: Registration) {
  const container = Object.assign(new EventTarget(), { register: vi.fn(async () => reg) });
  return container as unknown as ServiceWorkerContainer & typeof container;
}

async function started(reg: Registration) {
  const container = fakeContainer(reg);
  const reload = vi.fn();
  const update = createAppUpdate();
  update.start({ container, reload });
  await act(async () => {});
  return { container, reload, update };
}

function newVersion(reg: Registration): Worker {
  const worker = new Worker();
  reg.installing = worker;
  reg.dispatchEvent(new Event('updatefound'));
  worker.become('installed');
  return worker;
}

describe('app update', () => {
  it('says nothing about the first install', async () => {
    const reg = new Registration();
    const { update } = await started(reg);
    newVersion(reg);
    expect(update.ready()).toBe(false);
  });

  it('is ready when a new version waits, and reloads once it has taken over', async () => {
    const reg = new Registration();
    reg.active = new Worker();
    const { update, container, reload } = await started(reg);
    const worker = newVersion(reg);
    expect(update.ready()).toBe(true);

    update.apply();
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).not.toHaveBeenCalled();
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('follows a version already installing when registration resolves', async () => {
    const reg = new Registration();
    reg.active = new Worker();
    reg.installing = new Worker();
    const { update } = await started(reg);
    expect(update.ready()).toBe(false);
    reg.installing.become('installed');
    expect(update.ready()).toBe(true);
  });

  it('listens once to a worker that is both installing and announced by updatefound', async () => {
    const reg = new Registration();
    reg.active = new Worker();
    const worker = new Worker();
    reg.installing = worker;
    const { update } = await started(reg);
    const offered = vi.fn();
    update.subscribe(offered);
    reg.dispatchEvent(new Event('updatefound'));
    worker.become('installed');
    expect(offered).toHaveBeenCalledTimes(1);
  });

  it('only reloads when another tab has already activated the new version', async () => {
    const reg = new Registration();
    reg.active = new Worker();
    reg.waiting = new Worker();
    reg.waiting.state = 'installed';
    const { update, reload } = await started(reg);
    expect(update.ready()).toBe(true);
    reg.waiting.state = 'activated';
    update.apply();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

const waiting: AppUpdate = {
  start: () => {},
  subscribe: () => () => {},
  ready: () => true,
  apply: vi.fn(),
};

function promptAt(path: string) {
  const element = <UpdatePrompt update={waiting} />;
  const router = createMemoryRouter(
    ['/', '/v/:slug', '/g/:token'].map((route) => ({ path: route, element })),
    { initialEntries: [path] },
  );
  return render(<RouterProvider router={router} />);
}

async function storeMatch(status: 'scheduled' | 'live' | 'review' | 'final') {
  const row = { token: 'tok', status, live: null, ctx: context() };
  await db.matches.put(row as Parameters<typeof db.matches.put>[0]);
}

describe('update prompt', () => {
  beforeEach(() => db.matches.clear());
  afterEach(() => vi.clearAllMocks());

  it.each(['/', '/v/abc'])('is offered on %s, and applies on the button', async (path) => {
    promptAt(path);
    fireEvent.click(await screen.findByRole('button', { name: t.update.apply }));
    expect(waiting.apply).toHaveBeenCalledTimes(1);
  });

  it.each(['scheduled', 'final'] as const)(
    'is offered on a scorer link whose match is %s',
    async (status) => {
      await storeMatch(status);
      promptAt('/g/tok');
      expect(await screen.findByRole('button', { name: t.update.apply })).toBeInTheDocument();
    },
  );

  it.each(['live', 'review'] as const)('goes away once the match there is %s', async (status) => {
    await storeMatch('scheduled');
    promptAt('/g/tok');
    await screen.findByRole('button', { name: t.update.apply });
    await act(() => storeMatch(status));
    await waitFor(() => expect(screen.queryByRole('button', { name: t.update.apply })).toBeNull());
  });
});
