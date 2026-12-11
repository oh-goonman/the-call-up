# 계획 7: 감독의 경기 운영 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 내 팀 경기에서 감독 LLM이 타순뿐 아니라 선발 출전, 선발 투수, 작전 계획까지 한 번의 호출로 정하고, 시뮬레이션이 그대로 실행한다.

**Architecture:** 감독의 답은 `ManagerCall`(교체·타순·선발·계획) 하나로 묶는다. `career/lineup.ts`가 고를 수 있는 선수를 정하고(`managerOptions`) 답을 규칙이 만든 side에 적용한다(`applyManagerCall`). 계획 검증은 이미 있는 `validatePlan`을 쓰고, 어긋나는 부분만 규칙 기본값으로 돌아간다. 경기 중 실행은 `sim/game.ts`의 기존 코드에 빠진 규칙 두 개를 더한다.

**Tech Stack:** TypeScript, Vite, Vitest. 런타임 의존성 없음.

**Spec:** `docs/superpowers/specs/2026-12-09-baseball-career-design.md` (6절 작전 계획·작전 실행, 8절 하루, 9절 NPC 표, 17절)

## Global Constraints

- `src/sim`, `src/career`, `src/npc`, `src/llm`은 `document`/`window`/`localStorage`/`Math.random`을 쓰지 않는다. 규칙 숫자는 `src/career/rules.ts` 또는 기존 자리.
- 내 팀 경기만 감독 LLM이 정한다. 선발 라인업과 **같은 호출 한 번**으로 받고, 경기 중에는 LLM을 부르지 않는다.
- 다른 팀 경기, LLM 실패, 검증 탈락, 빠르게 넘기기(`fast`)는 규칙 기본 계획을 쓴다. 빠르게 넘기기는 지금처럼 감독에게 묻지 않는다.
- 계획 범위: 도루·히트앤드런 적극성 0~100, 번트 `none|lateClose|aggressive`, 선발 투구 수 60~130, 실점 1~8.
- 불펜은 그날 등판 가능한 투수만. 대타·대주자·대수비는 벤치에 있는 선수만, 한 번 빠진 선수는 재출전 불가.
- 감독은 가능 포지션에만 선수를 배치한다. 선발 투수 등판 간격 4일 이상(`availableFromDay`).
- `SAVE_VERSION`은 10 그대로. 새 저장 필드는 없어도 읽혀야 한다.
- 모든 태스크는 `npm test`와 `npm run build`가 통과한 상태로 커밋한다. 커밋 끝에 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

- 감독이 쉬어야 할 선수(부상, 피로 90 이상, 포지션 거절로 쉬는 날의 내 선수)를 다시 넣으려 한다 → 교체가 거절되고 규칙 라인업이 나온다. (Task 3)
- 같은 날 두 경기(재편성)에서 두 번째 경기의 가능 선수·불펜이 첫 경기 뒤 달라진다 → 안 맞는 부분만 규칙으로 돌아가고 경기는 진행된다. (Task 3)
- LLM이 계획에 없는 id, 범위 밖 숫자, 계획 누락을 보낸다 → 타순 결정은 살리고 계획만 기본값. (Task 3, 4)
- 대타 필드가 없는 예전 저장 파일의 기록에 경기를 더한다 → `NaN`이 생기지 않는다. (Task 2)
- 감독이 내 선수를 벤치에 둔다 → 소식 문구가 실제 출전과 맞는다. (Task 4)

---

### Task 1: 롱릴리프 등판과 대수비 조건

**Files:**
- Modify: `src/sim/game.ts` (`changePitcher`, `// 대수비` 블록)
- Test: `tests/sim/game-rules.test.ts`

**Interfaces:**
- Consumes: `GamePlan.longReliefIds`, `GamePlan.pinch.{fromInning,maxRunDiff,defenseSubs}`, `canPlayAt`
- Produces: 시그니처 변화 없음

- [ ] **Step 1: 실패하는 테스트 작성** (`tests/sim/fixtures.ts`의 `makeSide` 사용)
  - `'5회 이전에 선발이 내려가면 롱릴리프가 먼저 나온다'`: `starterRunLimit: 8`, `starterPitchLimit: 60`, 선발 `stamina = 1`, `longReliefIds: [bullpen 마지막 id]`로 여러 경기. 홈 팀의 첫 구원 투수(`Object.keys(g.pitching)` 중 홈 불펜의 첫 항목)가 모두 롱릴리프.
  - `'대수비는 fromInning부터, 이기고 점수 차가 maxRunDiff 이하일 때만'`: `fromInning: 1, maxRunDiff: 10, defenseSubs: [{outId, inId}]`이면 여러 경기 중 `fieldingChances[inId] > 0`인 경기가 있다. `maxRunDiff: 0`이면 한 번도 없다.
  - `'대수비 선수가 그 포지션을 볼 수 없으면 넣지 않는다'`: `inId` 선수의 `posSkill`을 전부 0 → `fieldingChances[inId]`가 항상 없음.
- [ ] **Step 2:** `npx vitest run tests/sim/game-rules.test.ts` → 새 테스트 FAIL
- [ ] **Step 3: 구현**
  - `changePitcher`: 선발이 내려가고 `inning <= 5`면 `f.plan.longReliefIds`를 `bullpenOrder`보다 먼저 본다(9회 마무리, 7~8회 셋업 조건은 그대로).
  - 대수비: 지금의 `inning >= 8` 대신 `inning >= f.plan.pinch.fromInning && lead > 0 && lead <= f.plan.pinch.maxRunDiff` (`lead = f.runs - b.runs`). `canPlayAt(inP, f.positions[slot])`일 때만 교체.
- [ ] **Step 4:** `npm test` → PASS. 보정 테스트(`tests/sim/calibration.test.ts`)나 고정 시드 테스트가 깨지면 기대값을 임의로 넓히지 말고 원인을 보고한다.
- [ ] **Step 5: 커밋** `feat: 롱릴리프 등판과 대수비 조건`

---

### Task 2: 대타 기록

**Files:**
- Modify: `src/sim/game.ts` (`BattingLine`, `bl`, 대타 블록), `src/career/world.ts` (`emptyBat`, `addBatting`), `src/ui/format.ts` (`formatBatLine`)
- Test: `tests/sim/game-rules.test.ts`, `tests/career/world.test.ts`, `tests/ui/` 안의 `formatBatLine` 테스트 파일

**Interfaces:**
- Produces: `BattingLine.ph: number` (대타로 들어간 횟수)

- [ ] **Step 1: 실패하는 테스트**
  - `'대타로 들어가면 ph가 1'`: `fromInning: 1, maxRunDiff: 10, hitterIds: [strong.id]`(strong 95, 선두 타자 5) → `g.batting[strong.id].ph === 1`, 선발 타자들은 `ph === 0`.
  - `'ph가 없는 예전 기록에 더해도 숫자다'`: `const to = emptyBat(); delete (to as Partial<BattingLine>).ph;` 형태의 예전 객체에 `addBatting(old, { ...emptyBat(), ph: 1 })` → `old.ph === 1`. 반대 방향(`from`에 `ph` 없음)도 `NaN` 없음.
  - `'formatBatLine: 대타 횟수 표시'`: `ph: 1`이면 결과에 `'대타 1'` 포함, `ph: 0`이면 `'대타'` 없음.
- [ ] **Step 2:** 해당 테스트 실행 → FAIL
- [ ] **Step 3: 구현**
  - 대타가 실제로 투입될 때 `bl(ph).ph++`.
  - `addBatting`: `to[k] = (to[k] ?? 0) + (from[k] ?? 0)`. 키 목록은 `emptyBat()` 기준으로 돌아 예전 `to`에 `ph`가 없어도 채운다.
  - `src/save.ts`가 `BattingLine` 키를 검사하면 `ph`는 없어도 통과시킨다.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5: 커밋** `feat: 대타 기록`

---

### Task 3: 감독 결정을 경기에 적용

**Files:**
- Modify: `src/career/lineup.ts`, `src/career/day.ts`, `src/career/career.ts`
- Test: `tests/career/lineup.test.ts`, `tests/career/npc-flow.test.ts`

**Interfaces:**
- Produces (`src/career/lineup.ts`):
  ```ts
  export type ManagerCall = {
    swaps: { outId: string; inId: string }[]   // 선발 9명 중 outId 대신 벤치 inId
    order: string[] | null                     // 교체 뒤 9명의 타순
    starterId: string | null
    plan: unknown                              // validatePlan을 통과해야 쓴다
  }
  export type ManagerOptions = { benchIds: string[]; starterIds: string[] }
  export function managerOptions(world: World, side: TeamGameSide, day: number): ManagerOptions
  export function applyManagerCall(world: World, side: TeamGameSide, day: number, call: ManagerCall): TeamGameSide
  ```
- Produces (`day.ts`): `playDay(world, o: { call?: ManagerCall })`, `playScheduledGame(..., o: { makeup; postseason; call?: ManagerCall })` — `myOrder`를 대체
- `reorderLineup`은 그대로 두고 `applyManagerCall`이 쓴다.

**규칙:**
- `benchIds`: `side.bench` 중 부상 없음, 피로 `< REST_FATIGUE`, 포지션 거절로 쉬는 날의 내 선수 제외.
- `starterIds`: 로테이션(건강한 투수 중 체력 상위 `ROTATION_SIZE`) 중 `availableFromDay <= day`. 로테이션 계산은 `buildSideFrom`과 함수 하나를 같이 쓴다.
- 적용 순서: 교체 → 선발 투수 → `defaultPlan` 다시 만들기 → `validatePlan(call.plan, 새 roster)`가 통과하면 그 계획 → 타순.
- 교체는 전부 맞아야 적용(`inId ∈ benchIds`, `outId`는 선발, 중복 없음, `canPlayAt(in, out의 포지션)`). 하나라도 어긋나면 교체 없음. 빠진 선수는 벤치로 간다(아직 안 뛰었으므로).
- 선발·계획·타순은 각각 따로 검증하고 어긋난 것만 버린다.

- [ ] **Step 1: 실패하는 테스트** (`newWorld` + `buildSide`)
  - `'교체: 가능 포지션인 벤치 선수만'`: 유효한 교체 → 라인업에 `inId`가 `outId`의 포지션으로 있고 `bench`에 `outId`가 있음. 못 보는 포지션이나 없는 id → `lineup`이 원본과 같음.
  - `'교체: 부상자·피로 90 이상은 못 넣는다'`: 해당 선수가 `managerOptions(...).benchIds`에 없고, 교체해도 원본.
  - `'교체: 쉬는 날의 내 선수는 못 넣는다'`: `me.bench` 설정 + `day % DECLINED_BENCH_EVERY === 0`.
  - `'선발: 쉰 로테이션 투수만'`: `starterIds`의 다른 투수 → `startingPitcher.id` 변경. `availableFromDay = day + 1`인 투수나 불펜 id → 원본.
  - `'계획: 검증을 통과하면 그대로, 아니면 기본 계획'`: `{ ...side.plan, stealAggression: 90 }` → 90. `starterPitchLimit: 200` → 기본 계획 100. 이때 타순 결정은 적용됨.
  - `npc-flow.test.ts`: 기존 `reorderLineup`·타순 테스트가 그대로 통과(시그니처에 맞게 수정).
- [ ] **Step 2:** `npx vitest run tests/career/lineup.test.ts` → FAIL
- [ ] **Step 3: 구현.** `day.ts`는 내 팀 쪽에만 `applyManagerCall`을 부른다(홈·원정 모두). `career.ts`는 우선 `{ swaps: [], order: r.order, starterId: null, plan: null }`을 넘긴다.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5: 커밋** `feat: 감독의 교체·선발·작전 계획 적용`

---

### Task 4: 감독 LLM이 라인업과 계획을 함께 정한다

**Files:**
- Modify: `src/career/decisions.ts`, `src/npc/schemas.ts`, `src/npc/decisions.ts`, `src/career/career.ts` (`askLineup`)
- Test: `tests/npc/schemas.test.ts`, `tests/npc/decisions.test.ts`, `tests/career/npc-flow.test.ts`

**Interfaces:**
- Consumes: Task 3의 `ManagerCall`, `managerOptions`, `applyManagerCall`
- Produces:
  ```ts
  // decisions.ts
  type PitcherBrief = { id: string; name: string; velocity: number; stuff: number; movement: number; control: number; stamina: number }
  export type LineupCtx = {
    order: /* 기존 타자 항목 */[]; myId: string
    bench: (LineupCtx['order'][number] & { canPlay: Position[] })[]
    starters: PitcherBrief[]; starterId: string; relievers: PitcherBrief[]
  }
  lineup(ctx: LineupCtx): Promise<ManagerCall & { line: string }>
  // schemas.ts
  export const lineupSchema: (ctx: LineupCtx) => JsonSchema
  export const parseLineup: (ctx: LineupCtx) => (raw: unknown) => (ManagerCall & { line: string }) | null
  ```

**규칙:**
- 규칙 결정은 `{ swaps: [], order: null, starterId: null, plan: null, line: '' }`.
- 스키마: `swaps`(배열), `order`(9개), `starterId`(`starters`의 id enum), `plan`(`GamePlan`과 같은 모양. 범위는 Global Constraints. `closerId`는 `''`이 "없음"), `line`. 모두 required.
- `parseLineup`: `swaps`가 `order`·`bench`의 id이고 중복이 없으며, `order`가 **교체 뒤** 9명의 순열이어야 한다. 아니면 `null`. `starterId`가 목록에 없으면 `null`로 바꾼다. `plan.closerId === ''`는 `null`로 바꾸고, 계획의 나머지 검증은 하지 않는다(`applyManagerCall`이 한다). `plan`이 객체가 아니면 `plan: null`.
- 질문 문구: `'오늘 선발 타순(1~9번, id)을 정하세요. 필요하면 벤치 선수로 교체(swaps, canPlay 포지션만)하고, 선발 투수와 작전 계획(plan)도 정하세요. 불펜·대타·대주자·대수비는 목록에 있는 id만 쓰세요.'`
- `askLineup`: `ctx.bench`는 `managerOptions().benchIds`, `starters`는 `starterIds`, `relievers`는 `side.bullpen`. 감독 대사·벤치 문구는 `applyManagerCall`을 거친 **최종 side** 기준.
- `order.length !== 9`이면 지금처럼 LLM을 부르지 않는다.

- [ ] **Step 1: 실패하는 테스트**
  - `parseLineup`: `'교체 뒤 9명의 순열만 통과'`(교체 전 id가 남은 order → `null`), `'목록 밖 starterId는 null'`, `'closerId 빈 문자열은 null'`, `'plan이 없으면 plan null, 타순은 유지'`. 기존 순열 테스트는 새 시그니처로 옮긴다.
  - `decisions`: `'lineup: LLM 답을 쓰고, 실패하면 빈 결정'` → `toEqual({ swaps: [], order: null, starterId: null, plan: null, line: '' })`.
  - `npc-flow`: `'감독이 내 선수를 빼면 벤치 문구가 나온다'`(교체로 내 선수 제외 → 이벤트 문구 `'오늘은 벤치에서 대기합니다.'`, 경기 기록에 선발 아님), `'감독이 고른 선발 투수가 경기에 나온다'`(`starterId`를 규칙이 고른 투수와 다른 값으로 주면 그 투수의 `stats.gs`가 1 증가).
- [ ] **Step 2:** `npx vitest run tests/npc tests/career/npc-flow.test.ts` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5: 커밋** `feat: 감독 LLM이 선발과 작전 계획을 정한다`

---

### Task 5: 포스트시즌에도 감독 결정

**Files:**
- Modify: `src/career/postseason.ts` (`playPostseasonDay`), `src/career/career.ts` (`stepDay`)
- Test: `tests/career/postseason.test.ts`, `tests/career/npc-flow.test.ts`

**Interfaces:**
- Produces: `playPostseasonDay(world: World, o: { call?: ManagerCall } = {})`

- [ ] **Step 1: 실패하는 테스트**
  - `'포스트시즌 내 팀 경기에서도 감독에게 묻는다'`: 내 팀이 MLB 포스트시즌에 있는 월드, `fast` 아님 → spy의 `lineup` 호출 1번, 감독 이벤트 1개.
  - `'내 팀이 없으면 묻지 않는다'`: 탈락했거나 마이너면 호출 0번.
  - `'빠르게 넘기기는 묻지 않는다'`.
- [ ] **Step 2:** 해당 테스트 → FAIL
- [ ] **Step 3: 구현.** `stepDay`의 감독 호출(감독 기록 `managerLog` 저장 포함)을 정규시즌 분기 밖으로 옮겨 두 분기가 같이 쓴다. `playPostseasonDay`는 내 팀 경기에만 `call`을 넘긴다.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5: 커밋** `feat: 포스트시즌 감독 결정`
