/** The network goes away in the middle of a match, the page is reloaded, and nothing is lost. */
import { expect, test, type Page } from '@playwright/test';
import {
  allSent,
  button,
  controlledBySw,
  createTournament,
  fetchBundle,
  finishMatch,
  homeScreen,
  openAs,
  playStep,
  startMatch,
  tap,
  TEAMS,
  tokenOf,
} from './helpers';

const [SHARKS, REDS] = TEAMS as [string, string];
const AWAY_S = 60;

/** Seconds left on the match clock. */
async function secondsLeft(page: Page): Promise<number> {
  const text = await page.locator('button[data-time-up]').innerText();
  const found = /(\d+):(\d\d)/.exec(text);
  if (!found) throw new Error(`no time in "${text}"`);
  return Number(found[1]) * 60 + Number(found[2]);
}

async function expectPlays(page: Page, count: number): Promise<void> {
  await page.getByRole('button', { name: new RegExp(`^${SHARKS}: .*mở danh sách play$`) }).click();
  const list = page.getByRole('dialog', { name: 'Danh sách play' });
  await expect(list.getByRole('listitem')).toHaveCount(count);
  await button(list, 'Đóng').click();
}

test('records offline, survives a reload, and sends everything later', async ({ browser }) => {
  const organizer = await openAs(browser, 'viewer');
  const bundle = await createTournament(organizer.page);
  const referee = await openAs(browser, 'referee');
  const { page, context } = referee;
  // The page's time runs as usual until the test moves it on.
  await page.clock.install();

  await startMatch(page, tokenOf(bundle, 'rr1'), SHARKS, 'Gọn');
  // One visit is all the phone gets before the network goes.
  await controlledBySw(page);
  await playStep(page, { pull: '#2 Chi' });
  await playStep(page, { sack: '#3 Dũng' });
  await playStep(page, { pull: '#4 Giang' });
  await expect(allSent(page)).toBeVisible();

  await context.setOffline(true);
  await playStep(page, { td: '#2 Khoa', xp: { points: 1, by: '#3 Long' } });
  await playStep(page, { int: '#4 Nam' });
  await playStep(page, { pull: '#5 Hải' });
  await tap(button(page, 'Hoàn tác'));
  await expect(page.getByRole('contentinfo').getByText('#4 Nam interception', { exact: true })).toBeVisible();
  await expect(page.getByText(/chưa gửi/)).toBeVisible();

  await test.step('reload without a network', async () => {
    const before = { left: await secondsLeft(page), at: Date.now() };
    // A minute passes between the last look at the clock and the reloaded page's first.
    await page.clock.setSystemTime((await page.evaluate(() => Date.now())) + AWAY_S * 1000);
    const reloaded = await page.reload();
    expect(reloaded?.fromServiceWorker()).toBe(true);
    await expect(homeScreen(page)).toBeVisible();
    // The clock ran on while the page was away: it has lost the minute, and the reload itself.
    await expect.poll(() => secondsLeft(page)).toBeLessThanOrEqual(before.left - AWAY_S);
    const lost = before.left - (await secondsLeft(page));
    expect(lost).toBeLessThanOrEqual(AWAY_S + (Date.now() - before.at) / 1000 + 2);
  });

  await test.step('the service worker answers pages, never the API', async () => {
    const probe = await context.newPage();
    // Offline, a page address still opens from the service worker...
    const shell = await probe.goto('/t/anything');
    expect(shell?.fromServiceWorker()).toBe(true);
    // ...and an API address goes to the network, which is not there.
    await expect(probe.goto('/api/me')).rejects.toThrow();
    await probe.close();
  });

  await expect(page.getByRole('button', { name: new RegExp(`^${SHARKS}: 7 điểm`) })).toBeVisible();
  await expectPlays(page, 6);
  await finishMatch(page, [
    [SHARKS, 7],
    [REDS, 0],
  ]);
  await expect(page.getByText('Đã lưu trên máy. Giữ trang này mở tới khi gửi xong.')).toBeVisible();

  await context.setOffline(false);
  await expect(allSent(page)).toBeVisible({ timeout: 20_000 });

  const match = (await fetchBundle(organizer.page, bundle.id)).matches.find((m) => m.key === 'rr1')!;
  expect(match.status).toBe('final');
  const kept = match.plays.filter((p) => !p.deleted).sort((a, b) => a.ord - b.ord);
  expect(kept.map((p) => p.data.type)).toEqual(['pull', 'sack', 'pull', 'td', 'xp', 'int']);

  await organizer.page.goto(`/t/${bundle.id}?tab=standings`);
  await expect(organizer.page.getByRole('row', { name: new RegExp(SHARKS) }).getByRole('cell')).toHaveText([
    '1',
    '1-0-0',
    '+7',
    '3',
  ]);

  await organizer.context.close();
  await referee.context.close();
});
