# 계획 5B: 퀄리파잉 오퍼 · 사치세 · PPI · 보상 지명권 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 스펙 11절의 남은 2단계 제도(퀄리파잉 오퍼, 사치세, 유망주 승격 보상)와 그 결과인 드래프트 지명권 증감을 넣는다.

**Architecture:** 사치세는 `market.ts`의 `payrollRoom`에 상태 없이 반영한다. 지명권 증감은 `World`의 두 목록(`extraPicks`, `cbtPenalty`)에 모았다가 7월 `runAmateurDraft`가 쓰고 비운다. 퀄리파잉 오퍼는 `settleContracts`(AI)와 비시즌 1주차 선택지(내 선수)에서 내고, 이적 계약 시점에 보상 지명권을 준다.

**Tech Stack:** Vite + TypeScript + Vitest, 런타임 의존성 없음.

**Spec:** `docs/superpowers/specs/2026-12-09-baseball-career-design.md` (7·11·12절)

## Global Constraints

- `src/sim`, `src/career`, `src/npc`, `src/llm`은 `document`, `window`, `localStorage`, `Math.random`을 쓰지 않는다.
- 숫자는 `src/career/rules.ts`에 모은다. 금액은 정수 K$.
- `rosterProblems(world)`는 항상 `[]`.
- `SAVE_VERSION`은 10. 이전 저장은 `reason: 'version'`으로 거절한다.
- 퀄리파잉 오퍼: 상위 125명 연봉 평균액으로 1년. 내 선택은 수락/거절만. 거절하고 이적하면 원소속팀이 보상 지명권을 받는다.
- 사치세 계산에서 지급 유예는 현재 가치로 반영한다.
- 기존 파일의 줄바꿈(CRLF/LF)을 유지한다.

## 새 숫자 (`rules.ts`, Task 1에서 한 번에 추가)

```ts
export const CBT_THRESHOLD_K = 150_000      // 게임 규모에 맞춘 값(5시즌 측정: 첫 시즌 6~7팀, 이후 0~2팀 초과)
export const CBT_TAX_RATE = 0.2
export const CBT_HARD_OVER_K = 20_000       // 기준을 이만큼 넘으면 1라운드 지명 순번 하락
export const CBT_PICK_DROP = 10
export const ROOKIE_MAX_DAYS = 45           // 개막 시 서비스 일수가 이 이하면 신인
export const PPI_MAX_AGE = 25
export const QO_TOP_N = 125
export const QO_OFFER_RATIO = 0.9           // 시장 가치가 QO의 이 배 이상이면 구단이 제시
export const QO_ACCEPT_RATIO = 1.1          // AI 선수는 시장 가치가 QO의 이 배 미만이면 수락
```

## 줄인 것 (의도적)

- 퀄리파잉 오퍼의 "한 시즌 내내 그 팀" 조건(AI 선수의 시즌 중 이적 기록이 없다).
- 옵트아웃·옵션 거절로 FA가 된 선수의 퀄리파잉 오퍼.
- QO 거절 선수를 데려간 팀의 지명권 상실, 반복 초과 팀의 세율 가중.
- PPI의 "유망주 순위 상위" 조건(나이·서비스 일수로 대신한다).

## Review Focus

- 답하지 않은 퀄리파잉 오퍼: 2주차에 거절로 처리되고 FA 제안이 정상으로 열린다(Task 5).
- QO를 거절한 선수가 원소속팀과 다시 계약: 보상 지명권이 없다(Task 4).
- 지명권이 늘어난 팀의 ROK에 교체 대상이 모자람: 남는 지명은 버리고 오류가 없다(Task 2).
- 지명권·페널티가 없는 해의 드래프트 결과는 지금과 같다(Task 2).
- v9 저장 불러오기: `version`으로 거절(Task 1).

---

### Task 1: 사치세

**Files:**
- Modify: `src/career/rules.ts`, `src/career/market.ts`, `src/career/clauses.ts`, `src/career/world.ts`, `src/save.ts`, `src/career/career.ts`(시즌 종료 블록, 약 195~208행)
- Test: `tests/career/cbt.test.ts` (create), `tests/career/market.test.ts` (116행의 `payrollRoom` 기대값 갱신)

**Interfaces:**
- Produces:
  - `clauses.ts`: `deferDiscount(years: number): number` — `valueK`의 할인 반복문을 함수로 뽑아 둘 다 쓴다.
  - `market.ts`: `cbtPayroll(world, teamId): number` (40인 `salaryOf` 합. 계약에 `deferPct`가 있으면 그 선수는 `salary * (1 - deferPct * (1 - deferDiscount(yearsLeft)))`, 합계를 반올림), `cbtTax(world, teamId): number` = `Math.round(Math.max(0, cbtPayroll - CBT_THRESHOLD_K) * CBT_TAX_RATE)`
  - `payrollRoom` = `teamBudget - payroll - cbtTax`
  - `World.extraPicks: { teamId: string; kind: 'ppi' | 'comp' }[]`, `World.cbtPenalty: string[]` (createWorld에서 `[]`)

- [ ] **Step 1: 실패하는 테스트**
  - 기준 이하 팀: `cbtTax === 0`이고 `payrollRoom === teamBudget - payroll`.
  - 40인 계약을 고쳐 총액을 `CBT_THRESHOLD_K + 10_000`으로 만든 팀: `cbtTax === 2_000`, `payrollRoom === teamBudget - payroll - 2_000`.
  - 한 선수에게 `deferPct: 0.5`를 넣으면 `cbtPayroll < payroll`.
  - `version: 9` 저장은 `{ ok: false, reason: 'version' }`; `extraPicks`나 `cbtPenalty`가 없는 v10 저장은 `reason: 'invalid'`.
  - 시즌 종료 시 `cbtPayroll > CBT_THRESHOLD_K + CBT_HARD_OVER_K`인 팀만 `world.cbtPenalty`에 있다. 내 팀이 세금 대상이면 `사치세: {만 달러}만 달러` 뉴스가 있다.
- [ ] **Step 2:** `npx vitest run tests/career/cbt.test.ts` → FAIL
- [ ] **Step 3: 구현.** 시즌 종료 블록에서는 `settleSeason(world)`(계약 변경) 전에 `world.cbtPenalty`를 계산한다. `SAVE_VERSION = 10`, `fromJson`에 두 배열 검사 추가.
- [ ] **Step 4:** `npx vitest run tests/career/cbt.test.ts tests/career/market.test.ts tests/career/fa-season.test.ts` → PASS
- [ ] **Step 5:** commit `feat: 사치세`

### Task 2: 드래프트 지명권 증감

**Files:**
- Modify: `src/career/draft.ts`(`runAmateurDraft`)
- Test: `tests/career/draft-picks.test.ts` (create)

**Interfaces:**
- Consumes: `world.extraPicks`, `world.cbtPenalty`, `CBT_PICK_DROP`
- Produces: `draftSequence(world): string[]` — 전체 지명 순번별 팀 id. 1라운드(`draftOrder`에서 페널티 팀을 `CBT_PICK_DROP` 순번 뒤로, 끝을 넘으면 맨 뒤) → `extraPicks`의 `ppi` → `comp` → `draftOrder` × `DRAFT_ROUNDS - 1`.

- [ ] **Step 1: 실패하는 테스트**
  - 둘 다 비면 `draftSequence`는 `draftOrder`를 `DRAFT_ROUNDS`번 반복한 것과 같다.
  - `cbtPenalty = [draftOrder[0]]`이면 그 팀의 1라운드 순번은 11번째(index 10)이고 2라운드 이후는 그대로.
  - `extraPicks`에 comp(A), ppi(B)를 넣으면 index 30은 B, index 31은 A, 길이는 `30 * DRAFT_ROUNDS + 2`.
  - `runAmateurDraft` 뒤 `extraPicks`와 `cbtPenalty`는 `[]`, `rosterProblems`는 `[]`.
  - 한 팀에 `extraPicks` 40개를 넣어도 예외 없이 끝난다.
- [ ] **Step 2:** `npx vitest run tests/career/draft-picks.test.ts` → FAIL
- [ ] **Step 3: 구현.** 팀별로 순번 목록을 모아 지금처럼 `draftOrder` 순으로 `intake`를 부른다(난수 소비 순서 유지). `mean`의 `total`은 순번 목록 길이.
- [ ] **Step 4:** `npx vitest run tests/career/draft-picks.test.ts tests/career/draft*.test.ts` → PASS
- [ ] **Step 5:** commit `feat: 드래프트 지명권 증감`

### Task 3: 유망주 승격 보상(PPI)

**Files:**
- Create: `src/career/ppi.ts`
- Modify: `src/career/world.ts`(`PlayerStatus.ppi?: string`, `createWorld` 끝), `src/career/offseason.ts`(`startNextSeason`), `src/career/awards.ts`(`rookies` 조건), `src/career/career.ts`(시즌 종료 블록)
- Test: `tests/career/ppi.test.ts` (create)

**Interfaces:**
- Consumes: `world.extraPicks`
- Produces:
  - `markPpi(world): void` — 모든 `ppi`를 지우고, MLB 클럽 선수 중 `mlbSeasons === 0 && mlbDays <= ROOKIE_MAX_DAYS && age <= PPI_MAX_AGE`에게 `status.ppi = teamId`.
  - `awardPpi(world, results: AwardResult[]): string[]` — `roy`, `mvp`, `cyYoung` 수상자 중 `status.ppi`가 지금 소속 팀과 같으면 `extraPicks`에 `{ kind: 'ppi' }`를 넣고 `ppi`를 지운다(선수당 1장). 지명권을 받은 팀 id를 돌려준다.

- [ ] **Step 1: 실패하는 테스트**
  - 새 월드에서 `ppi`가 붙은 선수는 모두 조건을 만족하고, 1명 이상이다.
  - `ppi` 선수가 `roy`인 결과를 넘기면 그 팀 지명권 1장. 같은 선수가 `mvp`도 받아도 1장.
  - 팀을 옮긴 선수는 지명권이 없다.
  - `computeAwards`: `mlbSeasons === 0`이지만 `mlbDays > SERVICE_DAYS_PER_YEAR + ROOKIE_MAX_DAYS`인 선수는 신인왕이 될 수 없다(새 월드 첫 시즌의 베테랑 문제).
- [ ] **Step 2:** `npx vitest run tests/career/ppi.test.ts` → FAIL
- [ ] **Step 3: 구현.** 시즌 종료 블록에서 `computeAwards` 뒤에 `awardPpi`를 부르고, 내 팀이 받으면 `유망주 승격 보상: 드래프트 지명권을 받았습니다` 뉴스.
- [ ] **Step 4:** `npx vitest run tests/career/ppi.test.ts tests/career/awards*.test.ts` → PASS
- [ ] **Step 5:** commit `feat: 유망주 승격 보상`

### Task 4: AI 퀄리파잉 오퍼와 보상 지명권

**Files:**
- Create: `src/career/qo.ts`
- Modify: `src/career/world.ts`(`PlayerStatus.qoUsed?: boolean`, `PlayerStatus.qoFrom?: string`, `World.qoK: number` = 0), `src/career/contracts.ts`(서비스 6년 이상 방출 직전), `src/career/freeagents.ts`(`signFreeAgent`), `src/career/my-contract.ts`(`signWith`), `src/career/offseason.ts`(`startNextSeason`에서 `qoFrom` 삭제)
- Test: `tests/career/qo.test.ts` (create)

**Interfaces:**
- Produces:
  - `qoAmount(world): number` — 모든 40인 `salaryOf` 상위 `QO_TOP_N`명의 반올림 평균.
  - `settleQo(world, id, teamId): void` — `qoFrom`이 있고 `teamId`와 다르면 `extraPicks`에 `{ teamId: qoFrom, kind: 'comp' }`. 어느 쪽이든 `qoFrom` 삭제. 내 팀이 받으면 `{선수 이름} 선수의 이적 보상으로 드래프트 지명권을 받았습니다` 뉴스.
  - `settleContracts`는 시작할 때(계약을 바꾸기 전) `world.qoK = qoAmount(world)`.

- [ ] **Step 1: 실패하는 테스트** (구단 재계약 난수에 걸리지 않게, 재계약되지 않는 시드/선수를 테스트에서 찾아 쓴다)
  - `mv >= qoK * 0.9`인 만료 베테랑이 풀려 날 때: `mv < qoK * 1.1`이면 남고 계약은 `{ salaryK: qoK, yearsLeft: 1 }`; 그 이상이면 풀에 있고 `qoFrom === 원소속`. 두 경우 모두 `qoUsed === true`.
  - `qoUsed` 선수와 `mv < qoK * 0.9` 선수에게는 내지 않는다.
  - 풀의 `qoFrom` 선수를 다른 팀이 계약 있는 `signFreeAgent`로 데려가면 comp 1장. 원소속이면 0장. 계약 null(마이너 흡수)이면 0장이고 `qoFrom`은 남는다.
  - 새 시즌이 시작되면 어느 선수에게도 `qoFrom`이 없다.
- [ ] **Step 2:** `npx vitest run tests/career/qo.test.ts` → FAIL
- [ ] **Step 3: 구현.** `signWith`는 `teamId`가 정해진 뒤 `settleQo(world, id, teamId)`를 부른다.
- [ ] **Step 4:** `npx vitest run tests/career/qo.test.ts tests/career/contracts.test.ts tests/career/gm-ai.test.ts tests/career/my-fa.test.ts` → PASS
- [ ] **Step 5:** commit `feat: 퀄리파잉 오퍼와 보상 지명권`

### Task 5: 내 퀄리파잉 오퍼, 화면, 여러 시즌 확인

**Files:**
- Modify: `src/career/world.ts`(`Choice.kind`에 `'qo'`), `src/career/choices.ts`, `src/career/offseason.ts`(1주차), `src/ui/screens/contract.ts`, `src/ui/format.ts`(`payrollRows`), `src/ui/screens/league.ts`
- Test: `tests/career/qo-mine.test.ts`, `tests/career/qo-season.test.ts` (create)

**Interfaces:**
- Consumes: `world.qoK`, `status.qoUsed`, `status.qoFrom`, `cbtTax`, `payrollRoom`, `settleQo`

- [ ] **Step 1: 실패하는 테스트**
  - 1주차 정산으로 FA가 된 내 선수(40인, 서비스 6년 이상, `qoUsed` 아님, `mv >= qoK * 0.9`)에게 `choice = { kind: 'qo' }`, `offer` 알림. 정산 전부터 FA였으면 없다.
  - 수락: `freeAgent === false`, 계약 `{ salaryK: qoK, yearsLeft: 1 }`, 팀 그대로.
  - 거절: FA 유지, `qoFrom === 내 팀`. 이어서 다른 팀과 `signWith`하면 comp 1장.
  - 답 없이 2주차를 넘기면 거절과 같고 FA 제안이 열린다.
  - `payrollRows`의 각 행에 `tax`가 있고 `room === budget - payroll - tax`.
- [ ] **Step 2:** `npx vitest run tests/career/qo-mine.test.ts` → FAIL
- [ ] **Step 3: 구현.**
  - `OUTCOME.qo = ['퀄리파잉 오퍼를 수락했습니다', '퀄리파잉 오퍼를 거절했습니다']`.
  - 알림 문구: `구단이 퀄리파잉 오퍼를 제시했습니다. 다음 주까지 답하지 않으면 거절합니다`.
  - 계약 화면: 제목 `퀄리파잉 오퍼: 연봉 {formatSalary(qoK)}에 1년`, 설명 `수락하면 1년 계약으로 남습니다. 거절하면 FA로 남고, 다른 팀과 계약하면 원소속팀이 보상 지명권을 받습니다.`, 버튼은 `수락`/`거절`(다른 선택은 지금처럼 `행사`/`거절`).
  - 리그 화면 총액 표 열: `['팀', '총액', '예산', '사치세', '여유']`.
- [ ] **Step 4:** `qo-season.test.ts`: `rule5-season.test.ts`와 같은 방식으로 5시즌+비시즌. 매년 `rosterProblems` `[]`, 선수 수 ±10%, 7월 드래프트 뒤 `extraPicks`는 `[]`. 5년 합계 QO(`qoUsed`) 1명 이상이고 comp 1장 이상(0이면 조건을 보고한다). 연도별 QO·comp·ppi·세금 팀 수를 출력한다. timeout 600_000.
- [ ] **Step 5:** `npm test && npx tsc --noEmit && npm run build` → 통과. 헤드리스 브라우저로 리그 총액 표와 QO 선택 화면 확인(5199가 아닌 포트, 끝나면 종료).
- [ ] **Step 6:** commit `feat: 내 퀄리파잉 오퍼와 사치세 화면`
