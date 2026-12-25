/**
 * Every main screen on a 360 x 640 phone set to dark mode: nothing scrolls sideways, and while plays are
 * recorded (15 players a team, long names) nothing scrolls at all and every button is at least 46 px high.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  allSent,
  button,
  createTournament,
  homeScreen,
  openAs,
  pastTapGuard,
  signIn,
  tap,
  tokenOf,
  type Overrides,
} from './helpers';

test.use({ viewport: { width: 360, height: 640 }, colorScheme: 'dark' });

const BIG: Overrides = {
  name: 'Giải flag football mùa đông mở rộng Thành phố Hồ Chí Minh',
  teams: ['Cá Mập Biển Đông Nam', 'Sao Đỏ Phương Bắc', 'Rồng Xanh Thủ Đức', 'Hổ Đen Sài Gòn'],
  rosters: ['A', 'B', 'C', 'D'].map((team) =>
    Array.from({ length: 15 }, (_, i) => `Nguyễn Hoàng ${team}${i + 1}`),
  ),
};

interface Problem {
  what: string;
  box: { top: number; left: number; right: number; bottom: number; height: number };
}

/** Controls that stick out sideways, and whether the page itself scrolls sideways. */
async function expectNoSideScroll(page: Page, screen: string): Promise<void> {
  const found = await page.evaluate(() => {
    const out: string[] = [];
    if (document.documentElement.scrollWidth > window.innerWidth) {
      out.push(`page is ${document.documentElement.scrollWidth} px wide`);
    }
    for (const el of document.querySelectorAll('[role="dialog"]')) {
      if (el.scrollWidth > el.clientWidth) out.push(`dialog is ${el.scrollWidth} px wide`);
    }
    for (const el of document.querySelectorAll('button, a, input, select, textarea, table')) {
      const box = el.getBoundingClientRect();
      if (box.width > 1 && (box.left < -0.5 || box.right > window.innerWidth + 0.5)) {
        out.push(`${el.tagName} "${el.textContent}" spans ${box.left}..${box.right}`);
      }
    }
    return out;
  });
  expect(found, screen).toEqual([]);
}

/** A screen used while recording: all of it is on the phone at once, with buttons big enough to hit. */
async function expectFits(page: Page, screen: string): Promise<void> {
  await expectNoSideScroll(page, screen);
  const found = await page.evaluate(() => {
    const out: (Problem | string)[] = [];
    if (document.documentElement.scrollHeight > window.innerHeight) {
      out.push(`page is ${document.documentElement.scrollHeight} px high`);
    }
    const dialog = document.querySelector('[role="dialog"]');
    const scope: ParentNode = dialog ?? document;
    for (const el of dialog ? [dialog] : document.querySelectorAll('main, [data-testid="players"]')) {
      if (el.scrollHeight > el.clientHeight + 1) {
        out.push(`${el.tagName} scrolls: ${el.scrollHeight} in ${el.clientHeight}`);
      }
    }
    for (const el of scope.querySelectorAll('button, input, select')) {
      const { top, left, right, bottom, height } = el.getBoundingClientRect();
      if (height < 45.5 || top < -0.5 || bottom > window.innerHeight + 0.5) {
        const what = el.getAttribute('aria-label') ?? el.textContent ?? el.tagName;
        out.push({ what, box: { top, left, right, bottom, height } });
      }
    }
    return out;
  });
  expect(found, screen).toEqual([]);
}

/** White, whatever the phone's colour scheme. */
async function expectLight(page: Page, screen: string): Promise<void> {
  const colors = await page.evaluate(() => {
    const shell = document.querySelector('#root > div')!;
    return [document.body, shell].map((el) => getComputedStyle(el).backgroundColor);
  });
  expect(colors, screen).toEqual(['rgb(255, 255, 255)', 'rgb(255, 255, 255)']);
}

const heading = (page: Page, name: string | RegExp) =>
  expect(page.getByRole('heading', { name })).toBeVisible();

/** The first player cell on screen. */
const anyPlayer = (page: Page, nth = 0) => page.getByTestId('players').getByRole('button').nth(nth);

async function check(page: Page, screen: string): Promise<void> {
  await expectFits(page, screen);
  await expectLight(page, screen);
}

async function begin(
  page: Page,
  token: string,
  level: 'Chỉ điểm' | 'Gọn' | 'Cơ bản' | 'Đầy đủ',
): Promise<void> {
  await page.goto(`/g/${token}`);
  await tap(button(page, level));
  await expectNoSideScroll(page, `pre-match ${level}`);
  await expectLight(page, `pre-match ${level}`);
  if (level !== 'Chỉ điểm') await tap(button(page, BIG.teams![0]!));
  await tap(button(page, 'Bắt đầu'));
}

test('scoring screens, full stats', async ({ browser }) => {
  const organizer = await openAs(browser, 'viewer');
  const bundle = await createTournament(organizer.page, BIG);
  const { page, context } = await openAs(browser, 'referee');
  await begin(page, tokenOf(bundle, 'rr1'), 'Đầy đủ');
  await heading(page, 'Play vừa rồi ra sao?');
  await check(page, 'home');

  await tap(button(page, 'Bắt được'));
  await heading(page, 'Ai bắt?');
  await expect(page.getByTestId('players').getByRole('button')).toHaveCount(15);
  await check(page, 'who caught');
  const cut = await page
    .getByTestId('players')
    .locator('span')
    .evaluateAll((spans) => spans.filter((s) => s.scrollWidth > s.clientWidth).map((s) => s.textContent));
  expect(cut, 'names cut short').toEqual([]);
  await tap(anyPlayer(page, 1));
  await heading(page, 'Ai pull flag?');
  await check(page, 'who pulled, or out of bounds');
  await tap(anyPlayer(page));

  await tap(button(page, 'Ném trượt'));
  await heading(page, 'Ai phá bóng?');
  await check(page, 'who broke it up');
  await tap(button(page, 'Không ai phá'));

  await heading(page, 'Play vừa rồi ra sao?');
  await tap(button(page, 'Chạy'));
  await heading(page, 'Ai chạy?');
  await check(page, 'who ran');
  await tap(anyPlayer(page, 1));
  await heading(page, 'Ai pull flag?');
  await check(page, 'who stopped the run, or out of bounds');
  await tap(button(page, 'Ra biên'));

  await heading(page, 'Play vừa rồi ra sao?');
  await tap(button(page, 'Khác'));
  await tap(page.getByRole('button', { name: /^Safety / }).first());
  await heading(page, 'Ai ghi safety?');
  await check(page, 'safety');
  await tap(anyPlayer(page));

  await heading(page, 'Play vừa rồi ra sao?');
  await tap(button(page, 'TD'));
  await heading(page, 'Ai ghi TD?');
  await check(page, 'who scored');
  await tap(anyPlayer(page, 2));
  await heading(page, 'Ai ghi extra point?');
  await expect(button(page, 'TD chạy, #1 không ném')).toBeVisible();
  await check(page, 'extra point');
  await tap(button(page, 'Khác'));
  await expect(page.getByRole('dialog', { name: 'Khác' })).toBeVisible();
  await check(page, 'more, before the extra point');
  await tap(button(page, 'Đóng'));
  await tap(anyPlayer(page));

  await heading(page, 'Play vừa rồi ra sao?');
  await tap(button(page, 'Khác'));
  await check(page, 'more');
  await tap(page.getByRole('button', { name: /^TD phòng thủ/ }).first());
  await heading(page, 'Ai ghi TD?');
  await check(page, 'who scored on defense');
  await tap(anyPlayer(page));
  await heading(page, 'Từ interception?');
  await check(page, 'from an interception');
  await tap(button(page, 'Có'));
  await heading(page, 'Ai ghi extra point?');
  await tap(button(page, 'Không được'));

  await tap(button(page, 'Khác'));
  await tap(page.getByRole('button', { name: /^Đổi QB/ }).first());
  await heading(page, 'QB mới là ai?');
  await check(page, 'new quarterback');
  await tap(button(page, 'Quay lại'));

  await tap(button(page, 'Khác'));
  await tap(button(page, 'Chỉnh điểm'));
  await expect(page.getByRole('dialog', { name: 'Chỉnh điểm' })).toBeVisible();
  await check(page, 'adjust the score');
  await tap(button(page, 'Đóng'));

  await tap(button(page, 'Khác'));
  await tap(button(page, 'Chỉnh giờ'));
  await check(page, 'set the clock');
  await tap(button(page, 'Đóng'));

  // The list is meant to scroll; it must only not be wider than the phone.
  await tap(button(page, 'Khác'));
  await tap(button(page, 'Danh sách play'));
  await expect(page.getByRole('dialog', { name: 'Danh sách play' })).toBeVisible();
  await expectNoSideScroll(page, 'play list');
  await page.getByRole('dialog').getByRole('listitem').first().getByRole('button').click();
  await heading(page, 'Sửa play');
  await expectNoSideScroll(page, 'play editor');
  await tap(button(page, 'Đóng'));

  await tap(button(page, 'Khác'));
  await tap(button(page, 'Kết thúc trận'));
  await check(page, 'end the match?');
  await tap(button(page, 'Đồng ý'));
  await heading(page, 'Tổng kết');
  await expectNoSideScroll(page, 'review');
  await expectLight(page, 'review');
  await tap(button(page, 'Xác nhận kết quả'));
  await heading(page, /Đã xác nhận/);
  await expectNoSideScroll(page, 'confirmed');
  await expectLight(page, 'confirmed');
  await expect(allSent(page)).toBeVisible();

  await organizer.context.close();
  await context.close();
});

test('scoring screens, basic, light and points only, and a taken match', async ({ browser }) => {
  const organizer = await openAs(browser, 'viewer');
  const bundle = await createTournament(organizer.page, BIG);
  const { page, context } = await openAs(browser, 'referee');

  await begin(page, tokenOf(bundle, 'rr1'), 'Cơ bản');
  await heading(page, 'Play vừa rồi ra sao?');
  await check(page, 'home, basic');
  await expect(button(page, 'Pull flag')).toHaveCount(0);
  for (const [action, question] of [
    ['Bắt được', 'Ai bắt?'],
    ['Chạy', 'Ai chạy?'],
  ] as const) {
    await tap(button(page, action));
    await heading(page, question);
    await expect(page.getByTestId('players').getByRole('button')).toHaveCount(15);
    await check(page, `basic: ${question}`);
    await tap(anyPlayer(page, 1));
    await heading(page, 'Ai pull flag?');
    await check(page, `basic: who pulled, after ${action}`);
    await tap(action === 'Chạy' ? button(page, 'Ra biên') : anyPlayer(page));
    await heading(page, 'Play vừa rồi ra sao?');
  }
  for (const [action, question] of [
    ['Interception', 'Ai interception?'],
    ['Sack', 'Ai sack?'],
  ] as const) {
    await tap(button(page, action));
    await heading(page, question);
    await check(page, `basic: ${question}`);
    await tap(anyPlayer(page));
    await heading(page, 'Play vừa rồi ra sao?');
  }
  await tap(button(page, 'TD'));
  await heading(page, 'Ai ghi TD?');
  await check(page, 'basic: who scored');
  await tap(anyPlayer(page, 1));
  await heading(page, 'Ai ghi extra point?');
  await check(page, 'basic: extra point');
  await tap(anyPlayer(page));
  await heading(page, 'Play vừa rồi ra sao?');
  await expect(allSent(page)).toBeVisible();
  const other = await openAs(browser, 'referee');
  await other.page.goto(`/g/${tokenOf(bundle, 'rr1')}`);
  await heading(other.page, 'Máy khác đang ghi trận này');
  await expectNoSideScroll(other.page, 'taken');
  await expectLight(other.page, 'taken');

  await begin(page, tokenOf(bundle, 'rr3'), 'Gọn');
  await heading(page, 'Play vừa rồi ra sao?');
  await check(page, 'home, light');
  await tap(button(page, 'Pull flag'));
  await heading(page, 'Ai pull flag?');
  await check(page, 'light: who pulled');

  await begin(page, tokenOf(bundle, 'rr2'), 'Chỉ điểm');
  await heading(page, 'Đội nào vừa ghi TD?');
  await check(page, 'home, points only');
  await tap(page.getByRole('button', { name: /^TD \+6/ }).first());
  await heading(page, 'Ai ghi TD?');
  await check(page, 'points only: who scored');
  await tap(anyPlayer(page));
  await heading(page, 'Ai ghi extra point?');
  await check(page, 'points only: extra point');

  for (const person of [organizer, other]) await person.context.close();
  await context.close();
});

test('a press shows, but not while taps are ignored', async ({ browser }) => {
  const organizer = await openAs(browser, 'viewer');
  const bundle = await createTournament(organizer.page, BIG);
  const { page, context } = await openAs(browser, 'referee');
  await begin(page, tokenOf(bundle, 'rr1'), 'Cơ bản');
  await heading(page, 'Play vừa rồi ra sao?');

  const caught = button(page, 'Bắt được');
  await pastTapGuard(page);
  await caught.hover();
  await page.mouse.down();
  await expect(caught).toHaveCSS('filter', 'invert(0.25)');
  await page.mouse.move(1, 1);
  await page.mouse.up();
  await heading(page, 'Play vừa rồi ra sao?');

  // In one go, so that the look comes well inside the 300 ms.
  const settling = await caught.evaluate(async (el: HTMLElement) => {
    el.click();
    await new Promise((done) => requestAnimationFrame(done));
    const cell = document.querySelector('[data-testid="players"] button')!;
    return {
      marked: document.querySelector('[data-settling]') !== null,
      opacity: getComputedStyle(cell).opacity,
    };
  });
  expect(settling).toEqual({ marked: true, opacity: '0.55' });
  await expect.poll(() => anyPlayer(page).evaluate((el) => getComputedStyle(el).opacity)).toBe('1');

  await organizer.context.close();
  await context.close();
});

test('on its side the scoring screen asks to be turned, and keeps the question', async ({ browser }) => {
  const organizer = await openAs(browser, 'viewer');
  const bundle = await createTournament(organizer.page, BIG);
  const { page, context } = await openAs(browser, 'referee');
  const hint = page.getByText('Xoay dọc điện thoại để ghi trận');
  const upright = () => page.setViewportSize({ width: 360, height: 640 });
  const onItsSide = () => page.setViewportSize({ width: 640, height: 360 });
  /** Whether a finger on the middle of `name` would land on the hint. */
  const covered = async (name: string) => {
    const box = (await button(page, name).boundingBox())!;
    return page.evaluate(
      ([x, y]) => document.elementFromPoint(x!, y!)?.closest('.rotate-hint') != null,
      [box.x + box.width / 2, box.y + box.height / 2],
    );
  };

  await page.goto(`/g/${tokenOf(bundle, 'rr1')}`);
  await expect(button(page, 'Bắt đầu')).toBeVisible();
  await onItsSide();
  await expect(hint).toHaveCount(0);
  await upright();
  await begin(page, tokenOf(bundle, 'rr1'), 'Cơ bản');
  await tap(button(page, 'Bắt được'));
  await heading(page, 'Ai bắt?');
  await expect(hint).toBeHidden();

  await onItsSide();
  await expect(hint).toBeVisible();
  expect(await covered('Hoàn tác')).toBe(true);
  await upright();
  await expect(hint).toBeHidden();
  await heading(page, 'Ai bắt?');
  await check(page, 'turned back');

  await tap(button(page, 'Quay lại'));
  await tap(button(page, 'Khác'));
  await tap(button(page, 'Chỉnh điểm'));
  // Upright with the keyboard open: wider than high, and still not a phone on its side.
  await page.setViewportSize({ width: 360, height: 340 });
  await expect(hint).toBeHidden();
  await onItsSide();
  await expect(hint).toBeVisible();
  expect(await covered('Đóng')).toBe(true);

  await organizer.context.close();
  await context.close();
});

test('a typed result on the scorer link', async ({ browser }) => {
  const organizer = await openAs(browser, 'viewer');
  const bundle = await createTournament(organizer.page, BIG);
  const id = bundle.matches.find((m) => m.key === 'rr1')!.id;
  const typed = await organizer.page.request.post(`/api/matches/${id}/manual`, {
    data: { home: 14, away: 6 },
  });
  expect(typed.ok()).toBe(true);
  const { page, context } = await openAs(browser, 'referee');
  await page.goto(`/g/${tokenOf(bundle, 'rr1')}`);
  await heading(page, 'Ban tổ chức đã nhập kết quả');
  await expectNoSideScroll(page, 'typed result');
  await expectLight(page, 'typed result');

  await organizer.context.close();
  await context.close();
});

test('sign-in, home and every setup step', async ({ page }) => {
  await page.goto('/');
  await expect(button(page, 'Đăng nhập thử (test)')).toBeVisible();
  await expectNoSideScroll(page, 'sign-in');

  await signIn(page);
  await page.goto('/');
  await button(page, 'Tạo giải mới').click();
  await heading(page, /Bước 1\/8/);

  const bundle = await createTournament(page, BIG);
  await page.goto('/');
  await expect(page.getByRole('link', { name: new RegExp(BIG.name!) })).toBeVisible();
  await expectNoSideScroll(page, 'home');

  const steps = ['info', 'teams', 'format', 'schedule', 'clock', 'points', 'refs', 'review'];
  for (const [i, step] of steps.entries()) {
    await page.goto(`/t/${bundle.id}/setup/${step}`);
    await heading(page, new RegExp(`Bước ${i + 1}/8`));
    await expectNoSideScroll(page, `setup: ${step}`);
  }
  await page.goto(`/t/${bundle.id}/setup/teams?team=${bundle.setup.teams[0]!.id}`);
  await heading(page, 'Thành viên (15/15)');
  await button(page, 'Dán danh sách').click();
  await expectNoSideScroll(page, 'team editor');
});

test('organizer and public pages', async ({ browser }) => {
  const organizer = await openAs(browser, 'viewer');
  const bundle = await createTournament(organizer.page, BIG);
  const referee = await openAs(browser, 'referee');
  // One confirmed match, so that the pages have numbers on them.
  await begin(referee.page, tokenOf(bundle, 'rr1'), 'Đầy đủ');
  await tap(button(referee.page, 'TD'));
  await tap(anyPlayer(referee.page, 1));
  await tap(anyPlayer(referee.page, 2));
  await expect(homeScreen(referee.page)).toBeVisible();
  await tap(button(referee.page, 'Khác'));
  await tap(button(referee.page, 'Kết thúc trận'));
  await tap(button(referee.page, 'Đồng ý'));
  await tap(button(referee.page, 'Xác nhận kết quả'));
  await expect(allSent(referee.page)).toBeVisible();

  const { page } = organizer;
  for (const [tab, ready] of [
    ['matches', page.getByRole('heading', { name: 'Lượt 1' })],
    ['standings', page.getByRole('table', { name: 'Bảng xếp hạng' })],
    ['players', page.getByRole('heading', { name: 'TD ném' })],
    ['share', page.getByRole('textbox', { name: 'Link' })],
  ] as const) {
    await page.goto(`/t/${bundle.id}?tab=${tab}`);
    await expect(ready).toBeVisible();
    await expectNoSideScroll(page, `tournament: ${tab}`);
  }
  for (const key of ['rr1', 'rr2']) {
    await page.goto(`/m/${bundle.matches.find((m) => m.key === key)!.id}`);
    await heading(page, 'Link cho tài biên');
    await expectNoSideScroll(page, `match page: ${key}`);
  }

  const viewer = await openAs(browser, 'viewer');
  const view = viewer.page;
  const base = `/v/${bundle.viewSlug}`;
  for (const [tab, ready] of [
    ['matches', view.getByRole('heading', { name: 'Lượt 1' })],
    ['standings', view.getByRole('table', { name: 'Bảng xếp hạng' })],
    ['players', view.getByRole('heading', { name: 'TD ném' })],
    ['teams', view.getByRole('heading', { name: BIG.teams![0]! })],
  ] as const) {
    await view.goto(`${base}?tab=${tab}`);
    await expect(ready).toBeVisible();
    await expectNoSideScroll(view, `view: ${tab}`);
  }
  await view.goto(`${base}?tab=players`);
  await expect(view.getByRole('heading', { name: 'TD ném' })).toBeVisible();
  const more = view.getByRole('button', { name: /^Xem tất cả/ }).first();
  if ((await more.count()) > 0) {
    await more.scrollIntoViewIfNeeded();
    expect(await view.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await more.click();
    await expect(view.getByRole('button', { name: /^Thu gọn/ })).toBeVisible();
    expect(await view.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await expectNoSideScroll(view, 'view: players, expanded');
  }
  await view.goto(`${base}/m/${bundle.matches.find((m) => m.key === 'rr1')!.id}`);
  await heading(view, 'Danh sách play');
  await expectNoSideScroll(view, 'view: match');
  await view.goto(`${base}/p/${bundle.setup.teams[0]!.players[0]!.id}`);
  await heading(view, /Nguyễn Hoàng A1/);
  await expectNoSideScroll(view, 'view: player');

  for (const person of [organizer, referee, viewer]) await person.context.close();
});
