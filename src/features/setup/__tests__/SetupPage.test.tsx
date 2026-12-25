import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError } from '@/api/client';
import { SETUP_ISSUE_CODES } from '@/domain/setup';
import { t } from '@/i18n/vi';
import { readDrafts } from '../draft';
import { SetupPage } from '../SetupPage';
import { FakeOrganizer, fullSetup } from './fakes';

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  // jsdom has none; every step change scrolls up.
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

const s = t.setup;

function show(api: FakeOrganizer, path: string) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>trang chủ</p> },
      { path: '/t/:id', element: <p>trang giải</p> },
      { path: '/t/:id/setup/:step', element: <SetupPage api={api} /> },
    ],
    { initialEntries: [path] },
  );
  const view = render(<RouterProvider router={router} future={{ v7_startTransition: true }} />);
  return { ...view, router };
}

const change = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = async (name: string | RegExp) => {
  const button = await screen.findByRole('button', { name });
  await act(async () => {
    fireEvent.click(button);
  });
};
const screenLabel = async (label: string) => {
  await screen.findByLabelText(label);
  return label;
};
/** Confirms deleting the tournament; the sheet ignores a tap made right after it opened. */
const confirm = async () => {
  vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 1000);
  const button = within(screen.getByRole('dialog')).getByRole('button', { name: t.state.delete });
  await act(async () => {
    fireEvent.click(button);
  });
};
const teamPath = (api: FakeOrganizer, i = 0) => `/t/t1/setup/teams?team=${api.bundle.setup.teams[i]!.id}`;

describe('setup steps', () => {
  it('keeps what was entered after leaving in the middle of step 2', async () => {
    const api = new FakeOrganizer();
    const first = show(api, teamPath(api));
    await screen.findByLabelText(s.team.name);
    change(s.team.name, 'Cá Mập');
    change(s.team.newJersey, '7');
    change(s.team.newName, 'Duy');
    await click(s.team.add);
    first.unmount();
    await waitFor(() => expect(api.bundle.setup.teams[0]?.name).toBe('Cá Mập'));
    show(api, teamPath(api));
    expect(await screen.findByLabelText(s.team.name)).toHaveValue('Cá Mập');
    expect(screen.getByLabelText(s.team.nameOf('7'))).toHaveValue('Duy');
  });

  it('adds a player with only a number or only a name', async () => {
    const api = new FakeOrganizer();
    show(api, teamPath(api));
    await screen.findByLabelText(s.team.name);
    expect(screen.getByRole('button', { name: s.team.add })).toBeDisabled();
    change(s.team.newJersey, '7');
    await click(s.team.add);
    change(s.team.newName, 'Duy');
    await click(s.team.add);
    await waitFor(() =>
      expect(api.bundle.setup.teams[0]?.players).toMatchObject([
        { jersey: '7', name: '' },
        { jersey: '', name: 'Duy' },
      ]),
    );
    expect(screen.queryByText(s.issues.playerEmpty)).toBeNull();
    expect(screen.getByRole('button', { name: s.team.remove('#7') })).toBeInTheDocument();
  });

  it('flags a repeated jersey at its row', async () => {
    const api = new FakeOrganizer(fullSetup());
    show(api, teamPath(api));
    await screen.findByLabelText(s.team.name);
    const jerseys = screen.getAllByLabelText(s.team.jerseyOf, { exact: false });
    fireEvent.change(jerseys[1]!, { target: { value: '1' } });
    expect(screen.getByText(s.issues.jerseyDuplicate)).toBeInTheDocument();
    expect(jerseys[1]).toHaveAttribute('aria-invalid', 'true');
    expect(jerseys[0]).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('keeps the person when an old player is picked', async () => {
    const api = new FakeOrganizer(fullSetup());
    api.persons = [
      { id: 'old-1', name: 'Huy Cũ' },
      { id: 'in-1', name: 'Đang Ở Đây' },
    ];
    api.bundle.setup.teams[1]!.players[0]!.personId = 'in-1';
    show(api, teamPath(api));
    await click(s.team.pickOld);
    expect(screen.queryByRole('button', { name: 'Đang Ở Đây' })).toBeNull();
    await click('Huy Cũ');
    change(s.team.jerseyFor('Huy Cũ'), '44');
    await click(s.team.addPicked);
    await waitFor(() =>
      expect(api.bundle.setup.teams[0]?.players.at(-1)).toMatchObject({
        personId: 'old-1',
        name: 'Huy Cũ',
        jersey: '44',
      }),
    );
  });

  it('does not send a number that is out of range', async () => {
    const api = new FakeOrganizer(fullSetup());
    const view = show(api, '/t/t1/setup/schedule');
    await screen.findByLabelText(s.schedule.slotMin);
    change(s.schedule.slotMin, '');
    change(s.schedule.slotMin, '5');
    expect(screen.getByRole('alert')).toHaveTextContent(t.number.range(10, 180, 40));
    change(s.schedule.startTime, '09:00');
    view.unmount();
    await waitFor(() => expect(api.saves.at(-1)?.setup).toMatchObject({ slotMin: 40, startTime: '09:00' }));
  });

  it('says when the setup was changed elsewhere and offers to reload', async () => {
    const api = new FakeOrganizer(fullSetup());
    show(api, '/t/t1/setup/info');
    await screen.findByLabelText(s.info.name);
    api.edit((x) => ({ ...x, name: 'Máy kia' }));
    change(s.info.name, 'Máy này');
    expect(await screen.findByText(s.stale)).toBeInTheDocument();
    expect(screen.getByLabelText(s.info.name)).toBeDisabled();
    expect(api.bundle.setup.name).toBe('Máy kia');
    await click(s.reload);
    await waitFor(() => expect(screen.getByLabelText(s.info.name)).toHaveValue('Máy kia'));
  });

  it('lists every issue on review, each leading to its step', async () => {
    const api = new FakeOrganizer();
    const { router } = show(api, '/t/t1/setup/review');
    const make = await screen.findByRole('button', { name: s.review.make });
    expect(make).toBeDisabled();
    expect(screen.getByRole('button', { name: new RegExp(s.issues.nameEmpty) })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: new RegExp(s.issues.rosterTooSmall) })).toHaveLength(4);
    await click(new RegExp(`${s.teamN(2)}.*${s.issues.teamNameEmpty}`));
    expect(router.state.location.pathname).toBe('/t/t1/setup/teams');
    expect(router.state.location.search).toBe(`?team=${api.bundle.setup.teams[1]!.id}`);
  });

  it('makes the schedule once there are no issues and goes to the tournament', async () => {
    const api = new FakeOrganizer(fullSetup());
    show(api, '/t/t1/setup/review');
    await click(s.review.make);
    expect(await screen.findByText('trang giải')).toBeInTheDocument();
    expect(api.scheduled).toEqual([1]);
  });

  it('asks before remaking a schedule, and says when it is outdated', async () => {
    const api = new FakeOrganizer(fullSetup());
    api.schedule();
    api.bundle.setup.thirdPlace = true;
    show(api, '/t/t1/setup/review');
    expect(await screen.findByText(s.review.outdated)).toBeInTheDocument();
    await click(s.review.remake);
    const sheet = screen.getByRole('dialog');
    expect(within(sheet).getByText(s.review.remakeAsk)).toBeInTheDocument();
    expect(api.scheduled).toEqual([]);
    await new Promise((r) => setTimeout(r, 350));
    await click(t.score.confirm);
    await waitFor(() => expect(api.scheduled).toEqual([1]));
  });

  it('asks again when the schedule turns out to be newer than the one on screen', async () => {
    const api = new FakeOrganizer(fullSetup());
    show(api, '/t/t1/setup/review');
    await screen.findByRole('button', { name: s.review.make });
    api.schedule();
    api.edit((x) => x);
    await click(s.review.make);
    expect(await screen.findByText(s.review.changed)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: s.review.remake })).toBeEnabled();
    expect(api.scheduled).toEqual([]);
  });

  it('notes on the schedule step that existing match times do not move', async () => {
    const api = new FakeOrganizer(fullSetup());
    const first = show(api, '/t/t1/setup/schedule');
    await screen.findByLabelText(s.schedule.slotMin);
    expect(screen.queryByText(s.schedule.remakeNote)).toBeNull();
    first.unmount();
    api.schedule();
    const second = show(api, '/t/t1/setup/schedule');
    expect(await screen.findByText(s.schedule.remakeNote)).toBeInTheDocument();
    second.unmount();
    api.schedule('live');
    show(api, '/t/t1/setup/schedule');
    await screen.findByLabelText(s.schedule.slotMin);
    expect(screen.queryByText(s.schedule.remakeNote)).toBeNull();
  });

  it('marks the chosen format in black', async () => {
    show(new FakeOrganizer(fullSetup()), '/t/t1/setup/format');
    const label = (await screen.findByRole('radio', { name: s.format.names.rr })).closest('label');
    expect(label).toHaveClass('has-[:checked]:bg-ink');
    expect(label).not.toHaveClass('has-[:checked]:bg-pick');
  });

  it('locks what cannot change once a match has started', async () => {
    const api = new FakeOrganizer(fullSetup());
    const used = api.bundle.setup.teams[0]!.players[0]!;
    api.schedule('live', [{ type: 'pull', side: 'home', period: 1, d: used.id }]);
    const { router } = show(api, '/t/t1/setup/format');
    expect(await screen.findByRole('radio', { name: s.format.names.rr })).toBeDisabled();
    await act(() => router.navigate(teamPath(api)));
    expect(screen.getByRole('button', { name: s.team.remove(used.name) })).toBeDisabled();
    expect(screen.getByRole('button', { name: s.team.remove('Cầu thủ 01') })).toBeEnabled();
    await act(() => router.navigate('/t/t1/setup/review'));
    expect(screen.queryByRole('button', { name: s.review.make })).toBeNull();
    expect(screen.queryByRole('button', { name: s.review.remake })).toBeNull();
    expect(screen.getByText(s.review.started)).toBeInTheDocument();
  });

  it('shows the level as custom when the switches match none', async () => {
    const api = new FakeOrganizer(fullSetup());
    show(api, '/t/t1/setup/refs');
    await screen.findByRole('button', { name: t.score.levels.basic, pressed: true });
    fireEvent.click(screen.getByRole('checkbox', { name: s.refs.flags.sack }));
    expect(screen.getByText(s.refs.custom)).toBeInTheDocument();
  });

  it('goes to sign-in when the session is gone', async () => {
    const api = new FakeOrganizer();
    api.unauthorized = true;
    show(api, '/t/t1/setup/info');
    expect(await screen.findByText('trang chủ')).toBeInTheDocument();
  });

  it('has a text for every issue code', () => {
    for (const code of SETUP_ISSUE_CODES) expect(s.issues[code], code).toBeTruthy();
  });
});

describe('a tournament put away', () => {
  it.each(['archived', 'deleted'] as const)('has no setup screens when %s', async (state) => {
    const api = new FakeOrganizer(fullSetup());
    api.bundle.state = state;
    const { router } = show(api, '/t/t1/setup/info');
    expect(await screen.findByText('trang giải')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/t/t1');
  });

  it('keeps typed edits on the device when the save is refused, and says why', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const api = new FakeOrganizer(fullSetup());
    api.save = async () => {
      api.bundle = { ...api.bundle, rev: api.bundle.rev + 1, state: 'archived' };
      throw new ApiError('read-only', 409);
    };
    const { router } = show(api, '/t/t1/setup/info');
    change(await screenLabel(s.info.name), 'Tên mới');
    await waitFor(() => expect(router.state.location.pathname).toBe('/t/t1'));
    expect(router.state.location.state).toEqual({ readOnly: true });
    expect(readDrafts('t1').map((d) => d.draft.setup.name)).toEqual(['Tên mới']);
  });

  it('deletes from the review step after a confirm, leaving no draft behind', async () => {
    const api = new FakeOrganizer(fullSetup());
    const view = show(api, '/t/t1/setup/info');
    change(await screenLabel(s.info.name), 'Tên mới');
    await act(async () => {
      await view.router.navigate('/t/t1/setup/review');
    });
    await click(t.state.delete);
    expect(screen.getByRole('dialog')).toHaveTextContent(t.state.deleteUnfinishedAsk);
    await confirm();
    expect(view.router.state.location.pathname).toBe('/');
    expect(api.bundle.state).toBe('deleted');
    expect(api.bundle.setup.name).toBe('Tên mới');
    view.unmount();
    expect(api.saves).toHaveLength(1);
    expect(readDrafts('t1')).toEqual([]);
  });

  /** Holds the delete until `release` is called. */
  function gateDelete(api: FakeOrganizer) {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const real = api.setState.bind(api);
    const setState = vi.fn(async (...args: Parameters<typeof real>) => {
      await gate;
      return real(...args);
    });
    api.setState = setState;
    return { setState, release: () => act(async () => release()) };
  }
  const go = (view: ReturnType<typeof show>, path: string) =>
    act(async () => {
      await view.router.navigate(path);
    });

  it('does not send what was typed while the delete is on its way', async () => {
    const api = new FakeOrganizer(fullSetup());
    const view = show(api, '/t/t1/setup/review');
    const { release } = gateDelete(api);
    await click(t.state.delete);
    await confirm();
    await go(view, '/t/t1/setup/info');
    change(await screenLabel(s.info.name), 'Muộn');
    // Changing step sends what is typed at once, unless a delete holds it.
    await go(view, '/t/t1/setup/teams');
    expect(api.saves).toEqual([]);
    await release();
    view.unmount();
    expect(api.saves).toEqual([]);
    expect(readDrafts('t1')).toEqual([]);
  });

  it('deletes only after the save on its way has arrived', async () => {
    const api = new FakeOrganizer(fullSetup());
    const view = show(api, '/t/t1/setup/info');
    const arrive = api.hold();
    const { setState, release } = gateDelete(api);
    change(await screenLabel(s.info.name), 'Tên mới');
    await go(view, '/t/t1/setup/review');
    expect(api.saves).toHaveLength(1);
    await click(t.state.delete);
    await confirm();
    expect(setState).not.toHaveBeenCalled();
    await act(async () => arrive());
    expect(setState).toHaveBeenCalledTimes(1);
    await release();
    expect(api.bundle.setup.name).toBe('Tên mới');
  });

  it('keeps what could not be sent before deleting, for after a restore', async () => {
    const api = new FakeOrganizer(fullSetup());
    const view = show(api, '/t/t1/setup/info');
    api.failSaves = true;
    change(await screenLabel(s.info.name), 'Chưa gửi');
    await go(view, '/t/t1/setup/review');
    await click(t.state.delete);
    await confirm();
    expect(api.bundle.state).toBe('deleted');
    view.unmount();
    expect(readDrafts('t1').map((d) => d.draft.setup.name)).toEqual(['Chưa gửi']);

    api.failSaves = false;
    await api.setState('t1', 'restore');
    show(api, '/t/t1/setup/info');
    expect(await screen.findByLabelText(s.info.name)).toHaveValue('Chưa gửi');
  });

  it.each(['make', 'remake'] as const)('cannot %s the schedule while deleting', async (which) => {
    const api = new FakeOrganizer(fullSetup());
    if (which === 'remake') api.schedule();
    show(api, '/t/t1/setup/review');
    const { release } = gateDelete(api);
    await click(t.state.delete);
    await confirm();
    expect(screen.getByRole('button', { name: s.review[which] })).toBeDisabled();
    await release();
  });

  it('does not pull the user home once they have left setup', async () => {
    const api = new FakeOrganizer(fullSetup());
    const view = show(api, '/t/t1/setup/review');
    const { release } = gateDelete(api);
    await click(t.state.delete);
    await confirm();
    await go(view, '/t/t1');
    await release();
    expect(view.router.state.location.pathname).toBe('/t/t1');
  });

  it('stays and says so when the delete cannot be sent', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const api = new FakeOrganizer(fullSetup());
    const { router } = show(api, '/t/t1/setup/review');
    api.setState = async () => {
      throw new NetworkError();
    };
    await click(t.state.delete);
    await confirm();
    expect(screen.getByText(t.day.offline)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/t/t1/setup/review');
  });
});

describe('stats step', () => {
  const flag = (name: keyof typeof t.setup.refs.flags) =>
    screen.getByRole('checkbox', { name: t.setup.refs.flags[name] });
  const toggle = async (name: keyof typeof t.setup.refs.flags) => {
    await act(async () => {
      fireEvent.click(flag(name));
    });
  };

  it('offers the four levels and describes the chosen one', async () => {
    show(new FakeOrganizer(fullSetup()), '/t/t1/setup/refs');
    const picker = await screen.findByRole('group', { name: s.refs.stats });
    expect(
      within(picker)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Chỉ điểm', 'Gọn', 'Cơ bản', 'Đầy đủ']);
    expect(screen.getByText('Cơ bản: thêm người bắt, người chạy.')).toBeInTheDocument();
    await click(t.score.levels.points);
    expect(screen.getByText('Chỉ điểm: chỉ TD, extra point, safety.')).toBeInTheDocument();
    // Own flags: no level to describe.
    await toggle('pull');
    expect(screen.queryByText(/^(Chỉ điểm|Gọn|Cơ bản|Đầy đủ): /)).toBeNull();
  });

  it('says on the clock step which stops have no button', async () => {
    const base = fullSetup();
    const stopping = { ...base, clock: { ...base.clock, mode: 'stopEvery' as const } };
    show(new FakeOrganizer(stopping), '/t/t1/setup/clock');
    expect(
      await screen.findByText(
        'Ném trượt không có nút ở mức Chỉ điểm, Gọn và Cơ bản; ra biên không có nút ở mức Chỉ điểm và Gọn. Lúc đó tài biên tự chạm đồng hồ để dừng.',
      ),
    ).toBeInTheDocument();
  });

  it('keeps each flag behind the one it needs', async () => {
    show(new FakeOrganizer(fullSetup()), '/t/t1/setup/refs');
    await click(t.score.levels.light);
    expect(flag('incomplete')).toBeDisabled();
    expect(flag('pbu')).toBeDisabled();
    await toggle('offense');
    expect(flag('incomplete')).toBeEnabled();
    expect(flag('pbu')).toBeDisabled();
    await toggle('incomplete');
    expect(flag('pbu')).toBeEnabled();
    await toggle('pbu');
    await toggle('offense');
    for (const name of ['incomplete', 'pbu'] as const) {
      expect(flag(name)).not.toBeChecked();
      expect(flag(name)).toBeDisabled();
    }
  });
});
