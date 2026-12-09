# 계획 4C-1: 계약 기반·시장 가치·구단 예산·자유계약 풀 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 모든 40인 선수에게 연봉·계약 기간이 생기고, 계약이 끝나면 서비스 연차에 따라 재계약·연봉 조정·논텐더·자유계약(FA)이 규칙대로 처리되며, 자유계약 풀에서 AI 구단들이 예산 안에서 선수를 영입한다. 내 선수의 계약은 이 계획에서 규칙이 자동으로 처리한다(협상은 4C-2).

**Architecture:** 선수 상태(`PlayerStatus`)에 `contract`를 붙이고(없으면 최저 연봉의 기본 계약), `World.freeAgents`(구단에 소속되지 않은 선수 id 풀)를 둔다. 4B의 원칙을 이어 **구단 클럽의 레벨당 26명 구조는 깨지 않는다**: 선수가 구단을 떠나면(방출·FA) 그 자리는 아래 레벨 최고 선수가 올라오는 연쇄로 메우고 맨 아래 ROK는 신인을 새로 만들며(은퇴 보충과 같은 방식, 4D가 드래프트로 대체), FA 영입은 같은 종류 최저 선수를 풀로 내보내는 1대1 교환이다. 그래서 선수는 `clubs`와 `freeAgents` 중 한 곳에만 있고 `rosterProblems`가 그것을 검사한다. 새 모듈은 `market.ts`(시장 가치·구단 예산·연봉 총액), `freeagents.ts`(풀 이동), `contracts.ts`(계약 만료 처리), 그리고 `gm-ai.ts`의 FA 영입.

**Tech Stack:** TypeScript, Vitest(순수 함수 + `tests/career/fixtures.ts`의 `newWorld`), 런타임 의존성 0개.

**Spec:** `docs/superpowers/specs/2026-12-09-baseball-career-design.md` 11절(서비스 타임, 연봉 조정, 논텐더, FA 6년, 40인), 12절의 1·2(시장 가치·구단 한도 규칙), 13절(저장), 14절 7번 화면(계약). 선행: 계획 4A·4B(`master`).

## 계획 4C의 분할

4C는 계약·협상 전체라 너무 커서 둘로 나눈다. 4C-1은 협상 없이 규칙만으로 돌아가는 계약 제도를, 4C-2는 내가 참여하는 협상을 만든다.

| 계획 | 내용 | 상태 |
|---|---|---|
| **4C-1 (이 문서)** | 계약 데이터, 시장 가치, 구단 예산·연봉 총액, 자유계약 풀, 계약 만료(재계약·연봉 조정·논텐더·FA), AI의 FA 영입, 계약 표시 화면 | 지금 |
| 4C-2 | 에이전트, 협상(LLM·결렬 확률·라운드), 연장·FA·연봉 조정 협상, 계약 조항(옵션·옵트아웃·거부권·강등 거부), 계약금·지급 유예·인센티브, outright 거부 후 FA, 트레이드 거부권·10-5, 계약 화면 완성 | 4C-1 뒤 |
| 4D | 아마추어 드래프트·국제 계약(은퇴·FA 보충을 대체) | 4C-2 뒤 |

## 이 계획의 범위

- 하는 것: `Contract` 데이터와 기본 계약, 시장 가치 공식, 구단 예산과 연봉 총액, 자유계약 풀과 선수 이동 도우미, 계약 만료 처리(비시즌), AI 구단의 FA 영입과 풀 정리, 내 선수의 자동 재계약, 연봉·계약 표시, 저장 버전 5.
- 하지 않는 것(4C-2 이후): 내가 참여하는 모든 협상, 에이전트, 계약금·지급 유예·인센티브·옵션·옵트아웃·거부권·강등 거부 조항(필드는 4A의 `noDemotion`뿐), 방출된 선수의 잔여 연봉(dead money), 사치세·퀄리파잉 오퍼·PPI·룰5·마이너 FA(2단계), 내 선수가 FA가 되는 흐름(이 계획에서는 같은 팀과 자동 재계약).
- 연봉 단위는 **천 달러(K$)** 정수다.

## Global Constraints

- `src/sim/**`, `src/career/**`, `src/npc/**`, `src/llm/**`는 `document`, `window`, `localStorage`, `fetch`를 쓰지 않는다. `Math.random()` 금지, 랜덤은 `worldRng(world)`나 `hashSeed` 기반 `createRng`만. 순회 순서는 결정적(id·팀 id 오름차순, 또는 `worldRng`로 섞기).
- 새 숫자는 전부 `src/career/rules.ts`에 모은다. 제도 숫자(최저 연봉, FA 서비스 연수, 연봉 조정 연차)는 기억에 의존한 값이므로 구현 때 공식 자료로 검증하고 다르면 ledger에 `Ruling:`을 남기고 고친다. 게임 조정값(시장 가치 곡선, 예산, 영입 한도)은 설계 값이다.
- 선수는 `world.clubs` 아니면 `world.freeAgents` 중 정확히 한 곳에 있다. `world.players`에 있는 모든 선수가 어딘가에 있어야 한다. 구단 클럽은 레벨마다 26명, MLB 현역 26명, 40인 ≤ 40, 4A·4B의 모든 불변식(`rosterProblems`)을 이동 뒤에도 지킨다.
- 내 선수는 AI의 방출·논텐더·FA 영입 대상이 되지 않는다. 내 선수의 계약은 항상 유효하다(연봉 ≥ 최저, 기간 ≥ 1).
- FA 풀은 시즌이 거듭돼도 무한히 커지지 않는다(비시즌마다 풀 정리).
- 줄바꿈은 파일마다 보존한다(`offseason.ts`는 CRLF). 화면·소식 문구는 한국어.
- `SAVE_VERSION`을 4 → 5로 올린다(`World.freeAgents`, `PlayerStatus.contract`). 옛 저장은 "호환되지 않는 저장 데이터"로 안내한다.

## Review Focus

1. 보존: 어떤 이동(방출, FA 영입, 논텐더, 은퇴) 뒤에도 같은 선수가 두 곳에 있거나 어디에도 없는 일이 없고, 구단 구조(레벨당 26·현역 26·40인 ≤ 40)가 유지된다(Task 3·4·5).
2. 내 선수: 계약 만료 해에도 팀·레벨·계약이 일관되고(`clubOf`, 연봉 ≥ 최저), 4B의 DFA·웨이버·트레이드와 겹쳐도 예외가 없다(Task 4).
3. 예산: AI 구단은 영입 때문에 연봉 총액이 예산을 넘지 않고(기존 초과분은 허용), 예산이 없는 구단은 영입하지 않는다. 여유가 없는 비시즌에도 풀이 비워진다(Task 2·5).
4. 장기 안정: 여러 시즌을 돌려도 FA 풀·연봉 총액이 폭주하지 않고 서비스·옵션과 계약이 모순되지 않는다(Task 4·5·7).
5. 저장·불러오기: FA 풀과 계약이 있는 채로 저장해 불러와도 같은 결과가 나온다(Task 1·7).

---

## 파일 구조

```
src/career/rules.ts       계약·시장·예산 상수
src/career/world.ts       Contract, PlayerStatus.contract, World.freeAgents, SAVE_VERSION = 5, 초기 계약
src/career/market.ts      (새) marketValue, teamBudget, payroll, salaryOf
src/career/freeagents.ts  (새) releaseToPool, signFreeAgent, 연쇄 보충
src/career/contracts.ts   (새) settleContracts: 계약 만료 처리
src/career/gm-ai.ts       FA 영입 단계(runFreeAgency)
src/career/roster.ts      rosterProblems에 FA 풀 검사 추가
src/career/growth.ts      은퇴 신인 생성 도우미 분리(재사용), FA 풀 은퇴
src/career/offseason.ts   advanceWeek: 1주차 계약 만료, 3~5주차 FA 영입
src/ui/format.ts          연봉 표기·계약 줄·구단 연봉 표
src/ui/screens/day.ts, league.ts   계약 표시, FA 시장·구단 연봉
tests/career/market.test.ts, freeagents.test.ts, contracts.test.ts, fa-season.test.ts (새)
```

---

### Task 1: 규칙 상수·계약 데이터·FA 풀·초기 계약

**Files:**
- Modify: `src/career/rules.ts`, `src/career/world.ts`, `src/save.ts`, `src/career/roster.ts`(`rosterProblems`)
- Test: `tests/career/world.test.ts`, `tests/career/roster.test.ts`

**Interfaces:**
- Consumes: 4B의 서비스 연차 초기화(`hashSeed(seed, 'service', id)`), `serviceYears`.
- Produces:
  - `rules.ts`: `MIN_SALARY_K = 760`(검증 필요), `MINOR_SALARY_K = 60`, `CONTRACT_MAX_YEARS = 7`, `ARB_MIN_SERVICE = 3`, `FA_SERVICE_YEARS = 6`(`CONSENT`와 별개), `ARB_FACTOR = [0.4, 0.6, 0.8]`(조정 1·2·3년 차), `MARKET_BASE_OVERALL = 48`, `MARKET_K = 60`, `UTILITY_BONUS = 2`, `AGE_DECLINE_START = 32`, `AGE_DECLINE_PER_YEAR = 0.04`, `TEAM_BUDGET_BASE_K = 170_000`, `TEAM_BUDGET_SPREAD = 0.35`, `FA_SIGN_MARGIN = 3`, `FA_SIGN_PER_WEEK = 2`, `FA_RETIRE_AGE = 37`, `FA_ASK_SPREAD = 0.1`.
  - `world.ts`: `export type Contract = { salaryK: number; yearsLeft: number }`, `PlayerStatus.contract: Contract | null`(null = 기본 계약: 40인이면 최저 연봉, 아니면 마이너 연봉), `World.freeAgents: string[]`(초기 `[]`), `SAVE_VERSION = 5`. `createWorld`가 **내 선수를 뺀** 40인 선수의 초기 계약을 만든다: 서비스 3년 미만은 `{ salaryK: MIN_SALARY_K, yearsLeft: 1~2 }`, 3~5년은 `marketValue` 대신 `MIN`에 서비스 연차 배수를 곱한 값(2단계 이후 Task 2가 `marketValue`를 제공하므로 여기서는 `MIN_SALARY_K * (1 + serviceYears)`), 6년 이상은 `MIN_SALARY_K * (2 + serviceYears)`에 `yearsLeft` 1~5(모두 `hashSeed(seed, 'contract', id)`로 결정적, createWorld의 난수 흐름을 소비하지 않는다). 내 선수는 `null`.
  - `save.ts`/`fromJson`: `freeAgents` 배열을 요구, 없으면 거부.
  - `roster.ts`: `rosterProblems`가 (a) `freeAgents`에 있는 id가 어느 클럽에도 없고 `world.players`에 있는지, (b) 중복이 없는지, (c) `world.players`의 모든 선수가 클럽 아니면 풀에 있는지 검사한다.

- [ ] **Step 1: 실패하는 테스트**
  - `world.test.ts`: `createWorld`의 `freeAgents`는 `[]`, `SAVE_VERSION === 5`, 40인 선수(내 선수 제외)는 `contract`가 있고 `salaryK ≥ MIN_SALARY_K`·`1 ≤ yearsLeft ≤ CONTRACT_MAX_YEARS`, 40인 밖 선수와 내 선수는 `contract === null`, 같은 시드는 같은 계약(결정적), `toJson`→`fromJson`이 `freeAgents`·`contract`를 보존, `freeAgents` 없는 객체는 거부.
  - `roster.test.ts`: 선수 한 명을 클럽에서 빼 풀에 넣으면(`freeAgents.push`) 그 상태가 문제 없음; 같은 선수를 클럽과 풀 양쪽에 두면, 풀에 중복이 있으면, 클럽과 풀 어디에도 없는 선수가 있으면 `rosterProblems`가 각각 보고한다.
- [ ] **Step 2: 실행해 실패 확인** — `npx vitest run tests/career/world.test.ts tests/career/roster.test.ts` → FAIL.
- [ ] **Step 3: 구현** — Interfaces대로. 4B처럼 `fromJson`의 검증 방식을 따른다.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, 전체 `npm test`와 `npx tsc --noEmit`(저장 버전 4를 박은 기존 테스트는 5로 고친다).
- [ ] **Step 5: 커밋** — `feat: 계약 데이터와 자유계약 풀`

---

### Task 2: 시장 가치·구단 예산·연봉 총액 (`market.ts`)

**Files:**
- Create: `src/career/market.ts`
- Test: `tests/career/market.test.ts`

**Interfaces:**
- Consumes: Task 1 상수·`Contract`, `overall`(overall.ts), `perfBonus`(offseason.ts), `isUtility`(generate.ts), `serviceYears`, `hashSeed`, `TEAMS`.
- Produces:
  - `salaryOf(world: World, id: string): number` — `status.contract?.salaryK`, 없으면 40인(어느 팀이든 `world.forty`에 있음)이면 `MIN_SALARY_K`, 아니면 `MINOR_SALARY_K`.
  - `marketValue(world: World, id: string): number` — 연 적정 연봉(K$, 정수, ≥ `MIN_SALARY_K`). 공식: `s = overall(p) + perfBonus(world, id) + (isUtility(p) ? UTILITY_BONUS : 0) - MARKET_BASE_OVERALL`, `base = MIN_SALARY_K + MARKET_K * max(0, s)^2`, 나이 보정 `× (1 - AGE_DECLINE_PER_YEAR * max(0, age - AGE_DECLINE_START))`(하한 0.2), 반올림.
  - `teamBudget(world: World, teamId: string): number` — `TEAM_BUDGET_BASE_K * (1 + TEAM_BUDGET_SPREAD * u)`, `u`는 `hashSeed(world.seed, 'budget', teamId)`로 뽑은 −1~1 값(시즌이 지나도 불변).
  - `payroll(world: World, teamId: string): number` — `world.forty[teamId]`의 `salaryOf` 합.
  - `payrollRoom(world: World, teamId: string): number` — `teamBudget - payroll`(음수 가능).

- [ ] **Step 1: 실패하는 테스트**
  - `marketValue`: 같은 선수는 `overall`이 높을수록 값이 크다(단조), `s ≤ 0`이면 `MIN_SALARY_K`, 같은 능력치에서 38세는 28세보다 낮다, 유틸리티 보너스가 값을 올린다, 항상 정수·≥ MIN. overall 70 근방 선수의 값이 약 25,000~35,000(K$) 범위(설계 기준 확인).
  - `salaryOf`: 계약 있는 40인 선수는 그 값, 계약 null인 40인은 `MIN_SALARY_K`, 40인 밖은 `MINOR_SALARY_K`.
  - `teamBudget`: 30개 구단 모두 `BASE*(1±SPREAD)` 범위, 같은 월드·팀은 같은 값, 팀마다 값이 다르다(최대≠최소).
  - `payroll`: NYY의 40인 선수 연봉 합과 같고, 40인에서 한 명을 빼면 그만큼 줄어든다. `payrollRoom`은 예산과 총액의 차.
- [ ] **Step 2: 실행해 실패 확인** — `npx vitest run tests/career/market.test.ts` → FAIL.
- [ ] **Step 3: 구현** — Interfaces대로.
- [ ] **Step 4: 통과 확인** — `market.test.ts`와 전체 `npm test` + `npx tsc --noEmit`.
- [ ] **Step 5: 커밋** — `feat: 시장 가치와 구단 예산`

---

### Task 3: 자유계약 풀 이동 (`freeagents.ts`)

**Files:**
- Create: `src/career/freeagents.ts`
- Modify: `src/career/growth.ts`(신인 생성 도우미 분리, FA 풀 은퇴)
- Test: `tests/career/freeagents.test.ts`

**Interfaces:**
- Consumes: Task 1 `freeAgents`, 4A `addToForty`/`removeFromForty`, 4B `swapPlayers`·`bestMinor` 기준, `generatePlayer`(growth.ts가 쓰는 신인 생성).
- Produces:
  - `growth.ts`: `export function addRookie(world: World, rng: Rng, teamId: string, position: Position): string` — 4A의 은퇴 보충 코드를 이 함수로 분리해 `growWorld`와 이 계획이 같이 쓴다(동작 불변).
  - `releaseToPool(world: World, teamId: string, id: string): void` — 전제: 선수가 `teamId` 클럽에 있고 내 선수가 아님. 선수를 클럽·40인에서 빼 `freeAgents`에 넣고, `status.il`·웨이버 대기가 있으면 정리한 뒤 비워진 자리를 연쇄로 메운다: 같은 종류(야수는 같은 `position` 우선)의 부상 없는 비IL 최고 선수를 아래 레벨에서 위로 올리고(MLB 자리가 비면 40인에 넣음), 그 아래 자리도 같은 식으로 올려 맨 아래 ROK는 `addRookie`로 신인을 만든다. 끝나면 `rosterProblems`가 비어야 한다. 풀에 들어간 선수의 `contract`는 null.
  - `signFreeAgent(world: World, teamId: string, faId: string, contract: Contract): { released: string }` — 전제: `faId`가 `freeAgents`에 있고 내 선수 아님. 팀의 같은 종류(야수는 같은 `position`) 비IL·비내 선수 중 `overall` 최저(동률 id)를 골라 그 자리를 FA로 대체하고, 대체된 선수는 `freeAgents`로 내보낸다(그 선수의 40인 소속은 새 선수가 이어받는다). `status.contract = contract`. 새 선수의 `outrighted`·웨이버 상태는 초기화.
  - `growWorld`가 은퇴를 정할 때 `freeAgents`의 선수에게도 같은 은퇴 규칙을 적용하고 풀에서 뺀다.

- [ ] **Step 1: 실패하는 테스트** — `tests/career/freeagents.test.ts`:
  - `releaseToPool`: NYY MLB 투수를 풀로 보내면 `freeAgents`에 있고 NYY 모든 클럽·40인에 없으며, NYY 각 레벨이 여전히 26명, `rosterProblems`가 비어 있고, 총 선수 수는 신인 1명 만큼 늘었다(`Object.keys(world.players).length + 1`). 야수 방출은 같은 포지션이 연쇄로 올라온다. IL 선수·40인 밖 선수·웨이버 대기 선수 방출도 문제 없이 처리. 내 선수는 `toThrow`.
  - `signFreeAgent`: 풀의 투수를 BOS가 영입하면 BOS 클럽에 들어가 계약이 설정되고 BOS의 같은 종류 최저 선수가 풀로 나가며(그 선수는 BOS 어디에도 없음), 구단 구조와 `rosterProblems`가 그대로 유효하다. 풀에 없는 선수·내 선수 영입은 `toThrow`.
  - `growWorld`: 풀에 42세 선수를 넣고 돌리면 풀에서 사라지고 `world.players`에서도 삭제된다. 은퇴 보충 동작은 기존 `growth.test.ts` 그대로 통과한다.
  - 같은 월드에서 같은 호출 두 번 결과가 같다(결정적: `worldRng`는 신인 생성에만).
- [ ] **Step 2: 실행해 실패 확인** — `npx vitest run tests/career/freeagents.test.ts tests/career/growth.test.ts` → FAIL.
- [ ] **Step 3: 구현** — Interfaces대로. 연쇄 보충의 "올릴 선수" 선택은 4A·4B의 `bestMinor` 기준(부상 없음·내 선수 아님·웨이버 대기 아님)을 재사용하되 레벨을 한 단계씩 내려가며 적용한다.
- [ ] **Step 4: 통과 확인** — 위 명령 + 전체 `npm test` + `npx tsc --noEmit`.
- [ ] **Step 5: 커밋** — `feat: 자유계약 풀 이동`

---

### Task 4: 계약 만료 처리 (`contracts.ts`)

**Files:**
- Create: `src/career/contracts.ts`
- Modify: `src/career/offseason.ts`(`advanceWeek` 1주차), `src/career/events.ts`·`src/ui/format.ts`(필요하면 새 이벤트 없이 `news`만 사용)
- Test: `tests/career/contracts.test.ts`

**Interfaces:**
- Consumes: Task 1~3, 4A `serviceYears`, 4B `settleWaivers`.
- Produces: `settleContracts(world: World): { renewed: string[]; arbitrated: string[]; nonTendered: string[]; freeAgents: string[] }` — 모든 40인 선수에 대해(선수 id 오름차순, 내 선수 포함):
  1. `yearsLeft`를 1 줄인다(계약이 null이면 건너뛴다. 아래 3 참고). `yearsLeft > 0`이면 끝.
  2. `yearsLeft`가 0이 되면 서비스 연차로 갈린다: **3년 미만(선수 계약 전)**: 팀이 갱신 — `{ salaryK: MIN_SALARY_K + 40 * serviceYears, yearsLeft: 1 }`. **3~5년(연봉 조정)**: `salaryK = max(기존, round(marketValue * ARB_FACTOR[serviceYears - 3]))`, `yearsLeft: 1`; 단 AI 선수는 `marketValue < 기존 salaryK * 0.5`이면 논텐더 → `releaseToPool`. **6년 이상**: 내 선수가 아니면 팀이 재계약할지 `hashSeed(world.seed, 'resign', id, world.year)`에서 뽑은 0~1 값으로 결정(팀 MLB 클럽의 같은 종류 선수 중 `overall`이 상위 절반이면 재계약 확률 0.7, 아니면 0.25)하고, 재계약이면 `{ salaryK: marketValue, yearsLeft: 1 + (0~4 by hash) }`, 아니면 `releaseToPool`(FA).
  3. 계약이 null인 40인 선수는(아직 계약이 없는 신규 40인) 서비스 연차 규칙의 3년 미만 갱신과 같이 취급해 계약을 만든다. 40인 밖 선수는 건드리지 않는다.
  4. **내 선수**: 어떤 경우에도 방출·FA·논텐더되지 않는다. 같은 규칙으로 계약만 갱신된다(6년 이상이면 `{ salaryK: marketValue, yearsLeft: 3 }`로 자동 재계약). 갱신 때 `addNews`("연봉 N만 달러에 M년 계약")를 남긴다.
  5. 풀로 간 선수와 논텐더는 `addNews`로 한 줄씩(상위 연봉 10명까지만).
  - 호출: `advanceWeek` 1주차에서 웨이버 정산 다음, `growWorld` **이후**(나이·능력치가 한 살 늘어난 뒤의 시장 가치로 계산). 반환값의 개수는 소식 한 줄로 요약.

- [ ] **Step 1: 실패하는 테스트** — `tests/career/contracts.test.ts`:
  - `yearsLeft` 3인 선수는 만료 처리 뒤 2, 연봉 불변.
  - 서비스 1년·`yearsLeft` 1 → `{ salaryK: MIN + 40, yearsLeft: 1 }`.
  - 서비스 4년(조정 2년 차)·시장 가치가 높은 AI 선수 → `salaryK === max(기존, round(marketValue*0.6))`, `arbitrated`에 포함; 시장 가치가 기존 연봉의 절반 미만이면 논텐더(`nonTendered`, `freeAgents`에 있음, 구단 구조 유효).
  - 서비스 7년·AI 팀 상위 선수의 재계약/방출이 `hashSeed` 결정적(같은 월드 두 번 같은 결과), 방출이면 풀에 있고 `rosterProblems`가 비어 있다. 재계약이면 `salaryK === marketValue`.
  - 내 선수(서비스 6년 이상으로 설정, `yearsLeft` 1): 풀에 가지 않고 `clubOf`가 그대로이며 `contract`가 `salaryK ≥ MIN`·`yearsLeft ≥ 1`; 내 선수가 웨이버 대기·IL·AAA에 있어도 예외 없음.
  - 40인 밖 선수의 계약은 변하지 않는다. 전체 실행 뒤 `rosterProblems`가 비어 있다.
  - `advanceWeek` 1주차 통합: 호출 뒤 `settleContracts`가 불렸고(풀이나 계약 변화), 오프시즌 1주차 예외(현역 25명 구간)는 4A의 기존 규칙을 따른다.
- [ ] **Step 2: 실행해 실패 확인** — `npx vitest run tests/career/contracts.test.ts` → FAIL. 핵심 가드(내 선수 보호, 논텐더 조건)는 구현 뒤 임시로 코드를 망가뜨려 테스트가 실패하는지 확인하고 되돌린다.
- [ ] **Step 3: 구현** — Interfaces대로. `offseason.ts`는 CRLF를 보존한다.
- [ ] **Step 4: 통과 확인** — `contracts.test.ts`와 전체 `npm test`(약 40초) + `npx tsc --noEmit` + `npm run build`.
- [ ] **Step 5: 커밋** — `feat: 계약 만료와 재계약·논텐더·FA`

---

### Task 5: AI 구단의 FA 영입 (`gm-ai.ts`)

**Files:**
- Modify: `src/career/gm-ai.ts`, `src/career/offseason.ts`(`advanceWeek` 3·4·5주차)
- Test: `tests/career/gm-ai.test.ts`(추가)

**Interfaces:**
- Consumes: Task 2 `marketValue`, `payrollRoom`, Task 3 `signFreeAgent`, `releaseToPool`, `growWorld`의 은퇴 규칙(`aiRetires`), 4B `trade.ts`의 대상 조건 패턴.
- Produces: `runFreeAgency(world: World): { signed: { id: string; teamId: string; salaryK: number }[]; retired: string[]; absorbed: string[] }` — 비시즌 3·4·5주차에 한 번씩 호출. 한 번의 호출에서:
  1. 풀의 선수를 `marketValue` 내림차순(동률 id)으로 본다. 각 선수 f에 대해 후보 구단을 `worldRng`로 섞은 순서로 보고, 구단이 (a) 이번 호출에서 `FA_SIGN_PER_WEEK`건 미만으로 영입했고 (b) 같은 종류(야수는 같은 `position`)의 MLB 비IL 선수 중 `overall` 최저 `w`보다 `overall(f) ≥ overall(w) + FA_SIGN_MARGIN`이며 (c) 요구 연봉 `ask = round(marketValue(f) * (1 + FA_ASK_SPREAD * u))`(`u = hashSeed(seed, 'ask', f, team)`로 −1~1)가 `payrollRoom(team) + salaryOf(w)` 이하(대체되는 w의 연봉이 비므로)이면 `signFreeAgent(team, f, { salaryK: ask, yearsLeft: 1 + (0~4 by hash) })`. 처음 맞는 구단이 영입.
  2. 5주차 호출(`o.final`)에서만: 남은 풀 선수 중 `age ≥ FA_RETIRE_AGE`이거나 `overall < 35`이면 은퇴(풀·`world.players`에서 삭제), 나머지는 구단별 순서로 마이너 계약으로 흡수한다 — 같은 종류 최저 선수가 ROK에 있는 구단부터 라운드 로빈으로 `signFreeAgent`(계약 null 허용: `contract: null`)하되 나가는 선수는 다시 풀로 가므로 **흡수 뒤 풀 크기가 줄어들도록** 이미 풀에 있던 선수의 `overall`이 나가는 선수보다 높을 때만 하고, 반복 상한(풀 크기 × 2)을 둔다. 마지막에 풀에 남는 선수가 `FA_POOL_MAX`(= 60, rules.ts)를 넘으면 `overall` 낮은 쪽부터 은퇴시킨다.
  - 내 선수는 풀에 들어오지 않으므로 영입 대상이 아니고, 구단이 영입하며 내보내는 `w`도 내 선수가 아니다.

- [ ] **Step 1: 실패하는 테스트**
  - 설계된 한 쌍: 풀에 능력치 높은 투수 f(다른 풀 선수는 낮게), BOS의 MLB 투수 중 최저 `w`보다 4 이상 높고 BOS는 예산 여유가 크며 다른 구단은 모두 예산 초과(또는 같은 종류 최저가 f보다 좋음) → `runFreeAgency`가 f를 BOS에 영입시키고 `signed`에 있으며 `w`가 풀에 있고 `rosterProblems`가 비어 있다. 같은 호출을 두 번 하면 두 번째는 같은 구단이 한 호출에서 `FA_SIGN_PER_WEEK`건을 넘기지 못한다.
  - 예산 가드: 모든 구단의 `payrollRoom`이 음수면 영입이 없다(마이너 흡수는 5주차에만). 영입 직후 해당 구단의 `payroll`은 영입 전 `payroll - salaryOf(w) + ask`이고 `teamBudget`을 넘기지 않는다(영입 전에 넘어 있던 구단은 영입 못 함).
  - 5주차(`final: true`): 풀이 `FA_POOL_MAX` 이하가 되고 `rosterProblems`가 비어 있으며 `world.players`에서 은퇴한 선수가 삭제됐다.
  - 결정적: 같은 월드·같은 상태에서 두 번 돌리면 같은 결과.
  - `advanceWeek`: 3·4주차에 `runFreeAgency`가, 5주차에 `{ final: true }`로 호출된다(호출 횟수 카운터 또는 풀 변화로 확인).
  - 핵심 가드(예산·내 선수 보호·마진)는 임시로 코드를 망가뜨려 테스트가 실패하는지 확인하고 되돌린다.
- [ ] **Step 2: 실행해 실패 확인** — `npx vitest run tests/career/gm-ai.test.ts` → FAIL.
- [ ] **Step 3: 구현** — Interfaces대로(`offseason.ts`는 CRLF 보존).
- [ ] **Step 4: 통과 확인** — `gm-ai.test.ts`, 전체 `npm test` + `npx tsc --noEmit`.
- [ ] **Step 5: 커밋** — `feat: AI 구단의 FA 영입`

---

### Task 6: 계약·시장 화면

**Files:**
- Modify: `src/ui/format.ts`, `src/ui/screens/day.ts`, `src/ui/screens/league.ts`
- Test: `tests/ui/format.test.ts`

**Interfaces:**
- Consumes: Task 2 `salaryOf`, `payroll`, `teamBudget`, `marketValue`, `world.freeAgents`.
- Produces(순수 함수, `format.ts`):
  - `formatSalary(k: number): string` — `(k / 1000).toFixed(1) + 'M$'`(예: `760 → "0.8M$"`, `29040 → "29.0M$"`, `0 → "0.0M$"`).
  - `contractLine(world: World, id: string): string` — 예: `"연봉 29.0M$ · 3년 남음"`, 계약이 null이면 40인은 `"최저 연봉 0.8M$"`, 아니면 `"마이너 계약"`.
  - `payrollRows(world: World): { teamId: string; payroll: number; budget: number; room: number }[]` — 30개 구단 전부, 연봉 총액 내림차순.
  - `faRows(world: World, limit: number): { id: string; name: string; position: string; age: number; ovr: number; ask: number }[]` — `freeAgents`를 `marketValue` 내림차순(동률 id)으로 `limit`명, `ask`는 `marketValue`.
  - `day.ts`: 내 계약 한 줄(`contractLine`)을 서비스 줄 옆에 표시. `league.ts`: 구단 연봉 표(내 구단 강조)와 FA 시장 상위 15명 표를 40인 표 아래에 추가.

- [ ] **Step 1: 실패하는 테스트** — `tests/ui/format.test.ts`: `formatSalary` 경계값(0, 760, 999, 1000, 29040), `contractLine` 세 경우(계약 있음, 40인 null, 마이너 null), `payrollRows`가 30개이고 총액 내림차순이며 합이 각 구단 `payroll`과 같다, `faRows`가 풀의 선수를 `marketValue` 내림차순으로 `limit`명 돌려주고 풀이 비면 `[]`.
- [ ] **Step 2: 실행해 실패 확인** — `npx vitest run tests/ui/format.test.ts` → FAIL.
- [ ] **Step 3: 구현** — Interfaces대로. 화면 변경은 4A의 `league.ts`·`day.ts` 방식(`h`, `table` 도우미)을 따른다. 브라우저에서 확인하지 못하면 보고서에 "확인 못 함"을 적는다.
- [ ] **Step 4: 통과 확인** — `format.test.ts`, 전체 `npm test` + `npx tsc --noEmit` + `npm run build`.
- [ ] **Step 5: 커밋** — `feat: 계약과 시장 화면`

---

### Task 7: 다시즌 통합 테스트

**Files:**
- Test: `tests/career/fa-season.test.ts`

**Interfaces:**
- Consumes: Task 1~6 전체, 4A의 `tests/career/roster-season.test.ts`·4B의 `gm-season.test.ts`의 시즌 구동 방식.

- [ ] **Step 1: 테스트 작성** — 비싼 테스트는 하나만(시즌 + 비시즌 두 번 = 2년). 확인할 것:
  - 시즌 중 30일마다 `rosterProblems`가 비어 있다.
  - 첫 비시즌: 1주차 뒤 `contract`가 모든 40인 선수(내 선수 제외)에 있고(`yearsLeft ≥ 1`) 내 선수 계약도 유효. 3~5주차를 돌리면 풀이 `FA_POOL_MAX` 이하로 정리되고 어떤 구단도 영입으로 새로 예산을 넘지 않는다. 비시즌 끝(다음 시즌 시작)에 `rosterProblems`가 비어 있고 `world.waivers`도 비어 있다.
  - 풀과 클럽의 보존: 모든 `world.players`가 클럽 또는 풀에 정확히 한 번 있다(`rosterProblems`로 검사).
  - 두 번째 비시즌까지 돌려도 풀이 `FA_POOL_MAX` 이하, `world.players` 수가 폭주하지 않는다(시작 대비 +10% 이내).
  - 저장 → 불러오기 뒤 `freeAgents`·`contract`가 같고, 비시즌 중간(3주차)에 저장해 불러온 월드를 같은 횟수 진행시킨 결과가 원본과 같다.
  - 내 선수는 두 비시즌 내내 풀에 한 번도 들어가지 않는다.
- [ ] **Step 2: 실행** — `npx vitest run tests/career/fa-season.test.ts`. 실패하면 원인을 찾아(이 단계에서 드러난 실제 버그는 보고하고 해당 모듈을 최소 수정) 고친다. 핵심 단언(풀 정리, 예산 가드)은 임시로 코드를 망가뜨려 실패하는지 확인하고 되돌린다.
- [ ] **Step 3: 통과 확인** — 전체 `npm test`(시간이 크게 늘지 않았는지 확인)와 `npx tsc --noEmit` + `npm run build`.
- [ ] **Step 4: 커밋** — `test: 계약·FA 시즌 통합 테스트`
