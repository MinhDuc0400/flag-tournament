/**
 * A tournament put away: archived it stays viewable, deleted it turns its links off, and both can be undone.
 * A scorer whose tournament is deleted under them keeps every play.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  allSent,
  button,
  createTournament,
  fetchBundle,
  openAs,
  playStep,
  startMatch,
  tap,
  TEAMS,
  tokenOf,
} from './helpers';
import type { OrganizerBundle } from '../src/api/contract';

test.use({ viewport: { width: 360, height: 640 } });

const [SHARKS] = TEAMS as [string];
const NAME = 'Giải flag football mùa đông mở rộng Thành phố Hồ Chí Minh';

async function expectNoSideScroll(page: Page, screen: string): Promise<void> {
  const width = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(width, screen).toBeLessThanOrEqual(0);
}

/** Where deleting a tournament in use is. */
const openSetup = (page: Page) => tap(page.getByText('Cài đặt giải', { exact: true }));

/** Every match gets a typed result, round robin first so that the pairings after it are known. */
async function finishByHand(page: Page, bundle: OrganizerBundle): Promise<void> {
  const scores: Record<string, [number, number]> = {
    rr1: [12, 0],
    rr2: [12, 6],
    rr3: [18, 0],
    rr4: [6, 0],
    rr5: [24, 0],
    rr6: [7, 0],
  };
  const ordered = [...bundle.matches].sort((a, b) => Number(a.stage !== 'rr') - Number(b.stage !== 'rr'));
  for (const match of ordered) {
    const [home, away] = scores[match.key] ?? [6, 0];
    const res = await page.request.post(`/api/matches/${match.id}/manual`, { data: { home, away } });
    expect(res.ok(), match.key).toBe(true);
  }
}

test('archives, deletes and brings back a finished tournament', async ({ browser }) => {
  const organizer = await openAs(browser, 'viewer');
  const bundle = await createTournament(organizer.page, { name: NAME });
  await finishByHand(organizer.page, bundle);
  const { page } = organizer;
  const viewer = await openAs(browser, 'viewer');
  const viewUrl = `/v/${bundle.viewSlug}`;
  const expectViewable = async (viewable: boolean) => {
    await viewer.page.goto(viewUrl);
    const shown = viewable
      ? viewer.page.getByRole('heading', { name: NAME })
      : viewer.page.getByText('Không tìm thấy giải', { exact: true });
    await expect(shown).toBeVisible();
  };
  const putAway = async (section: string) => {
    await page.goto('/');
    await expect(page.getByText('Chưa có giải nào.')).toBeVisible();
    await page.getByText(section, { exact: true }).click();
    await expectNoSideScroll(page, section);
    await page.getByRole('link', { name: new RegExp(NAME) }).click();
    await expect(page.getByRole('heading', { name: NAME })).toBeVisible();
  };

  await page.goto(`/t/${bundle.id}`);
  await tap(button(page, 'Lưu trữ'));
  await tap(button(page, 'Đồng ý'));
  await expect(page.getByText('Giải đã lưu trữ, chỉ xem được.')).toBeVisible();
  await expectNoSideScroll(page, 'archived');

  await putAway('Lưu trữ (1)');
  await expectViewable(true);
  await tap(button(page, 'Bỏ lưu trữ'));
  await expect(page.getByText('Giải đã lưu trữ, chỉ xem được.')).toHaveCount(0);

  await openSetup(page);
  await tap(button(page, 'Xóa giải'));
  await expect(page.getByRole('dialog')).toContainText('Giải sẽ vào mục Đã xóa, link xem ngừng hoạt động.');
  await expectNoSideScroll(page, 'delete confirm');
  await tap(button(page.getByRole('dialog'), 'Xóa giải'));
  await expect(page.getByRole('heading', { name: 'Giải của bạn' })).toBeVisible();
  await expectViewable(false);

  await putAway('Đã xóa (1)');
  await expect(page.getByText('Giải đã xóa. Link xem và link tài biên không hoạt động.')).toBeVisible();
  await expectNoSideScroll(page, 'deleted');
  await tap(button(page, 'Khôi phục'));
  await openSetup(page);
  await expect(button(page, 'Xóa giải')).toBeVisible();
  await expectViewable(true);

  await organizer.context.close();
  await viewer.context.close();
});

test('a tournament deleted while a match is scored offline loses no play', async ({ browser }) => {
  const organizer = await openAs(browser, 'viewer');
  const bundle = await createTournament(organizer.page);
  const referee = await openAs(browser, 'referee');
  const { page, context } = referee;

  await startMatch(page, tokenOf(bundle, 'rr1'), SHARKS, 'Gọn');
  await playStep(page, { pull: '#2 Chi' });
  await expect(allSent(page)).toBeVisible();
  await context.setOffline(true);
  await playStep(page, { sack: '#3 Dũng' });
  await playStep(page, { pull: '#4 Giang' });

  await organizer.page.goto(`/t/${bundle.id}`);
  await openSetup(organizer.page);
  await tap(button(organizer.page, 'Xóa giải'));
  const dialog = organizer.page.getByRole('dialog');
  await expect(dialog).toContainText('Giải chưa đá xong.');
  await expect(dialog).toContainText('Đang có trận được ghi');
  await tap(button(organizer.page.getByRole('dialog'), 'Xóa giải'));
  await expect(organizer.page.getByRole('heading', { name: 'Giải của bạn' })).toBeVisible();

  await context.setOffline(false);
  const gone = page.getByRole('alert').filter({ hasText: 'Giải này đã bị xóa.' });
  await expect(gone).toContainText('Play vẫn còn trên máy này', { timeout: 20_000 });
  await expectNoSideScroll(page, 'scorer, deleted');
  // Recording goes on, on the phone only.
  await playStep(page, { pull: '#5 Hải' });
  await expect(gone).toBeVisible();

  await organizer.page.goto(`/t/${bundle.id}`);
  await tap(button(organizer.page, 'Khôi phục'));
  await openSetup(organizer.page);
  await expect(button(organizer.page, 'Xóa giải')).toBeVisible();
  // The phone tries again by itself, slowly; coming back online only saves the test the wait.
  await context.setOffline(true);
  await context.setOffline(false);
  await expect(allSent(page)).toBeVisible({ timeout: 20_000 });
  await expect(gone).toHaveCount(0);

  const { matches } = await fetchBundle(organizer.page, bundle.id);
  const match = matches.find((m) => m.key === 'rr1')!;
  expect(match.plays.filter((p) => !p.deleted)).toHaveLength(4);
  await organizer.page.goto(`/m/${match.id}`);
  await expect(organizer.page.getByText('#5 Hải pull flag')).toBeVisible();
  await expect(organizer.page.getByText('#3 Dũng sack')).toBeVisible();

  await organizer.context.close();
  await referee.context.close();
});
