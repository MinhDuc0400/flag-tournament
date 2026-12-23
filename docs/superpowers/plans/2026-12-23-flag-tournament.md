# Flag Tournament Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Web app mobile first để chạy trọn một giải flag football 5v5 nội bộ 4 đội: tạo giải, ghi trận bên biên, tự xếp hạng, tự điền chung kết, ranking cầu thủ.

**Architecture:** Mọi luật tính nằm trong `src/domain/` (TypeScript thuần). Play là nguồn duy nhất; tỉ số, xếp hạng và ranking luôn tính lại từ play, ở cả client lẫn server. Máy ghi trận lưu vào IndexedDB trước, một vòng gửi đẩy lên API; mỗi trận chỉ một máy được ghi nên không cần trộn dữ liệu.

**Tech Stack:** Vite 5, React 18, TypeScript strict, React Router 6, Tailwind 3, Dexie 4, Zod 3, nanoid, qrcode, @fontsource/barlow, vite-plugin-pwa; Vercel function, Neon Postgres, Drizzle, Better Auth (Google); Vitest, Testing Library, fake-indexeddb, PGlite, Playwright. pnpm 9, Node 22.

**Spec:** `docs/superpowers/specs/2026-12-23-flag-tournament-design.md` (hiện ở `/Users/ducnguyen/code/docs/superpowers/specs/`; Task 1 chép vào repo mới)

## Global Constraints

- Repo mới: `/Users/ducnguyen/code/flag-tournament`. Repo `/Users/ducnguyen/code/playbook` (Flagbook) **chỉ đọc**: được chép file sang, không được sửa.
- App riêng, database riêng, không kết nối dữ liệu Flagbook.
- Chữ trên app là tiếng Việt, thuật ngữ bóng giữ tiếng Anh (TD, flag pull, sack, interception, extra point, safety, timeout). Mọi chuỗi giao diện nằm trong `src/i18n/vi.ts`.
- Mọi màn dùng được ở 360 × 640 px, không cuộn ngang. Nút khi ghi play cao ít nhất 46 px.
- Màn ghi trận luôn nền sáng, kể cả khi máy để chế độ tối.
- Đúng 4 đội; mỗi đội 5 đến 15 người; số áo bắt buộc, không trùng trong một đội.
- `src/domain/` không import React, Dexie, DOM, hay `server/`. ESLint chặn điều này.
- Trang chỉ xem không bao giờ chứa email, link tài biên hoặc id cầu thủ dùng chung.
- Mockup tham chiếu cho màn ghi trận (kiểu "Từng bước"): `/Users/ducnguyen/code/.superpowers/brainstorm/flag-tournament/index.html`. Lấy bố cục, màu, chữ; không chép code.
- Mỗi task kết thúc với `pnpm typecheck && pnpm lint && pnpm test` xanh, rồi commit. Commit message tiếng Anh, có dòng `Co-Authored-By` theo quy định của phiên.
- Không deploy, không tạo tài khoản, không đẩy lên GitHub trong lúc thực hiện plan. Người dùng tự làm theo tài liệu ở Task 16.

## Review Focus

1. Chạm đúp thật nhanh: lưới "Ai bắt?" và "Ai pull flag?" nằm cùng chỗ, chạm thứ hai không được tự trả lời câu sau. → Task 11
2. Mở cùng link ghi trận ở hai tab trên một điện thoại: hai tab thấy cùng một danh sách play, không ghi đè nhau. → Task 10
3. Dán danh sách lộn xộn (`7. Duy`, `#7 - Duy`, `Duy 7`, dòng trống, số trùng): dòng không hiểu được phải hiện ra để sửa, không âm thầm bỏ. → Task 6
4. Giờ của điện thoại bị chỉnh lùi hoặc nhảy tới giữa trận: đồng hồ kẹp trong khoảng 0 đến hết hiệp, không âm, không vượt. → Task 4
5. Ban tổ chức mở giải trên hai máy và cùng sửa: lần lưu sau trên bản cũ bị từ chối và báo tải lại, không đè mất đội hình. → Task 7

## Cấu trúc file

```
src/domain/     types.ts  play.ts  flow.ts  clock.ts  statLevels.ts  stats.ts  schedule.ts
                standings.ts  bracket.ts  setup.ts  bundle.ts  describe.ts
src/api/        contract.ts (Zod + kiểu dữ liệu chung)  routes.ts (bảng API)  client.ts
src/score/      db.ts (Dexie)  matchStore.ts  sync.ts
src/features/   score/  setup/  organizer/  viewer/  shared/ (bảng xếp hạng, box score, danh sách play dùng chung)
src/ui/         Button, Sheet, Field, Segmented, PlayerGrid
src/lib/        wakeLock.ts  beep.ts  inAppBrowser.ts
src/app/        main.tsx  router.tsx  pwa.ts
src/i18n/vi.ts
server/         env.ts  auth/  db/  http/  dev/  test/   (chép từ Flagbook)
server/tournaments/  routes.ts  setupRepo.ts  bundle.ts  matches.ts
server/score/        routes.ts  claim.ts  push.ts
api/index.ts    scripts/    e2e/    docs/
```

---

### Task 1: Khung dự án và API chạy được

**Files:**
- Create: toàn bộ khung ở trên, chép có chỉnh từ `/Users/ducnguyen/code/playbook`: `tsconfig.json`, `.prettierrc.json`, `postcss.config.js`, `vite.config.ts`, `pwa.config.ts`, `playwright.config.ts`, `vercel.json`, `drizzle.config.ts`, `api/index.ts`, `scripts/build-server.mjs`, `scripts/vercel-build.mjs`, `server/env.ts`, `server/auth/*`, `server/db/{client,migrate,paths,pglite}.ts`, `server/http/{app,guards,respond,routeModules,vercel}.ts`, `server/dev/*`, `server/test/*`
- Create: `server/db/schema.ts` (chỉ 4 bảng Better Auth ở bước này), `src/api/contract.ts`, `src/api/routes.ts`, `src/app/main.tsx`, `src/app/router.tsx`, `src/i18n/vi.ts`, `src/ui/*`, `eslint.config.js`, `CLAUDE.md`, `README.md`, `.env.example`, `.gitignore`
- Test: `server/http/__tests__/app.test.ts`

**Interfaces:**
- Produces: `createApp(deps: AppDeps)`, `registerRoutes(routes: RouteTable)`, `createTestApp(): Promise<{app, db, deps}>`, `call(app, method, path, {user?, body?, headers?})`, `json()`, `errorResponse(code: ApiErrorCode, message?)`, `requireUser()`; `SessionUser {id,name,email,image?}`; `API: Record<string, "METHOD /path/:param">`.
- `ApiErrorCode` = các mã của Flagbook trừ `update-required`, cộng: `taken` 409, `closed` 409, `stale` 409, `locked` 409, `tie` 422, `invalid` 422.

- [ ] **Step 1: Tạo repo và chép nền**

```bash
mkdir -p /Users/ducnguyen/code/flag-tournament && cd /Users/ducnguyen/code/flag-tournament && git init -b main
mkdir -p docs/superpowers/specs docs/superpowers/plans
cp ../docs/superpowers/specs/2026-12-23-flag-tournament-design.md docs/superpowers/specs/
cp ../docs/superpowers/plans/2026-12-23-flag-tournament.md docs/superpowers/plans/
```

Khi chép: đổi `FLAGBOOK_` thành `FLAGT_`, `flagbook` thành `flagt`, cookie test thành `flagt_test_user`. Bỏ mọi thứ về spaces, sync, shares, teams, `nextVersion`, `recordVersionCounter`. Trong `server/http/app.ts`: `PUBLIC_ROUTES` chỉ có `testSignIn` (Task 8 thêm `scorePeek`, `scoreClaim`, `scorePush`; Task 9 thêm `publicBundle`); handler `me` chỉ trả `{user}`. `api/index.ts` export thêm `PUT`. `vercel.json`: `X-Robots-Tag: noindex` cho `/v/(.*)` và `/g/(.*)`.

- [ ] **Step 2: Viết test thất bại**

```ts
it('me trả 401 khi chưa đăng nhập', async () => {
  const { app } = await createTestApp();
  expect((await call(app, 'GET', '/api/me')).status).toBe(401);
});
it('me trả đúng người đã đăng nhập', async () => {
  const { app } = await createTestApp();
  const res = await call(app, 'GET', '/api/me', { user: { id: 'u1', name: 'Đức', email: 'a@b.test' } });
  expect(await res.json()).toEqual({ user: { id: 'u1', name: 'Đức', email: 'a@b.test' } });
});
it('test sign-in tắt ở production', () => {
  expect(readEnv({ NODE_ENV: 'production', FLAGT_TEST_AUTH: '1' }).testAuth).toBe(false);
});
```

`createApp` của Flagbook báo lỗi khi route trong `API` chưa có handler. Giữ hành vi đó; mỗi task chỉ thêm route vào `API` cùng lúc với handler.

- [ ] **Step 3: Chạy `pnpm install && pnpm test`.** Expected: FAIL vì chưa có schema và contract.
- [ ] **Step 4: Viết phần còn lại cho tới khi xanh.** `pnpm db:generate` tạo migration đầu tiên. ESLint: chép luật kiến trúc của Flagbook, thu về một luật cho `src/domain/**` (cấm `react`, `react-dom`, `dexie`, `@/score/*`, `@/features/*`, `server/*`).
- [ ] **Step 5: Nền giao diện.** Tailwind theme lấy đúng màu mockup: `turf #14603a`, `ink #0c1712`, `pick #ffe14d`, `soft #e4eae6`. Font Barlow và Barlow Condensed (subset vietnamese) qua `@fontsource`, để có chữ khi offline. `src/ui/Button` nhận `size: 'md' | 'lg' | 'huge'`, cao tối thiểu 46 px.
- [ ] **Step 6: Kiểm tra** `pnpm typecheck && pnpm lint && pnpm test && pnpm build` xanh; `pnpm dev` mở được trang chủ và `/api/me` trả 401.
- [ ] **Step 7: Commit** `chore: scaffold app, API and test harness`

---

### Task 2: Play, tỉ số và lượt tấn công

**Files:**
- Create: `src/domain/types.ts`, `src/domain/play.ts`, `src/domain/describe.ts`
- Test: `src/domain/__tests__/play.test.ts`, `src/domain/__tests__/describe.test.ts`

**Interfaces:**
- Produces (`types.ts`, mọi task sau dùng đúng tên này):

```ts
export type ID = string;
export type Side = 'home' | 'away';
export type StatKind = 'pull' | 'int' | 'sack' | 'offense' | 'pbu';
export type StatFlags = Record<StatKind, boolean>;
export type StatLevel = 'points' | 'basic' | 'full';
export interface ClockConfig {
  periods: 1 | 2 | 3 | 4; periodMin: number; breakMin: number;
  mode: 'running' | 'stopLate' | 'stopEvery'; lateMin: number; timeouts: number;
}
export interface ClockState { runningSince: number | null; remainingMs: number }

/** id thành viên trong đội hình; null = "Chưa rõ ai". */
export type Who = ID | null;
interface Base { side: Side; period: number }      // side: xem bảng dưới
export type Play = Base & (
  | { type: 'pull'; d: Who }
  | { type: 'td'; r: Who; passer: Who | 'none' }   // 'none' = TD chạy
  | { type: 'xp'; points: 0 | 1 | 2; r: Who }
  | { type: 'int'; d: Who; passer: Who }
  | { type: 'sack'; d: Who }
  | { type: 'catch'; r: Who; d: Who | 'out'; passer: Who }
  | { type: 'incomplete'; d: Who | 'none'; passer: Who }
  | { type: 'run'; r: Who; d: Who | 'out' }
  | { type: 'safety'; d: Who }
  | { type: 'dtd'; d: Who; fromInt: boolean; passer: Who }
  | { type: 'adjust'; delta: number; reason: string }
  | { type: 'possession' }
  | { type: 'timeout' }
  | { type: 'qb'; r: ID }
  | { type: 'period' }
);
export interface PlayRow { id: ID; ord: number; deleted: boolean; data: Play }
export interface LiveState {
  first: Side | null; startQb: Record<Side, Who>;
  stats: StatFlags; clock: ClockConfig; clockState: ClockState;
  breakUntil: number | null;                       // giờ hết nghỉ giữa hiệp
}
export type MatchStatus = 'scheduled' | 'live' | 'review' | 'final';
export type Stage = 'rr' | 'semi' | 'third' | 'final';
```

| `type` | `side` là |
|---|---|
| pull, td, int, sack, catch, incomplete, run, safety, dtd | đội **đang tấn công** khi play diễn ra |
| xp | đội **đá extra point** (sau `dtd` là đội phòng thủ vừa ghi điểm) |
| possession, period | đội **được bóng sau đó** |
| adjust, timeout, qb | đội được nói tới |

- Produces (`play.ts`):

```ts
export const other: (s: Side) => Side;
export function activePlays(rows: PlayRow[]): Play[];                    // bỏ deleted, xếp theo ord rồi id
export function scoreOf(plays: Play[]): Record<Side, number>;
export function scoreByPeriod(plays: Play[]): Record<Side, number>[];    // chỉ số 0 = hiệp 1
export function pendingXp(plays: Play[]): Side | null;
export function possession(plays: Play[], first: Side | null): Side | null;
export function currentPeriod(plays: Play[]): number;                    // 1 + số play 'period'
export function currentQb(plays: Play[], live: LiveState, side: Side): Who;
export function timeoutsLeft(plays: Play[], cfg: ClockConfig, side: Side): number;  // trong hiệp hiện tại
export function nextPeriodSide(period: number, first: Side | null): Side;           // hiệp lẻ: first; hiệp chẵn: other(first)
export function ordBetween(before: number | null, after: number | null): number;
export function canConfirm(stage: Stage, plays: Play[]): boolean;        // 'rr' luôn được; còn lại phải khác điểm
```

- Produces (`describe.ts`): `describePlay(p: Play, name: (id: ID) => string, team: (s: Side) => string): string`

- [ ] **Step 1: Test thất bại cho tỉ số và lượt bóng.** Dùng helper `mk(type, side, extra)` điền `period: 1`.

```ts
expect(scoreOf([mk('td','home',{r:'a',passer:'q'}), mk('xp','home',{points:2,r:'b'})])).toEqual({home:8,away:0});
expect(scoreOf([mk('dtd','home',{d:'x',fromInt:true,passer:'q'})])).toEqual({home:0,away:6});
expect(scoreOf([mk('safety','home',{d:'x'})])).toEqual({home:0,away:2});
expect(scoreOf([mk('adjust','away',{delta:-1,reason:'nhầm'})])).toEqual({home:0,away:-1});

// lượt bóng chỉ do play gần nhất có ảnh hưởng quyết định
expect(possession([], 'home')).toBe('home');
expect(possession([mk('int','home',{d:'x',passer:'q'})], 'home')).toBe('away');
expect(possession([mk('xp','home',{points:1,r:'a'})], 'home')).toBe('away');
expect(possession([mk('safety','home',{d:'x'})], 'home')).toBe('away');
expect(possession([mk('dtd','home',{d:'x',fromInt:false,passer:'q'}), mk('xp','away',{points:0,r:null})], 'home')).toBe('home');
expect(possession([mk('int','home',{d:'x',passer:'q'}), mk('timeout','home',{})], 'home')).toBe('away');

expect(pendingXp([mk('td','home',{r:'a',passer:'q'})])).toBe('home');
expect(pendingXp([mk('dtd','home',{d:'x',fromInt:false,passer:'q'})])).toBe('away');
expect(pendingXp([mk('td','home',{r:'a',passer:'q'}), mk('xp','home',{points:1,r:'b'})])).toBeNull();
expect(pendingXp([mk('td','home',{r:'a',passer:'q'}), mk('timeout','away',{})])).toBe('home');
```

- [ ] **Step 2: Test sửa play cũ không đổi lượt bóng hiện tại.** Danh sách `[int(home), pull(away), pull(away)]`: xóa hoặc đổi loại play đầu, `possession` vẫn là `'away'`. Chèn một `td` bị sót vào giữa: `pendingXp` vẫn `null`.
- [ ] **Step 3: Test còn lại.** `ordBetween(null,null)===1`, `ordBetween(1,null)===2`, `ordBetween(1,2)===1.5`, `ordBetween(null,1)===0`; `timeoutsLeft` trở lại đủ sau play `period`; `canConfirm('final', hòa)===false`, `canConfirm('rr', hòa)===true`; `scoreByPeriod` tính theo `play.period`, không theo thứ tự.
- [ ] **Step 4: Test câu mô tả.**

```ts
'#4 Huy pull flag' · 'TD: #12 Khoa, #7 Duy ném' · 'TD: #3 Long chạy' · 'Extra point 2 điểm: #88 Minh'
'Extra point: không được' · '#12 Khoa bắt, #4 Huy pull flag' · '#12 Khoa bắt, ra biên' · 'Ném trượt'
'Ném trượt, #5 Nam phá bóng' · 'Safety: #4 Huy, +2 Sao Đỏ' · 'TD phòng thủ: #5 Nam' · 'Chỉnh điểm Cá Mập −1: nhầm'
// Who = null hiện 'chưa rõ ai'
```

- [ ] **Step 5: Chạy, thấy FAIL; viết code; chạy lại thấy PASS.** `pnpm vitest run src/domain`
- [ ] **Step 6: Commit** `feat(domain): plays, score and possession`

---

### Task 3: Luồng câu hỏi "Từng bước"

**Files:**
- Create: `src/domain/flow.ts`, `src/domain/statLevels.ts`
- Test: `src/domain/__tests__/flow.test.ts`

**Interfaces:**
- Consumes: Task 2.
- Produces (`statLevels.ts`): `LEVELS: Record<StatLevel, StatFlags>` đúng bảng ở mục 6 của spec; `levelOf(f: StatFlags): StatLevel | 'custom'`; `normalizeFlags(f): StatFlags` (tắt `offense` thì tắt luôn `pbu`); `isPointsOnly(f): boolean` (mọi cờ đều tắt).
- Produces (`flow.ts`):

```ts
export type Action = 'pull' | 'td' | 'int' | 'sack' | 'catch' | 'incomplete' | 'run' | 'more';
export interface FlowCtx { flags: StatFlags; offense: Side; period: number; qb: Record<Side, Who> }
export type Ask =
  | { kind: 'who'; field: 'r' | 'd'; from: Side; none: 'unknown' | 'out' | 'nobody'; draft: Play; flags: StatFlags }
  | { kind: 'fromInt'; draft: Play; flags: StatFlags };
export type Step = { ask: Ask } | { done: Play };
export function homeActions(flags: StatFlags): Action[];
export function begin(action: Exclude<Action, 'more'> | 'safety' | 'dtd', ctx: FlowCtx): Step;
/** 'unknown' luôn hợp lệ. 'out' chỉ cho catch/run. 'nobody' chỉ cho incomplete. */
export function answer(ask: Ask, value: ID | 'unknown' | 'out' | 'nobody' | boolean): Step;
export function xpPlay(side: Side, period: number, points: 0 | 1 | 2, r: Who): Play;
export function asRunTd(p: Play): Play;                 // đổi passer thành 'none'
```

`safety` và `dtd` nhận `ctx.offense` là đội **để mất điểm**; giao diện hỏi đội trước rồi mới gọi.

- [ ] **Step 1: Test thất bại**

```ts
expect(homeActions(LEVELS.basic)).toEqual(['pull','td','int','sack','more']);
expect(homeActions(LEVELS.full)).toEqual(['catch','td','incomplete','run','int','sack','more']);  // không có 'pull' riêng
expect(homeActions({ ...LEVELS.basic, sack: false })).toEqual(['pull','td','int','more']);
expect(homeActions(LEVELS.points)).toEqual(['td','more']);

const c = { flags: LEVELS.basic, offense: 'home', period: 1, qb: { home: 'q', away: 'z' } };
// TD: công ném tự về QB
let s = begin('td', c); expect(s).toMatchObject({ ask: { kind: 'who', field: 'r', from: 'home' } });
expect(answer(s.ask, 'a')).toEqual({ done: { type:'td', side:'home', period:1, r:'a', passer:'q' } });
expect(answer(s.ask, 'q')).toMatchObject({ done: { r:'q', passer:'none' } });         // QB tự ghi
expect(answer(s.ask, 'unknown')).toMatchObject({ done: { r:null, passer:'q' } });
// catch: hỏi hai người, bỏ câu thứ hai khi không ghi flag pull
s = begin('catch', { ...c, flags: LEVELS.full });
expect(answer(answer(s.ask,'a').ask,'out')).toMatchObject({ done: { type:'catch', r:'a', d:'out', passer:'q' } });
s = begin('catch', { ...c, flags: { ...LEVELS.full, pull:false } });
expect(answer(s.ask,'a')).toMatchObject({ done: { d:'out' } });
// incomplete: chỉ hỏi khi có ghi phá bóng
expect(begin('incomplete', { ...c, flags: { ...LEVELS.full, pbu:false } })).toMatchObject({ done: { type:'incomplete', d:'none' } });
// TD phòng thủ hỏi "Từ interception?" chỉ khi có ghi interception
s = begin('dtd', c); expect(answer(s.ask,'x')).toMatchObject({ ask: { kind:'fromInt' } });
expect(answer(begin('dtd', { ...c, flags: LEVELS.points }).ask,'x')).toMatchObject({ done: { fromInt:false } });
```

Khi tắt `pull` mà có `offense`, `d: 'out'` nghĩa là không ghi người pull. Task 5 không đếm gì từ nó.

- [ ] **Step 2: Chạy thấy FAIL, viết code, chạy lại thấy PASS.**
- [ ] **Step 3: Commit** `feat(domain): one-question-at-a-time scoring flow`

---

### Task 4: Đồng hồ

**Files:**
- Create: `src/domain/clock.ts`; Test: `src/domain/__tests__/clock.test.ts`

**Interfaces:**
- Produces:

```ts
export const DEFAULT_CLOCK: ClockConfig; // {periods:2, periodMin:15, breakMin:5, mode:'running', lateMin:2, timeouts:1}
export function newPeriod(cfg: ClockConfig): ClockState;                       // đang dừng, đủ phút
export function remaining(c: ClockState, now: number, cfg: ClockConfig): number;  // ms, kẹp [0, periodMin phút]
export function start(c: ClockState, now: number, cfg: ClockConfig): ClockState;
export function pause(c: ClockState, now: number, cfg: ClockConfig): ClockState;
export function setRemaining(c: ClockState, ms: number, now: number, cfg: ClockConfig): ClockState;
export function autoStops(cfg: ClockConfig, play: Play, period: number, remainingMs: number): boolean;
export function isOvertime(cfg: ClockConfig, period: number): boolean;         // period > cfg.periods
export function formatClock(ms: number): string;                               // 522000 → '8:42', làm tròn lên giây
```

- [ ] **Step 1: Test thất bại**

```ts
const c = start(newPeriod(DEFAULT_CLOCK), 1_000, DEFAULT_CLOCK);
expect(remaining(c, 61_000, DEFAULT_CLOCK)).toBe(14 * 60_000);
expect(remaining(c, 1_000 + 3_600_000, DEFAULT_CLOCK)).toBe(0);
expect(remaining(c, -500_000, DEFAULT_CLOCK)).toBe(15 * 60_000);           // Review Focus 4: giờ máy bị chỉnh lùi
expect(remaining(JSON.parse(JSON.stringify(c)), 61_000, DEFAULT_CLOCK)).toBe(14 * 60_000);  // sống qua tải lại trang

const every = { ...DEFAULT_CLOCK, mode: 'stopEvery' }, late = { ...DEFAULT_CLOCK, mode: 'stopLate' };
expect(autoStops(DEFAULT_CLOCK, pull, 1, 60_000)).toBe(false);
expect(autoStops(every, pull, 1, 600_000)).toBe(true);
expect(autoStops(late, pull, 1, 60_000)).toBe(false);       // chỉ hiệp cuối
expect(autoStops(late, pull, 2, 120_000)).toBe(true);
expect(autoStops(late, pull, 2, 120_001)).toBe(false);
expect(autoStops(DEFAULT_CLOCK, timeout, 1, 600_000)).toBe(true);   // timeout luôn dừng
expect(autoStops(every, qbChange, 1, 600_000)).toBe(false);         // qb, adjust, possession không dừng
```

- [ ] **Step 2: FAIL → viết code → PASS.**
- [ ] **Step 3: Commit** `feat(domain): match clock`

---

### Task 5: Stats và ranking cầu thủ

**Files:**
- Create: `src/domain/stats.ts`; Test: `src/domain/__tests__/stats.test.ts`

**Interfaces:**
- Consumes: Task 2, 3.
- Produces:

```ts
export interface StatLine {
  passTd: number; completions: number; attempts: number; catches: number; runs: number;
  catchTd: number; runTd: number; defTd: number; xpPoints: number; safetyPoints: number;
  pulls: number; ints: number; sacks: number; pbus: number;
}
export function emptyLine(): StatLine;
export function matchStats(plays: Play[]): Map<ID, StatLine>;
export interface MvpWeights { passTd: number; td: number; point: number; int: number; sack: number; pull: number; pbu: number }
export const DEFAULT_MVP: MvpWeights; // 4, 6, 1, 4, 2, 1, 1
export const tds: (l: StatLine) => number;     // catchTd + runTd + defTd
export const points: (l: StatLine) => number;  // tds*6 + xpPoints + safetyPoints
export function mvpScore(l: StatLine, w: MvpWeights): number;

export type BoardKey = 'passTd' | 'td' | 'points' | 'pull' | 'int' | 'sack' | 'mvp';
export interface StatMatch { id: ID; label: string; teamIds: [ID, ID]; flags: StatFlags; manual: boolean; plays: Play[] } // chỉ trận đã xong
export interface BoardRow { playerId: ID; teamId: ID; value: number; perMatch: number; rank: number; line: StatLine }
export interface Board { key: BoardKey; rows: BoardRow[]; missing: ID[] }   // missing = id trận thiếu loại stats này
export function leaderboards(matches: StatMatch[], teamOf: (playerId: ID) => ID, tournamentFlags: StatFlags, w: MvpWeights): Board[];
```

- [ ] **Step 1: Test từng loại play.** Mỗi dòng là một test:

| Play | Kết quả |
|---|---|
| `td r=a passer=q` | q: passTd 1, completions 1, attempts 1; a: catchTd 1, catches 1 |
| `td r=a passer=none` | a: runTd 1, runs 1; không ai có passTd |
| `td r=null passer=q` | q: passTd 1; không có dòng nào khác |
| `xp points=2 r=b` | b: xpPoints 2; `points(b)` = 2 |
| `xp points=0` | không ai có gì |
| `catch r=a d=x passer=q` | a: catches 1; q: completions 1, attempts 1; x: pulls 1 |
| `incomplete d=x passer=q` | q: attempts 1; x: pbus 1 |
| `int d=x passer=q` | x: ints 1; q: attempts 1 |
| `sack d=x` | x: sacks 1, pulls 0 |
| `safety d=x` | x: safetyPoints 2 |
| `dtd d=x fromInt=true passer=q` | x: defTd 1, ints 1; q: attempts 1 |
| `dtd d=x fromInt=false` | x: defTd 1; q không đổi |

- [ ] **Step 2: Test bảng xếp hạng.** Bằng giá trị thì đồng hạng (1, 1, 3). Người có giá trị 0 không vào bảng. Bảng của loại stats mà giải tắt thì không có trong kết quả; `passTd`, `td`, `points`, `mvp` luôn có. Trận `manual` nằm trong `missing` của mọi bảng nhưng play của nó vẫn được cộng. Trận mức `points` nằm trong `missing` của `pull`, `int`, `sack`, `mvp` khi giải ở mức `basic`. `perMatch` = tổng chia số trận **của đội** có ghi loại đó: đội 3 trận, 1 trận thiếu, 4 pull → 2.
- [ ] **Step 3: Test MVP.** `{passTd:2, catchTd:1, xpPoints:2, pulls:3, ints:1}` → 8+6+2+3+4 = 23.
- [ ] **Step 4: FAIL → viết code → PASS → Commit** `feat(domain): player stats and leaderboards`

---

### Task 6: Lịch, xếp hạng, vòng sau và cài đặt giải

**Files:**
- Create: `src/domain/setup.ts`, `src/domain/schedule.ts`, `src/domain/standings.ts`, `src/domain/bracket.ts`
- Test: cùng tên trong `src/domain/__tests__/`

**Interfaces:**
- Produces (`setup.ts`):

```ts
export const TEAM_COLORS: string[];   // 8 màu, chữ trắng trên mỗi màu đạt tương phản ≥ 4.5; hai màu đầu #1446b4, #b22a12
export interface SetupPlayer { id: ID; personId: ID | null; name: string; jersey: string; isQb: boolean }
export interface SetupTeam { id: ID; name: string; color: string; players: SetupPlayer[] }   // thứ tự = hạt giống 1..4
export type Format = 'rr' | 'rrFinal' | 'semiFinal';
export interface StandingPoints { win: number; draw: number; loss: number }
export interface Setup {
  name: string; date: string /* YYYY-MM-DD */; format: Format; thirdPlace: boolean;
  fields: 1 | 2; startTime: string /* HH:MM */; slotMin: number; clock: ClockConfig;
  refsPerMatch: 1 | 2; stats: StatFlags; standingPoints: StandingPoints; mvp: MvpWeights;
  teams: SetupTeam[]; referees: { id: ID; name: string }[];
}
export function defaultSetup(newId: () => ID, today: string): Setup;
// 4 đội rỗng, format 'rrFinal', thirdPlace false, fields 2, startTime '08:00', slotMin 40, 2 tài, LEVELS.basic, 3/1/0
export type SetupStep = 'info' | 'teams' | 'format' | 'schedule' | 'clock' | 'points' | 'refs';
export interface SetupIssue { step: SetupStep; code: string; teamId?: ID; playerId?: ID }
export function validateSetup(s: Setup): SetupIssue[];
export function parseRoster(text: string): { players: { jersey: string; name: string }[]; bad: { line: number; text: string }[] };
/** Những gì bị khóa sau khi trận đầu bắt đầu. used = id cầu thủ đã có play. */
export function lockedChanges(prev: Setup, next: Setup, used: Set<ID>): string[];
```

- Produces (`schedule.ts`):

```ts
export type SlotRef = { kind: 'team'; teamId: ID } | { kind: 'rank'; rank: 1|2|3|4 } | { kind: 'winner' | 'loser'; matchKey: string };
export interface MatchSeed { key: string; stage: Stage; round: number; field: 1 | 2; ord: number; startTime: string; home: SlotRef; away: SlotRef }
export function buildSchedule(s: Setup): MatchSeed[];
export function refConflicts(ms: { id: ID; round: number; refMainId: ID | null; refSideId: ID | null }[]): { refId: ID; matchIds: ID[] }[];
```

- Produces (`standings.ts`):

```ts
export interface Result { homeId: ID; awayId: ID; home: number; away: number }
export interface StandingRow { teamId: ID; rank: number; played: number; won: number; drawn: number; lost: number; pf: number; pa: number; diff: number; pts: number }
export function standings(teamIds: ID[], results: Result[], pts: StandingPoints, picks: ID[][]): { rows: StandingRow[]; unresolved: ID[][] };
```

- Produces (`bracket.ts`):

```ts
export interface BracketMatch { id: ID; key: string; stage: Stage; status: MatchStatus; home: SlotRef; away: SlotRef; homeId: ID | null; awayId: ID | null; score: Record<Side, number> | null } // score khác null khi 'final'
export function resolvePairings(ms: BracketMatch[], table: ReturnType<typeof standings>): { id: ID; homeId: ID | null; awayId: ID | null }[]; // chỉ các trận 'scheduled' cần đổi
export function pairingConflicts(ms: BracketMatch[], table: ReturnType<typeof standings>): ID[];  // trận đã bắt đầu mà cặp không còn đúng
export function finalRanking(ms: BracketMatch[], table: ReturnType<typeof standings>, teamIds: ID[]): { teamId: ID; rank: number }[] | null; // null khi giải chưa xong
```

- [ ] **Step 1: Test lịch.** `rrFinal`, 2 sân, có tranh hạng 3, bắt đầu 08:00, 40 phút:

```ts
[['rr1',1,1,'A','B','08:00'],['rr2',1,2,'C','D','08:00'],['rr3',2,1,'A','C','08:40'],['rr4',2,2,'B','D','08:40'],
 ['rr5',3,1,'A','D','09:20'],['rr6',3,2,'B','C','09:20'],['final',4,1,rank1,rank2,'10:00'],['third',4,2,rank3,rank4,'10:00']]
```

1 sân: tám lượt lần lượt, `third` trước `final`, trận cuối 12:40. `rr`: 6 trận. `semiFinal`: `sf1` đội 1–4, `sf2` đội 2–3, `final` = winner sf1 – winner sf2, `third` = loser sf1 – loser sf2. Giờ qua nửa đêm quay về `00:xx`.

- [ ] **Step 2: Test xếp hạng.** Quy tắc: nhóm bằng điểm xét đối đầu (điểm trong các trận giữa nhóm đó, theo `pts`) → hiệu số → tổng điểm ghi. Tiêu chí nào tách được nhóm thì mỗi nhóm con còn bằng nhau xét lại từ đối đầu.
  - Hai đội bằng điểm, đội thua đối đầu có hiệu số cao hơn: đội thắng đối đầu xếp trên.
  - Ba đội thắng vòng tròn lẫn nhau (6–0, 12–0, 18–0): đối đầu bằng nhau, tách bằng hiệu số.
  - Bốn đội hòa cả 0–0: `unresolved` có một nhóm 4 đội, và bốn đội cùng `rank` 1.
  - `picks` chứa đúng tập đội của nhóm: dùng thứ tự đó, `unresolved` rỗng. `picks` khác tập đội: bỏ qua.
  - `pts = {win:2,draw:1,loss:0}` cho `pts` khác với mặc định trên cùng kết quả.
- [ ] **Step 3: Test vòng sau.** 5/6 trận xong → cặp để trống, và nếu trước đó đã điền (một trận vừa bị bỏ kết quả) thì trả `null` cho cả hai bên. 6/6 → `final` hạng 1–2, `third` hạng 3–4. Hòa chưa phân được ở hạng 2–3 → không điền `final` lẫn `third`; ở hạng 3–4 → điền `final`, không điền `third`. Sửa trận cũ làm đổi hạng khi `final` còn `scheduled` → trả về cặp mới; khi `final` đã `live` → `resolvePairings` rỗng và `pairingConflicts` trả id của nó. `finalRanking`: bán kết không có tranh hạng 3 → hai đội thua cùng hạng 3; `rrFinal` không có tranh hạng 3 → hạng 3, 4 theo vòng tròn.
- [ ] **Step 4: Test cài đặt.** `validateSetup` báo: tên trống, đội khác 4, tên đội trống hoặc trùng, màu đội trùng hoặc ngoài `TEAM_COLORS`, dưới 5 hoặc trên 15 người, số áo trống, không phải 1–3 chữ số, hoặc trùng trong đội, quá một `isQb` mỗi đội, `slotMin` ngoài 10–180, `periodMin` ngoài 1–60, điểm xếp hạng không theo `win ≥ draw ≥ loss`. Setup hợp lệ trả `[]`. `lockedChanges`: đổi `format`, `thirdPlace`, `fields`, thêm bớt đội, xóa cầu thủ trong `used` → có tên mục; đổi tên, số áo, thêm cầu thủ, đổi `standingPoints`, `mvp` → `[]`.
- [ ] **Step 5: Test dán đội hình (Review Focus 3).**

```ts
parseRoster('7 Duy\n12. Khoa\n#3 - Long\n21\tBảo\n88: Lê Minh\nNam 5\n\n  \nPhúc\n1234 Tín')
// players: 7 Duy · 12 Khoa · 3 Long · 21 Bảo · 88 Lê Minh · 5 Nam
// bad: [{line:9,text:'Phúc'},{line:10,text:'1234 Tín'}]
```

Số trùng không bị bỏ: vẫn vào `players`, để `validateSetup` báo.

- [ ] **Step 6: FAIL → viết code → PASS → Commit** `feat(domain): setup, schedule, standings and bracket`

---

### Task 7: Database và API ban tổ chức

**Files:**
- Modify: `server/db/schema.ts`, `src/api/contract.ts`, `src/api/routes.ts`, `server/http/routeModules.ts`
- Create: `src/domain/bundle.ts`, `server/tournaments/{routes,setupRepo,bundle,matches}.ts`, migration do `pnpm db:generate` tạo
- Test: `src/domain/__tests__/bundle.test.ts`, `server/tournaments/__tests__/{setup,matches,bundle}.test.ts`

**Interfaces:**
- Bảng: `people(id, ownerId, name)`; `tournaments(id, ownerId, config jsonb, viewSlug unique, picks jsonb default [], rev int, createdAt, updatedAt)` với `config` là `Setup` trừ `teams`, `referees`; `teams(id, tournamentId, seed, name, color)`; `roster(id, teamId, personId, name, jersey, isQb, pos)`; `referees(id, tournamentId, name, pos)`; `matches(id, tournamentId, key, stage, round, field, ord, startTime, home jsonb, away jsonb, homeId, awayId, refMainId, refSideId, status, statsOverride jsonb, clockOverride jsonb, live jsonb, manual jsonb, scorerToken unique, writerId, lastPushId, lastPushAt)`; `plays(id, matchId, ord double precision, deleted, data jsonb, primary key(matchId, id))`.
- Mỗi lần ghi bất kỳ thứ gì thuộc giải đều tăng `tournaments.rev` trong cùng transaction, qua `touch(tx, tournamentId): Promise<number>`.
- `sport` nằm trong `config`, giá trị duy nhất `'flag-5v5'`.
- Produces (`src/domain/bundle.ts`; `contract.ts` xuất lại kèm Zod schema, `OrganizerBundle` chỉ ở `contract.ts`):

```ts
export interface MatchView {
  id: ID; key: string; stage: Stage; round: number; field: 1 | 2; ord: number; startTime: string;
  home: SlotRef; away: SlotRef; homeId: ID | null; awayId: ID | null;
  refMainId: ID | null; refSideId: ID | null; status: MatchStatus;
  statsOverride: StatFlags | null; clockOverride: ClockConfig | null;
  live: LiveState | null; manual: { home: number; away: number } | null; plays: PlayRow[]; lastPushAt: string | null;
}
export interface Bundle { id: ID; rev: number; setup: Setup; picks: ID[][]; matches: MatchView[] }
export interface OrganizerBundle extends Bundle { viewSlug: string; tokens: Record<ID, string> }
```

- Produces API:

| Key | Route | Body → trả về |
|---|---|---|
| `listTournaments` | `GET /api/tournaments` | → `{items: {id,name,date,started,finished}[]}` |
| `createTournament` | `POST /api/tournaments` | `{}` → `OrganizerBundle` với `defaultSetup` |
| `getTournament` | `GET /api/tournaments/:id` | → `OrganizerBundle` |
| `saveSetup` | `PUT /api/tournaments/:id/setup` | `{rev, setup}` → `OrganizerBundle` |
| `makeSchedule` | `POST /api/tournaments/:id/schedule` | `{rev}` → `OrganizerBundle` |
| `patchMatch` | `PATCH /api/matches/:id` | `{field?,round?,ord?,startTime?,refMainId?,refSideId?,statsOverride?,clockOverride?}` → `OrganizerBundle` |
| `newToken` | `POST /api/matches/:id/token` | `{}` → `OrganizerBundle` |
| `listPeople` | `GET /api/people` | → `{items: {id,name}[]}` |

- Hàm trong `src/domain/bundle.ts`, dùng ở cả client lẫn server: `matchScore(m: MatchView): Record<Side,number>` (`manual` nếu có, không thì tính từ play), `tableOf(b: Bundle)`, `bracketOf(b: Bundle): BracketMatch[]`, `boardsOf(b: Bundle): Board[]`, `effectiveFlags(b, m)`, `effectiveClock(b, m)`. Thứ tự ưu tiên của hai hàm cuối: `match.live` → `match.*Override` → `setup`. `tableOf` và `boardsOf` chỉ tính trận `final`; `tableOf` chỉ tính vòng `rr`.
- Produces (`matches.ts`): `refreshPairings(tx: Db, tournamentId: ID): Promise<void>`.

- [ ] **Step 1: Test lưu cài đặt.**
  - Lưu bản nháp chưa đủ người vẫn được (200); `makeSchedule` trên bản đó trả 422 `invalid` kèm danh sách `SetupIssue`.
  - Lưu với `rev` cũ trả 409 `stale`, dữ liệu trong database không đổi. **(Review Focus 5)**
  - Cầu thủ mới có `personId: null` → server tạo `people` và trả về `personId`; giải thứ hai dùng lại `personId` đó không tạo thêm người.
  - Người khác đọc hoặc sửa giải đều nhận 404.
  - Đã có trận `live`: đổi `format` trả 409 `locked`; đổi tên cầu thủ trả 200.
- [ ] **Step 2: Test lịch và trận.** `makeSchedule` tạo 7 trận, mỗi trận một `scorerToken` khác nhau dài ít nhất 32 ký tự. Gọi lại khi chưa trận nào bắt đầu thì thay lịch cũ; sau khi có trận bắt đầu thì 409 `locked`. `patchMatch` đổi trọng tài được cả khi trận đang đá; đổi `statsOverride`, `clockOverride` khi trận đã bắt đầu thì 409 `locked`. `newToken` đổi token và đặt `writerId` về null.
- [ ] **Step 3: Test `bundle`.** `matchScore` ưu tiên `manual`; `tableOf` bỏ qua trận `review` và trận chung kết; `boardsOf` gồm cả chung kết. Hai lần đọc không có thay đổi cho cùng `rev`; mỗi API ghi ở trên làm `rev` tăng.
- [ ] **Step 4: FAIL → viết code → PASS.** Mọi thay đổi chạy trong một transaction có `select … for update` trên hàng `tournaments`.
- [ ] **Step 5: Commit** `feat(api): tournaments, setup and schedule`

---

### Task 8: API ghi trận, kết thúc trận, sửa sau trận

**Files:**
- Create: `server/score/{routes,claim,push}.ts`; Modify: `server/tournaments/{routes,matches}.ts`, `src/api/{contract,routes}.ts`
- Test: `server/score/__tests__/{claim,push}.test.ts`, `server/tournaments/__tests__/close.test.ts`

**Interfaces:**
- Consumes: `refreshPairings`, `canConfirm`, `matchScore`.
- Produces (`contract.ts`):

```ts
export interface ScoreTeam { id: ID; name: string; color: string; players: { id: ID; name: string; jersey: string; isQb: boolean }[] }
export interface ScoreContext {
  tournamentName: string; matchId: ID; label: string; stage: Stage; field: 1 | 2; startTime: string;
  home: ScoreTeam | null; away: ScoreTeam | null; refMain: string | null; refSide: string | null;
  defaults: { stats: StatFlags; clock: ClockConfig };
}
export interface ScoreSnapshot { ctx: ScoreContext; status: MatchStatus; live: LiveState | null; plays: PlayRow[]; lastPushAt: string | null }
export interface PushBody { writerId: ID; pushId: ID; status: MatchStatus; live: LiveState | null; plays: PlayRow[] }  // plays: chỉ các dòng đã đổi
export interface PushOk { ctx: ScoreContext }
```

| Key | Route | Hành vi |
|---|---|---|
| `scorePeek` | `GET /api/score/:token` | → `ScoreSnapshot & {writer: 'none'\|'other'\|'you'}` (query `w=<writerId>`) |
| `scoreClaim` | `POST /api/score/:token/claim` `{writerId, force}` | → `ScoreSnapshot`; máy khác đang giữ và `force=false` → 409 `taken` |
| `scorePush` | `POST /api/score/:token/push` `PushBody` | → `PushOk`; sai `writerId` → 409 `taken`; trận đã xong → 409 `closed` |
| `setManual` | `POST /api/matches/:id/manual` `{home, away}` | ban tổ chức; đặt `manual`, `status='final'`, `writerId=null` |
| `clearManual` | `DELETE /api/matches/:id/manual` | bỏ `manual`; `status` về `review` nếu có play, không thì `scheduled` |
| `editPlays` | `PUT /api/matches/:id/plays` `{rev, plays}` | ban tổ chức, chỉ trận `final`; thay toàn bộ danh sách; `rev` cũ → 409 `stale` |
| `setPicks` | `POST /api/tournaments/:id/picks` `{order: ID[]}` | thêm hoặc thay nhóm cùng tập đội |

- [ ] **Step 1: Test giành quyền ghi.** Máy A claim → 200. Máy B claim → 409 `taken`. Máy B claim `force` → 200 và nhận đủ play A đã gửi. A push sau đó → 409 `taken`, play của A không vào database. A claim lại bằng cùng `writerId` khi vẫn đang giữ → 200. Token sai → 404.
- [ ] **Step 2: Test gửi play.** Gửi cùng `pushId` hai lần → 200 cả hai, số play không đổi. Gửi play đã xóa (`deleted: true`) → tỉ số giảm. Push rỗng (nhịp giữ kết nối) → 200, trả `ctx` có cầu thủ ban tổ chức vừa thêm, và **không** tăng `rev`. `status: 'live'` khi chưa đủ hai đội → 422 `invalid`. Cầu thủ không thuộc hai đội của trận → 422 `invalid`.
- [ ] **Step 3: Test kết thúc trận.**
  - `status: 'final'` ở chung kết đang hòa → 422 `tie`; ở vòng tròn đang hòa → 200.
  - Push gộp nhiều play và `status: 'final'` trong một lần (trường hợp mất mạng tới hết trận) → 200, tỉ số đúng.
  - Gửi lại đúng push đó sau khi trận đã `final` → 200 (trùng `pushId`); push khác → 409 `closed`.
  - Trận vòng tròn thứ 6 `final` → `final.homeId/awayId` được điền đúng hạng 1, 2.
- [ ] **Step 4: Test ban tổ chức can thiệp.** `setManual` trên trận đang đá: tỉ số lấy từ `manual`, play đã có vẫn nằm trong bundle, push sau đó 409 `closed`. `setManual` hòa ở trận loại trực tiếp → 422 `tie`. `editPlays` đổi người ghi TD: `status` vẫn `final`. `editPlays` làm đổi hạng khi `final` chưa bắt đầu → cặp đổi theo; đã bắt đầu → giữ nguyên. `saveSetup` đổi `standingPoints` làm đổi hạng → cặp đổi theo. `editPlays` làm hòa trận loại trực tiếp → 422 `tie`.
- [ ] **Step 5: FAIL → viết code → PASS.** `scorePush` chạy trong một transaction có khóa hàng `matches`; push đưa trận sang `final` thì gọi `refreshPairings`.
- [ ] **Step 6: Commit** `feat(api): score a match, close it and edit it afterwards`

---

### Task 9: API trang chỉ xem

**Files:**
- Create: `server/tournaments/publicBundle.ts`; Modify: `server/tournaments/routes.ts`, `src/api/{contract,routes}.ts`
- Test: `server/tournaments/__tests__/public.test.ts`

**Interfaces:**
- Produces: `publicBundle`: `GET /api/public/:slug` → `Bundle`, không cần đăng nhập. Header `ETag: "<rev>"`, `Cache-Control: public, max-age=0, s-maxage=3` (cộng nhịp tải 10 giây vẫn dưới 15 giây). `If-None-Match` trùng → 304 mà chỉ đọc hàng `tournaments`.

- [ ] **Step 1: Test thất bại.** Lấy `JSON.stringify(body)` của giải có đủ dữ liệu và kiểm tra không chứa: email và id của chủ giải, bất kỳ `scorerToken`, `writerId`, hay `personId` khác null. Slug sai → 404. Gọi lại với ETag → 304, thân rỗng; sau một push có play → 200 với play mới.
- [ ] **Step 2: FAIL → viết code → PASS → Commit** `feat(api): read-only public bundle`

---

### Task 10: Lưu trên máy và vòng gửi

**Files:**
- Create: `src/score/{db,matchStore,sync}.ts`, `src/api/client.ts`
- Test: `src/score/__tests__/{matchStore,sync}.test.ts` (fake-indexeddb, API giả)

**Interfaces:**
- Consumes: `ScoreSnapshot`, `PushBody`, `PlayRow`, `autoStops`, `currentPeriod`.
- Produces:

```ts
// db.ts — bảng Dexie: matches (khóa token), plays (khóa [token+id], index token), orphans (khóa [token+id])
export interface LocalMatch { token: string; writerId: ID; ctx: ScoreContext; status: MatchStatus; live: LiveState | null;
  rev: number; sentRev: number; mode: 'write' | 'taken' | 'closed' }        // rev tăng mỗi lần sửa live/status
export interface LocalPlay extends PlayRow { token: string; rev: number; sentRev: number }

// matchStore.ts — mọi hàm ghi chạy trong một transaction Dexie và đọc trạng thái mới nhất từ database
export function openMatch(token: string, api: ScoreApi, force?: boolean): Promise<'write' | 'taken' | 'closed' | 'offline-new'>;
export function beginMatch(token: string, live: LiveState, now: number): Promise<void>;            // status 'live', chạy đồng hồ
export function record(token: string, play: Play, now: number): Promise<void>;                      // thêm cuối, tự dừng đồng hồ theo autoStops
export function undo(token: string): Promise<void>;                                                 // xóa play cuối còn hiệu lực
export function editPlay(token: string, id: ID, play: Play): Promise<void>;
export function removePlay(token: string, id: ID): Promise<void>;
export function insertPlay(token: string, afterId: ID | null, play: Play): Promise<void>;
export function setClock(token: string, next: ClockState): Promise<void>;
export function setStatus(token: string, status: 'live' | 'review' | 'final'): Promise<void>;
export function useMatch(token: string): { match: LocalMatch; plays: LocalPlay[]; unsent: number; orphans: LocalPlay[] } | undefined;  // liveQuery

// sync.ts
export function startSync(token: string, api: ScoreApi, opts?: { heartbeatMs?: number }): () => void;
```

`writerId` lưu ở `localStorage` khóa `flagt.writer`, một giá trị cho mỗi trình duyệt.

**Hành vi vòng gửi:** gửi ngay khi có thay đổi (gộp trong 300 ms), khi có sự kiện `online`, khi trang hiện lại, và mỗi 15 giây khi đang mở. Mỗi lúc một request. `pushId` giữ nguyên khi gửi lại cùng nội dung. Thành công: đặt `sentRev` bằng `rev` **lúc gửi**, không phải `rev` hiện tại. Lỗi mạng hoặc 5xx: lùi dần 1, 2, 4… tối đa 15 giây. `taken` hoặc `closed`: chuyển `mode`, dừng gửi, chép play chưa gửi vào `orphans`.

- [ ] **Step 1: Test store.** `record` ba play rồi `undo` hai lần → còn một. `insertPlay` vào giữa → đúng thứ tự. Đóng rồi mở lại Dexie → còn nguyên play, đồng hồ, trạng thái. `record` với `mode: 'taken'` bị từ chối.
- [ ] **Step 2: Test hai tab (Review Focus 2).** Hai lần gọi `record` song song trên cùng `token` → hai play, `ord` khác nhau, không mất cái nào.
- [ ] **Step 3: Test gửi.** API giả báo lỗi mạng 3 lần rồi được → server nhận đúng một bản mỗi play. Sửa play trong lúc request đang bay → sau đó gửi thêm lần nữa với nội dung mới. Mất phản hồi của lần gửi `final` rồi gửi lại → cùng `pushId`. Phản hồi có `ctx` mới → đội hình trên máy cập nhật.
- [ ] **Step 4: Test đổi máy.** Nhận `taken` khi còn 2 play chưa gửi → `mode='taken'`, `orphans` có 2. `openMatch(force)` lại trên máy đó → play lấy theo server, 2 `orphans` vẫn còn để xem.
- [ ] **Step 5: Test `openMatch` khi mất mạng.** Đã từng mở → `'write'` từ dữ liệu trên máy. Chưa từng mở → `'offline-new'`.
- [ ] **Step 6: FAIL → viết code → PASS → Commit** `feat(score): device-first match store and sync loop`

---

### Task 11: Màn ghi trận

**Files:**
- Create: `src/features/score/{ScorePage,PreMatch,LiveMatch,ScoreHeader,HomeStep,WhoStep,XpStep,MoreSheet,PlayLog,PlayEditor,Review,SyncBadge,Takeover}.tsx`, `src/ui/PlayerGrid.tsx`, `src/lib/{wakeLock,beep,inAppBrowser}.ts`
- Modify: `src/app/router.tsx` (route `/g/:token`)
- Test: `src/features/score/__tests__/{LiveMatch,PreMatch,PlayLog,Review}.test.tsx`

**Interfaces:**
- Consumes: Task 3, 4, 10.
- Produces: `PlayerGrid({players, side, onPick, columns?})` (2 cột tới 8 người, 3 cột từ 9 người); `PlayLog({plays, flags, teams, onEdit, onRemove, onInsert, readOnly})` và `PlayEditor`, dùng lại ở Task 13; `isInAppBrowser(ua: string): boolean`; `keepAwake(): () => void`; `primeBeep()`, `beep()`.

Ô cầu thủ và ô tỉ số dùng màu của đội (`SetupTeam.color`). Bố cục theo mockup kiểu "Từng bước": đầu trang (tỉ số, bóng, đồng hồ), câu hỏi ở giữa, cuối trang (play gần nhất và Hoàn tác, Đổi bóng, Khác). `SyncBadge` nằm trên cùng: "Đã gửi hết" hoặc "Còn n play chưa gửi".

- [ ] **Step 1: Test ghi play mức Cơ bản.** Chạm "Pull flag" → câu "Ai pull flag?" với cầu thủ **đội phòng thủ**; chạm `4` → về màn chính, cuối trang có "#4 Huy pull flag".
- [ ] **Step 2: Test TD và extra point.** Chạm "TD" → "Ai ghi TD?" → `12` → tỉ số +6 và hiện "Ai ghi extra point?", đang chọn "1 điểm". Có nút "TD chạy, #7 không ném"; chạm vào thì công ném bị bỏ và nút biến mất. Chạm "2 điểm" rồi `88` → tỉ số +8, bóng sang đội kia. "Không được" → vẫn 6. Hoàn tác từ đây đưa về lại màn extra point.
- [ ] **Step 3: Test chạm đúp (Review Focus 1).** Mức Đầy đủ, "Bắt được" → chạm hai lần liên tiếp cùng một ô trong 100 ms → chỉ người bắt được ghi, màn đang hỏi "Ai pull flag?". Cách làm: `PlayerGrid` bỏ qua chạm trong 300 ms đầu sau khi câu hỏi đổi.
- [ ] **Step 4: Test mức Chỉ điểm.** Không hỏi đội tấn công, không có bóng ở đầu trang, không có "Đổi bóng"; màn chính có hai nút "TD +6" theo đội.
- [ ] **Step 5: Test nút Khác.** Safety, TD phòng thủ, Đổi QB, Timeout (ghi số còn lại, hết thì mờ), Chỉnh điểm (bắt nhập lý do), Chỉnh giờ (phút và giây, qua `setRemaining`), Sang hiệp sau, Kết thúc trận. Sang hiệp sau: đồng hồ đủ phút và đang dừng, đếm "Nghỉ 5:00" theo `breakMin`, chạm đồng hồ thì bắt đầu hiệp. "Đổi bóng" ở cuối màn đổi đội tấn công và hoàn tác được. TD phòng thủ hỏi "Từ interception?" theo Task 3.
- [ ] **Step 6: Test trước trận.** Điền sẵn QB có `isQb`. Đổi mức stats và luật giờ được. Thiếu một đội thì nút Bắt đầu mờ, kèm "Chưa biết đủ hai đội". Trình duyệt Zalo, Messenger hiện nhắc mở bằng Safari hoặc Chrome (`isInAppBrowser` đúng với UA có `Zalo`, `FBAN`, `FBAV`, `Instagram`, `Line/`).
- [ ] **Step 7: Test danh sách play.** Đổi người, đổi loại, đổi 1 thành 2 điểm, xóa, "Chèn play sau dòng này" (hiệp lấy theo dòng đó). Tỉ số đổi theo, lượt bóng hiện tại không đổi.
- [ ] **Step 8: Test kết thúc.** Tổng kết hiện tỉ số, điểm từng hiệp, stats từng người, "2 play chưa rõ ai". Chung kết hòa: nút xác nhận thay bằng "Đá hiệp phụ", bấm vào thì thêm play `period`, đồng hồ hiện "Hiệp phụ". Xác nhận khi còn play chưa gửi: "Đã lưu trên máy. Giữ trang này mở tới khi gửi xong." Từ tổng kết có nút "Ghi tiếp".
- [ ] **Step 9: Test đổi máy.** `mode='taken'` → chỉ xem, "Máy khác đang ghi trận này", liệt kê play chưa gửi. Máy mới gặp `taken` → thấy play cuối và giờ nhận, nút "Ghi tiếp trên máy này".
- [ ] **Step 10: FAIL → viết code → PASS.** Đồng hồ vẽ lại mỗi 200 ms từ `remaining()`, không đếm lùi trong state. Hết giờ: `beep()` một lần và đổi màu, không tự sang hiệp. `primeBeep()` gọi ở lần chạm "Bắt đầu".
- [ ] **Step 11: Xem bằng mắt** ở 360 × 640 và 390 × 844, đội 8 và 15 người, cả ba mức: không cuộn, không chữ nào bị cắt, tên dài ("Nguyễn Hoàng Bảo") rút gọn bằng dấu ba chấm, số áo luôn đủ.
- [ ] **Step 12: Commit** `feat(score): sideline scoring screen`

---

### Task 12: Đăng nhập, danh sách giải, tạo giải

**Files:**
- Create: `src/features/organizer/{HomePage,SignIn}.tsx`, `src/features/setup/{SetupPage,StepInfo,StepTeams,TeamEditor,PasteRoster,StepFormat,StepSchedule,StepClock,StepPoints,StepRefs,StepReview}.tsx`, `src/features/setup/useSetup.ts`
- Modify: `src/app/router.tsx` (`/`, `/t/:id/setup/:step`)
- Test: `src/features/setup/__tests__/{SetupPage,PasteRoster,useSetup}.test.tsx`

**Interfaces:**
- Consumes: `Setup`, `validateSetup`, `parseRoster`, API Task 7.
- Produces: `useSetup(id): { bundle, setup, update(fn), saveState: 'saved' | 'saving' | 'offline' | 'stale', issues }`, tự lưu sau 600 ms ngừng gõ.

Tám bước theo mục 6 của spec. Bước Đội là danh sách 4 đội, chạm vào để mở từng đội: tên, màu (chọn trong `TEAM_COLORS`), thành viên, QB chính. Ở thể thức bán kết, bước này cho đổi thứ tự hạt giống. Mức stats là ba nút, bên dưới là các công tắc từng loại; đổi công tắc khác ba mức có sẵn thì hiện "Tự chọn". Kiểu đồng hồ dừng theo play có dòng giải thích: "Ném trượt và ra biên không có nút ở mức Chỉ điểm và Cơ bản, tài biên tự chạm đồng hồ để dừng."

- [ ] **Step 1: Test.** Thoát giữa bước 2 rồi vào lại → còn dữ liệu. Dán danh sách có dòng lỗi → thêm các dòng đúng, giữ dòng lỗi trong ô với "Không hiểu 2 dòng này". Chọn lại cầu thủ cũ → giữ `personId`. Số áo trùng → báo ngay tại ô. `stale` → "Giải này vừa được sửa trên máy khác" và nút Tải lại; không tự ghi đè. Bước cuối liệt kê mọi `SetupIssue`, chạm vào thì tới đúng bước; hết lỗi mới bấm được "Tạo lịch".
- [ ] **Step 2: Test đăng nhập.** Trong trình duyệt Zalo: hiện nhắc thay vì nút Google.
- [ ] **Step 3: FAIL → viết code → PASS → xem bằng mắt ở 360 × 640 → Commit** `feat(organizer): sign in and tournament setup`

---

### Task 13: Ngày thi đấu cho ban tổ chức

**Files:**
- Create: `src/features/organizer/{TournamentPage,MatchPage,QrCard,ManualResult,EditFinalMatch,TieBreak,ShareView}.tsx`, `src/features/shared/{StandingsTable,Leaderboards,BoxScore,MatchCard,Champion}.tsx`, `src/features/shared/useBundle.ts`
- Modify: `src/app/router.tsx` (`/t/:id`, `/m/:id`)
- Test: `src/features/organizer/__tests__/*.test.tsx`, `src/features/shared/__tests__/*.test.tsx`

**Interfaces:**
- Consumes: Task 5, 6, 7, 8; `PlayLog`, `PlayEditor` từ Task 11.
- Produces: `StandingsTable({bundle})`, `Leaderboards({bundle})`, `BoxScore({bundle, match})`, `MatchCard({bundle, match, onOpen})`, `Champion({bundle})`; `useBundle(load, { liveMs: 10_000, idleMs: 60_000 })` (chỉ tải khi trang đang hiện, giữ bản cũ khi mất mạng và ghi "Cập nhật lúc HH:MM"). Task 14 dùng lại tất cả.

- [ ] **Step 1: Test phần dùng chung.** Bảng xếp hạng ở 360 px hiện hạng, đội, thắng-hòa-thua, hiệu số, điểm; các cột còn lại hiện từ 640 px. Ranking hiện giá trị và trung bình mỗi trận, kèm "Trung bình tính theo số trận của đội", và "Thiếu stats: Lượt 1 Sân 2" khi có. Bảng loại stats bị tắt không xuất hiện. Trận chưa xác nhận ghi "chưa xác nhận".
- [ ] **Step 2: Test ngày thi đấu.** Trận xếp theo lượt, trận đang đá có tỉ số. Chạm trận → QR, nút "Chép link", "Tạo link mới" (hỏi lại vì link cũ hết hiệu lực). Trùng trọng tài cùng lượt → cảnh báo, vẫn lưu được. Hòa chưa phân được → thẻ "Chọn thứ tự" với các đội liên quan; chọn xong thì chung kết được điền. Có `pairingConflicts` → "Bảng xếp hạng đã đổi sau khi trận này bắt đầu".
- [ ] **Step 3: Test can thiệp.** Nhập tay hỏi lại nếu trận đang được ghi. Sửa trận đã xong dùng `PlayLog`; số ở các bảng chỉ đổi sau khi bấm Lưu; `stale` thì báo tải lại, giữ phần đang sửa trên màn.
- [ ] **Step 4: FAIL → viết code → PASS → xem bằng mắt → Commit** `feat(organizer): match day, QR and corrections`

---

### Task 14: Trang chỉ xem

**Files:**
- Create: `src/features/viewer/{ViewerPage,ViewerMatch,PlayerPage}.tsx`; Modify: `src/app/router.tsx` (`/v/:slug`, `/v/:slug/m/:matchId`, `/v/:slug/p/:playerId`)
- Test: `src/features/viewer/__tests__/ViewerPage.test.tsx`

**Interfaces:** Consumes: `publicBundle`, mọi thứ ở `src/features/shared/`.

- [ ] **Step 1: Test.** Bốn mục Lịch, Xếp hạng, Cầu thủ, Đội; mặc định Lịch, trận đang đá lên đầu. Trận: tỉ số, box score, danh sách play mới nhất trước. Trang cầu thủ: mọi chỉ số, thêm tỉ lệ ném trúng và phá bóng khi giải có ghi. Giải xong: hiện hạng chung cuộc. Trận còn trống đội ghi "Hạng 1 vòng tròn", "Thắng bán kết 1". Slug sai: "Không tìm thấy giải". Không gọi API nào cần đăng nhập.
- [ ] **Step 2: FAIL → viết code → PASS → xem bằng mắt → Commit** `feat(viewer): public tournament page`

---

### Task 15: Chạy khi mất mạng và test cả giải

**Files:**
- Create: `src/app/pwa.ts`, `public/icon*.{svg,png}`, `e2e/{helpers.ts,01-tournament.spec.ts,02-offline.spec.ts,03-takeover.spec.ts,04-screens.spec.ts}`
- Modify: `pwa.config.ts`, `playwright.config.ts`

**Interfaces:**
- Playwright chạy hai project: Chromium 360 × 640 (Pixel 5) và WebKit iPhone 13, trên `vite preview`, PGlite trong bộ nhớ, `FLAGT_TEST_AUTH=1`. Mỗi spec tự tạo giải riêng nên các spec độc lập và chạy song song được.
- `helpers.ts`: `createTournament(page, overrides?)` (qua API), `scoreMatch(page, token, script)` (qua giao diện), `openAs(browser, role)` (mỗi vai một context).

- [ ] **Step 1: PWA.** `registerType: 'prompt'`, `clientsClaim: true`, `navigateFallback: '/index.html'`, không cache `/api/`. Không hiện lời mời cập nhật trên `/g/*` khi trận đang đá.
- [ ] **Step 2: `01-tournament`.** Tạo giải bằng giao diện (dán 4 đội hình) → tạo lịch → hai context ghi `rr1` và `rr2` xen kẽ từng play → bốn trận còn lại → kiểm tra chung kết đúng hạng 1 và 2 → ghi chung kết có TD, extra point 2 điểm, interception, sack → xác nhận. Trang chỉ xem: đúng vô địch, đúng hiệu số từng đội, đúng người đứng đầu TD ném, TD ghi, flag pull. Các số mong đợi viết tay trong test, không tính bằng code của app.
- [ ] **Step 3: `02-offline`.** Mở trận → ghi 3 play → `context.setOffline(true)` → ghi 4 play, hoàn tác 1 → tải lại trang → còn đủ 6, đồng hồ vẫn chạy đúng → kết thúc và xác nhận → `setOffline(false)` → "Đã gửi hết", bảng xếp hạng có trận này, đúng 6 play trên server.
- [ ] **Step 4: `03-takeover`.** A ghi 3 play, mất mạng, ghi thêm 2. B mở link → "Máy khác đang ghi" kèm play thứ 3 → ghi tiếp. A có mạng lại → chỉ xem và liệt kê 2 play chưa gửi. Server có play của A (3) và của B, không có 2 play kia.
- [ ] **Step 5: `04-screens`.** Ở 360 × 640, mọi màn chính: `scrollWidth <= innerWidth`; trên màn ghi trận với đội 15 người và cả ba mức: không cần cuộn dọc, mọi nút ghi play cao ≥ 46 px, và màn vẫn nền sáng khi `colorScheme: 'dark'`.
- [ ] **Step 6: Chạy** `pnpm test:e2e` trên cả hai trình duyệt, hai lần liên tiếp đều xanh. WebKit của Playwright không chạy service worker như Safari thật, nên phần tải lại khi mất mạng trên WebKit phải ghi vào danh sách thử bằng máy thật ở Task 16 nếu phải bỏ qua.
- [ ] **Step 7: Commit** `test(e2e): full tournament, offline and takeover`

---

### Task 16: Tài liệu deploy và buổi chạy thử

**Files:**
- Create: `docs/deploy.md`, `docs/rehearsal.md`; Modify: `README.md`, `CLAUDE.md`, `scripts/vercel-build.mjs`

- [ ] **Step 1: `docs/deploy.md`** cho người dùng tự làm: tạo Neon project mới, Google OAuth client mới (redirect `https://<domain>/api/auth/callback/google`), Vercel project mới, năm biến môi trường (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`), cách kiểm tra sau deploy. Production tự chạy migration, preview thì không.
- [ ] **Step 2: `docs/rehearsal.md`**, danh sách thử với điện thoại thật: một iPhone Safari và một Android Chrome; mở QR bằng camera; mở link trong Zalo thấy nhắc; ghi 10 play ngoài nắng; bật chế độ máy bay, ghi, tải lại, tắt chế độ máy bay; khóa máy 2 phút rồi xem đồng hồ; nghe tiếng hết giờ; đổi máy giữa trận; người sẽ làm tài biên tự ghi một trận tập mà không được hướng dẫn, ghi lại chỗ họ khựng.
- [ ] **Step 3: Kiểm tra lần cuối** `pnpm typecheck && pnpm lint && pnpm test && pnpm build && pnpm test:e2e`; bundle API không chứa PGlite.
- [ ] **Step 4: Commit** `docs: deploy guide and rehearsal checklist`

---

## Nếu phải cắt vì gấp

Thứ tự cắt ở mục 13 của spec ứng với: công tắc từng loại stats (Task 12) → `semiFinal` (Task 6, 12) → mức Đầy đủ (Task 11, 12; giữ domain) → bảng MVP (Task 13) → `stopLate`, `stopEvery` (Task 11, 12; giữ domain).
