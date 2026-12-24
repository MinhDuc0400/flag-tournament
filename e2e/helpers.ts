/** What the specs share. Texts are written out here, as a person reads them on the screen. */
import { randomUUID } from 'node:crypto';
import { expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import type { OrganizerBundle } from '../src/api/contract';

// --- Waiting like a person ---

/**
 * The scoring screens drop a tap made within 300 ms of a screen change (a double tap must not press what
 * has just appeared). A person is slower than that; this is the one place where a test waits by the clock.
 */
export async function pastTapGuard(page: Page): Promise<void> {
  await page.waitForTimeout(350);
}

export async function tap(target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  await pastTapGuard(target.page());
  await target.click();
}

export const button = (scope: Page | Locator, name: string): Locator =>
  scope.getByRole('button', { name, exact: true });

// --- People ---

export type Role = 'organizer' | 'referee' | 'viewer';

export interface Person {
  context: BrowserContext;
  page: Page;
}

export async function signIn(page: Page): Promise<void> {
  const id = `e2e-${randomUUID()}`;
  const res = await page.request.post('/api/test/sign-in', {
    data: { id, name: 'Tester', email: `${id}@example.test` },
  });
  expect(res.ok()).toBe(true);
}

/** One browser context for each person; only the organizer is signed in (with an account of their own). */
export async function openAs(browser: Browser, role: Role): Promise<Person> {
  const context = await browser.newContext();
  const page = await context.newPage();
  if (role === 'organizer') await signIn(page);
  return { context, page };
}

// --- A tournament made over the API ---

export interface Overrides {
  name?: string;
  teams?: string[];
  /** Players of each team; the first is the quarterback. */
  rosters?: string[][];
}

export const TEAMS = ['Cá Mập', 'Sao Đỏ', 'Rồng Xanh', 'Hổ Đen'];
export const ROSTERS = [
  ['Duy', 'Khoa', 'Long', 'Nam', 'Phúc'],
  ['Bảo', 'Chi', 'Dũng', 'Giang', 'Hải'],
  ['Khang', 'Lâm', 'Minh', 'Nghĩa', 'Oanh'],
  ['Phong', 'Quân', 'Sơn', 'Tâm', 'Uy'],
];

export async function fetchBundle(page: Page, id: string): Promise<OrganizerBundle> {
  const res = await page.request.get(`/api/tournaments/${id}`);
  expect(res.ok()).toBe(true);
  return (await res.json()) as OrganizerBundle;
}

/** A tournament with its schedule, owned by a new account that `page` is signed in to. */
export async function createTournament(page: Page, overrides: Overrides = {}): Promise<OrganizerBundle> {
  const { name = 'Giải e2e', teams = TEAMS, rosters = ROSTERS } = overrides;
  await signIn(page);
  const made = await page.request.post('/api/tournaments', { data: {} });
  expect(made.ok()).toBe(true);
  const fresh = (await made.json()) as OrganizerBundle;
  const setup = {
    ...fresh.setup,
    name,
    teams: fresh.setup.teams.map((team, i) => ({
      ...team,
      name: teams[i]!,
      players: rosters[i]!.map((player, k) => ({
        id: randomUUID(),
        personId: null,
        name: player,
        jersey: String(k + 1),
        isQb: k === 0,
      })),
    })),
  };
  const saved = await page.request.put(`/api/tournaments/${fresh.id}/setup`, {
    data: { rev: fresh.rev, setup },
  });
  expect(saved.ok()).toBe(true);
  const { rev } = (await saved.json()) as OrganizerBundle;
  const scheduled = await page.request.post(`/api/tournaments/${fresh.id}/schedule`, { data: { rev } });
  expect(scheduled.ok()).toBe(true);
  return (await scheduled.json()) as OrganizerBundle;
}

/** The scorer link's token of the match with this schedule key (`rr1` … `final`). */
export function tokenOf(bundle: OrganizerBundle, key: string): string {
  const match = bundle.matches.find((m) => m.key === key);
  const token = match && bundle.tokens[match.id];
  if (!token) throw new Error(`no link for match ${key}`);
  return token;
}

// --- Scoring through the screens ---

/** Players are named as their cell is: `#2 Khoa`. */
export type Step =
  /** A catch or a run, and who pulled the flag (`Ra biên`: nobody). The basic and full levels. */
  | { catch: string; pull: string }
  | { run: string; pull: string }
  /** A flag pull on its own: the Gọn level. */
  | { pull: string }
  | { sack: string }
  | { int: string }
  | { td: string; xp: { points: 1 | 2; by: string } | 'missed' }
  /** The ball changes hands; the value is the team that has it then. */
  | { ball: string };

export interface Script {
  /** Picked before the start; the tournament's own level (Cơ bản) otherwise. */
  level?: 'Gọn';
  /** The team that starts with the ball. */
  first: string;
  plays: Step[];
  /** The result: home, then away. */
  result: [team: string, points: number][];
}

export const HOME_QUESTION = 'Play vừa rồi ra sao?';

export const homeScreen = (page: Page): Locator => page.getByRole('heading', { name: HOME_QUESTION });

export async function startMatch(
  page: Page,
  token: string,
  first: string,
  level?: Script['level'],
): Promise<void> {
  await page.goto(`/g/${token}`);
  if (level) await tap(button(page, level));
  await tap(button(page, first));
  await tap(button(page, 'Bắt đầu'));
  await expect(homeScreen(page)).toBeVisible();
}

/** Back on the main screen, with `last` as the latest play. */
async function recorded(page: Page, last: string): Promise<void> {
  await expect(page.getByRole('contentinfo').getByText(last, { exact: true })).toBeVisible();
  await expect(homeScreen(page)).toBeVisible();
}

async function answer(page: Page, question: string, player: string): Promise<void> {
  await expect(page.getByRole('heading', { name: question })).toBeVisible();
  await tap(button(page, player));
}

export async function playStep(page: Page, step: Step): Promise<void> {
  if ('catch' in step || 'run' in step) {
    const [action, question, player, verb] =
      'catch' in step
        ? (['Bắt được', 'Ai bắt?', step.catch, 'bắt'] as const)
        : (['Chạy', 'Ai chạy?', step.run, 'chạy'] as const);
    await tap(button(page, action));
    await answer(page, question, player);
    await answer(page, 'Ai pull flag?', step.pull);
    const end = step.pull === 'Ra biên' ? 'ra biên' : `${step.pull} pull flag`;
    await recorded(page, `${player} ${verb}, ${end}`);
  } else if ('pull' in step) {
    await tap(button(page, 'Pull flag'));
    await answer(page, 'Ai pull flag?', step.pull);
    await recorded(page, `${step.pull} pull flag`);
  } else if ('sack' in step) {
    await tap(button(page, 'Sack'));
    await answer(page, 'Ai sack?', step.sack);
    await recorded(page, `${step.sack} sack`);
  } else if ('int' in step) {
    await tap(button(page, 'Interception'));
    await answer(page, 'Ai interception?', step.int);
    await recorded(page, `${step.int} interception`);
  } else if ('td' in step) {
    await tap(button(page, 'TD'));
    await answer(page, 'Ai ghi TD?', step.td);
    await expect(page.getByRole('heading', { name: 'Ai ghi extra point?' })).toBeVisible();
    if (step.xp === 'missed') {
      await tap(button(page, 'Không được'));
      await recorded(page, 'Extra point: không được');
    } else {
      if (step.xp.points === 2) await tap(button(page, '2 điểm'));
      await tap(button(page, step.xp.by));
      await recorded(page, `Extra point ${step.xp.points} điểm: ${step.xp.by}`);
    }
  } else {
    await tap(button(page, 'Đổi bóng'));
    await expect(page.getByText(`${step.ball} tấn công`, { exact: true })).toBeVisible();
  }
}

/** Ends the match, checks the summary against the expected result and confirms it. */
export async function finishMatch(page: Page, result: Script['result']): Promise<void> {
  await tap(button(page, 'Khác'));
  await tap(button(page, 'Kết thúc trận'));
  await tap(button(page, 'Đồng ý'));
  await expect(page.getByRole('heading', { name: 'Tổng kết' })).toBeVisible();
  for (const [team, points] of result) {
    await expect(page.getByRole('group', { name: `${team}: ${points} điểm` })).toBeVisible();
  }
  await tap(button(page, 'Xác nhận kết quả'));
  await expect(page.getByRole('heading', { name: /Đã xác nhận/ })).toBeVisible();
}

export const allSent = (page: Page): Locator => page.getByText('Đã gửi hết', { exact: true });

/** A whole match behind one scorer link, from the start to the confirmed result on the server. */
export async function scoreMatch(page: Page, token: string, script: Script): Promise<void> {
  await startMatch(page, token, script.first, script.level);
  for (const step of script.plays) await playStep(page, step);
  await finishMatch(page, script.result);
  await expect(allSent(page)).toBeVisible();
}

// --- The service worker ---

/** Waits until this page is served by the service worker, which by then has precached the whole app. */
export async function controlledBySw(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
}
