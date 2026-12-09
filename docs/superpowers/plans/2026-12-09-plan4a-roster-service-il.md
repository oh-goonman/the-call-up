# 계획 4A: 명단 구조·서비스 타임·옵션·부상자 명단 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 구단마다 40인 명단을 두고, 서비스 타임·마이너 옵션·부상자 명단(IL)을 규칙대로 센다. 내 선수의 승격·강등이 이 규칙(옵션, 5년 차 동의권)을 지키게 한다. 30개 구단 전부에 같은 규칙이 적용된다.

**Architecture:** 지금의 `world.clubs[클럽키]`(레벨별 선수 id 목록)는 그대로 두고, 그 위에 (1) 구단별 40인 명단 `world.forty`, (2) 선수별 서비스 일수·옵션·IL 상태(`PlayerStatus`)를 얹는다. IL 선수는 클럽 목록에 남되 `status.il`로 표시하고 라인업에서 제외하며, 대신 AAA에서 같은 종류 선수를 불러올린다(`roster.ts`). 시즌이 끝나면 IL을 모두 풀고 명단 크기를 되돌린다. 구단 운영 AI(DFA·웨이버·트레이드·재편성)는 계획 4B, 계약·협상·에이전트는 4C, 드래프트·국제 계약은 4D로 넘긴다.

**Tech Stack:** TypeScript, Vitest(순수 함수 + 월드 픽스처), 런타임 의존성 0개.

**Spec:** `docs/superpowers/specs/2026-12-09-baseball-career-design.md` 11절(명단·옵션·IL·서비스 타임·동의권), 8절(승격·강등), 13절(저장), 14절 5번 화면(40인·26인 명단). 선행: 계획 1~3, 2B(`master`).

## 계획 4의 분할

계획 4는 한 번에 쓰기에는 하위 시스템이 너무 많아 넷으로 나눈다. 각 계획은 그것만으로 동작하는 게임을 낳는다.

| 계획 | 내용 | 상태 |
|---|---|---|
| **4A (이 문서)** | 40인 명단, 서비스 타임, 옵션, IL, 내 선수 승격·강등 규칙, 명단 화면 | 지금 |
| 4B | 구단 운영 AI(`gm-ai.ts`): `rebalanceOrg` 대체, DFA·웨이버·outright, 트레이드(마감일·비시즌), 마이너 FA, 옵트아웃 | 4A 뒤 |
| 4C | 시장 가치·구단 한도·계약(연봉·옵션·계약금·유예·인센티브), 에이전트, 연봉 조정, 연장·FA 협상, 퀄리파잉 오퍼, 계약 화면 | 4B 뒤 |
| 4D | 아마추어 드래프트·국제 계약(은퇴 보충을 대체), 입단 경로 | 4C 뒤 |

## 이 계획의 범위

- 하는 것: `rules.ts`의 명단·서비스·옵션·IL 상수, `World.forty`, 선수별 서비스 일수·옵션·IL 상태, 40인 명단 규칙(26인 현역은 모두 40인), IL 등재·복귀·대체 콜업, 시즌 끝 옵션 소진 판정, 내 선수의 강등 가능 여부 판정과 동의 요청, 명단·서비스 타임 표시.
- 하지 않는 것: DFA·웨이버·outright(옵션이 없는 선수를 강등하려 하면 이 계획에서는 "강등 불가, 유지"로 처리한다 → 4B), 룰5·마이너 FA·마이너 계약 옵트아웃(4B·후속), 연봉·계약 조항(마이너 강등 거부 조항은 선수 필드 `noDemotion`만 만들어 두고 값은 항상 false → 4C), 9월 28인 확대(4B), 더블헤더 추가 1명(없음).

## Global Constraints

- `src/sim/**`, `src/career/**`, `src/npc/**`, `src/llm/**`는 `document`, `window`, `localStorage`, `fetch`를 쓰지 않는다. `Math.random()` 금지, 랜덤은 `worldRng(world)`나 시드 기반 `createRng`만.
- 숫자는 전부 `src/career/rules.ts`에 모은다(새 협약이 나오면 그 파일만 고치도록). 이 숫자들은 기억에 의존한 값이므로 구현할 때 공식 자료로 검증하고, 다르면 ledger에 `Ruling:`을 남기고 고친다: 40인 명단, 26인 현역(투수 최대 13), IL 10일(투수 15일)·60일, 서비스 172일 = 1년, 옵션 3년분·한 해 20일 이상 마이너 = 1년분 소진, 서비스 5년 이상 옵션 동의권.
- 26인 현역 명단은 반드시 40인 명단 안에 있다. 60일 IL 선수는 40인에서 빠진다.
- LLM은 이 계획에서 새로 부르지 않는다. 프런트의 강등 결정은 `Decisions.front`가 그대로 하고, 규칙이 막을 수 있으면 막는다(규칙이 우선).
- 파일은 작업 트리에서 LF 줄바꿈이다(`.gitattributes`가 없고 `core.autocrlf=true`). 스크립트로 고칠 때 줄바꿈을 보존한다.
- `SAVE_VERSION`을 2 → 3으로 올린다(`World.forty`, `PlayerStatus` 필드 추가). 옛 저장은 "호환되지 않는 저장 데이터"로 안내한다.
- 화면 문구는 한국어.

## Review Focus

1. 명단 불변식: 어떤 날, 어떤 시점에 저장·불러와도 (a) 구단 40인 명단은 40명 이하이고 중복이 없으며 (b) 현역 MLB(IL 아닌 선수)는 전부 40인에 있고 (c) IL이 아닌 MLB 현역 수는 26이다 → Task 2·4·7에서 `rosterProblems` 오라클로 매일 검사한다.
2. IL 선수의 흔적: IL 선수가 라인업·선발·불펜에 나오지 않고, 서비스 일수는 계속 쌓이고(IL 중에도 MLB 등록), 복귀 때 자리가 없어 누가 내려가는지가 예측 가능하다. 내 선수가 IL일 때 `clubOf`·`moveMe`·포지션 권유·훈련 선택이 예외를 던지지 않는다(Task 4·5).
3. 옵션과 동의권 경계: 옵션 3년을 다 쓴 선수, 서비스 4년 364일 vs 5년 정각, 40인 밖 선수(옵션이 필요 없음)는 강등 판정이 정확하다. 거절당하면 프런트의 강등 결정이 "유지"가 되고 이벤트가 남는다(Task 5).
4. 40인이 꽉 찼을 때 승격: 내 선수가 MLB로 올라가려면 누군가 40인에서 빠져야 한다. 빠지는 선수는 MLB 현역·IL·내 선수가 아니다(Task 2·5).
5. 은퇴·성장 뒤: AI 선수가 은퇴로 빠지면 `forty`에서도 빠진다. 시즌 끝 `clearIL` 뒤 `rebalanceOrg`가 예외 없이 돌아간다(Task 4·7).

---

## 파일 구조

```
src/career/rules.ts      명단·서비스·옵션·IL 상수 추가
src/career/world.ts      World.forty, PlayerStatus 필드, SAVE_VERSION = 3, createWorld의 40인 구성
src/career/roster.ts     (새) 40인 조작, 서비스 연차·옵션 계산, IL 등재·복귀·콜업, 강등 가능 판정, 불변식 검사
src/career/day.ts        endOfDay에서 서비스·옵션 일수 누적
src/career/lineup.ts     IL 선수 제외
src/career/career.ts     stepDay: IL 처리, 시즌 끝 처리, 강등 거부 이벤트
src/career/offseason.ts  moveMe가 규칙을 지키고 40인을 갱신, advanceWeek의 프런트 강등 판정
src/career/growth.ts     AI 은퇴 때 forty에서도 제거
src/ui/format.ts         명단 표 만들기(순수 함수)
src/ui/screens/league.ts 내 팀 명단(40인·26인·IL) 표시
src/ui/screens/day.ts    IL·서비스 타임 한 줄, 동의 요청 버튼
tests/career/roster.test.ts, tests/career/roster-flow.test.ts, tests/ui/format.test.ts
```

---

### Task 1: 상수와 데이터 필드

**Files:**
- Modify: `src/career/rules.ts`, `src/career/world.ts`, `tests/career/fixtures.ts`(필요 시), `tests/save.test.ts`(버전 기대값이 있으면)
- Create: `tests/career/roster.test.ts`

**Interfaces:**
- Produces(`rules.ts`):
```ts
export const ROSTER_FORTY = 40
export const ACTIVE_SIZE = 26                 // 기존 ROSTER_SIZE와 같은 값. 새 이름으로 쓰고 ROSTER_SIZE는 남겨 둔다
export const PITCHER_ACTIVE_MAX = 13
export const IL_MIN_DAYS = { hitter: 10, pitcher: 15 } as const
export const IL_LONG_DAYS = 60                // 남은 일수가 이 이상이면 60일 IL(40인에서 빠짐)
export const SERVICE_DAYS_PER_YEAR = 172
export const OPTION_YEARS = 3
export const OPTION_MINOR_DAYS = 20           // 한 해 이 일수 이상 마이너 = 옵션 1년분 소진
export const CONSENT_SERVICE_YEARS = 5        // 서비스 연차가 이 이상이면 마이너 강등에 본인 동의 필요
```
- Produces(`world.ts`):
```ts
// PlayerStatus에 추가
mlbDays: number          // 통산 MLB 서비스 일수(등록 일수, IL 포함)
seasonMlbDays: number    // 이번 시즌 누적(최대 SERVICE_DAYS_PER_YEAR)
minorDays: number        // 이번 시즌 40인 소속 마이너 일수
optionsUsed: number      // 소진한 옵션 연수 0..OPTION_YEARS
il: { sinceDay: number; minDays: number; long: boolean } | null
noDemotion: boolean      // 마이너 강등 거부 조항(계획 4C가 값을 정한다. 지금은 항상 false)
// World에 추가
forty: Record<string, string[]>   // 팀 id → 40인 명단 선수 id(중복 없음)
```
- `freshStatus()`가 새 필드를 기본값(0, 0, 0, 0, null, false)으로 채운다. `createWorld`는 구단별 `forty`를 만든다: MLB 26명 전부 + AAA·AA 선수 중 `overall`이 높은 순으로 14명(남는 자리를 채울 때 투수·야수 모두 최소 4명씩 포함되도록 한다). 내 선수가 AAA·AA에 있어도 평범한 후보로 취급한다(특별 대우 없음, 이미 정해진 레벨 규칙 그대로).

- [ ] **Step 1: 실패하는 테스트 작성** (`tests/career/roster.test.ts`)
  - `새 월드: 모든 구단의 forty는 40명이고 중복이 없으며 MLB 26명이 전부 들어 있다`(30개 구단)
  - `새 월드: forty의 나머지 14명은 AAA·AA 선수이고 투수·야수가 각각 최소 4명`
  - `새 월드: 모든 선수의 서비스·옵션 필드는 0이고 il은 null`
  - `SAVE_VERSION은 3이고 저장→불러오기에서 forty가 보존된다`
  - `rules 상수 값`: `ROSTER_FORTY 40, ACTIVE_SIZE 26, IL_MIN_DAYS {10,15}, SERVICE_DAYS_PER_YEAR 172, OPTION_YEARS 3`
- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/career/roster.test.ts` — Expected: FAIL.
- [ ] **Step 3: 구현** — 상수, 필드, `freshStatus`, `createWorld`의 `forty`, `SAVE_VERSION = 3`. `fromJson`이 `forty`를 읽을 수 있게 필수 필드 검증에 `isObj(raw.forty)`를 추가한다.
- [ ] **Step 4: 전체 확인** — Run: `npm test && npx tsc --noEmit` — Expected: 통과.
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 40인 명단과 서비스·옵션·IL 필드"`

---

### Task 2: 명단 조작과 불변식 오라클 (`roster.ts`)

**Files:**
- Create: `src/career/roster.ts`, (테스트는 `tests/career/roster.test.ts`에 추가)

**Interfaces:**
- Consumes: Task 1 필드, `overall`/`hitterValue`/`pitcherValue`, `clubKey`
- Produces:
```ts
export const serviceYears = (st: PlayerStatus): number            // Math.floor(mlbDays / 172)
export const optionsLeft = (st: PlayerStatus): number              // OPTION_YEARS - optionsUsed
export const isActiveMlb = (world: World, id: string): boolean     // clubs[MLB:팀]에 있고 il이 null
export function addToForty(world: World, teamId: string, id: string): string | null
   // 이미 있으면 null. 40명이 꽉 찼으면 "빠질 선수"를 정해 forty에서 빼고 그 id를 돌려준다. 빠질 선수 = MLB 클럽 소속이 아니고, 내 선수가 아니고, value(overall)가 가장 낮은 40인 선수. 후보가 없으면 Error.
export function removeFromForty(world: World, teamId: string, id: string): void
export function rosterProblems(world: World): string[]             // 불변식 위반 목록(비어 있어야 정상). 검사: 팀별 forty ≤ 40·중복 없음·존재하는 선수, MLB 클럽의 비IL 선수는 forty에 있음, 비IL 현역 수 = 26, 60일 IL 선수는 forty에 없음, 한 선수는 한 클럽에만 있음
```

**규칙:** `value`는 투수 `pitcherValue`, 야수 `hitterValue`가 아니라 단순히 `overall(p)`를 쓴다(종류가 달라도 비교 가능). 동률은 id 오름차순.

- [ ] **Step 1: 실패하는 테스트 작성**
  - `serviceYears: 171일=0년, 172일=1년, 344일=2년, 343일=1년`, `optionsLeft`
  - `addToForty: 이미 있으면 null`
  - `addToForty: 꽉 찼으면 MLB 소속·내 선수가 아닌 가장 낮은 선수가 빠지고 그 id를 돌려준다`(내 선수를 가장 낮은 value로 만들어도 빠지지 않는다)
  - `addToForty: 후보가 없으면(전부 MLB·내 선수) Error`
  - `removeFromForty`
  - `rosterProblems: 새 월드는 빈 배열`, `일부러 어긋난 월드(forty 41명, MLB 선수를 forty에서 제거, 중복 id)는 각각 문제를 돌려준다`
- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/career/roster.test.ts` — Expected: 새 테스트 FAIL.
- [ ] **Step 3: 구현** — 위 시그니처대로.
- [ ] **Step 4: 통과 확인** — Run: `npx vitest run tests/career/roster.test.ts && npx tsc --noEmit` — Expected: PASS.
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 40인 명단 조작과 불변식 검사"`

---

### Task 3: 서비스 타임과 옵션 누적

**Files:**
- Modify: `src/career/day.ts`(`endOfDay`), `src/career/career.ts`(시즌 끝 처리), 필요하면 `src/career/offseason.ts`(`startNextSeason`에서 시즌 누적값 초기화)
- Test: `tests/career/roster.test.ts` 또는 `tests/career/roster-flow.test.ts`(새)

**Interfaces:**
- Consumes: Task 1·2
- Produces:
```ts
// roster.ts에 추가
export function accrueDay(world: World): void      // 정규시즌 하루 끝에 호출. 포스트시즌·비시즌에는 호출하지 않는다
export function settleSeason(world: World): void   // 시즌 끝(포스트시즌 → 비시즌 전환 직후) 한 번 호출
```
- `accrueDay`: 팀별로 MLB 클럽 소속(IL 포함) 선수는 `seasonMlbDays < 172`이면 `mlbDays++`, `seasonMlbDays++`. `forty`에 있고 MLB 클럽이 아닌 클럽에 있는 선수는 `minorDays++`. 40인 밖 선수는 아무것도 세지 않는다.
- `settleSeason`: `forty`에 있고 `minorDays ≥ OPTION_MINOR_DAYS`인 선수는 `optionsUsed = min(OPTION_YEARS, optionsUsed + 1)`. 모든 선수의 `seasonMlbDays`·`minorDays`를 0으로 만든다. (옵션은 그 해 40인 소속으로 마이너에서 20일 이상 있었을 때만 소진한다. 시즌 중에 40인에 들어왔거나 빠진 선수는 시즌 끝 시점의 소속 기준으로 판정한다 — 단순화이므로 코드에 `shortcut:` 주석을 단다.)
- `endOfDay`(또는 `playDay`의 끝)에서 `accrueDay`를 부르고, `stepDay`가 `phase`를 `offseason`으로 바꾸는 곳에서 `settleSeason`을 부른다.

- [ ] **Step 1: 실패하는 테스트 작성**
  - `하루가 지나면 MLB 선수의 mlbDays가 1 늘고 AAA 40인 선수는 minorDays가 1 늘며 40인 밖 마이너 선수는 변하지 않는다`
  - `seasonMlbDays는 172에서 멈춘다(mlbDays도 더는 늘지 않는다)`
  - `IL 중인 MLB 선수도 서비스 일수가 쌓인다`(Task 4 뒤에 통과해도 되지만 이 단계에서는 `status.il`을 직접 넣어 확인)
  - `settleSeason: minorDays 20은 옵션 1년분 소진, 19는 소진 안 함, 40인 밖은 소진 안 함, optionsUsed는 3에서 멈춘다`
  - `settleSeason 뒤 seasonMlbDays·minorDays는 0`
  - `시즌 하나를 끝까지 돌리면 포스트시즌 중에는 mlbDays가 늘지 않는다`(느리므로 `fastForward('seasonEnd')` 한 번 + 포스트시즌 진행 전후 비교로 최소한만)
- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/career/roster-flow.test.ts` — Expected: FAIL.
- [ ] **Step 3: 구현**.
- [ ] **Step 4: 전체 확인** — Run: `npm test && npx tsc --noEmit` — Expected: 통과(시즌 시뮬레이션 시간이 30초 한도를 넘지 않는지 `tests/career/season.test.ts` 소요 시간도 확인).
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 서비스 타임과 옵션 소진 누적"`

---

### Task 4: 부상자 명단(IL)

**Files:**
- Modify: `src/career/roster.ts`, `src/career/lineup.ts`, `src/career/career.ts`(`stepDay`), `src/career/offseason.ts`/`career.ts`(시즌 끝 `clearIL`), `src/career/growth.ts`(은퇴 시 `forty`에서 제거), 내 선수가 IL일 때 예외가 나는 곳(`positions.ts`의 `positionCandidates`, `moveMe`)
- Test: `tests/career/roster-flow.test.ts`

**Interfaces:**
- Consumes: Task 1~3
- Produces:
```ts
// roster.ts
export function processIL(world: World): { placed: string[]; activated: string[] }   // 정규시즌 하루 끝(medical 결정 반영 뒤)에 호출. 30개 구단 모두.
export function clearIL(world: World): void   // 시즌 끝: 모든 IL 해제, 콜업으로 늘어난 MLB 클럽을 같은 수만큼 AAA로 돌려보내 크기를 되돌린다
```
- `processIL` 규칙:
  - 등재: MLB 클럽의 비IL 선수 중 `status.injury.daysLeft ≥ 야수 10 / 투수 15`이면 `status.il = { sinceDay: dayIndex, minDays: 10|15, long: daysLeft ≥ 60 }`. 60일 IL(`long`)이면 `removeFromForty`.
  - 대체 콜업(등재 직후): 같은 종류(투수/야수)로 AAA 클럽의 부상 없는 선수 중 `overall`이 가장 높은 선수를 고른다. 내 선수는 후보에서 제외. 그 선수를 AAA 클럽에서 MLB 클럽으로 옮기고(MLB 클럽은 26 + IL 수), `addToForty`로 40인에 넣는다(이 때 `addToForty`가 빼내는 선수는 MLB·내 선수가 아니다). AAA에 후보가 없으면 AA에서 찾는다.
  - 복귀: `il`이 있고 `injury === null`이며 `dayIndex − sinceDay ≥ minDays`이면 `il = null`. `long`이었으면 `addToForty`(꽉 찼으면 `addToForty`가 빼내는 선수가 생길 수 있음). 복귀 시 같은 종류의 비IL MLB 현역 중 `overall`이 가장 낮은 선수(내 선수·방금 복귀한 선수 제외; 후보가 없으면 내 선수 포함 전체)를 AAA 클럽으로 보낸다(그 선수는 40인에 남는다).
  - 같은 날 여러 명이어도 위 순서(등재→콜업→복귀→내려보내기)를 선수 id 오름차순으로 처리한다.
- `lineup.ts`: `buildSideFrom`에서 `status.il`이 있는 선수는 후보(`all`)에서 제외한다(비상 배치에서도 쓰지 않는다).
- `clearIL`: IL 선수를 모두 `il = null`로 하고(`long`은 `addToForty`), 팀별로 MLB 클럽이 26명을 넘는 만큼 위 "복귀" 규칙으로 가장 낮은 선수들을 AAA로 보낸다. 끝나면 모든 팀 MLB 클럽은 정확히 26명이다.
- 내 선수가 IL일 때: `positionCandidates`는 `[]`, `moveMe`는 내 선수가 IL이면 `Error('부상자 명단 중에는 이동할 수 없습니다')`, 프런트 승격·강등 판단은 IL 중에는 하지 않는다(14일 주기 점검과 비시즌 3주차 모두 건너뜀). 하루 화면에서 훈련 선택은 기존대로 부상 중 `rest`·`coach`만.
- `growth.ts`의 AI 은퇴: `ids.splice` 옆에서 `forty` 해당 팀 목록에서도 제거한다.
- 내 선수의 IL 등재·복귀는 `news`와 이벤트(`'injury'`는 이미 있음, 복귀는 `'recovered'`)에 `부상자 명단에 올랐습니다`, `부상자 명단에서 돌아왔습니다`를 남긴다(다른 선수는 소식 없음).

- [ ] **Step 1: 실패하는 테스트 작성**
  - `등재: 야수 daysLeft 10·투수 14는 경계 — 야수 10은 IL, 야수 9는 아님, 투수 15는 IL, 투수 14는 아님`
  - `60일 IL은 40인에서 빠지고 MLB 클럽 크기는 26+IL 수, 비IL 현역은 26`
  - `대체 콜업: 같은 종류의 AAA 최고 선수가 올라오고 40인에 들어간다. 내 선수는 후보가 아니다`
  - `복귀: injury가 없어지고 minDays가 지나야 복귀하고, 가장 낮은 같은 종류 선수가 AAA로 간다. 복귀 전에는 il이 유지된다`
  - `IL 선수는 buildSide의 라인업·선발·불펜에 없다`(IL 선수를 일부러 팀 최고 선수로 만들어 확인)
  - `clearIL: 끝나면 모든 팀 MLB 클럽이 26명이고 rosterProblems가 비어 있고 rebalanceOrg가 예외 없이 돈다`
  - `내 선수가 IL: positionCandidates [], moveMe는 Error, stepDay(rest)가 예외 없이 돌고 서비스 일수가 쌓인다`
  - `AI 은퇴(growWorld) 뒤 forty에 존재하지 않는 id가 없다`
  - `하루 루프 30일 동안 매일 rosterProblems가 비어 있다`(`playDay`가 아닌 `stepDay` 사용, 30개 구단 전부 검사)
- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/career/roster-flow.test.ts` — Expected: FAIL.
- [ ] **Step 3: 구현**. `stepDay`에서 `medical` 결정을 반영한 **뒤**, 정규시즌이면 `processIL(world)`를 부르고, 내 선수가 등재·복귀했는지 확인해 이벤트를 만든다. 시즌 끝 처리(`phase = 'offseason'`로 바꾸는 곳)에서 `clearIL(world)` 후 `settleSeason(world)`.
- [ ] **Step 4: 전체 확인** — Run: `npm test && npx tsc --noEmit` — Expected: 통과(득점 보정 테스트가 흔들리면 IL 제외가 라인업을 바꾼 것이므로 원인 확인; 허용 범위 4.1~4.9는 유지).
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 부상자 명단과 대체 콜업"`

---

### Task 5: 내 선수의 승격·강등 규칙

**Files:**
- Modify: `src/career/roster.ts`(`canSendDown`), `src/career/offseason.ts`(`moveMe`), `src/career/career.ts`(주기 점검), `src/career/offseason.ts`(`advanceWeek` 3주차), `src/career/world.ts`(`MyState.pendingConsent`)
- Test: `tests/career/roster-flow.test.ts`

**Interfaces:**
- Consumes: Task 1~4
- Produces:
```ts
// roster.ts
export type DemoteCheck = { ok: true } | { ok: false; reason: 'option' | 'service' | 'clause' }
/** 내 선수를 마이너 레벨로 내릴 수 있는지(MLB → 마이너, 또는 40인 소속의 마이너 → 더 낮은 마이너는 옵션을 쓰지 않으므로 항상 ok). */
export function canSendDown(world: World, id: string): DemoteCheck
// world.ts MyState에 추가
pendingConsent: { to: Level; reason: 'service' | 'clause' } | null
// offseason.ts
export function respondConsent(world: World, accept: boolean): void   // 수락이면 moveMe(to)와 같은 처리, 거절이면 pendingConsent를 지우고 소식·프런트 신뢰도 −1
```
- `canSendDown`: 대상이 40인에 있고 `level === 'MLB'`에서 내려가는 경우만 규칙을 적용한다.
  - `noDemotion`이면 `{ok:false, reason:'clause'}`
  - `optionsLeft === 0`이면 `{ok:false, reason:'option'}`(DFA 경로는 4B. 여기서는 "옵션이 남지 않아 강등 불가")
  - `serviceYears ≥ CONSENT_SERVICE_YEARS`면 `{ok:false, reason:'service'}`(본인 동의가 있으면 가능)
  - 순서는 위 순서(`clause` → `option` → `service`). 40인 밖 선수와 마이너 안의 이동은 `{ok:true}`.
- `moveMe(world, to)`: 승격이면 `addToForty`(내 선수가 40인 밖이면 들어간다. 이때 빠지는 선수가 있으면 뉴스 없음). 강등이고 `canSendDown`이 `ok`가 아니면 `Error`(호출하는 쪽이 먼저 판정해야 한다). 이미 IL이면 Error(Task 4). 이동으로 맞바꿈된 상대 선수는 40인 소속이 바뀌지 않는다.
- 프런트 결정 처리(`stepDay`의 14일 주기와 `advanceWeek` 3주차): 결정이 `demote`이고 내가 MLB이면 `canSendDown`을 먼저 본다.
  - `ok` → 기존대로 강등.
  - `service`·`clause` → `pendingConsent = { to, reason }`을 만들고 이벤트(`'positionOffer'` 종류와 같이 멈춤: 새 종류 `'consent'`를 `CareerEvent`와 `STOP_KINDS`에 추가) `"프런트가 마이너행을 요청합니다. 동의가 필요합니다"`. 선수는 아직 안 내려간다.
  - `option` → 강등하지 않고 뉴스 `옵션이 남지 않아 강등할 수 없습니다`(이벤트 `'news'`).
  - 이미 `pendingConsent`가 있으면 새 요청을 만들지 않는다. 프런트 신뢰도 변화(`noteFront`)는 실제로 이동했을 때만.
- 승격 결정(`promote`)은 기존대로 이동하되 `moveMe`가 40인 처리를 한다.
- 빠르게 넘기기는 `consent` 이벤트에서 멈춘다(`STOP_KINDS`).

- [ ] **Step 1: 실패하는 테스트 작성**
  - `canSendDown: 40인 밖은 ok, 옵션 소진(optionsUsed 3)은 option, 서비스 5년 정각(860일)은 service, 4년 171일(859일)은 ok, noDemotion은 clause, 우선순위(clause > option > service)`(경계: `serviceYears` 4 vs 5)
  - `moveMe 승격: 40인 밖 선수가 40인에 들어가고, 꽉 찼으면 MLB·내 선수가 아닌 낮은 선수가 빠진다`
  - `moveMe 강등이 canSendDown 불가면 Error`
  - `프런트 demote + service 불가 → pendingConsent가 생기고 선수는 안 움직이며 'consent' 이벤트가 stopEvent를 일으킨다`
  - `respondConsent(true)는 이동하고 pendingConsent를 지운다, (false)는 이동 없이 지우고 신뢰도가 1 내려간다`
  - `프런트 demote + 옵션 소진 → 이동 없이 news 이벤트`
  - `이미 pendingConsent가 있으면 새 요청을 만들지 않는다`
  - `IL 중에는 프런트 점검이 건너뛰어진다`
- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/career/roster-flow.test.ts` — Expected: FAIL.
- [ ] **Step 3: 구현**(`SAVE_VERSION`은 이미 3이므로 `MyState` 필드 추가만. `createWorld`가 `pendingConsent: null`을 넣는다).
- [ ] **Step 4: 전체 확인** — Run: `npm test && npx tsc --noEmit` — Expected: 통과.
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 내 선수 강등 규칙과 동의 요청"`

---

### Task 6: 명단 화면과 동의 버튼

**Files:**
- Modify: `src/ui/format.ts`, `src/ui/screens/league.ts`, `src/ui/screens/day.ts`, `src/ui/app.ts`(Ctx에 동의 응답 연결)
- Test: `tests/ui/format.test.ts`

**Interfaces:**
- Consumes: Task 1~5
- Produces(`format.ts`, 순수 함수):
```ts
export type RosterRow = { name: string; position: string; age: number; level: string; status: '현역' | 'IL' | '40인(마이너)'; serviceYears: number; optionsLeft: number }
/** 소속 팀의 40인 명단 전부(현역·IL·마이너 40인 선수). 현역 → IL → 마이너 순, 같은 그룹 안에서는 overall 내림차순. */
export function rosterRows(world: World, teamId: string): RosterRow[]
export function serviceLabel(st: PlayerStatus): string   // 예: "서비스 3년 52일 · 옵션 1년 남음"
```
- 하루 화면: 내 선수 상태 줄에 `serviceLabel`과 IL이면 `부상자 명단(N일째)`을 덧붙인다. `pendingConsent`가 있으면 제안 영역처럼 "프런트가 마이너행({AAA 등})을 요청합니다 — 동의 / 거절" 버튼을 보인다. 팀·리그 화면에는 내 팀의 `rosterRows`를 표(`table`)로 보여 준다(40행).
- 서비스 연차 표기: `Math.floor(mlbDays/172)`년 + `mlbDays % 172`일.

- [ ] **Step 1: 실패하는 테스트 작성**
  - `rosterRows: 40행이고 현역 26, 정렬 순서(현역 → IL → 마이너), 현역끼리는 overall 내림차순`
  - `rosterRows: IL 선수는 'IL'로 표시`(Task 4의 IL 상태를 직접 넣어)
  - `serviceLabel: 0일 → "서비스 0년 0일 · 옵션 3년 남음", 344일 + 옵션 2 소진 → "서비스 2년 0일 · 옵션 1년 남음"`
- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/ui/format.test.ts` — Expected: FAIL.
- [ ] **Step 3: 구현** — 순수 함수 → 화면.
- [ ] **Step 4: 확인** — Run: `npm test && npx tsc --noEmit && npm run build` — Expected: 통과·빌드 성공.
- [ ] **Step 5: 직접 확인(가능하면)** — `npm run dev`에서 팀·리그의 명단 표, 하루 화면의 서비스 줄, 동의 버튼을 본다. 브라우저를 쓸 수 없으면 "확인 못 함"으로 최종 보고에 적는다.
- [ ] **Step 6: 커밋** — `git add -A && git commit -m "feat: 명단 화면과 동의 버튼"`

---

### Task 7: 시즌 통합 테스트

**Files:**
- Create: `tests/career/roster-season.test.ts`

**규칙:** 시즌 하나를 돌리는 비싼 테스트는 하나만 만든다(`fastForward('seasonEnd')`, 타임아웃 한도 안). 그 안에서 확인한다.

- [ ] **Step 1: 테스트 작성**
  - `시즌 중 (매 7일 시점에 콜백으로) rosterProblems가 비어 있다`(`fastForward`는 7일마다 양보하므로 대신 `stepDay`를 직접 반복하되 30일 간격으로 검사하고 마지막에 시즌 끝까지)
  - `시즌이 끝나면 모든 팀 MLB 클럽이 26명이고 IL이 없으며 minorDays·seasonMlbDays가 0이다`
  - `MLB 선수의 서비스 일수가 한 시즌 172를 넘지 않고, 시즌을 통째로 뛴 MLB 선수는 172`
  - `비시즌을 한 주씩 끝까지 진행해도(다음 시즌 시작까지) 예외가 없고 rosterProblems가 비어 있다`
  - `저장→불러오기 뒤에도 rosterProblems가 비어 있고 forty·status가 같다`
  - `내 선수가 IL에 오른 시즌: (시드를 바꿔 가며 IL이 나온 시드 하나를 고정)`은 부상 확률에 의존하므로 만들지 않는다. 대신 Task 4의 직접 구성 테스트로 갈음한다.
- [ ] **Step 2: 실행** — Run: `npx vitest run tests/career/roster-season.test.ts` — 통과하지 않으면 구현 결함이니 해당 Task 코드를 고친다(테스트를 약하게 만들지 않는다).
- [ ] **Step 3: 전체 확인** — Run: `npm test && npx tsc --noEmit && npm run build` — Expected: 통과. 전체 테스트 시간이 눈에 띄게 늘었으면(예: 이전의 1.5배 이상) 최종 보고에 적는다.
- [ ] **Step 4: 커밋** — `git add -A && git commit -m "test: 명단·IL·서비스 시즌 통합 테스트"`
