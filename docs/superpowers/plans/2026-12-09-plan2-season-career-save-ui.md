# 계획 2: 시즌·커리어·저장·화면 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 내 선수 한 명이 입단부터 은퇴까지 하루 단위로 시즌을 보내는 게임을 브라우저에서 돌린다: 리그 전체 생성, 일정·날씨·우천 재편성, 하루 루프(훈련·피로·부상), 포지션 변경·확대, 성장·노쇠·은퇴, 올스타전·포스트시즌·시상, 빠르게 넘기기, 비시즌 주 진행, 저장, 화면.

**Architecture:** `src/career/**`는 계획 1의 `src/sim/**` 위에 얹는 순수 TypeScript 모듈이다. 모든 상태는 변경 가능한 `World` 객체 하나에 있고, 랜덤은 `World`에 상태가 저장되는 RNG 하나(`worldRng`)와 날짜로 정해지는 날씨(`weatherFor`)뿐이다. NPC가 맡을 결정은 `Decisions` 인터페이스(Promise 반환) 뒤에 두고 이 계획에서는 규칙 구현(`ruleDecisions`)만 만든다. 화면은 DOM 직접 조작이며, 테스트할 로직은 `src/ui/format.ts`와 뷰 모델 함수로 뺀다.

**Tech Stack:** Vite, TypeScript(strict), Vitest, Node 24. 런타임 의존성 없음.

**Spec:** `docs/superpowers/specs/2026-12-09-baseball-career-design.md` (3·4·5절 포지션, 6절 표시, 7·8절, 13·14·16·17절)

**전체 계획 순서:** 1 기반·경기 엔진(완료) → 2 시즌·커리어·저장·화면(이 문서) → 3 NPC·LLM → 4 명단·이적시장·계약·협상·트레이드·구단 AI → 5 2단계 제도.

## 범위

**포함:** 리그 생성, 일정(이동일·우천 재편성·더블헤더), 날씨, 하루 루프, 훈련·피로·컨디션·부상, 포지션 변경·확대·연습 포지션, 성장·노쇠·은퇴·신인 보충, 올스타전, 포스트시즌(12팀), 시상, 빠르게 넘기기, 비시즌 주 진행(계약 제외), 저장·파일 백업, 화면 1~6과 설정의 파일 내보내기·불러오기.

**제외(후속 계획):** NPC 신뢰도·기억·LLM·에이전트(계획 3), 40인·26인 명단 제도·옵션·IL·DFA·계약·협상·트레이드·구단 운영 AI·드래프트(계획 4), 2단계 제도(계획 5).

**계획 4가 교체하는 임시 규칙(이 계획에서 정함):**
- 모든 구단·모든 레벨의 명단은 26명(투수 13, 야수 13)으로 고정한다.
- AI 선수의 레벨 이동은 비시즌에 한 번(`rebalanceOrg`)뿐이다. 시즌 중 이동은 내 선수만(프런트 규칙).
- 드래프트 대신 은퇴로 빈 자리를 루키 레벨 신인으로 채운다.
- 부상자는 명단에 남고 결장만 한다(IL 없음). 서비스 타임·연봉·계약 없음. 은퇴는 내가 고르거나(나이·능력치 기준) 규칙으로 강제된다.
- 일정은 구단 간 균형(지구 경기 수)을 맞추지 않는다. 시리즈마다 무작위로 짝을 짓는다.
- 시리즈 마지막 날 우천 재편성은 다음 이동일에 한다. 재편성할 날이 없으면 취소한다(경기 수가 162보다 약간 적을 수 있다).

## Global Constraints

- 런타임 의존성 0개, 개발 의존성은 `vite`, `typescript`, `vitest`만(jsdom 금지).
- TypeScript `strict: true`. 화면에 나오는 문자열은 한국어.
- `src/sim/**`, `src/career/**`는 `document`, `window`, `localStorage`, `fetch`, `src/llm/**`, `src/ui/**`를 참조하지 않는다. `src/sim/**`은 `src/career/**`를 import하지 않는다.
- `localStorage`는 `src/save.ts`(주입 가능한 `KeyValueStore`)와 `src/main.ts`에서만 쓴다.
- 랜덤은 `worldRng(world)`(상태가 `world.rngState`에 항상 반영됨) 또는 `hashSeed(...)`로 만든 `Rng`만. `Math.random()` 금지.
- 계획 1의 `calibration` 테스트(`tests/sim/calibration.test.ts`: 경기당 득점 4.1~4.9 등)는 어느 Task 뒤에도 통과해야 한다.
- 능력치는 정수 1~99. 시즌 날짜는 3월 27일(개막, `dayIndex` 0)부터이고 달은 3~11만 쓴다.
- `World`는 JSON으로 저장된다: 함수·`Map`·`Set`·`undefined`·순환 참조를 넣지 않는다. 단 `schedule`만 예외로 저장하지 않고 `scheduleSeed`로 다시 만든다.
- 모든 `Decisions` 메서드는 `Promise`를 돌려준다. 하루 진행 함수(`stepDay`, `fastForward`, `advanceWeek`)는 `async`다.
- 리그 평균 상수·CBA 숫자는 이 계획에서 새로 정하지 않는다(계획 4).

## Review Focus

1. 부상·휴식으로 특정 포지션 선수나 투수가 한 명도 없는 팀 → 라인업은 항상 9명, 선발투수 1명이 정해져 경기가 정상 종료. Task 4에 테스트.
2. 저장 → 불러오기 → 이어하기 → 같은 선택이면 같은 결과, 저장 문자열이 브라우저 한도 안, 버전이 다르면 안내. Task 12에 테스트.
3. 시즌 마지막 날·포스트시즌 탈락·내 선수 부상·은퇴 경계에서 빠르게 넘기기가 멈추지 않거나 무한 반복 → 모든 모드가 유한 일수 안에 끝남. Task 11에 테스트.
4. 우천 취소 연쇄(더블헤더, 재편성할 날이 없음) → 한 팀이 하루 3경기 이상 하지 않고 시즌 경기 수가 162를 넘지 않음. Task 5에 테스트.
5. 선수 종류와 맞지 않는 행동(투수에게 타격 훈련, 야수에게 투구 훈련, 부상 중 훈련, 투수의 포지션 변경) → 거부되고 상태가 바뀌지 않음. Task 6·7에 테스트.

## 파일 구조

```
src/sim/rng.ts            + hashSeed
src/sim/types.ts          + ELIGIBLE_SKILL
src/sim/game.ts           수정(Task 1)
src/career/rules.ts       시즌·구단 구성 상수
src/career/schedule.ts    달력, 일정, 날씨, 재편성
src/career/overall.ts     종합 능력치·가치 함수
src/career/world.ts       World 타입, 생성, worldRng
src/career/lineup.ts      구단 라인업·로테이션·불펜
src/career/status.ts      피로·컨디션·부상·투수 휴식
src/career/day.ts         하루 경기 진행
src/career/decisions.ts   Decisions 인터페이스 + 규칙 구현
src/career/training.ts    내 행동(훈련·휴식·코치)
src/career/positions.ts   포지션 변경·확대
src/career/growth.ts      성장·노쇠·은퇴·신인
src/career/awards.ts      올스타전·시상
src/career/postseason.ts  포스트시즌
src/career/career.ts      진행 상태 머신, 빠르게 넘기기, 승격·강등, 비시즌
src/save.ts               저장·불러오기·파일
src/ui/format.ts          표시 문자열
src/ui/*.ts               화면
src/main.ts               시작
tests/career/*.test.ts, tests/ui/*.test.ts, tests/save.test.ts
```

---

### Task 1: 계획 1 후속 수정(승계 주자, 몸에 맞는 볼, 대타 자격, 입력 검증)

**Files:**
- Modify: `src/sim/game.ts`, `src/sim/types.ts`, `src/career/generate.ts`
- Test: `tests/sim/game-rules.test.ts`, `tests/career/generate.test.ts`

**Interfaces:**
- Consumes: 계획 1 전체
- Produces:
  - `src/sim/types.ts`: `export const ELIGIBLE_SKILL = 70` (generate.ts는 `export { ELIGIBLE_SKILL } from '../sim/types'`로 다시 내보낸다)
  - `game.ts`: `PitchingLine`에 `hbp: number` 추가. `export function canPlayAt(p: Player, pos: Exclude<Position, 'P'>): boolean` — `pos === 'DH'`이거나 `(p.posSkill?.[pos] ?? 0) >= ELIGIBLE_SKILL`
  - `game.ts`: `export function chargedPitcher(charged: Map<string, Player>, runner: Player, current: Player): Player` — 주자를 내보낸 투수(없으면 현재 투수)

**규칙:**
- 득점한 주자의 실점은 그 주자를 내보낸 투수에게 기록한다. 타자가 볼넷·몸에 맞는 볼·안타로 출루하면 그 시점의 투수가 책임 투수가 된다. 연장 자동 주자는 그 이닝 시작 때 마운드에 있는 투수 책임. 대주자는 교체된 주자의 책임 투수를 이어받는다. 현재 투수의 `pitcherRuns`(선발 실점 한계 판정)는 책임 투수가 현재 투수일 때만 오른다.
- 몸에 맞는 볼은 `pitching[id].hbp`에 기록한다(기존 `PitchingLine` 생성부 두 곳에 `hbp: 0` 추가).
- 대타는 `canPlayAt(후보, 그 타순의 수비 위치)`인 후보만 쓴다(지명타자 자리는 누구나).
- `createMyPlayer`는 입력을 검증한다: 이름 공백 제외 1~30자, 나이 16~40 정수, 키 150~220, 몸무게 45~170, 모두 유한한 수. 어기면 `Error`(메시지에 `이름`·`나이`·`키`·`몸무게` 중 해당 낱말).

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('chargedPitcher: 내보낸 투수가 있으면 그 투수, 없으면 현재 투수', () => {
  const [a, b, runner] = [0, 1, 2].map(() => generatePlayer(createRng(5), { level: 'MLB', position: 'P' }))
  const m = new Map<string, Player>([[runner.id, a]])
  expect(chargedPitcher(m, runner, b)).toBe(a)
  expect(chargedPitcher(new Map(), runner, b)).toBe(b)
})
test('자격 없는 대타는 쓰지 않는다', () => {
  // 지명타자는 강한 타자로 고정, 벤치 1명은 최강 타자인데 모든 수비 위치 숙련도 0
  // pinch.fromInning 1, maxRunDiff 99, hitterIds=[벤치]
  // 300경기에서 벤치 선수의 타석(batting[id]?.pa)이 한 번도 없다. 숙련도를 모두 100으로 바꾸면 1경기 이상 나온다.
})
test('몸에 맞는 볼은 투수 기록에 남는다', () => { /* 200경기 합계: sum(pitching.hbp) === sum(batting.hbp of the opposing side) */ })
test.each([['이름', { name: '  ' }], ['나이', { age: 15 }], ['키', { heightCm: NaN }], ['몸무게', { weightKg: 0 }]])('입력 오류: %s', (word, patch) => {
  expect(() => createMyPlayer(createRng(1), { ...validInput, ...patch }, 'A')).toThrow(word)
})
```
기존 "팀 득점 = 상대 투수 실점 합" 테스트(계획 1 Task 8)는 그대로 통과해야 한다.

- [ ] **Step 2: 실행해서 실패 확인** — Run: `npx vitest run tests/sim/game-rules.test.ts tests/career/generate.test.ts` — Expected: 새 테스트 실패(함수 없음·값 없음).
- [ ] **Step 3: 구현** — 위 규칙대로 `game.ts`(책임 투수 맵 `charged: Map<string, Player>`을 경기 안에서 유지, `score()`가 `chargedPitcher`로 실점을 기록), `types.ts`, `generate.ts`를 고친다.
- [ ] **Step 4: 전체 테스트와 타입 검사** — Run: `npm test && npx tsc --noEmit` — Expected: 전부 통과(`calibration` 포함). 득점이 4.1~4.9를 벗어나면 Task 1의 변경 때문이므로 원인을 먼저 확인한다.
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "fix: 승계 주자 책임 투수, 몸에 맞는 볼 기록, 대타 수비 자격, 선수 입력 검증"`

---

### Task 2: 달력·일정·날씨

**Files:**
- Create: `src/career/rules.ts`, `src/career/schedule.ts`
- Modify: `src/sim/rng.ts` (`hashSeed` 추가)
- Test: `tests/career/schedule.test.ts`, `tests/sim/rng.test.ts`

**Interfaces:**
- Consumes: `Rng`, `createRng`, `randInt`, `TEAMS`, `Level`, `rollWeather`, `Weather`
- Produces:
  - `rng.ts`: `hashSeed(...parts: (string | number)[]): number` — 같은 입력이면 같은 uint32, 다른 입력이면 (거의) 다른 값
  - `rules.ts`: `SEASON_START = { month: 3, day: 27 }`, `GAMES_PER_LEVEL: Record<Level, number> = { MLB: 162, AAA: 150, AA: 138, 'A+': 120, A: 120, ROK: 60 }`, `SERIES_LEN = 3`, `SERIES_COUNT = 54`, `ROK_FIRST_SERIES = 18`, `ALLSTAR_AFTER_SERIES = 31`, `isTravelAfter(k: number): boolean` (`k % 5 === 1 || k % 5 === 3`), `ROSTER_SIZE = 26`, `HITTER_SLOTS: Position[] = ['C','C','1B','2B','3B','SS','LF','CF','RF','DH','SS','CF','3B']`(야수 13명 구성), `PITCHER_COUNT = 13`, `ROTATION_SIZE = 5`
  - `schedule.ts`: `type ScheduledGame = { level: Level; home: string; away: string }`, `type ScheduleDay = { kind: 'game' | 'off' | 'allstar'; month: number; dom: number; games: ScheduledGame[] }`, `dateOfDay(i: number): { month: number; dom: number }`, `buildSchedule(rng: Rng): ScheduleDay[]`, `weatherFor(seed: number, year: number, day: number, g: ScheduledGame, makeup: boolean): Weather`, `findMakeupDay(schedule: ScheduleDay[], fromDay: number, g: ScheduledGame): number | null`

**규칙:**
- 달력: 시리즈 `k`(0~53)는 3일, `isTravelAfter(k)`이면 시리즈 뒤에 `off` 하루. `k === ALLSTAR_AFTER_SERIES` 뒤에는 `off`, `allstar`, `off` 3일(이동일과 별개). 마지막 날은 시리즈 53의 3일째.
- `dateOfDay(i)`: 3월 27일부터 일수만큼 센다. 달 길이는 3월 31, 4월 30, 5월 31, 6월 30, 7월 31, 8월 31, 9월 30, 10월 31, 11월 30. `i`가 시즌 길이를 넘어도(포스트시즌) 계속 센다.
- 시리즈마다 레벨별로 30팀을 섞어 15쌍으로 짝짓고 홈·원정을 무작위로 정한다. 시리즈 3일 모두 같은 쌍·같은 홈. 레벨 `L`은 `GAMES_PER_LEVEL[L] / 3`개 시리즈만 뛴다: ROK는 시리즈 18~37, 나머지는 0번부터 연속. 쉬는 시리즈의 날은 그 레벨의 `games`에 없다. 올스타 날 `games`는 비어 있다.
- 날씨: `rollWeather(createRng(hashSeed(seed, year, day, g.level, g.home, g.away)), 홈 팀, month)`. 마이너 구장은 모구단의 지붕·기후를 쓴다. `makeup`이 true면 `rain`을 false로 돌려준다.
- `findMakeupDay(schedule, fromDay, g)`: `fromDay` 다음 날부터 훑어, 같은 레벨에서 같은 두 팀(홈·원정 무관)이 경기하는 첫 날이면 그 날(더블헤더), 아니면 `kind === 'off'`인 첫 날. 없으면 `null`.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
const sched = buildSchedule(createRng(1))
test('레벨별 경기 수와 하루 한 경기', () => {
  for (const [level, n] of Object.entries(GAMES_PER_LEVEL)) for (const t of TEAMS) {
    const days = sched.map(d => d.games.filter(g => g.level === level && (g.home === t.id || g.away === t.id)).length)
    expect(days.reduce((a, b) => a + b, 0)).toBe(n); expect(Math.max(...days)).toBeLessThanOrEqual(1)
  }
})
test('올스타 날은 7월이고 경기가 없다', () => { const d = sched.filter(x => x.kind === 'allstar'); expect(d).toHaveLength(1); expect(d[0].month).toBe(7); expect(d[0].games).toEqual([]) })
test('시즌 길이 180~195일, 마지막 달 9월', () => { expect(sched.length).toBeGreaterThanOrEqual(180); expect(sched.length).toBeLessThanOrEqual(195); expect(sched.at(-1)!.month).toBe(9) })
test('ROK는 시리즈 18번 이후에만 뛴다', () => { /* ROK 경기가 있는 첫 날 인덱스 >= 첫 18시리즈 길이 */ })
test('날씨는 같은 입력이면 같다, 지붕 구장은 비 없음, 개방 구장 비율 약 6%', () => {})
test('재편성: 같은 시리즈 다음 날은 더블헤더, 시리즈 마지막 날은 다음 off 날, 없으면 null', () => {})
test('hashSeed는 결정적이고 인자가 다르면 값이 다르다', () => {})
```

- [ ] **Step 2: 실행해서 실패 확인** — Run: `npx vitest run tests/career/schedule.test.ts tests/sim/rng.test.ts` — Expected: FAIL(모듈 없음).
- [ ] **Step 3: 구현** — `hashSeed`는 FNV-1a 32비트로 부분 문자열을 합친다. 짝짓기는 `randInt`로 Fisher–Yates.
- [ ] **Step 4: 통과 확인** — Run: 같은 명령 — Expected: PASS.
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 시즌 달력, 일정, 날씨, 우천 재편성 날짜"`

---

### Task 3: 월드 상태와 리그 생성

**Files:**
- Create: `src/career/overall.ts`, `src/career/world.ts`
- Test: `tests/career/world.test.ts`

**Interfaces:**
- Consumes: Task 1~2, `generatePlayer`, `createMyPlayer`, `MyPlayerInput`, `TEAMS`, `LEVELS`, `createRng`, `rngFromState`, `pick`
- Produces (`overall.ts`): `overall(p: Player): number`(타자: contact .25 power .25 eye .15 speed .10 fielding .15 arm .10 / 투수: stuff .25 velocity .20 movement .20 control .25 stamina .10, 반올림 없음), `hitterValue(p)`, `pitcherValue(p)`(= `overall`과 같은 가중 평균, 이름만 역할별)
- Produces (`world.ts`):

```ts
export const SAVE_VERSION = 1
export type ClubKey = string
export const clubKey = (teamId: string, level: Level): ClubKey => `${teamId}:${level}`
export type Rating = BatRating | PitchRating
export type InjurySpec = { name: string; severity: 'minor' | 'moderate' | 'major'; minDays: number; maxDays: number }
export type PlayerStatus = {
  fatigue: number                          // 0~100
  injury: { name: string; daysLeft: number; spec: InjurySpec } | null
  exp: Partial<Record<Rating, number>>
  availableFromDay: number                 // 투수: 이 날 이전 등판 불가
  lastStartDay: number                     // 선발 등판일, 없으면 -99
  practice: FieldPosition[]                // 연습 포지션
  adaptDays: number                        // 스타일 변경 적응 남은 일수
  mlbSeasons: number
}
export type StatLine = { g: number; gs: number; bat: BattingLine; pitch: PitchingLine; field: number }
export type Standing = { w: number; l: number; rs: number; ra: number }
export type NewsItem = { year: number; dayIndex: number; text: string }
export type MyAction =
  | { kind: 'batting' } | { kind: 'fielding'; position?: FieldPosition } | { kind: 'conditioning' }
  | { kind: 'pitching' } | { kind: 'rest' } | { kind: 'coach' }
export type SeasonLine = { year: number; teamId: string; level: Level; stat: StatLine }
export type MyState = {
  playerId: string; teamId: string; level: Level; popularity: number      // 0~100
  seasons: SeasonLine[]; awards: string[]
  routine: { gameDay: MyAction; offDay: MyAction }
  coachBonus: Rating | null
  pendingOffer: PositionCandidate | null   // Task 7의 타입
  declined: number                          // 거절한 포지션 권유 수(계획 3에서 신뢰도에 반영)
  retired: boolean
  styleChanged: { s1: boolean; s2: boolean; s3: boolean }   // 이번 비시즌에 바꿨는지
}
export type Phase = 'season' | 'postseason' | 'offseason'
export type World = {
  version: number; seed: number; rngState: number; scheduleSeed: number
  year: number; dayIndex: number; phase: Phase; offseasonWeek: number
  players: Record<string, Player>; status: Record<string, PlayerStatus>
  clubs: Record<ClubKey, string[]>; standings: Record<ClubKey, Standing>
  stats: Record<string, StatLine>
  makeups: Record<number, ScheduledGame[]>
  me: MyState
  postseason: PostseasonState | null       // Task 10의 타입
  allStars: { AL: string[]; NL: string[] } | null
  lastAwards: AwardResult[] | null         // Task 9의 타입
  news: NewsItem[]                         // 최대 200개, 오래된 것부터 버린다
  schedule: ScheduleDay[]                  // 저장하지 않음
}
export function createWorld(input: { seed: number; me: MyPlayerInput }): World
export function worldRng(world: World): Rng            // 뽑을 때마다 world.rngState 갱신
export function statOf(world: World, id: string): StatLine        // 없으면 만들어 돌려줌
export const emptyStat = (): StatLine
export function addNews(world: World, text: string): void
export function clubOf(world: World, id: string): ClubKey
export function startLevel(age: number): Level  // ≤18 ROK, 19~20 A, 21~22 A+, ≥23 AA
```

**규칙:**
- `createWorld`: 30팀 × 6레벨 클럽마다 `HITTER_SLOTS` 13명 + 투수 13명을 `generatePlayer(rng, { level, position })`로 만든다. 선수 id가 겹치면 `-숫자`를 붙여 유일하게 만든다.
- 내 선수: `createMyPlayer(rng, input.me, startLevel(age))`. 무작위 구단 하나(`pick(rng, TEAMS)`)의 그 레벨 클럽에서 가장 `overall`이 낮은 같은 종류(투수는 투수, 야수는 야수) 한 명을 내보내고 그 자리에 넣는다. 내보낸 선수는 `players`·`status`에서도 지운다.
- 초기값: 피로 0, 부상 없음, `availableFromDay: -99`, `lastStartDay: -99`, `popularity: 20`, `routine: { gameDay: { kind: 'batting' }, offDay: { kind: 'rest' } }`(투수는 gameDay `pitching`), `scheduleSeed`는 rng에서 뽑는다, `year: 2027`, `dayIndex: 0`, `phase: 'season'`. 소식 1개("입단": `{구단 표시명}에 입단했습니다`).
- `worldRng`는 `rngFromState(world.rngState)`를 감싸 `next()`마다 상태를 `world`에 되쓴다.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
const input = { seed: 7, me: { name: '김테스트', position: 'SS', nationality: 'KOR', age: 19, heightCm: 180, weightKg: 80, bats: 'R', throws: 'R', batStyles: { s1: 'contact', s2: 'speed', s3: 'calm' }, pitchStyles: null } } as const
test('180개 클럽 모두 26명, 투수 13명', () => {})
test('선수 id가 모두 유일하다', () => {})
test('내 선수는 자기 클럽에 있고 레벨은 나이로 정해진다(19세 → A)', () => {})
test('같은 시드면 같은 월드', () => { expect(JSON.stringify(createWorld(input).players)).toBe(JSON.stringify(createWorld(input).players)) })
test('worldRng가 뽑을 때마다 world.rngState를 갱신한다', () => { const w = createWorld(input), r = worldRng(w); r.next(); expect(w.rngState).toBe(r.getState()) })
test('내 선수가 투수면 gameDay 루틴은 pitching', () => {})
test('overall: 99/1 경계와 투수·타자 구분', () => {})
```
`tests/career/fixtures.ts`에 `newWorld(seed = 1, patch?)`(위 `input` 기반, 투수 선택 가능)를 만들어 이후 Task가 쓴다.

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/career/world.test.ts` — Expected: FAIL.
- [ ] **Step 3: 구현** — `world.ts`의 타입은 위 그대로. `PositionCandidate`(`pendingOffer`), `PostseasonState`(`postseason`), `AwardResult`(`lastAwards`)는 뒤 Task에서 만든다. 이 Task에서는 그 필드 타입을 `unknown`으로 두고 Task 7·9·10에서 실제 타입으로 바꾼다(ledger에 Ruling으로 기록).
- [ ] **Step 4: 통과 확인** — Run: 같은 명령 — Expected: PASS.
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 월드 상태와 리그 생성"`

---

### Task 4: 구단 라인업·로테이션·불펜

**Files:**
- Create: `src/career/lineup.ts`
- Test: `tests/career/lineup.test.ts`

**Interfaces:**
- Consumes: `World`, `clubKey`, `hitterValue`, `pitcherValue`, `effectiveFielding`, `canPlayAt`, `defaultPlan`, `TeamGameSide`, `ROTATION_SIZE`
- Produces:
  - `REST_FATIGUE = 90`
  - `buildSideFrom(world: World, ids: string[], teamId: string, day: number): TeamGameSide` — 주어진 선수 id들로 라인업을 만든다
  - `buildSide(world: World, teamId: string, level: Level, day: number): TeamGameSide` — `buildSideFrom(world, world.clubs[clubKey(teamId, level)], teamId, day)`

**규칙(야수):**
- 후보 = 부상 없는 야수 중 `fatigue < REST_FATIGUE`. 부족하면(9명 미만) 피로한 선수, 그래도 부족하면 부상자(`daysLeft` 적은 순)로 채운다.
- 수비 8자리를 `['C','SS','CF','2B','3B','RF','LF','1B']` 순서로 채운다: 남은 후보 중 `canPlayAt`인 선수의 `hitterValue + 0.3 × effectiveFielding`이 최대인 선수. 그런 선수가 없으면 그 자리 `posSkill`이 가장 높은 후보(비상 배치). 마지막 남은 후보 중 `hitterValue` 최대가 `DH`.
- 타순: 남은 9명 중 (contact+eye+speed)가 최대인 선수가 1번, 나머지는 `hitterValue` 내림차순으로 정렬해 `[2번 = 두 번째, 3번 = 최고, 4번 = 세 번째, 이하 순서대로]`.
- 벤치 = 나머지 야수 전부(부상자 제외 후 앞에 건강한 선수).
- `world.status[id].practice`가 있는 선수는 `day % 7 === 0`인 날 그 자리가 비어 있고 그 선수가 아직 배치되지 않았다면 연습 포지션에도 배치 후보가 된다(숙련도 70 미만 허용). (Task 7이 이 규칙을 켠다: 여기서는 `practice`가 빈 배열이어서 영향 없음)

**규칙(투수):**
- 선발 후보 = 부상 없는 투수 중 `stamina` 상위 `ROTATION_SIZE`명(로테이션). 그중 `availableFromDay <= day`인 선수 중 `lastStartDay`가 가장 오래된 선수가 선발. 없으면 부상 없는 투수 중 가장 쉰 투수(`availableFromDay` 최소). 부상 없는 투수가 없으면 `daysLeft`가 가장 적은 부상 투수.
- 불펜 = 로테이션이 아니고 부상 없고 `availableFromDay <= day`인 투수를 `pitcherValue` 내림차순 최대 9명. 없으면 빈 배열.
- `plan = defaultPlan({ lineupIds, benchIds, availableRelieverIds }, playersMap)`.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('건강한 구단: 9명, 모두 가능 포지션, 선발은 로테이션 안, validatePlan 통과', () => {})
test('(RF1) 포수가 모두 부상이어도 9명 라인업이 만들어지고 C 자리가 채워진다', () => {})
test('(RF1) 투수가 모두 부상이어도 선발 1명이 정해진다', () => {})
test('(RF1) 피로 90 이상 선수는 다른 선수가 있으면 제외된다', () => {})
test('연속 10일 로테이션: 선발이 5명을 돌아가며 나오고 4일 안에 같은 선수가 나오지 않는다', () => {
  // 매일 buildSide → 선발의 availableFromDay = day + 5, lastStartDay = day 로 갱신
})
test('buildSide 결과로 경기를 시뮬레이션해도 끝난다(부상 다수여도)', () => {})
test('내 선수가 포지션 최고이고 건강하면 선발 라인업에 있다', () => {})
```

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/career/lineup.test.ts` — Expected: FAIL.
- [ ] **Step 3: 구현** — 위 규칙대로.
- [ ] **Step 4: 통과 확인** — Expected: PASS.
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 구단 라인업·로테이션·불펜 구성"`

---

### Task 5: 피로·컨디션·부상과 하루 경기 진행

**Files:**
- Create: `src/career/status.ts`, `src/career/day.ts`
- Test: `tests/career/status.test.ts`, `tests/career/day.test.ts`

**Interfaces:**
- Consumes: Task 1~4, `simulateGame`, `GameResult`, `weatherFor`, `findMakeupDay`, `TEAMS`
- Produces (`status.ts`):
  - `conditionDelta(rng: Rng, fatigue: number, adaptDays: number): number` — `clamp(round(normal(rng, 0, 1.5) − max(0, fatigue − 50) / 12) − (adaptDays > 0 ? 2 : 0), −6, 4)`
  - `rollInjury(rng: Rng, o: { pitcher: boolean; pitches: number; fatigue: number }): InjurySpec | null` — 확률 야수 `0.002 + fatigue × 0.00003`, 투수 `0.003 + pitches × 0.00005 + fatigue × 0.00003`. 심각도 minor 60%(2~10일), moderate 30%(11~40일), major 10%(41~120일). 이름은 심각도별 목록 3개 이상에서 무작위(한국어).
  - `midpointDays(s: InjurySpec): number`
  - `pitcherRest(pitches: number, starter: boolean): number` — 선발 5, 구원 `pitches >= 35 ? 3 : pitches >= 20 ? 2 : 1` (등판 후 `availableFromDay = day + 그 값`)
- Produces (`day.ts`):

```ts
export type MyGameReport = {
  level: Level; home: string; away: string; homeRuns: number; awayRuns: number; innings: number
  weather: Weather; postponed: boolean; played: boolean   // played: 내 선수가 출전
  bat: BattingLine | null; pitch: PitchingLine | null
}
export type DayReport = { dayIndex: number; games: number; postponed: number; myGame: MyGameReport | null; myInjury: InjurySpec | null; myRecovered: boolean }
export function playScheduledGame(world: World, g: ScheduledGame, day: number, o: { makeup: boolean; postseason: boolean }): { result: GameResult; weather: Weather } | null
export function playDay(world: World): DayReport
```

**규칙:**
- `playDay`: `day = world.dayIndex`, `entry = world.schedule[day]`. `world.makeups[day]`의 경기(재편성)를 먼저 모두 하고, 이어서 `entry.games`를 한다. 정규 경기마다 `weatherFor(world.seed, world.year, day, g, false)`; `rain`이면 경기하지 않고 `findMakeupDay(world.schedule, day, g)`가 있으면 `world.makeups[그 날]`에 넣는다(없으면 취소). 재편성 경기는 `makeup: true`. 하루 끝에 `world.dayIndex++`.
- 경기 한 번: `buildSide`로 두 팀을 만들고, 선수마다 `conditionDelta`로 만든 `condition`(그날 컨디션)을 넣어 `simulateGame(..., worldRng(world))`. 레벨은 `g.level`.
- 결과 반영(정규·재편성 경기, `postseason`이 아닐 때): `world.stats`에 타자·투수 줄을 더하고(`g`는 타석이나 투구가 있는 선수 +1, `gs`는 선발 라인업 9명과 선발투수 +1, `field`는 `fieldingChances`), `standings`에 승패·득실을 더한다. 포스트시즌 경기는 `stats`·`standings`를 건드리지 않는다.
- 출전한 선수(`batting`·`pitching`에 기록이 있는 선수): 야수 피로 +4, 투수 피로 +6. 투수는 `availableFromDay = day + pitcherRest(pitches, 선발 여부)`, 선발이면 `lastStartDay = day`. 출전 선수마다 `rollInjury` → 있으면 `status.injury = { name, daysLeft: midpointDays(spec), spec }`.
- 하루 끝: 그날 경기 기록이 없는 선수는 피로 −25(0 이하는 0). 부상 선수는 `daysLeft`가 1 줄고 0이 되면 부상 해제(내 선수면 `myRecovered`). 모든 선수 `adaptDays`가 양수면 1 감소. 피로는 항상 0~100.
- `myGame`: 내 클럽(`clubKey(me.teamId, me.level)`)의 그날 첫 경기 결과(우천이면 `postponed: true, played: false`). `myInjury`: 내 선수가 그날 새로 입은 부상.
- `playScheduledGame`은 `postseason`용으로도 쓰며(Task 10), 우천 판정은 하지 않는다(호출한 쪽이 한다). 반환 `null`은 두 팀 중 한 팀의 클럽 선수가 부족해 경기를 못 하는 경우뿐(정상 월드에서는 없음).

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('컨디션: 피로가 높을수록 평균이 낮고 −6~4 안', () => {})
test('부상 확률은 피로·투구 수에 따라 늘고 심각도 분포가 대략 60/30/10', () => {})
test('pitcherRest 값', () => { expect(pitcherRest(100, true)).toBe(5); expect(pitcherRest(36, false)).toBe(3); expect(pitcherRest(25, false)).toBe(2); expect(pitcherRest(10, false)).toBe(1) })
test('playDay는 dayIndex를 1 올리고 같은 날 한 팀이 3경기 이상 하지 않는다', () => {})
test('부상 선수는 경기 기록(batting/pitching)에 나오지 않는다', () => {})
test('(RF4) 우천 취소는 재편성되거나 취소되고, 모든 팀의 정규 경기 수는 162를 넘지 않는다', () => {
  // 시즌 전체(187일 + 재편성 처리 끝날 때까지 playDay) — timeout 120_000
  // MLB 모든 팀 w+l ∈ [150, 162], MLB 승 합계 === 패 합계
  // MLB 타자 r 합계 === MLB standings rs 합계, 투수 r 합계 === ra 합계
  // 피로는 모든 선수 0~100
})
test('같은 월드 두 번 돌리면 결과가 같다(결정성)', () => {})
```
시즌 전체 시뮬레이션이 30초를 넘으면 마이너 경기를 단순화하는 계획 변경이 필요하다: ledger에 `Ruling:`으로 기록하고 Task 5에서 멈춰 방안을 정한다.

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/career/status.test.ts tests/career/day.test.ts` — Expected: FAIL.
- [ ] **Step 3: 구현** — 위 규칙대로. 스탯 합산 도우미(`addBatting`, `addPitching`)는 `world.ts`에 둔다.
- [ ] **Step 4: 통과 확인** — Expected: PASS(시즌 전체 테스트 포함).
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 피로·컨디션·부상과 하루 경기 진행"`

---

### Task 6: 내 행동과 NPC 결정 인터페이스

**Files:**
- Create: `src/career/training.ts`, `src/career/decisions.ts`
- Test: `tests/career/training.test.ts`, `tests/career/decisions.test.ts`

**Interfaces:**
- Consumes: Task 3, `MyAction`, `Rating`, `InjurySpec`, `midpointDays`
- Produces (`training.ts`):
  - `validateAction(world: World, a: MyAction): string | null` — 불가 사유(한국어) 또는 `null`
  - `applyAction(world: World, a: MyAction): void` — 먼저 `validateAction`이 `null`이어야 한다(아니면 `Error`)
  - `weakestRatings(p: Player): Rating[]` — 그 선수 종류의 능력치를 낮은 순으로
- Produces (`decisions.ts`):

```ts
export type FrontContext = { player: Player; level: Level; perfBonus: number; age: number }
export type Decisions = {
  medical(ctx: { injury: InjurySpec; fatigue: number }): Promise<{ recoveryDays: number; line: string }>
  coachAdvice(ctx: { player: Player; weakest: Rating[] }): Promise<{ rating: Rating; line: string }>
  front(ctx: FrontContext): Promise<{ move: 'promote' | 'demote' | 'hold'; line: string }>
  positionAdvice(ctx: { player: Player; candidates: PositionCandidate[] }): Promise<{ pick: PositionCandidate | null; line: string }>
  media(ctx: { tone: 'great' | 'bad'; summary: string }): Promise<{ line: string; popularityDelta: number }>
}
export const ruleDecisions: Decisions
```

**규칙(행동):**
- 불가: 투수의 `batting`, 야수의 `pitching`, 부상 중 `rest`·`coach` 외, 투수의 `fielding`, `fielding.position`이 `FieldPosition`이 아님. 사유 문구에 "투수"·"야수"·"부상" 중 해당 낱말.
- 경험치·피로(훈련 1회): `batting` contact +4, power +4, eye +3 / 피로 +10. `fielding` fielding +4, arm +2 / +8, 그리고 연습 포지션이 있으면 각 연습 포지션 `posSkill` +2(`position`을 지정했고 그 포지션이 연습 포지션이 아니어도 `posSkill`이 있으면 그 포지션 +2). `conditioning` 야수는 speed +4, 투수는 stamina +4 / +12. `pitching` velocity +3, stuff +3, movement +3, control +3 / +10. `rest` 피로 −30. `coach`는 피로 변화 없음(`me.coachBonus`는 career가 정한다).
- `me.coachBonus`가 있고 그 능력치에 경험치가 들어가는 훈련이면 그 능력치 경험치 ×1.5를 더하고 `coachBonus = null`. 연습 포지션 숙련도가 70 이상이 되면 `practice`에서 빼고 `news`에 "OO 포지션 가능".
- 피로는 0~100으로 자른다.

**규칙(규칙 결정, 모두 한국어 템플릿 한 줄):**
- `medical`: `recoveryDays = midpointDays(injury)`, 줄: `{injury.name}입니다. 약 {N}일 쉬어야 합니다.`
- `coachAdvice`: `rating = weakest[0]`, 줄: `{능력치 한국어}부터 보강합시다.` (능력치 한국어 이름 표는 `RATING_KO`로 이 파일에서 내보낸다)
- `front`: 점수 = `overall(player) + perfBonus`. 다음 레벨 평균 `LEVEL_MEAN[next]`에 대해 `score >= LEVEL_MEAN[next] − 2`이고 `level !== 'MLB'`이면 promote, `score < LEVEL_MEAN[level] − 8`이고 `level !== 'ROK'`이면 demote, 아니면 hold. 줄 템플릿 3개.
- `positionAdvice`: 항상 `{ pick: null, line: '' }`(설계 9절의 대체 규칙: 권유 안 함).
- `media`: `popularityDelta = tone === 'great' ? 3 : -3`, 줄 템플릿.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('(RF5) 투수에게 타격 훈련, 야수에게 투구 훈련, 부상 중 타격 훈련은 거부되고 상태가 그대로다', () => {})
test('타격 훈련: exp contact 4, power 4, eye 3, 피로 +10', () => {})
test('코치 보너스는 해당 능력치에 ×1.5로 한 번만 적용된다', () => {})
test('휴식은 피로 −30, 0 아래로 내려가지 않는다. 피로 상한 100', () => {})
test('수비 훈련은 연습 포지션 숙련도를 올리고 70이 되면 연습 목록에서 빠진다', () => {})
test('ruleDecisions: medical은 중간값, front 승격·강등·유지 경계, positionAdvice는 null, media 부호', async () => {})
```

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/career/training.test.ts tests/career/decisions.test.ts` — Expected: FAIL.
- [ ] **Step 3: 구현**. `PositionCandidate` 타입은 Task 7에서 만들므로 이 Task에서는 `positions.ts`에 타입만 먼저 선언한다(`export type PositionCandidate = { kind: 'change' | 'expand'; position: FieldPosition; reason: 'blocked' | 'misfit' | 'opportunity' }`).
- [ ] **Step 4: 통과 확인** — Expected: PASS.
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 내 행동(훈련·휴식)과 NPC 결정 인터페이스"`

---

### Task 7: 포지션 변경·확대

**Files:**
- Modify: `src/career/positions.ts`(Task 6에서 타입만 만든 파일), `src/career/lineup.ts`
- Test: `tests/career/positions.test.ts`

**Interfaces:**
- Consumes: Task 3·4·6, `ELIGIBLE_SKILL`, `isUtility`, `eligiblePositions`
- Produces:
  - `positionCandidates(world: World, playerId: string): PositionCandidate[]` — 투수·지명타자 전용이면 `[]`. 우선순위 `blocked` → `misfit` → `opportunity`, 최대 3개, 같은 (종류, 포지션) 중복 없음.
  - `acceptCandidate(world: World, playerId: string, c: PositionCandidate): void`
  - `requestPosition(world: World, playerId: string, kind: 'change' | 'expand', position: FieldPosition): { ok: boolean; reason?: string }` — 비시즌(`phase === 'offseason'`)만 가능. 투수·같은 포지션·이미 가능한 포지션이면 거부, `posSkill < 40`이면 거부(계획 작성 결정). 허용되면 `acceptCandidate`와 같은 효과.
  - `declineCandidate(world: World): void` — `me.declined++`, `pendingOffer = null`, 소식

**규칙(설계 8절):**
- `blocked`/변경: 같은 클럽에 같은 주 포지션이면서 `hitterValue`가 나보다 8 이상 높은 선수가 있고, 후보 포지션 X(나의 `posSkill[X] >= 50`, X ≠ 주 포지션)에 그런 선수(주 포지션 X이고 나보다 8 이상 높은)가 없다.
- `misfit`/변경: 유격수 `arm < 40` → 2루, 포수 `fielding < 40` → 1루, 중견수 `speed < 40` → 좌익·우익(각 `posSkill >= 50`인 포지션만).
- `opportunity`/확대: 내가 그 클럽에서 주 포지션 가치 1위가 아니고, 같은 클럽에 `posSkill[X] >= 70`인 선수가 2명 미만인 X 중 나의 `posSkill[X]`가 50 이상 70 미만이고 `practice`에 없는 포지션.
- 변경 수락: `position = X`, `posSkill[X] = max(posSkill[X], 60)`, 이전 주 포지션 숙련도 유지, `practice`에서 X 제거. 확대 수락: `practice`에 X 추가(중복 없이).
- `lineup.ts`: `day % 7 === 0`이고 선수에게 `practice`가 있으면 연습 포지션으로 배치할 수 있다(Task 4 규칙 문구 그대로 켠다).

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('(RF5) 투수는 후보가 없고 requestPosition도 거부되며 상태가 그대로다', () => {})
test('어깨 약한 유격수는 2루 변경 후보(misfit)가 나온다', () => {})
test('같은 포지션에 8 이상 나은 선수가 있으면 blocked 변경 후보', () => {})
test('주전이 아닌 선수는 부족한 포지션 확대 후보(opportunity)', () => {})
test('변경 수락: 주 포지션이 바뀌고 숙련도 60 이상, 이전 포지션 숙련도는 유지', () => {})
test('확대 수락 + 수비 훈련 → 숙련도 70 이상이면 가능 포지션이 되고 연습 목록에서 빠진다', () => {})
test('가능 포지션 3개 이상이고 내야·외야에 걸치면 유틸리티(isUtility)', () => {})
test('requestPosition은 시즌 중 거부, 비시즌에 posSkill 40 미만 거부', () => {})
test('연습 포지션 선수는 day % 7 === 0인 날 라인업에서 연습 포지션에 설 수 있다', () => {})
test('숙련도가 낮은 포지션에 서면 팀 수비 평균이 낮아진다(effectiveFielding)', () => {})
```

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/career/positions.test.ts` — Expected: FAIL.
- [ ] **Step 3: 구현**. 이 Task에서 `MyState.pendingOffer`의 타입을 `PositionCandidate | null`로 바꾼다(Task 3의 `unknown` 교체, ledger Ruling).
- [ ] **Step 4: 통과 확인** — Expected: PASS(Task 4 테스트 포함).
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 포지션 변경·확대와 연습 포지션"`

---

### Task 8: 성장·노쇠·은퇴·신인

**Files:**
- Create: `src/career/growth.ts`
- Test: `tests/career/growth.test.ts`

**Interfaces:**
- Consumes: Task 3, `generatePlayer`, `clampRating`, `normal`
- Produces:
  - `TRAIN_EXP_PER_POINT = 100`
  - `ageDrift(age: number, r: Rating): number` — 나이 ≤21 +2.0, ≤24 +1.2, ≤27 +0.4, ≤30 −0.2, ≤33 −1.0, 그 이상 −2.0. 30세 이상의 `speed`·`stamina`·`velocity`는 ×1.5.
  - `growPlayer(rng: Rng, world: World, id: string): void` — 각 능력치 `+= round(exp / TRAIN_EXP_PER_POINT + ageDrift + normal(rng, 0, 1.0))`, 1~99로 자르고 `exp`를 비운다. 내 선수 포함 모두 같은 규칙.
  - `forceRetire(p: Player): boolean` — 나이 ≥ 42, 또는 나이 ≥ 34이고 `overall(p) < 28`
  - `aiRetires(rng: Rng, p: Player): boolean` — 나이 ≥ 42면 true, 나이 ≥ 35면 확률 `clamp((age − 34) × 0.1 + max(0, 40 − overall(p)) × 0.01, 0, 0.95)`
  - `growWorld(world: World): { retired: string[] }` — 모든 선수 `growPlayer`, 나이 +1, 은퇴한 AI 선수 제거(내 선수는 제거하지 않음), 은퇴자 수만큼 해당 구단 `ROK` 신인(나이 18~21, 은퇴자와 같은 종류: 투수/야수와 포지션)을 만들어 `clubs`의 `ROK` 클럽 대신 구단 풀에 넣는다(풀은 Task 11 `rebalanceOrg`가 레벨로 나눈다: 이 Task에서는 `world.clubs[clubKey(teamId, 'ROK')]`에 임시로 넣어 27명 이상이 될 수 있다).

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('ageDrift: 어릴수록 크고 나이 들수록 음수, 30세 이상 speed는 더 빨리 감소', () => {})
test('훈련 경험치 100 → 능력치 +1(노이즈 평균), 모든 능력치 1~99', () => {})
test('극단 입력(능력치 99·1, 나이 50)에서도 범위 안', () => {})
test('forceRetire/aiRetires 경계', () => {})
test('growWorld: 나이 +1, 은퇴자 없는 선수 수 유지(은퇴자 수만큼 신인 보충), 내 선수는 제거되지 않는다', () => {})
```

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/career/growth.test.ts` — Expected: FAIL.
- [ ] **Step 3: 구현**. 내 선수의 은퇴 선택·강제 은퇴는 Task 11이 처리한다(`forceRetire`만 여기서 만든다).
- [ ] **Step 4: 통과 확인** — Expected: PASS.
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 성장·노쇠·은퇴·신인 보충"`

---

### Task 9: 올스타전과 시상

**Files:**
- Create: `src/career/awards.ts`
- Modify: `src/career/world.ts` (`lastAwards`, `allStars` 타입을 실제 타입으로)
- Test: `tests/career/awards.test.ts`

**Interfaces:**
- Consumes: Task 3·4·5, `TEAMS`, `isUtility`, `eligiblePositions`
- Produces:

```ts
export type LeagueId = 'AL' | 'NL'
export type AwardResult = {
  year: number; league: LeagueId
  mvp: string; cyYoung: string; roy: string; reliever: string
  goldGlove: Record<string, string>      // 키: 'C','1B',...,'RF','UT'
  silverSlugger: Record<string, string>  // 키: 'C',...,'RF','DH','UT'
}
export const batValue = (l: BattingLine): number      // (OPS − 0.65) × PA / 10, PA 0이면 0
export const pitchValue = (l: PitchingLine): number   // (4.6 − ERA) × IP / 9, IP 0이면 0, ERA = r × 27 / outs
export function selectAllStars(world: World): { AL: string[]; NL: string[] }
export function playAllStarGame(world: World): { alRuns: number; nlRuns: number }
export function computeAwards(world: World): AwardResult[]     // AL, NL 두 개
```

**규칙:**
- 대상은 MLB 클럽 선수(`clubKey(teamId, 'MLB')`의 선수)와 그 리그(`TEAMS[].league`).
- 올스타 선정: 리그별 `allStarScore = (타자: batValue, 투수: pitchValue × 0.8) + popularity`, 인기도는 AI 선수 `(overall − 50) × 0.5`, 내 선수는 `me.popularity`. 포지션별 1명(8명 + DH, 피할 수 없으면 비워 둠) + 후보 야수 3명 + 선발 5명(`gs ≥ 5`) + 구원 3명. 한 선수는 한 번만. 올스타전은 `buildSideFrom`으로 두 리그 팀을 만들어 `simulateGame`(postseason false), 스탯·순위는 건드리지 않고 소식 한 줄.
- 시상: MVP = 리그 선수 중 `allStarScore` 대신 `batValue` 또는 `pitchValue × 0.8` 최대. 사이영 = `gs ≥ 10` 투수 `pitchValue` 최대(없으면 `gs ≥ 1`). 신인왕 = `mlbSeasons === 0`인 선수 중 같은 방식 최대. 올해의 구원투수 = `gs ≤ 3`이고 투구 아웃 ≥ 60인 투수 중 `pitchValue × 2 + k × 0.05` 최대(없으면 가능한 최대). 골드글러브(포지션별) = 주 포지션이 같은 선수 중 `fielding × posSkill / 100 × 0.6 + field × 0.1 + g × 0.05`가 최대(`g ≥ 60`), `UT` = `isUtility` 선수 중 같은 점수(가능 포지션 `posSkill` 평균으로 대체). 실버슬러거 = 주 포지션별(DH 포함) `batValue` 최대(`pa ≥ 200`, 없으면 가능한 최대), `UT`는 `isUtility` 선수 중. 후보가 없는 칸은 키를 만들지 않는다.
- 내 선수가 수상하면 `me.awards`에 `"{year} {리그} {상 이름}"`, 소식, 올스타 선정 소식. (모두 한국어, 상 이름 표는 이 파일의 `AWARD_KO`)

- [ ] **Step 1: 실패하는 테스트 작성**
  `newWorld()` 후 MLB 선수 스탯을 직접 채워 검증한다.

```ts
test('batValue/pitchValue: PA·IP 0이면 0, OPS 높을수록 큼', () => {})
test('MVP·사이영·신인왕·구원: 같은 리그의 최고 점수 선수', () => {})
test('리그가 섞이지 않는다(AL 상은 AL 선수만)', () => {})
test('골드글러브는 포지션별 1명, 유틸리티는 isUtility 선수만', () => {})
test('올스타: 리그별 선수 중복 없음, 투수·포수 포함, 모두 그 리그 소속', () => {})
test('올스타전은 점수를 돌려주고 stats·standings를 바꾸지 않는다', () => {})
test('내 선수가 수상하면 me.awards에 기록', () => {})
```

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/career/awards.test.ts` — Expected: FAIL.
- [ ] **Step 3: 구현** — 위 규칙대로. `world.ts`의 `lastAwards`·`allStars` 타입을 바꾼다(ledger Ruling).
- [ ] **Step 4: 통과 확인** — Expected: PASS.
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 올스타전과 시상"`

---

### Task 10: 포스트시즌

**Files:**
- Create: `src/career/postseason.ts`
- Modify: `src/career/world.ts` (`postseason` 타입)
- Test: `tests/career/postseason.test.ts`

**Interfaces:**
- Consumes: Task 3·5, `TEAMS`, `playScheduledGame`, `weatherFor`
- Produces:

```ts
export type Round = 'WC' | 'DS' | 'CS' | 'WS'
export type Series = {
  round: Round; league: 'AL' | 'NL' | 'MLB'; high: string; low: string | null   // low null: 상대 미정
  wins: { high: number; low: number }; need: number; games: number; winner: string | null
}
export type PostseasonState = { seeds: Record<'AL' | 'NL', string[]>; round: Round | 'done'; series: Series[]; champion: string | null; eliminated: string[] }
export function seedPostseason(world: World): PostseasonState
export function playPostseasonDay(world: World): { finished: boolean }
export function postseasonTeams(state: PostseasonState): string[]   // 진출 팀 전부
```

**규칙(설계 7절):**
- 리그별 6팀: 지구 우승 3팀(지구 최고 승률)을 승률순 시드 1~3, 나머지 중 승률 상위 3팀이 시드 4~6. 승률 같으면 득실차, 그다음 팀 id. 시드 1·2는 와일드카드 시리즈를 건너뛴다.
- 와일드카드 3판 2선승: 3 vs 6, 4 vs 5(높은 시드 홈 3경기). 디비전시리즈 5판 3선승: 시드 1 vs 4·5 승자, 시드 2 vs 3·6 승자(재편성 없음). 챔피언십 7판 4선승(남은 두 팀, 높은 시드가 홈 어드밴티지). 월드시리즈 7판 4선승(두 리그 챔피언, 정규시즌 승률 높은 팀이 홈 어드밴티지).
- 홈 패턴: 3판 `H,H,H`(높은 시드), 5판 `H,H,L,L,H`, 7판 `H,H,L,L,L,H,H`(H = 높은 시드 홈).
- `playPostseasonDay`: 라운드의 모든 미결 시리즈가 하루에 한 경기씩 한다(`playScheduledGame(..., { makeup: false, postseason: true })`, 날씨는 `weatherFor(world.seed, world.year, world.dayIndex, g, false)`로 보되 비가 오면 그 시리즈는 그날 쉰다). 한 라운드의 모든 시리즈가 끝나면 다음 라운드 시리즈를 만든다. 하루 끝에 `world.dayIndex++`와 피로·부상 갱신(Task 5의 하루 마무리 로직 재사용: `endOfDay(world, playedIds)`를 `day.ts`에서 내보낸다). 월드시리즈가 끝나면 `champion`을 정하고 `round = 'done'`, `finished: true`.
- 포스트시즌 경기는 `stats`·`standings`를 바꾸지 않는다.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('시드: 리그당 6팀, 지구 우승 3팀이 시드 1~3', () => {})
test('와일드카드는 3 vs 6, 4 vs 5이고 시드 1·2는 쉰다', () => {})
test('끝까지 돌리면 라운드별 시리즈 수 4/4(WC 2+2) → 2+2 → 1+1 → 1, 챔피언 1팀', () => {})
test('시리즈 길이: 3/5/7/7판, 이긴 쪽 승수가 정확히 필요 승수', () => {})
test('탈락한 팀은 이후 경기를 하지 않는다', () => {})
test('40일 안에 끝난다', () => {})
```

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/career/postseason.test.ts` — Expected: FAIL.
- [ ] **Step 3: 구현**.
- [ ] **Step 4: 통과 확인** — Expected: PASS.
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 포스트시즌 12팀 대진과 진행"`

---

### Task 11: 커리어 진행, 빠르게 넘기기, 비시즌

**Files:**
- Create: `src/career/career.ts`
- Test: `tests/career/career.test.ts`

**Interfaces:**
- Consumes: Task 1~10
- Produces:

```ts
export type CareerEvent = { kind: 'injury' | 'recovered' | 'promotion' | 'demotion' | 'allstar' | 'postseason' | 'phase' | 'award' | 'positionOffer' | 'retired' | 'news'; text: string }
export type StepResult = { report: DayReport | null; events: CareerEvent[] }
export async function stepDay(world: World, action: MyAction, decisions: Decisions): Promise<StepResult>
export async function advanceWeek(world: World, decisions: Decisions): Promise<CareerEvent[]>      // phase === 'offseason'만
export type FastMode = 'nextGame' | 'week' | 'nextEvent' | 'seasonEnd'
export const STOP_KINDS: CareerEvent['kind'][]   // ['injury','promotion','demotion','allstar','postseason','positionOffer','retired','phase']
export function stopEvent(events: CareerEvent[]): CareerEvent | null     // STOP_KINDS 중 첫 이벤트
export async function fastForward(world: World, mode: FastMode, decisions: Decisions): Promise<{ days: number; stoppedFor: CareerEvent['kind'] | 'done' }>
export function dayBrief(world: World): DayBrief
export type DayBrief = { dayIndex: number; month: number; dom: number; phase: Phase; teamId: string; level: Level; fatigue: number; injury: string | null; game: { opponent: string; home: boolean; weather: Weather | null } | null; actions: MyAction['kind'][] }
export function changeStyle(world: World, axis: 's1' | 's2' | 's3', value: string): { ok: boolean; reason?: string }   // 비시즌 주 0~4, 축마다 1번
export function respondPosition(world: World, accept: boolean): void
export function requestRetire(world: World): void
export function rebalanceOrg(world: World, teamId: string): void
export function perfBonus(world: World, id: string): number
```

**규칙:**
- `stepDay`(phase `season`/`postseason`): ① `validateAction` 실패면 `Error`. ② `coach`면 `decisions.coachAdvice` → `me.coachBonus`, 소식. ③ `applyAction`. ④ `season`이면 `playDay`, `postseason`이면 `playPostseasonDay` + 비참가 팀 선수 하루 마무리. ⑤ `report.myInjury`가 있으면 `decisions.medical` 결과의 `recoveryDays`를 `[minDays, maxDays]`로 자르고 `status.injury.daysLeft`에 쓰고 이벤트 `injury`. `myRecovered`면 `recovered`. ⑥ 내 경기에서 `tone`: 타자 `h >= 3` 또는 `hr >= 2` → `great`, `ab >= 4 && h === 0 && k >= 2` → `bad`; 투수 `outs >= 18 && r <= 1` → `great`, `outs <= 9 && r >= 5` → `bad`. 있으면 `decisions.media` → `popularity` 0~100, 소식. ⑦ 14일마다(`dayIndex > 0 && dayIndex % 14 === 0`, season) `decisions.front` → promote/demote이면 `moveMe`(한 단계, 같은 구단의 목표 레벨에서 같은 종류 중 `overall`이 가장 낮은 선수와 자리를 맞바꾼다), 이벤트 `promotion`/`demotion`, 같은 시점에 포지션 후보가 있으면(야수) `decisions.positionAdvice`가 `pick`을 주면 `me.pendingOffer`와 `positionOffer`. ⑧ `dayIndex`가 올스타 전날이면 `selectAllStars`로 `world.allStars`를 정하고 내가 포함되면 `allstar`; 올스타 날에는 `playAllStarGame`. ⑨ `dayIndex >= schedule.length`이면 정규시즌 종료: `phase = 'postseason'`, `seedPostseason`, 내 레벨이 MLB이고 내 팀이 진출하면 `postseason` 이벤트, `phase` 이벤트. ⑩ 포스트시즌이 끝나면(`finished`) `computeAwards`, `me.seasons.push`(내 시즌 기록), `mlbSeasons` 증가(MLB에서 `g > 0`인 선수), `phase = 'offseason'`, `offseasonWeek = 0`, 이벤트 `phase`·`award`. ⑪ 저녁 기록 중 내 `routine`은 `fastForward`가 쓴다. 매 호출 끝에 소식은 200개로 자른다.
- `advanceWeek`(phase `offseason`): 주 0 시상 발표(이미 계산됨, 소식 정리) / 주 1 `growWorld`, 내 선수 `forceRetire`면 `me.retired = true`·이벤트 `retired`(이후 모든 진행 함수는 `retired`면 즉시 반환) / 주 2 모든 구단 `rebalanceOrg`, 내 선수는 `decisions.front`로 레벨 한 단계 이동 가능 / 주 3 플레이스타일 변경 창 안내 소식 / 주 4 `positionCandidates`로 `decisions.positionAdvice`, `positionOffer` / 주 5 `startNextSeason`: `year++`, `dayIndex = 0`, `phase = 'season'`, 새 `scheduleSeed`·일정, `standings`·`stats`·`makeups`·`postseason`·`allStars` 초기화, 선수 상태 초기화(피로 0, `availableFromDay -99`, `lastStartDay -99`, 부상 중인 선수는 `daysLeft` 유지), 스타일을 바꾼 선수 `adaptDays = 30`, `styleChanged` 초기화. 매 호출에서 `offseasonWeek++`.
- `rebalanceOrg(world, teamId)`: 구단의 전체 선수(내 선수 제외, 6개 클럽 + Task 8의 임시 ROK 초과분)를 풀로 모아, 투수는 `pitcherValue` 내림차순 13명씩 MLB→ROK 순으로 채우고, 야수는 레벨마다 `HITTER_SLOTS` 순서대로 같은 주 포지션 중 `hitterValue` 최대(없으면 남은 야수 중 최대)를 뽑는다. 내 선수가 있는 클럽은 그 종류 자리 하나를 내 선수가 차지한 것으로 센다. 결과 각 클럽은 정확히 26명.
- `changeStyle`: `phase === 'offseason'`, `offseasonWeek <= 4`, 그 축을 이번 비시즌에 아직 안 바꿨고, 값이 그 축의 유효한 스타일이어야 한다(투수는 투수 스타일, 야수는 타자 스타일). 성공하면 스타일을 바꾸고 `dist`를 새 스타일 기준으로 다시 정한다(`generate.ts`의 `jitterDist`·`BASE_DIST`를 쓸 수 있게 내보낸다), `styleChanged[axis] = true`.
- `perfBonus`: 타자 `pa >= 60`이면 `clamp((OPS − 0.72) × 20, −4, 4)`, 투수 `outs >= 45`이면 `clamp((4.1 − ERA) × 2, −4, 4)`, 그 외 0.
- `fastForward`: 한 번에 최대 400일. `nextGame`: 내 클럽 경기(우천 제외)를 한 번 치르면 끝. `week`: 7일. `nextEvent`: `stopEvent`가 나올 때까지. `seasonEnd`: `phase !== 'season'`이 될 때까지(이벤트에서도 멈춘다). 매일 행동은 `routine`: 내 클럽 경기가 있는 날 `routine.gameDay`, 아니면 `routine.offDay`(부상 중이면 `rest`). `stoppedFor`: 멈춘 이벤트 종류, 모드를 채웠으면 `'done'`. 은퇴하면 즉시 멈춤.
- `dayBrief.game.weather`는 내 클럽 경기의 `weatherFor`(재편성 경기면 비 없음).

- [ ] **Step 1: 실패하는 테스트 작성**
  `tests/career/career.test.ts`는 가짜 `Decisions`(고정 답을 돌려주는 객체)와 `ruleDecisions` 둘 다 쓴다.

```ts
test('stepDay: 하루가 지나고 내 경기 기록이 report에 있다', async () => {})
test('(RF5) 불가능한 행동은 Error이고 월드가 그대로다', async () => {})
test('부상: 가짜 medical이 범위 밖 일수를 주면 [min,max]로 잘린다', async () => {})
test('stopEvent: STOP_KINDS만 골라 첫 이벤트를 돌려준다(순수 함수)', () => {})
test('(RF3) fastForward 네 모드가 모두 400일 안에 끝나고 days가 정확하다(week는 이벤트가 없으면 7)', async () => {})
test('(RF3) 한 시즌 전체: 정규시즌 → 포스트시즌 → 비시즌 6주 → 다음 시즌 phase season, year+1', async () => {
  // timeout 180_000. 끝난 뒤 모든 클럽 26명, 모든 능력치 1~99, 내 선수 존재(은퇴가 아니면)
})
test('(RF3) 내 선수가 강제 은퇴하면 이후 진행 함수가 바로 반환한다', async () => {})
test('rebalanceOrg: 모든 클럽 26명, 투수 13명, 중복·누락 없음', () => {})
test('changeStyle: 비시즌 전반에만, 축마다 한 번, 투수·타자 스타일 검증', () => {})
test('승격: 가짜 front가 promote를 주면 레벨이 한 단계 오르고 클럽 인원이 유지된다', async () => {})
test('같은 선택이면 같은 결과(결정성)', async () => {})
```

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/career/career.test.ts` — Expected: FAIL.
- [ ] **Step 3: 구현**. `src/career/day.ts`에서 `endOfDay`를 내보내고, `generate.ts`의 `jitterDist`·`BASE_DIST`(=`styles.ts`)를 export한다.
- [ ] **Step 4: 통과 확인** — Run: `npm test && npx tsc --noEmit` — Expected: 전부 통과.
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 커리어 진행, 빠르게 넘기기, 비시즌"`

---

### Task 12: 저장

**Files:**
- Create: `src/save.ts`
- Test: `tests/save.test.ts`

**Interfaces:**
- Consumes: `World`, `SAVE_VERSION`, `buildSchedule`, `createRng`
- Produces:

```ts
export interface KeyValueStore { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
export const SAVE_KEY = 'baseball-career-save'
export function toJson(world: World): string                       // schedule 제외
export type LoadResult = { ok: true; world: World } | { ok: false; reason: 'invalid' | 'version' }
export function fromJson(text: string): LoadResult                 // 형태 검사, 버전 검사, schedule 다시 만들기
export function compress(text: string): Promise<string>            // gzip → base64
export function decompress(b64: string): Promise<string>
export function saveWorld(store: KeyValueStore, world: World): Promise<void>   // 한도 초과면 Error('저장 공간이 부족합니다 …')
export function loadWorld(store: KeyValueStore): Promise<LoadResult | null>   // 저장 없으면 null
export function hasSave(store: KeyValueStore): boolean
export const SAVE_MESSAGES: { version: string; invalid: string }   // '호환되지 않는 저장 데이터입니다' 등
```

**규칙:**
- `compress`는 `CompressionStream('gzip')`(브라우저·Node 24 공통), base64 변환은 청크로 한다.
- `fromJson`은 `version`이 `SAVE_VERSION`과 다르면 `{ ok: false, reason: 'version' }`, JSON 파싱 실패·필수 키(`players`, `clubs`, `me`, `rngState`, `scheduleSeed`) 없음은 `invalid`. 성공하면 `schedule = buildSchedule(createRng(scheduleSeed))`. 단 정규시즌 중이 아닐 때도 일정이 필요(날짜 표시)하므로 항상 다시 만든다.
- 파일 내보내기·불러오기는 `toJson`/`fromJson` 문자열을 그대로 쓴다(`src/ui`에서 Blob/파일 입력).

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('(RF2) toJson → fromJson 왕복하면 players·clubs·stats·me가 같고 schedule이 같다', () => {})
test('(RF2) 이어하기: 10일 진행 → 저장 → 불러오기 → 둘 다 10일 더 진행하면 stats가 완전히 같다', async () => {})
test('(RF2) 압축 저장 문자열이 2,000,000자 이하다(브라우저는 글자당 2바이트)', async () => {})
test('(RF2) 버전이 다르면 reason version, 깨진 문자열은 invalid', () => {})
test('saveWorld: 한도 초과(가짜 store가 throw)면 한국어 Error', async () => {})
test('loadWorld: 저장 없으면 null, hasSave', async () => {})
test('압축 왕복', async () => {})
```
저장 문자열이 2,000,000자를 넘으면 계획을 바꿔야 한다(예: 능력치를 배열로 저장하거나 IndexedDB 도입). 넘는 값을 ledger `Ruling:`에 기록하고 방안을 정한다.

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/save.test.ts` — Expected: FAIL.
- [ ] **Step 3: 구현**.
- [ ] **Step 4: 통과 확인** — Expected: PASS.
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 저장·불러오기와 압축"`

---

### Task 13: 화면

**Files:**
- Create: `src/ui/format.ts`, `src/ui/dom.ts`, `src/ui/app.ts`, `src/ui/screens/{start,create,day,records,league,inbox,settings}.ts`
- Modify: `src/main.ts`, `index.html`(스타일 최소)
- Test: `tests/ui/format.test.ts`

**Interfaces:**
- Consumes: Task 3~12 전체
- Produces (`format.ts`, 순수 함수):
  - `formatBatLine(l: BattingLine): string` — `4타수 2안타 1홈런 2타점 1볼넷`: 타수·안타는 항상, 홈런·타점·볼넷·삼진·도루는 0보다 클 때만(순서: 홈런, 타점, 볼넷, 삼진, 도루)
  - `formatPitchLine(l: PitchingLine): string` — `6이닝 3피안타 1실점 7삼진`, 이닝은 아웃 수로 계산(`outs % 3`이 1·2면 `6 1/3이닝`, `6 2/3이닝`), 볼넷·피홈런은 0보다 클 때만 뒤에 붙임
  - `formatDate(dayIndex: number): string` — `3월 27일`, `ratingLabel(r: Rating): string`, `standingsRows(world: World, level: Level, league: 'AL' | 'NL'): { team: string; w: number; l: number; pct: string }[]`(승률순), `levelLabel(teamId, level)`(= `teamDisplayName`)
- `dom.ts`: `h(tag: string, props?: Record<string, unknown>, ...children: (Node | string)[]): HTMLElement`
- `app.ts`: `mountApp(root: HTMLElement, store: KeyValueStore): void` — 화면 전환과 자동 저장(하루·한 주 진행 뒤 `saveWorld`, 빠르게 넘기기는 끝난 뒤 한 번).

**화면(설계 14절 중 1~6, 8의 일부):**
1. 시작: 새 게임 / 이어하기(`hasSave`) / 파일 불러오기
2. 선수 생성: 이름, 포지션, 국적, 나이, 키, 몸무게, 투타, 3축 스타일 선택(스타일 한국어 이름과 원래 이름·효과 설명은 `BATTER_STYLES`/`PITCHER_STYLES`의 `nameKo`·`originalKo`). 에이전트 선택은 계획 3. 시작 능력치 미리보기는 `createMyPlayer(createRng(seed), input, startLevel(age))`로 만든 선수의 능력치 표.
3. 하루 화면: `dayBrief` 내용, 어제 결과 한 줄(`formatBatLine`/`formatPitchLine`)과 최종 점수, 행동 버튼(불가 행동은 비활성), 다음 날, 빠르게 넘기기 4버튼, 루틴 설정, 포지션 권유가 있으면 수락/거절, 비시즌이면 `advanceWeek`와 스타일 변경·포지션 요청·은퇴 버튼.
4. 기록: 이번 시즌·통산(`me.seasons` 합산)·능력치·수상.
5. 팀·리그: 레벨·리그 선택 순위표, 내 클럽 명단, 포스트시즌 대진(`world.postseason`).
6. 소식함: `world.news` 역순(NPC 신뢰도 표시는 계획 3).
8. 설정: 파일 내보내기(`toJson` → Blob 다운로드)·불러오기. LLM 설정은 계획 3.

- [ ] **Step 1: 실패하는 테스트 작성** (`tests/ui/format.test.ts`)

```ts
test('타자 한 줄: 4타수 2안타 1홈런 2타점 1볼넷', () => {})
test('0인 항목은 생략하고 타수·안타는 항상 표시', () => {})
test('투수 한 줄: 6이닝 3피안타 1실점 7삼진, 6 1/3이닝 표기', () => {})
test('formatDate: dayIndex 0 → 3월 27일, 5 → 4월 1일', () => {})
test('standingsRows는 승률 내림차순이고 팀 이름이 한국어', () => {})
```

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/ui/format.test.ts` — Expected: FAIL.
- [ ] **Step 3: 구현** — `format.ts` 먼저, 이어서 화면. 화면 코드에는 게임 규칙을 넣지 않고 `career` 함수만 부른다(`document`는 `src/ui/**`와 `src/main.ts`에서만).
- [ ] **Step 4: 빌드와 전체 테스트** — Run: `npm test && npm run build` — Expected: 테스트 전부 통과, 빌드 성공, `tsc` 오류 없음.
- [ ] **Step 5: 직접 실행 확인** — `run` 스킬로 `npm run dev`를 띄우고 Playwright로 확인한다: ① 새 게임으로 선수 생성(야수), 하루 화면에 날짜 `3월 27일`과 행동 버튼이 보인다. ② "다음 날"을 3번 누르면 날짜가 `3월 30일`이 되고 어제 결과 한 줄이 나온다. ③ "다음 경기까지"·"1주"를 눌러 날짜가 움직이고, 부상·승격 같은 이벤트에서 멈추면 이유가 화면에 나온다. ④ 새로고침 후 "이어하기"로 같은 날짜가 복원된다. ⑤ 투수로 새 게임을 만들면 "타격 훈련" 버튼이 비활성이다. ⑥ 설정에서 파일 내보내기 → 새 게임 화면에서 그 파일 불러오기가 된다. 못 한 확인은 그대로 최종 보고에 적는다.
- [ ] **Step 6: 커밋** — `git add -A && git commit -m "feat: 화면과 시작 흐름"`
