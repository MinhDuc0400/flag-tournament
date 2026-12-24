/** A second phone takes over while the first is offline: the first one's late plays are never mixed in. */
import { expect, test } from '@playwright/test';
import {
  allSent,
  button,
  createTournament,
  fetchBundle,
  homeScreen,
  openAs,
  playStep,
  startMatch,
  tap,
  TEAMS,
  tokenOf,
} from './helpers';

const [SHARKS] = TEAMS as [string];

test('another device takes over', async ({ browser }) => {
  const organizer = await openAs(browser, 'viewer');
  const bundle = await createTournament(organizer.page);
  const token = tokenOf(bundle, 'rr1');
  const a = await openAs(browser, 'referee');
  const b = await openAs(browser, 'referee');

  await startMatch(a.page, token, SHARKS, 'Gọn');
  await playStep(a.page, { pull: '#2 Chi' });
  await playStep(a.page, { sack: '#3 Dũng' });
  await playStep(a.page, { pull: '#4 Giang' });
  await expect(allSent(a.page)).toBeVisible();

  await a.context.setOffline(true);
  await playStep(a.page, { pull: '#5 Hải' });
  await playStep(a.page, { sack: '#1 Bảo' });

  await b.page.goto(`/g/${token}`);
  await expect(b.page.getByRole('heading', { name: 'Máy khác đang ghi trận này' })).toBeVisible();
  await expect(b.page.getByText('Play cuối máy chủ nhận được')).toBeVisible();
  await expect(b.page.getByText('#4 Giang pull flag')).toBeVisible();
  await button(b.page, 'Ghi tiếp trên máy này').click();
  await tap(button(b.page, 'Đồng ý'));
  await expect(homeScreen(b.page)).toBeVisible();
  await playStep(b.page, { pull: '#3 Dũng' });
  await expect(allSent(b.page)).toBeVisible();

  await a.context.setOffline(false);
  await expect(a.page.getByRole('heading', { name: 'Máy khác đang ghi trận này' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(a.page.getByRole('heading', { name: /Play chưa gửi từ máy này/ })).toBeVisible();
  await expect(a.page.getByRole('listitem')).toHaveText(['#5 Hải pull flag', '#1 Bảo sack']);
  await expect(homeScreen(a.page)).toHaveCount(0);

  const { matches, setup } = await fetchBundle(organizer.page, bundle.id);
  const names = new Map(setup.teams.flatMap((team) => team.players.map((p) => [p.id, p.name])));
  const stored = matches
    .find((m) => m.key === 'rr1')!
    .plays.filter((p) => !p.deleted)
    .sort((x, y) => x.ord - y.ord)
    .map(({ data }) => `${data.type} ${'d' in data && data.d ? names.get(data.d) : '?'}`);
  expect(stored).toEqual(['pull Chi', 'sack Dũng', 'pull Giang', 'pull Dũng']);

  for (const person of [organizer, a, b]) await person.context.close();
});
