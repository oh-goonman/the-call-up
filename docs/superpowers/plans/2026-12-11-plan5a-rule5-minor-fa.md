# 계획 5A: 룰5 드래프트와 마이너 FA Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 비시즌에 40인 밖 선수가 룰5로 다른 팀에 지명되거나 마이너 FA로 팀을 옮기고, 내 선수도 그 대상이 된다.

**Architecture:** 선수 상태에 프로 연차(`proSeasons`)를 두고 새 모듈 `rule5.ts`(보호·지명·반환)와 `minorfa.ts`가 비시즌 3주차에 돈다. 클럽 레벨당 26명 구조는 모든 이동을 **자리 맞교환**(2자 또는 3자 순환)으로 처리해 지킨다.

**Tech Stack:** TypeScript, Vitest(`tests/career/fixtures.ts`의 `newWorld`), 런타임 의존성 0개.

**Spec:** `docs/superpowers/specs/2026-12-09-baseball-career-design.md` 11절(룰5, 마이너 FA), 15절 2단계. 선행: 계획 4D(`master`).

## 계획 5의 분할

| 계획 | 내용 |
|---|---|
| **5A (이 문서)** | 프로 연차, 룰5, 마이너 FA |
| 5B | 퀄리파잉 오퍼, 사치세, PPI, 보상 지명권 |

## 스펙과 다른 점(의도)

1. 룰5는 한 라운드, 팀당 최대 1명. 지명료 대신 지명 팀의 AAA 선수 한 명이 원소속팀으로 간다(26명 구조 유지).
2. 보호 마감은 따로 두지 않고 지명 직전에 구단이 자동으로 40인에 넣는다. 내가 요청할 수 없다.
3. 룰5 선수의 반환은 2주 점검(내 선수는 프런트의 강등 판단) 때만 일어난다.
4. AI의 마이너 FA는 풀로 내보내지 않고, 대상자 일부가 같은 레벨·포지션끼리 구단을 맞바꾸는 것으로 처리한다.
5. 처음 만든 선수의 프로 연차는 `max(0, 나이 − 19)`로 추정한다.

## Global Constraints

- `src/sim`, `src/career`, `src/npc`, `src/llm`은 `document`·`window`·`localStorage`를 쓰지 않는다. `Math.random()` 금지. 룰5·마이너 FA 난수는 `createRng(hashSeed(world.seed, 'rule5' | 'minorFA', world.year))`.
- 새 숫자는 `src/career/rules.ts`. 모든 이동 뒤 `rosterProblems(world)`는 `[]`, 구단·레벨당 투수·야수 수는 이동 전과 같다(비시즌 1주차 직후 기존 예외는 그대로).
- 사용자가 아무것도 안 눌러도 비시즌과 시즌이 끝까지 진행되거나, 화면에 할 일이 보이고 거기서 풀 수 있다.
- `SAVE_VERSION` 8 → 9. 화면·소식 문구는 한국어(조사 맞춤). 줄바꿈은 파일마다 보존.

## Review Focus

1. 룰5 선수가 어떤 경로로든(2주 점검, IL 복귀, 프런트 강등, 트레이드) 반환 절차 없이 마이너로 간다(Task 3).
2. 내 선수가 지명·반환될 때 팀·레벨·10-5 연수·협상·보류 트레이드가 서로 어긋난다(Task 2·3).
3. 지명·반환에서 바꿀 상대가 없는 구단(포지션 선수 부족, 전원 IL)에서 예외가 난다(Task 2·3).
4. 마이너 FA 선택을 미룬 채 시즌이 시작되거나 은퇴해 낡은 선택이 남는다(Task 4).
5. 여러 해 돌리면 지명·보호로 40인이 망가진다(Task 5).

## 파일 구조

```
src/career/rules.ts      상수
src/career/rule5.ts      (새) rule5Eligible, protect, runRule5, returnRule5
src/career/minorfa.ts    (새) minorFaEligible, runMinorFa
src/career/world.ts      PlayerStatus.proSeasons·rule5, Choice 'minorFA', SAVE_VERSION 9
src/career/career.ts, offseason.ts, roster.ts, gm-ai.ts, trade.ts, choices.ts, src/save.ts
src/ui/…                 선택 패널 문구, 룰5 표시
```

---

### Task 1: 프로 연차와 자격

**Files:** Create `src/career/rule5.ts`, `src/career/minorfa.ts`, `tests/career/eligibility.test.ts`. Modify `world.ts`, `rules.ts`, `career.ts`(시즌 끝), `src/save.ts`.

**Interfaces — Produces:**
```ts
// rules.ts
RULE5_YOUNG_AGE = 18, RULE5_YEARS_YOUNG = 5, RULE5_YEARS_OLD = 4, MINOR_FA_SEASONS = 6
// world.ts
PlayerStatus.proSeasons: number                    // 끝난 프로 시즌 수. freshStatus는 0
PlayerStatus.rule5?: { from: string }              // 룰5로 온 선수(그 시즌 동안)
SAVE_VERSION = 9
export function rule5Eligible(world: World, id: string): boolean
export function minorFaEligible(world: World, id: string): boolean
```
- `rule5Eligible`: 어느 40인에도 없음, 클럽 소속, `proSeasons >= (age − proSeasons <= 18 ? 5 : 4)`.
- `minorFaEligible`: 어느 40인에도 없음, 클럽 소속, `il === null`, `proSeasons − mlbSeasons >= 6`.
- 시즌 종료 처리에서 모든 `status`의 `proSeasons++`. `createWorld`는 AI에 `max(0, age − 19)`, 내 선수 0.
- 저장: 버전 8은 호환 안 됨, 어떤 선수의 `proSeasons`가 숫자가 아니면 invalid.

- [ ] **Step 1: 실패하는 테스트** — 18세 입단 4년 false·5년 true, 19세 입단 4년 true, 40인 소속 false, 마이너 6시즌 true·5시즌 false, MLB 시즌은 빼고 센다, 시즌 종료에 1 증가, 저장 버전.
- [ ] **Step 2~4:** FAIL → 구현 → `npx vitest run` 전부 PASS, `npx tsc --noEmit`
- [ ] **Step 5:** `git commit -m "feat: 프로 연차와 룰5·마이너 FA 자격"`

---

### Task 2: 보호와 룰5 지명

**Files:** Modify `rule5.ts`, `rules.ts`. Test `tests/career/rule5.test.ts`.

**Interfaces:**
- Consumes: `rule5Eligible`, `world.draftOrder`.
- Produces:
```ts
// rules.ts: RULE5_MARGIN = 4
export function protectProspects(world: World): void
export function runRule5(world: World): { id: string; from: string; to: string }[]
```
- `protectProspects`: 구단별로 자격자를 `overall` 내림차순으로 보며, 40인에서 MLB 클럽이 아닌(내 선수 제외) 최저 선수보다 높으면 `addToForty`.
- `runRule5`: `draftOrder` 순, 팀당 1명. 후보 P는 다른 구단의 자격자(`il === null`, 웨이버 아님)를 `overall` 내림차순. 지명 조건: 내 팀 MLB의 같은 종류(야수는 같은 포지션) 선수 중 내려보낼 수 있는 최저 m(내 선수·IL·룰5 선수 제외, `optionsLeft > 0`, 서비스 < `CONSENT_SERVICE_YEARS`)이 있고 `overall(P) >= overall(m) − RULE5_MARGIN`이며, 내 AAA에 같은 종류 최저 q(내 선수·IL·웨이버 제외)가 있다.
- 이동(3자 순환): P → B의 m 자리(MLB), m → B의 q 자리(AAA), q → P가 있던 원소속 클럽 자리. `addToForty(B, P)`, q는 B의 40인에서 뺀다. `status[P].rule5 = { from: A }`.
- P가 내 선수면 `me.teamId = B`, `me.level = 'MLB'`, `me.teamSince = year + 1`, `me.pendingTrade = me.pendingConsent = me.pendingOffer = null`, `retarget(world)`.

- [ ] **Step 1: 실패하는 테스트**
  - `보호: 좋은 자격자는 40인에 들어가고 40인 크기는 40 이하`
  - `지명: 자격자가 지명 팀 MLB로 가고 rosterProblems [], 구단·레벨별 투수·야수 수 불변, rule5.from 기록`
  - `팀당 1명, 자기 팀 선수는 지명하지 않는다`
  - `내 선수가 지명되면 teamId·level·teamSince가 맞는다`
  - `바꿀 m이나 q가 없으면 지명하지 않고 예외 없음`
  - `같은 world 복제 두 번 → 같은 결과, rngState 불변`
- [ ] **Step 2~4:** FAIL → 구현 → 전체 PASS + tsc
- [ ] **Step 5:** `git commit -m "feat: 40인 보호와 룰5 지명"`

---

### Task 3: 26인 유지 의무와 반환

**Files:** Modify `rule5.ts`, `roster.ts`, `gm-ai.ts`, `trade.ts`, `offseason.ts`(`applyFront`), `career.ts`(시즌 끝). Test `tests/career/rule5-return.test.ts`.

**Interfaces:**
- Consumes: `status.rule5`.
- Produces:
```ts
export function returnRule5(world: World, id: string): boolean   // 바꿀 선수가 없으면 false, 아무것도 안 바꾼다
// DemoteCheck reason에 'rule5' 추가
```
- `returnRule5`: 현재 팀 B의 MLB 자리에 `bestMinor`(AAA, 같은 종류)를 올리고, 원소속 A의 AAA 같은 종류 최저 x가 그 빈 AAA 자리로, R은 x의 자리로. R은 B의 40인에서 빼고, 올라온 선수는 B의 40인에 넣는다. `rule5`를 지운다. R이 내 선수면 `teamId = A`, `level = 'AAA'`, `teamSince`·`retarget` 처리.
- `canSendDown`: `status.rule5`가 있으면 가장 먼저 `{ ok: false, reason: 'rule5' }`.
- `runGmCheck`: 룰5 선수는 AAA 후보가 `GM_SWAP_MARGIN + RULE5_MARGIN` 이상 나을 때만 `returnRule5`, 그 밖에는 건드리지 않는다.
- `applyFront` demote + `reason === 'rule5'`: `returnRule5(me)` 뒤 소식 `"룰5 의무를 채우지 못해 <원소속팀>(으)로 돌아갑니다"`(`'demotion'`).
- IL 복귀의 `sendDown`: 다른 후보가 있으면 룰5 선수를 내리지 않는다.
- 트레이드(`runTrades`, `tradeMe`/`canTradeMe`): 룰5 선수는 대상 아님.
- 정규시즌+포스트시즌 종료(IL 해제 뒤): 모든 `rule5` 삭제.

- [ ] **Step 1: 실패하는 테스트** — 위 항목마다 하나씩, `returnRule5` 뒤 rosterProblems []·인원 불변, 내 선수 반환 시 teamId·level, 바꿀 상대가 없으면 false·상태 불변, 시즌 종료 뒤 표시 제거.
- [ ] **Step 2~4:** FAIL → 구현 → 전체 PASS + tsc
- [ ] **Step 5:** `git commit -m "feat: 룰5 선수의 26인 유지와 반환"`

---

### Task 4: 마이너 FA와 비시즌 연결

**Files:** Modify `minorfa.ts`, `offseason.ts`, `choices.ts`, `world.ts`. Test `tests/career/minorfa.test.ts`.

**Interfaces:**
- Consumes: `minorFaEligible`, `protectProspects`, `runRule5`.
- Produces:
```ts
// rules.ts: MINOR_FA_MOVE_PCT = 0.5
// world.ts Choice에 'minorFA' 추가
export function runMinorFa(world: World): { moved: number }
```
- `runMinorFa`: 내 선수를 뺀 대상자를 (레벨, 포지션)별로 모아, 각 묶음에서 `MINOR_FA_MOVE_PCT`를 뽑아 서로의 자리를 한 칸씩 돌린다. 옮긴 선수의 `contract`는 null.
- 3주차 순서: 웨이버 정산 → `protectProspects` → `runMinorFa` → 내 마이너 FA 선택 → `runRule5` → 기존 트레이드·FA.
- 내 선수가 대상이고 FA·은퇴가 아니고 대기 중인 선택이 없으면 `choice = minorFA` + `'consent'` 소식 `"마이너 FA 자격이 생겼습니다. 답하지 않으면 팀에 남습니다"`. 선택 대기 중에는 룰5에서 지명하지 않는다.
- `respondChoice(true)`: 계약 `{ salaryK: max(MIN_SALARY_K, 현재), yearsLeft: 1 }`, FA, `openFreeAgency(world, 5)`. `false`: 그대로. `defaultChoice`는 false(5주차).
- 룰5 지명 소식: 내 팀이 얻거나 잃은 선수, 내 선수는 `'trade'` 이벤트.

- [ ] **Step 1: 실패하는 테스트**
  - `대상자 일부가 팀을 옮기고 인원·rosterProblems 불변, 내 선수는 안 옮긴다`
  - `내 선수 대상이면 3주차에 선택지, 거부하면 남고 수락하면 FA 제안`
  - `답하지 않고 5주차까지 넘기면 남고 choice null`
  - `3주차에 룰5·마이너 FA가 돌고 시즌이 시작된다`
- [ ] **Step 2~4:** FAIL → 구현 → 전체 PASS + tsc
- [ ] **Step 5:** `git commit -m "feat: 마이너 FA와 비시즌 룰5 연결"`

---

### Task 5: 화면과 여러 시즌 확인

**Files:** Modify `ui/screens/contract.ts`, `ui/format.ts`. Create `tests/career/rule5-season.test.ts`.

- 계약 화면 선택 패널에 `minorFA` 문구(행사/남기, 제안이 없으면 은퇴할 수 있음). 계약 줄에 룰5 선수면 `룰5 지명(시즌 내내 MLB)`.

- [ ] **Step 1:** `5시즌+비시즌을 선택 없이 돌린다`: 매년 `rosterProblems []`, 전체 선수 수 ±10%, 5년 합계 룰5 지명 1건 이상(0건이면 `RULE5_MARGIN`을 조정하고 보고한다). timeout 명시.
- [ ] **Step 2:** `npx vitest run`, `npx tsc --noEmit`, `npm run build`, 브라우저(헤드리스)에서 `minorFA` 패널 확인
- [ ] **Step 3:** `git commit -m "feat: 룰5·마이너 FA 화면과 시즌 확인"`
