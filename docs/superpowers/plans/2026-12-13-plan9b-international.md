# 국제전 (9B) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 비시즌에 WBC와 프리미어12가 열리고, 뽑히면 하루씩 경기를 치른다.

**Architecture:** 대회 상태는 `world.intl`(선택 항목)에 두고 `phase`는 `'offseason'` 그대로다. 대표팀은 `world.clubs`에 넣지 않고 id 목록으로 `buildSideFrom` + `simulateGame`을 쓴다(올스타전과 같은 방식). 하루 화면은 기존 일정(agenda)을 그대로 쓴다.

**Tech Stack:** Vite, TypeScript, Vitest. 런타임 의존성 없음.

**Spec:** `docs/superpowers/specs/2026-12-13-international-design.md`

**선행:** 9A. (9A의 `recordTables` 변경 위에서 작업한다.)

## Global Constraints

- 참가국 8: USA, DOM, VEN, JPN, KOR, MEX, PUR, CUB. 내 국적이 없으면 CUB 자리에.
- 프리미어12: `world.year` 2027부터 4년마다, `offseasonWeek === 1` 진행 직전, 40인 선수 제외.
- WBC: `world.year` 2029부터 4년마다(2030 시즌 전), `offseasonWeek === 5` 진행 직전.
- 인기도: 참가 +3, 거절 -2, 준우승 +4, 우승 +8. 0~100.
- WBC 참가자는 피로 30으로 시즌 시작. 프리미어12 부상은 120일 줄인다.
- 국제전 성적은 `world.stats`, `standings`, `me.log`, `me.splits`, 서비스 타임에 넣지 않는다.
- 대표팀의 팀 id는 `intl-<국적>`. 국적 코드 `COL`이 콜로라도와 겹치므로 코드를 그대로 쓰지 않는다.
- `src/career`는 `Math.random`, DOM을 쓰지 않는다. 난수는 `worldRng(world)`.
- 새 저장 필드는 선택 항목. `SAVE_VERSION` 그대로.
- 테스트는 대문자 드라이브 경로에서 `npm test`.
- 커밋 끝: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`

## Review Focus

- 대회 도중 저장하고 다시 열면 같은 날에서 이어진다.
- 임시 선수가 대회 뒤에 `world.players`, `world.status`에 남지 않는다.
- 내 선수가 부상 중이거나 FA·은퇴 상태일 때 대회가 게임을 멈추게 하지 않는다.
- 대회 뒤 구단 선수의 피로·등판 가능일이 다음 시즌을 막지 않는다.
- LLM이 꺼져 있거나 실패해도 대회가 끝까지 진행된다.

---

### Task 1: 일정과 대표 선발

**Files:**
- Create: `src/career/intl/roster.ts`
- Modify: `src/career/rules.ts`, `src/career/generate.ts`(필요 시)
- Test: `tests/career/intl-roster.test.ts`

**Interfaces:**
- Produces:

```ts
export type Tournament = 'wbc' | 'premier12'
export function dueTournament(world: World): Tournament | null   // 지금 비시즌 주에 열려야 하면
export function nationsFor(mine: Nationality): Nationality[]     // 8개
export function selectRosters(world: World, kind: Tournament): { rosters: Partial<Record<Nationality, string[]>>; temps: string[] }
```

`selectRosters`: 나라마다 `HITTER_SLOTS` 포지션 순서대로 overall(+올 시즌 `perfBonus`) 최고를 뽑고, 투수 `PITCHER_COUNT`명을 뽑는다. 부상자 제외, 은퇴 선수 제외, 프리미어12는 모든 구단 `forty` 선수 제외. 모자란 자리는 `generatePlayer(worldRng(world), { level: 'AA', position, nationality, usedNames })`로 만들어 `world.players`와 `world.status`(`freshStatus()`)에 넣고 id를 `temps`에 담는다.

- [ ] **Step 1: 실패하는 테스트**

```ts
const offseason = (year: number, week: number) => { const w = newWorld(1); w.phase = 'offseason'; w.year = year; w.offseasonWeek = week; return w }

test('열리는 해와 주', () => {
  expect(dueTournament(offseason(2027, 1))).toBe('premier12')
  expect(dueTournament(offseason(2031, 1))).toBe('premier12')
  expect(dueTournament(offseason(2029, 5))).toBe('wbc')
  expect(dueTournament(offseason(2028, 1))).toBeNull()
  expect(dueTournament(offseason(2027, 2))).toBeNull()
})
test('내 국적이 빠져 있으면 쿠바 자리에', () => {
  expect(nationsFor('KOR')).toContain('CUB')
  expect(nationsFor('CAN')).toContain('CAN')
  expect(nationsFor('CAN')).not.toContain('CUB')
  expect(nationsFor('CAN')).toHaveLength(8)
})
test('모든 나라가 채워지고 프리미어12는 40인을 뺀다', () => {
  const w = offseason(2027, 1)
  const { rosters, temps } = selectRosters(w, 'premier12')
  const forty = new Set(TEAMS.flatMap(t => w.forty[t.id]))
  for (const ids of Object.values(rosters)) {
    expect(ids).toHaveLength(HITTER_SLOTS.length + PITCHER_COUNT)
    expect(new Set(ids).size).toBe(ids!.length)
    expect(ids!.some(id => forty.has(id))).toBe(false)
    expect(ids!.filter(id => w.players[id].position === 'P')).toHaveLength(PITCHER_COUNT)
  }
  for (const id of temps) expect(w.status[id]).toBeDefined()
})
```

- [ ] **Step 2:** `npx vitest run tests/career/intl-roster` → FAIL
- [ ] **Step 3:** 구현한다.
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5:** `git commit -m "feat: 국제전 일정과 대표 선발"`

### Task 2: 대회 진행

**Files:**
- Create: `src/career/intl/tournament.ts`
- Modify: `src/career/day.ts` (경기 뒤 처리 분리), `src/career/lineup.ts` (`managerOptions`, `applyManagerCall`에 선수 목록 인자), `src/career/world.ts`, `src/career/roster.ts` (`rosterProblems`)
- Test: `tests/career/intl-tournament.test.ts`

**Interfaces:**
- Consumes: Task 1
- Produces:

```ts
export type IntlGame = { home: Nationality; away: Nationality; runs?: [home: number, away: number] }
export type IntlState = {
  kind: Tournament; year: number; day: number           // day: 0부터
  stage: 'invite' | 'play'; nations: Nationality[]; groups: [Nationality[], Nationality[]]
  rosters: Partial<Record<Nationality, string[]>>; temps: string[]
  games: IntlGame[][]                                   // games[day]
  champion: Nationality | null; runnerUp: Nationality | null
  stat: StatLine                                        // 내 국제전 성적
}
export type IntlRecord = { year: number; kind: Tournament; nation: Nationality; result: 'champion' | 'runnerUp' | 'semi' | 'group'; stat: StatLine }
export function createTournament(world: World, kind: Tournament): IntlState        // world.intl에 넣는다
export function playIntlDay(world: World, o?: { call?: ManagerCall; mySide?: SideSnapshot }): { finished: boolean; myGame: MyGameReport | null }
export function endTournament(world: World): void       // me.intl 추가, temps 삭제, delete world.intl
export const intlSideIds: (world: World) => string[]    // 내 대표팀 선수 id
```

- `World.intl?: IntlState`, `MyState.intl?: IntlRecord[]`
- 조는 `worldRng`로 섞어 4팀씩. 0~2일은 조별 리그, 3일은 4강(1조 1위–2조 2위, 2조 1위–1조 2위), 4일은 결승. 순위는 승 → 득실차 → 추첨.
- `day.ts`의 `playScheduledGame`에서 경기 뒤 피로·등판 가능일·부상 반영 부분을 `afterGame(world, result, starterPitchers, day)`로 빼고 함께 쓴다. 동작은 바꾸지 않는다.
- `managerOptions(world, side, day, ids?)`, `applyManagerCall(world, side, day, call, ids?)`: `ids`가 있으면 `world.clubs`에서 클럽을 찾지 않고 이것을 쓴다. 대표팀은 반드시 `ids`를 넘긴다(안 넘기면 소속 구단 선발진이 섞인다).
- 경기는 `INDOOR`, `postseason: false`. `world.stats`, `standings`에 쓰지 않는다. 내 기록만 `state.stat`에 더한다.
- `rosterProblems`의 "클럽과 풀 어디에도 없음" 검사는 `world.intl.temps`를 건너뛴다.

- [ ] **Step 1: 실패하는 테스트**

```ts
const start = () => { const w = newWorld(1); w.phase = 'offseason'; w.year = 2027; w.offseasonWeek = 1; createTournament(w, 'premier12'); w.intl!.stage = 'play'; return w }
const finish = (w: World) => { while (!playIntlDay(w).finished); }

test('5일 만에 우승팀이 정해지고 시즌 기록은 그대로다', () => {
  const w = start()
  const before = JSON.stringify([w.stats, w.standings, w.me.splits])
  finish(w)
  expect(w.intl!.games.map(d => d.length)).toEqual([4, 4, 4, 2, 1])
  expect(w.intl!.champion).not.toBeNull()
  expect(JSON.stringify([w.stats, w.standings, w.me.splits])).toBe(before)
})
test('끝나면 임시 선수와 상태가 지워지고 기록이 남는다', () => {
  const w = start(); const temps = [...w.intl!.temps]
  finish(w); endTournament(w)
  expect(w.intl).toBeUndefined()
  for (const id of temps) { expect(w.players[id]).toBeUndefined(); expect(w.status[id]).toBeUndefined() }
  expect(rosterProblems(w)).toEqual([])
})
test('같은 시드는 같은 결과', () => {
  const a = start(), b = start(); finish(a); finish(b)
  expect(a.intl!.games).toEqual(b.intl!.games)
})
test('저장하고 열어도 이어진다', () => {
  const w = start(); playIntlDay(w)
  const r = fromJson(toJson(w))
  expect(r.ok && r.world.intl!.day).toBe(1)
})
```

`endTournament`는 참가하지 않은(`rosters`에 내가 없거나 거절한) 대회면 `me.intl`에 추가하지 않는다.

- [ ] **Step 2:** `npx vitest run tests/career/intl-tournament` → FAIL
- [ ] **Step 3:** 구현한다.
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5:** `git commit -m "feat: 국제전 대회 진행"`

### Task 3: 비시즌 연결과 참가 선택

**Files:**
- Modify: `src/career/offseason.ts` (`advanceWeek`, `startNextSeason`)
- Create: `src/career/intl/offseason.ts`
- Test: `tests/career/intl-offseason.test.ts`

**Interfaces:**
- Produces: `respondIntl(world: World, join: boolean): CareerEvent[]`, `concludeIntl(world: World): CareerEvent[]`(남은 경기를 모두 치르고 효과·소식을 반영한 뒤 `endTournament`)

동작:
- `advanceWeek` 첫 줄에서: `world.intl`이 있으면 `[]` 반환(주를 넘기지 않는다). `dueTournament`가 있고 이번 해 그 대회를 아직 안 했으면 `createTournament`.
  - 내가 뽑혔으면 `stage: 'invite'`로 두고 `'대표팀에 발탁됐습니다'` 이벤트를 돌려주고 끝낸다.
  - 아니면(또는 은퇴) `concludeIntl`하고 그 주를 이어서 진행한다.
- 같은 대회를 두 번 만들지 않게 `world.intlDone?: string`(`"2027:premier12"`)을 둔다.
- `respondIntl(true)`: 인기도 +3, `stage: 'play'`, 대표 선수 피로 0, 전환점 소식 `"<나라> 대표팀에 발탁됐습니다"`. `false`: 인기도 -2, `concludeIntl`.
- `concludeIntl`: 참가했으면 우승 +8 / 준우승 +4와 전환점 소식. 참가하지 않았으면 `"<대회> 우승: <나라>"` 소식만(전환점 아님).
- 참가한 WBC면 `startNextSeason`이 피로를 0으로 만든 **뒤에** 내 피로를 30으로 둔다(`world.intlTired?: true`로 넘긴다).
- 참가한 프리미어12에서 다쳤으면 `daysLeft`에서 120을 빼고 0 이하면 부상을 없앤다.

- [ ] **Step 1: 실패하는 테스트** (`ruleDecisions` 사용)

```ts
const at = (week: number, year = 2027) => { const w = newWorld(1); w.phase = 'offseason'; w.year = year; w.offseasonWeek = week; return w }
/** 내 선수를 반드시 뽑히게 한다 */
const star = (w: World) => { Object.assign(w.players[w.me.playerId].bat, { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 }); w.forty[w.me.teamId] = w.forty[w.me.teamId].filter(id => id !== w.me.playerId) }

test('뽑히면 답하기 전에는 주가 넘어가지 않는다', async () => {
  const w = at(1); star(w)
  await advanceWeek(w, ruleDecisions)
  expect([w.offseasonWeek, w.intl?.stage]).toEqual([1, 'invite'])
  await advanceWeek(w, ruleDecisions)
  expect(w.offseasonWeek).toBe(1)
})
test('거절하면 인기도 -2, 대회는 뒤에서 끝나고 비시즌이 이어진다', async () => {
  const w = at(1); star(w); await advanceWeek(w, ruleDecisions)
  const pop = w.me.popularity
  respondIntl(w, false)
  expect([w.me.popularity, w.intl, w.me.intl ?? []]).toEqual([pop - 2, undefined, []])
  await advanceWeek(w, ruleDecisions)
  expect(w.offseasonWeek).toBe(2)
})
test('WBC에 참가하면 피로 30으로 시즌을 시작한다', async () => {
  const w = at(5, 2029); star(w)
  await advanceWeek(w, ruleDecisions); respondIntl(w, true); concludeIntl(w)
  await advanceWeek(w, ruleDecisions)
  expect([w.year, w.phase, w.status[w.me.playerId].fatigue]).toEqual([2030, 'season', 30])
})
test('대회가 없는 해는 그대로다', async () => {
  const w = at(1, 2028); await advanceWeek(w, ruleDecisions)
  expect(w.offseasonWeek).toBe(2)
})
```

- [ ] **Step 2:** `npx vitest run tests/career/intl-offseason` → FAIL
- [ ] **Step 3:** 구현한다.
- [ ] **Step 4:** `npm test` → PASS. 비시즌 여러 해를 돌리는 기존 테스트가 발탁에서 멈추면, 그 테스트의 진행 도우미가 `respondIntl(w, false)`를 부르게 한다.
- [ ] **Step 5:** `git commit -m "feat: 비시즌 국제전 발탁"`

### Task 4: 대회의 하루

**Files:**
- Modify: `src/career/agenda.ts`, `src/career/career.ts` (`askLineup`), `src/career/decisions.ts` (`LineupCtx.npcTeam?`), `src/npc/decisions.ts`
- Test: `tests/career/intl-agenda.test.ts`

**Interfaces:**
- Consumes: Task 2·3
- Produces: `openDay`, `chooseTraining`, `runDay`, `canNextDay`, `nextDay`가 `world.intl?.stage === 'play'`일 때 대회 하루를 다룬다. `finishIntl(world, decisions): Promise<CareerEvent[]>`(대회 끝까지, 내가 다치면 멈춘다)

- 아침: 팀 미팅(대표팀 감독 대사 + 타순·포지션, 상대 나라) → 훈련. 대화·트레이드·계약 항목은 만들지 않는다.
- `askLineup`: 대회 중이면 `buildSideFrom(world, intlSideIds(world), 'intl-<국적>', day)`를 쓰고, `LineupCtx.npcTeam = 'intl-<국적>'`. `createNpcDecisions.lineup`은 `buildRequest(..., ctx.npcTeam)`으로 그 감독의 이름·기억을 보낸다. `npcOf(world, 'manager', 'intl-KOR')`이 이름을 만드는지 먼저 확인한다.
- 저녁: `tone`이 있으면 `decisions.media`와 `media.interview` 대화(`ctx.good`), 부상이면 메디컬. 감독(구단) 신뢰도는 바꾸지 않는다.
- 내가 부상 중이면 훈련 대신 메디컬 안내만 두고 경기는 벤치 밖에서 진행한다.
- 탈락했거나 결승이 끝난 날의 `nextDay`는 `concludeIntl`을 부른다.

- [ ] **Step 1: 실패하는 테스트**

```ts
test('발탁 뒤 하루: 미팅·훈련·경기, 5일 안에 비시즌으로 돌아온다', async () => {
  const w = await invited()   // Task 3의 at(1)+star+advanceWeek+respondIntl(true)
  const trust = npcOf(w, 'manager').trust
  const a = await openDay(w, ruleDecisions)
  expect(a.items.map(i => i.kind)).toEqual(['meeting', 'training', 'game'])
  for (let i = 0; i < 5 && w.intl; i++) {
    await openDay(w, ruleDecisions)
    await playOneIntlDay(w)   // 확인·휴식 선택·runDay·남은 항목 처리·nextDay
  }
  expect([w.intl, w.phase, w.offseasonWeek]).toEqual([undefined, 'offseason', 1])
  expect(npcOf(w, 'manager').trust).toBe(trust)
  expect(w.me.intl).toHaveLength(1)
})
test('대회 끝까지는 LLM 없이도 끝난다', async () => {
  const w = await invited()
  await finishIntl(w, ruleDecisions)
  expect(w.intl?.stage === 'play' ? w.status[w.me.playerId].injury : null).toBeDefined()
})
```

`invited`와 `playOneIntlDay`는 이 테스트 파일에 둔다.

- [ ] **Step 2:** `npx vitest run tests/career/intl-agenda` → FAIL
- [ ] **Step 3:** 구현한다.
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5:** `git commit -m "feat: 국제전 하루 일정"`

### Task 5: 화면

**Files:**
- Modify: `src/ui/screens/day.ts`, `src/ui/app.ts`, `src/ui/format.ts`, `src/ui/records.ts`, `src/ui/screens/records.ts`
- Test: `tests/ui/intl.test.ts`

**Interfaces:**
- Produces: `intlHeader(world): string | null`(예: `11월 12일 · 프리미어12 · 3일차`), `recordTables(world).intl: (string | number)[][]` — 열 `['연도', '대회', '나라', '성적', ...head]`

- 비시즌 화면: `stage === 'invite'`면 발탁 안내와 **참가 / 거절** 버튼만 보이고 "한 주 진행"은 끈다.
- 대회 중: 제목을 `intlHeader`로, 기존 일정 화면을 쓰고 "대회 끝까지" 버튼을 둔다. "빠르게 넘기기"와 루틴은 숨긴다.
- 날짜: 프리미어12는 11월 10일 + day, WBC는 3월 8일 + day.
- 기록 페이지: `intl`이 있을 때만 "국제전" 표. 성적 표기는 우승 / 준우승 / 4강 / 조별 탈락.

- [ ] **Step 1: 실패하는 테스트**

```ts
test('대회 제목과 국제전 기록 줄', () => {
  const w = newWorld(1)
  expect(intlHeader(w)).toBeNull()
  w.me.intl = [{ year: 2027, kind: 'premier12', nation: 'KOR', result: 'runnerUp', stat: emptyStat() }]
  const row = recordTables(w).intl[0]
  expect(row.slice(0, 4)).toEqual([2027, '프리미어12', '한국', '준우승'])
  createTournament(Object.assign(w, { phase: 'offseason', offseasonWeek: 1 }), 'premier12')
  w.intl!.stage = 'play'; w.intl!.day = 2
  expect(intlHeader(w)).toBe('11월 12일 · 프리미어12 · 3일차')
})
```

- [ ] **Step 2:** `npx vitest run tests/ui/intl` → FAIL
- [ ] **Step 3:** 구현한다.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5:** 브라우저 확인: 개발 서버에서 저장 파일을 2027 비시즌 1주차로 만들어 발탁 → 참가 → 하루 진행 → "대회 끝까지" → 기록 페이지. LLM은 설정에서 끈다.
- [ ] **Step 6:** `git commit -m "feat: 국제전 화면"`
