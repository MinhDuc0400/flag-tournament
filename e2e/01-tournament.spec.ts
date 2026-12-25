/**
 * A whole tournament through the screens: setup, two matches side by side, the rest of the round robin, the
 * final, and what the public page then says. Every expected number below was worked out by hand.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  allSent,
  button,
  finishMatch,
  openAs,
  playStep,
  ROSTERS,
  scoreMatch,
  startMatch,
  tap,
  TEAMS,
  type Script,
} from './helpers';

const [SHARKS, REDS, DRAGONS, TIGERS] = TEAMS as [string, string, string, string];

const RR1: Script = {
  first: SHARKS,
  plays: [
    { catch: '#4 Nam', pull: '#2 Chi' },
    { td: '#2 Khoa', xp: { points: 1, by: '#3 Long' } },
    { int: '#4 Nam' },
    { sack: '#3 Dũng' },
    { td: '#2 Khoa', xp: 'missed' },
    { td: '#2 Chi', xp: { points: 2, by: '#2 Chi' } },
  ],
  result: [
    [SHARKS, 13],
    [REDS, 8],
  ],
};
const RR2: Script = {
  first: DRAGONS,
  plays: [
    { td: '#2 Lâm', xp: { points: 1, by: '#2 Lâm' } },
    { catch: '#4 Tâm', pull: '#3 Minh' },
    { int: '#3 Minh' },
    { td: '#4 Nghĩa', xp: { points: 1, by: '#2 Lâm' } },
    { td: '#2 Quân', xp: 'missed' },
    { sack: '#3 Sơn' },
  ],
  result: [
    [DRAGONS, 14],
    [TIGERS, 6],
  ],
};
const REST: [match: string, script: Script][] = [
  [
    'Lượt 2 Sân 1',
    {
      first: SHARKS,
      plays: [
        { td: '#2 Khoa', xp: { points: 1, by: '#3 Long' } },
        { catch: '#2 Lâm', pull: '#4 Nam' },
        { td: '#2 Lâm', xp: 'missed' },
      ],
      result: [
        [SHARKS, 7],
        [DRAGONS, 6],
      ],
    },
  ],
  [
    'Lượt 2 Sân 2',
    {
      // One match short of catches: nobody gets one from it, the TD included.
      level: 'Gọn',
      first: REDS,
      plays: [{ td: '#2 Chi', xp: { points: 1, by: '#4 Giang' } }, { pull: '#5 Hải' }],
      result: [
        [REDS, 7],
        [TIGERS, 0],
      ],
    },
  ],
  [
    'Lượt 3 Sân 1',
    {
      first: SHARKS,
      plays: [
        { td: '#2 Khoa', xp: { points: 2, by: '#2 Khoa' } },
        { run: '#2 Quân', pull: '#4 Nam' },
        { td: '#2 Quân', xp: { points: 1, by: '#4 Tâm' } },
        { td: '#5 Phúc', xp: 'missed' },
      ],
      result: [
        [SHARKS, 14],
        [TIGERS, 7],
      ],
    },
  ],
  [
    'Lượt 3 Sân 2',
    {
      first: REDS,
      plays: [
        { td: '#2 Chi', xp: 'missed' },
        { td: '#2 Lâm', xp: { points: 2, by: '#4 Nghĩa' } },
      ],
      result: [
        [REDS, 6],
        [DRAGONS, 8],
      ],
    },
  ],
];
// Round robin: Cá Mập 9 points (+13), Rồng Xanh 6 (+9), Sao Đỏ 3 (0), Hổ Đen 0 (-22).
const FINAL: Script = {
  first: SHARKS,
  plays: [
    { sack: '#3 Minh' },
    { int: '#4 Nghĩa' },
    { td: '#2 Lâm', xp: { points: 2, by: '#4 Nghĩa' } },
    { td: '#2 Khoa', xp: { points: 1, by: '#3 Long' } },
    { catch: '#2 Lâm', pull: '#4 Nam' },
    { ball: SHARKS },
  ],
  result: [
    [SHARKS, 7],
    [DRAGONS, 8],
  ],
};

// Catches, TDs included, in the matches recorded at Cơ bản: Lâm 1 + 2 + 1 + 2 = 6, Khoa 2 + 1 + 1 + 1 = 5,
// then Chi and Quân 2 each (Chi's TD in the Gọn match is not counted, nor is Quân's run).
async function expectCatchBoard(page: Page): Promise<void> {
  const board = page.getByRole('region', { name: 'Bắt bóng' });
  await expect(board.getByText('Thiếu stats: Lượt 2 Sân 2', { exact: true })).toBeVisible();
  const rows = board.getByRole('listitem');
  for (const [i, rank, player, value] of [
    [0, '1', '#2 Lâm', '6'],
    [1, '2', '#2 Khoa', '5'],
    [2, '3', '#2', '2'],
    [3, '3', '#2', '2'],
  ] as const) {
    await expect(rows.nth(i).locator('span').first()).toHaveText(rank);
    await expect(rows.nth(i)).toContainText(player);
    await expect(rows.nth(i).getByText(value, { exact: true }).last()).toBeVisible();
  }
  await expect(rows.filter({ hasText: '#2 Chi' })).toContainText('2');
  await expect(rows.filter({ hasText: '#2 Quân' })).toContainText('2');
  // The Gọn match holds everything MVP is made of, so it is not missing there.
  const mvp = page.getByRole('region', { name: 'MVP' });
  await expect(mvp.getByRole('listitem').first()).toBeVisible();
  await expect(mvp.getByText(/Thiếu stats/)).toHaveCount(0);
}

/** Through the setup steps to a schedule, pasting the four rosters. */
async function setUp(page: Page): Promise<void> {
  const next = () => page.getByRole('link', { name: 'Tiếp', exact: true }).click();
  const step = (n: number) => expect(page.getByRole('heading', { name: `Bước ${n}/8` })).toBeVisible();

  await page.goto('/');
  await button(page, 'Đăng nhập thử (test)').click();
  await button(page, 'Tạo giải mới').click();
  await step(1);
  await page.getByLabel('Tên giải').fill('Giải mùa đông');
  await next();

  await step(2);
  for (const [i, name] of TEAMS.entries()) {
    await page.getByRole('list', { name: 'Các đội' }).getByRole('button').nth(i).click();
    await page.getByLabel('Tên đội').fill(name);
    await button(page, 'Dán danh sách').click();
    await page
      .getByLabel('Dán danh sách, mỗi dòng "số áo tên"')
      .fill(ROSTERS[i]!.map((player, k) => `${k + 1} ${player}`).join('\n'));
    await button(page, 'Thêm vào đội').click();
    await expect(page.getByRole('heading', { name: 'Thành viên (5/15)' })).toBeVisible();
    await page.getByLabel('QB chính').selectOption({ label: `#1 ${ROSTERS[i]![0]}` });
    await button(page, 'Tất cả đội').click();
  }
  await next();

  await step(3);
  await expect(page.getByRole('radio', { name: 'Vòng tròn + chung kết' })).toBeChecked();
  await next();
  await step(4);
  await expect(button(page, '2')).toHaveAttribute('aria-pressed', 'true');
  await next();
  await step(5);
  await next();
  await step(6);
  await next();
  await step(7);
  await next();
  await step(8);
  await expect(page.getByText('Đủ thông tin để tạo lịch.')).toBeVisible();
  await button(page, 'Tạo lịch').click();
  await expect(page.getByRole('heading', { name: 'Giải mùa đông' })).toBeVisible();
}

const card = (page: Page, match: string) => page.getByRole('button').filter({ hasText: match });

/** Reads the scorer link off the match's page, then goes back to the tournament. */
async function scorerToken(page: Page, match: string): Promise<string> {
  await card(page, match).click();
  const link = await page.getByRole('textbox', { name: 'Link' }).inputValue();
  await page.getByRole('link', { name: 'Về giải' }).click();
  await expect(card(page, match)).toBeVisible();
  const token = new URL(link).pathname.split('/')[2];
  if (!token) throw new Error(`not a scorer link: ${link}`);
  return token;
}

test('a tournament from setup to champion', async ({ browser }) => {
  test.setTimeout(240_000);
  // Signs in on the screen, so this is not `openAs(browser, 'organizer')`.
  const organizer = await openAs(browser, 'viewer');
  const first = await openAs(browser, 'referee');
  const second = await openAs(browser, 'referee');
  const viewer = await openAs(browser, 'viewer');
  const admin = organizer.page;

  await setUp(admin);

  // The first two matches at once, on two phones, one play each in turn.
  const rr1 = await scorerToken(admin, 'Lượt 1 Sân 1');
  const rr2 = await scorerToken(admin, 'Lượt 1 Sân 2');
  await startMatch(first.page, rr1, RR1.first);
  await startMatch(second.page, rr2, RR2.first);
  for (let i = 0; i < RR1.plays.length; i++) {
    await playStep(first.page, RR1.plays[i]!);
    await playStep(second.page, RR2.plays[i]!);
  }
  await finishMatch(first.page, RR1.result);
  await finishMatch(second.page, RR2.result);
  await expect(allSent(first.page)).toBeVisible();
  await expect(allSent(second.page)).toBeVisible();

  for (const [match, script] of REST) {
    await scoreMatch(first.page, await scorerToken(admin, match), script);
  }

  // The final is between the first and the second of the table, not the first two seeds.
  await admin.reload();
  await expect(card(admin, 'Chung kết')).toContainText(SHARKS);
  await expect(card(admin, 'Chung kết')).toContainText(DRAGONS);
  await scoreMatch(first.page, await scorerToken(admin, 'Chung kết'), FINAL);

  await admin.reload();
  await tap(button(admin, 'Cầu thủ'));
  await expectCatchBoard(admin);
  await tap(button(admin, 'Chia sẻ'));
  const viewLink = await admin.getByRole('textbox', { name: 'Link' }).inputValue();

  const page = viewer.page;
  await page.goto(viewLink);
  const champion = page.getByRole('region', { name: 'Vô địch' });
  await expect(champion).toContainText(DRAGONS);
  await expect(champion.getByRole('list', { name: 'Hạng chung cuộc' }).getByRole('listitem')).toHaveText([
    `1. ${DRAGONS}`,
    `2. ${SHARKS}`,
    `3. ${REDS}`,
    `4. ${TIGERS}`,
  ]);

  await button(page, 'Xếp hạng').click();
  // Rank, won-drawn-lost, point difference, standing points.
  for (const [team, cells] of [
    [SHARKS, ['1', '3-0-0', '+13', '9']],
    [DRAGONS, ['2', '2-0-1', '+9', '6']],
    [REDS, ['3', '1-0-2', '0', '3']],
    [TIGERS, ['4', '0-0-3', '-22', '0']],
  ] as const) {
    await expect(page.getByRole('row', { name: new RegExp(team) }).getByRole('cell')).toHaveText([...cells]);
  }

  await button(page, 'Cầu thủ').click();
  await expectCatchBoard(page);
  for (const [board, leader, value] of [
    ['TD ném', '#1 Duy', '6'],
    ['TD ghi được', '#2 Khoa', '5'],
    ['Flag pull', '#4 Nam', '3'],
  ] as const) {
    const rows = page.getByRole('region', { name: board }).getByRole('listitem');
    await expect(rows.nth(0)).toContainText(leader);
    await expect(rows.nth(0).getByText(value, { exact: true })).toBeVisible();
    // Alone at the top: the next row is ranked second.
    await expect(rows.nth(1).getByRole('button').locator('> span').first()).toHaveText('2');
  }

  // The whole board: opening it stays in place, and it is still open after a visit to a player.
  const catches = page.getByRole('region', { name: 'Bắt bóng' });
  const more = catches.getByRole('button', { name: /^Xem tất cả/ });
  await more.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  const rows = catches.getByRole('listitem');
  const short = await rows.count();
  await more.click();
  await expect(catches.getByRole('button', { name: /^Thu gọn/ })).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  expect(await rows.count()).toBeGreaterThan(short);
  const all = await rows.count();
  await rows.last().getByRole('button').click();
  await button(page, '‹ Quay lại').click();
  await expect(rows).toHaveCount(all);

  for (const person of [organizer, first, second, viewer]) await person.context.close();
});
