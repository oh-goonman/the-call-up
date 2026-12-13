# 빠진 규칙과 버그 수정 (9A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 알려진 버그 3개를 고치고, 빠진 규칙 4개(포스트시즌 개인 기록, 9월 28인, 슈퍼 투, 이동 피로)를 넣는다.

**Architecture:** 모두 기존 흐름에 붙인다. 새 저장 항목은 선택 항목이라 `SAVE_VERSION`(10)은 그대로다. 규칙 수치는 `src/career/rules.ts`에 둔다.

**Tech Stack:** Vite, TypeScript, Vitest. 런타임 의존성 없음.

**Spec:** `docs/superpowers/specs/2026-12-09-baseball-career-design.md` (198줄 이동 피로, 311줄 확장 로스터, 330줄 슈퍼 투)

## Global Constraints

- `src/sim`, `src/career`, `src/npc`, `src/llm`은 `document`, `window`, `localStorage`, `Math.random`을 쓰지 않는다.
- 새 저장 필드는 선택 항목이다. 없는 저장도 그대로 읽혀야 한다.
- 화면 문구는 한국어.
- 테스트는 대문자 드라이브 경로에서 실행한다: `Set-Location "D:\Dev\VSCode\Projects\Baseball Career Game(가칭)"` 뒤 `npm test`. 소문자 `d:`에서는 "failed to find the current suite"가 난다.
- 커밋 끝: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`

**설계 문서에 값이 없어 이 계획에서 정한 것:** 9월 콜업은 투수 1명·야수 1명(내 선수도 같은 기준). 이동 피로는 MLB에서 시차가 2시간 이상 바뀔 때 +5. 더블헤더 1명 추가는 넣지 않는다.

## Review Focus

- 9월에 콜업된 선수를 프런트가 내리거나 IL 복귀가 겹쳐도, 포스트시즌 시작 때 현역은 26명이어야 한다.
- 9월 콜업 중인 저장을 닫았다 열어도 이어져야 한다.
- 40인이 꽉 찬 구단의 콜업이 내 선수를 40인에서 빼면 안 된다.
- 슈퍼 투 대상이 0명인 해에도 정산이 끝나야 한다.
- 예전 저장(포스트시즌 기록 필드 없음)에서 기록 페이지가 열려야 한다.

---

### Task 1: 부상 중 "경기가 있는 날" 루틴 칸이 비는 버그

**Files:**
- Modify: `src/ui/format.ts`, `src/ui/screens/day.ts` (`routine`)
- Test: `tests/ui/routine.test.ts` (새 파일)

**Interfaces:**
- Produces: `routineKinds(world: World, slot: 'gameDay' | 'offDay'): MyAction['kind'][]`

원인: 선택지를 `validateAction`으로 거르는데, 부상 중에는 저장된 루틴(타격 등)이 목록에서 빠져 `select`가 빈칸이 된다.

- [ ] **Step 1: 실패하는 테스트**

```ts
import { expect, test } from 'vitest'
import { routineKinds } from '../../src/ui/format'
import { newWorld } from '../career/fixtures'

test('지금 고른 루틴은 못 하는 상태여도 목록에 남는다', () => {
  const w = newWorld(1)
  const spec = { name: '햄스트링', severity: 'minor' as const, minDays: 5, maxDays: 10 }
  w.status[w.me.playerId].injury = { name: spec.name, daysLeft: 7, spec }
  expect(routineKinds(w, 'gameDay')).toContain(w.me.routine.gameDay.kind)
  expect(routineKinds(w, 'gameDay')).toContain('rest')
  expect(routineKinds(w, 'gameDay')).not.toContain('coach')
})
```

- [ ] **Step 2:** `npx vitest run tests/ui/routine` → FAIL (`routineKinds` 없음)
- [ ] **Step 3:** `routineKinds`를 만들고 `day.ts`의 `routine`이 쓰게 한다. 조건: `coach`가 아니고, `validateAction`이 통과하거나 지금 저장된 루틴.
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5:** `git commit -m "fix: 부상 중 루틴 칸이 비는 문제"`

### Task 2: 구단 이동 뒤 부상 대화가 답 없이 "완료"가 되는 버그

**Files:**
- Modify: `src/career/chat.ts` (`chatGone`)
- Test: `tests/career/chat.test.ts`

원인: `chatGone`은 클럽이 바뀌면 모든 대화를 버린다. 부상·몸 관리 대화는 클럽과 상관없는 내 몸 이야기다.

- [ ] **Step 1: 실패하는 테스트** (`chatGone`, `queueChat`을 import에 더한다)

```ts
test('메디컬 대화는 클럽을 옮겨도 남고, 감독 대화는 사라진다', () => {
  const w = newWorld(1)
  const medical = queueChat(w, 'medical.injury', '사실'), manager = queueChat(w, 'usage.bench', '사실')
  w.me.level = w.me.level === 'MLB' ? 'AAA' : 'MLB'
  expect([chatGone(w, medical), chatGone(w, manager)]).toEqual([false, true])
})
```

- [ ] **Step 2:** `npx vitest run tests/career/chat` → FAIL (`[true, true]`)
- [ ] **Step 3:** `chatGone`에서 `chat.role === 'medical'`이면 `false`.
- [ ] **Step 4:** `npx vitest run tests/career/chat tests/career/medical tests/career/agenda` → PASS
- [ ] **Step 5:** `git commit -m "fix: 구단 이동 뒤 부상 대화 유지"`

### Task 3: 룰5 복귀에 일반 강등 대사가 붙는 버그

**Files:**
- Modify: `src/career/career.ts` (`stepDay`의 `applyFront` 콜백)
- Test: `tests/career/rule5-return.test.ts`

원인: 콜백이 `chat.line = r.line`을 항상 넣는다. 룰5 복귀 소식에는 그 대사가 없다.

- [ ] **Step 1: 실패하는 테스트.** 이 파일의 기존 복귀 상황을 만든 뒤 `w.dayIndex`를 14의 배수로 두고 `front`가 `{ move: 'demote', line: '테스트 대사' }`를 주게 해서 `stepDay`를 한 번 부른다. 확인:

```ts
const chat = w.me.chats!.find(c => c.topic === 'front.notice')!
expect(chat.facts).toContain('룰5')
expect(chat.line).toBeNull()
```

- [ ] **Step 2:** `npx vitest run tests/career/rule5-return` → FAIL (`'테스트 대사'`)
- [ ] **Step 3:** `text.includes(r.line)`일 때만 `chat.line = r.line`. `null`이면 화면이 고정 문장이나 LLM 대사를 채운다.
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5:** `git commit -m "fix: 룰5 복귀 통보 대사"`

### Task 4: 포스트시즌 개인 기록

**Files:**
- Modify: `src/career/world.ts` (`MyState.postSplits?: SeasonLine[]`), `src/career/day.ts`, `src/ui/records.ts`, `src/ui/screens/records.ts`
- Test: `tests/ui/record-rows.test.ts`

**Interfaces:**
- Produces: `recordTables(world).post: (string | number)[][]` — 열은 `['연도', '소속', ...head]`

`day.ts`의 `addSplit`은 `o.postseason`이면 `postSplits`에 쌓는다(`level`은 `'MLB'`). 정규시즌 기록(`world.stats`, `splits`)은 건드리지 않는다.

- [ ] **Step 1: 실패하는 테스트**

```ts
test('포스트시즌 기록은 따로 쌓이고 정규시즌 기록에 섞이지 않는다', () => {
  const w = newWorld(1)
  w.me.level = 'MLB'
  const id = w.me.playerId, mlb = w.clubs[clubKey(w.me.teamId, 'MLB')]
  for (const list of Object.values(w.clubs)) if (list.includes(id)) list.splice(list.indexOf(id), 1)
  mlb.push(id)
  const other = TEAMS.find(t => t.id !== w.me.teamId)!.id
  for (let i = 0; i < 10; i++) playScheduledGame(w, { level: 'MLB', home: w.me.teamId, away: other }, i * 6, { makeup: false, postseason: true })
  expect(w.stats[id]?.g ?? 0).toBe(0)
  expect(w.me.splits ?? []).toEqual([])
  expect(w.me.postSplits![0].stat.g).toBeGreaterThan(0)
  expect(recordTables(w).post).toHaveLength(1)
})
```

- [ ] **Step 2:** `npx vitest run tests/ui/record-rows` → FAIL
- [ ] **Step 3:** 저장과 표를 만든다. 화면은 `post`가 있을 때만 "포스트시즌 기록" 표를 보인다. 승·패·세이브는 그대로 표시한다.
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5:** `git commit -m "feat: 포스트시즌 개인 기록"`

### Task 5: 9월 28인 확장 로스터

**Files:**
- Modify: `src/career/roster.ts`, `src/career/career.ts`, `src/career/world.ts` (`World.expanded?: string[]`), `src/career/rules.ts`
- Test: `tests/career/september.test.ts` (새 파일)

**Interfaces:**
- Produces: `expandRosters(world): string[]` (올린 선수 id), `shrinkRosters(world): void`, `SEPTEMBER = 9`

규칙:
- `expandRosters`: 구단마다 마이너 최고 투수 1명과 야수 1명을 MLB에 올리고 40인에 넣는다. 고르는 기준은 `bestMinor`와 같되 **내 선수도 AAA에 있으면 후보**다(`bestMinor`에 `includeMe` 인자를 더한다). 올린 id를 `world.expanded`에 둔다. 내 선수면 `me.level = 'MLB'`.
- `stepDay`: `processIL` 뒤에서 `dateOfDay(world.dayIndex).month === SEPTEMBER`이고 `world.expanded`가 없으면 부른다. 내 선수가 올랐으면 `note('promotion', '확장 로스터로 콜업됐습니다')` (전환점 소식).
- `shrinkRosters`: `seedPostseason` 직전에 부른다. 구단마다 투수·야수 각각 1명을 AAA로 보낸다. `expanded`의 선수가 아직 MLB에 있으면 그 선수, 없으면 같은 종류의 IL 아닌 선수 중 overall 최저(내 선수·룰5 선수 제외). 내 선수를 보내면 `me.level = 'AAA'`. 끝나면 `delete world.expanded`.
- `rosterProblems`: `world.expanded`가 있으면 현역 수는 `ACTIVE_SIZE + 2`.

- [ ] **Step 1: 실패하는 테스트**

```ts
const active = (w: World, t: string) => w.clubs[clubKey(t, 'MLB')].filter(id => w.status[id].il === null)

test('9월에 28명이 되고 포스트시즌 전에 26명으로 돌아온다', () => {
  const w = newWorld(1)
  const called = expandRosters(w)
  expect(called.length).toBe(TEAMS.length * 2)
  expect(active(w, 'NYY')).toHaveLength(28)
  expect(rosterProblems(w)).toEqual([])
  expect(w.forty[w.me.teamId].length).toBeLessThanOrEqual(40)
  shrinkRosters(w)
  expect(active(w, 'NYY')).toHaveLength(26)
  expect(w.expanded).toBeUndefined()
  expect(rosterProblems(w)).toEqual([])
})

test('콜업한 선수가 먼저 내려갔어도 26명이 된다', () => {
  const w = newWorld(1)
  expandRosters(w)
  const id = w.expanded!.find(x => w.clubs[clubKey('NYY', 'MLB')].includes(x))!
  const mlb = w.clubs[clubKey('NYY', 'MLB')], aaa = w.clubs[clubKey('NYY', 'AAA')]
  const stay = aaa.find(x => (w.players[x].position === 'P') === (w.players[id].position === 'P'))!
  mlb[mlb.indexOf(id)] = stay; aaa[aaa.indexOf(stay)] = id
  w.forty.NYY.push(stay)
  shrinkRosters(w)
  expect(active(w, 'NYY')).toHaveLength(26)
})

test('AAA의 내 선수가 최고면 콜업된다', () => {
  const w = newWorld(1)
  const id = w.me.playerId
  for (const list of Object.values(w.clubs)) if (list.includes(id)) list.splice(list.indexOf(id), 1)
  w.clubs[clubKey(w.me.teamId, 'AAA')].push(id); w.me.level = 'AAA'
  Object.assign(w.players[id].bat, { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 })
  expect(expandRosters(w)).toContain(id)
  expect(w.me.level).toBe('MLB')
  shrinkRosters(w)
  expect(w.me.level).toBe('AAA')
})
```

- [ ] **Step 2:** `npx vitest run tests/career/september` → FAIL
- [ ] **Step 3:** 위 규칙대로 구현한다.
- [ ] **Step 4:** `npm test` → 전부 PASS. `rosterProblems`를 26으로 가정한 기존 시즌 테스트가 있으면 `expanded` 조건으로 맞춘다.
- [ ] **Step 5:** `git commit -m "feat: 9월 28인 확장 로스터"`

### Task 6: 슈퍼 투

**Files:**
- Modify: `src/career/roster.ts`, `src/career/contracts.ts` (71~86줄), `src/career/choices.ts` (27줄), `src/career/rules.ts`
- Test: `tests/career/super-two.test.ts` (새 파일)

**Interfaces:**
- Produces: `SUPER_TWO_SHARE = 0.22`, `arbEligible(world: World, id: string): boolean`

`arbEligible`: 서비스 3년 이상이면 참. 2년이면, 40인 선수 중 서비스 2년차 전원의 `mlbDays`를 내림차순으로 놓고 상위 `ceil(n * 0.22)`번째 값 이상일 때 참. 정산에서 `ARB_FACTOR` 색인은 `Math.max(0, svc - ARB_MIN_SERVICE)`. 연장 요청 조건(`my-contract.ts`)과 FA 자격은 바꾸지 않는다.

- [ ] **Step 1: 실패하는 테스트**

```ts
test('2년차 상위 22%만 한 해 일찍 연봉 조정 대상이다', () => {
  const w = newWorld(1)
  const ids = TEAMS.flatMap(t => w.forty[t.id])
  for (const id of ids) w.status[id].mlbDays = 0
  const two = ids.slice(0, 100)
  two.forEach((id, i) => { w.status[id].mlbDays = 2 * SERVICE_DAYS_PER_YEAR + i })
  expect(two.filter(id => arbEligible(w, id))).toHaveLength(22)
  expect(arbEligible(w, two[99])).toBe(true)
  expect(arbEligible(w, two[0])).toBe(false)
  w.status[two[0]].mlbDays = 3 * SERVICE_DAYS_PER_YEAR
  expect(arbEligible(w, two[0])).toBe(true)
})
```

- [ ] **Step 2:** `npx vitest run tests/career/super-two` → FAIL
- [ ] **Step 3:** 구현하고 `contracts.ts`의 `svc < ARB_MIN_SERVICE` 두 곳과 `choices.ts`의 `svc >= ARB_MIN_SERVICE`를 `arbEligible`로 바꾼다. `settleContracts`는 선수마다 다시 계산하지 말고 정산 시작 때 한 번 대상을 구한다.
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5:** `git commit -m "feat: 슈퍼 투"`

### Task 7: 이동 피로

**Files:**
- Modify: `src/data/teams.ts` (팀에 `tz`), `src/career/schedule.ts`, `src/career/day.ts`, `src/career/rules.ts`
- Test: `tests/career/travel.test.ts` (새 파일)

**Interfaces:**
- Produces: `travelHours(schedule: ScheduleDay[], day: number, teamId: string): number` — 그날 MLB 경기장과 직전 MLB 경기장의 시차. 어느 쪽이 없으면 0. `TRAVEL_FATIGUE = 5`, `TRAVEL_MIN_HOURS = 2`

`tz`(동부 0): 0 = BAL BOS NYY TB TOR CLE DET ATL MIA NYM PHI WSH CIN PIT / 1 = CWS KC MIN HOU TEX CHC MIL STL / 2 = COL ARI / 3 = ATH LAA SEA LAD SD SF.

`playDay`에서 그날 MLB 경기를 하기 전에, `travelHours >= TRAVEL_MIN_HOURS`인 팀의 MLB 클럽 선수 피로에 `TRAVEL_FATIGUE`를 더한다(최대 100, 하루 한 번). 마이너와 포스트시즌은 적용하지 않는다. 난수를 쓰지 않는다.

- [ ] **Step 1: 실패하는 테스트**

```ts
const day = (home: string, away: string): ScheduleDay => ({ kind: 'game', month: 4, dom: 1, games: [{ level: 'MLB', home, away }] })
const off: ScheduleDay = { kind: 'off', month: 4, dom: 2, games: [] }

test('직전 경기장과의 시차', () => {
  const s = [day('NYY', 'BOS'), off, day('LAD', 'NYY')]
  expect(travelHours(s, 2, 'NYY')).toBe(3)
  expect(travelHours(s, 2, 'LAD')).toBe(0)
  expect(travelHours(s, 0, 'NYY')).toBe(0)
})
```

`playDay` 확인: `w.schedule`의 0일·1일을 위 모양으로 바꾸고, 원정 팀 MLB의 쉬는 벤치 선수 피로를 0으로 둔 뒤 1일을 `playDay` → 그 팀 선수 전원이 `TRAVEL_FATIGUE` 이상 늘었던 흔적이 있어야 한다(뛰지 않은 선수는 하루 끝 회복으로 0이 되므로, 검사는 뛴 선수의 피로를 이동 없는 같은 시드 경기와 비교한다).

- [ ] **Step 2:** `npx vitest run tests/career/travel` → FAIL
- [ ] **Step 3:** 구현한다.
- [ ] **Step 4:** `npm test` → PASS. 보정 테스트가 벗어나면 수치를 바꾸지 말고 보고한다.
- [ ] **Step 5:** `git commit -m "feat: 시차 이동 피로"`
