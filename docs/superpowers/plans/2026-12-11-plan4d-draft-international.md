# 계획 4D: 아마추어 드래프트·국제 계약 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 내 선수가 드래프트 지명 또는 국제 계약으로 입단해 계약금을 받고, 리그에는 해마다 7월 드래프트와 1월 국제 계약으로 신인이 들어온다.

**Architecture:** 새 모듈 `draft.ts`가 입단 판정(순위·계약금), 신인 반입, 지명 순서를 담당한다. 클럽 레벨당 26명 구조를 지키기 위해 신인은 소속 구단 ROK의 가장 낮은 선수와 **같은 포지션으로 1대1 교체**하고, 밀려난 선수는 월드에서 삭제한다. 계약금은 기준액 고정이라 협상이 없다.

**Tech Stack:** TypeScript, Vitest(`tests/career/fixtures.ts`의 `newWorld`), 런타임 의존성 0개.

**Spec:** `docs/superpowers/specs/2026-12-09-baseball-career-design.md` 4절(내 선수 입단 경로, 매년 신인), 11절 영입 경로, 12절 표(협상 없음). 선행: 계획 4C-3(`master`).

## 이 계획의 범위

- 하는 것: 내 선수의 입단 판정과 계약금, 20라운드 드래프트, 국제 계약, 지명 순서, 화면 표시, 저장 버전 8.
- 미룸: 5(룰5·QO·사치세·PPI·마이너 FA).
- 스펙과 다른 점(의도):
  1. 공용 드래프트 후보 명단과 구단의 필요 포지션 판단은 없다. 지명 순번이 낮을수록 능력이 낮은 선수를 그 자리에서 만든다. 포지션은 교체되는 선수를 따른다.
  2. AI 선수의 계약금은 기록하지 않는다. 구단별 총액 한도는 금액이 고정이라 검사할 것이 없고, 국제 계약 한도는 내 계약금 상한에만 반영한다.
  3. 시작 레벨은 지금처럼 나이로만 정한다(능력치가 레벨 평균에서 만들어지므로).
  4. 드래프트 대상(미국, 18~22세)도 국제 계약 대상(그 외, 16~24세)도 아니면 계약금 없는 마이너 입단이다.
  5. 은퇴·방출 빈자리를 메우는 ROK 신인 생성(`addRookie`)은 그대로 둔다.
  6. 1월 국제 계약은 비시즌 4주차에 처리한다.

## Global Constraints

- `src/sim`, `src/career`, `src/npc`, `src/llm`은 `document`·`window`·`localStorage`를 쓰지 않는다. `Math.random()` 금지. 드래프트 난수는 `createRng(hashSeed(world.seed, 'draft' | 'intl', world.year))`로 따로 뽑아 `worldRng` 흐름을 바꾸지 않는다.
- 새 숫자는 전부 `src/career/rules.ts`. 금액은 K$ 정수. 슬롯 금액은 기억에 의존한 값이다.
- 반입 뒤에도 `rosterProblems(world)`는 `[]`, 구단별 투수·야수 수와 ROK 포지션 구성은 반입 전과 같다.
- 내 선수, 40인, IL, 웨이버 대기자, `me.pendingTrade.swapped`는 교체 대상이 아니다.
- `SAVE_VERSION` 7 → 8. 화면·소식 문구는 한국어. 줄바꿈은 파일마다 보존.

## Review Focus

1. 여러 해가 지나면 리그 평균 능력이 크게 오르거나 내려간다: 5시즌 뒤 MLB 평균이 시작 값 ±4 안(Task 5).
2. 삭제된 선수를 누가 계속 가리킨다(보류 트레이드 상대, 웨이버, 기록): 반입 뒤 예외가 없다(Task 2).
3. 시즌 중 드래프트 당일과 그다음 날 경기가 그대로 진행된다(Task 3).
4. 나이·국적 경계(16, 17, 23, 40세)와 극단 능력치에서도 순위는 1~600, 금액은 0 이상(Task 1).
5. 올스타 휴식기 전후에 저장·불러오기를 해도 드래프트가 두 번 열리지 않고 결과가 같다(Task 3).

## 파일 구조

```
src/career/rules.ts     드래프트·국제 계약 상수
src/career/draft.ts     (새) slotBonusK, entryFor, initialDraftOrder, nextDraftOrder, intake, runAmateurDraft, runIntlSigning
src/career/world.ts     Entry, me.entry, World.draftOrder, createWorld, SAVE_VERSION 8
src/career/generate.ts  generatePlayer에 nationality 옵션
src/career/career.ts, offseason.ts, src/save.ts
src/ui/format.ts, screens/create.ts, screens/records.ts
tests/career/draft.test.ts, draft-season.test.ts (새)
```

---

### Task 1: 입단 판정과 계약금

**Files:** Create `src/career/draft.ts`, `tests/career/draft.test.ts`. Modify `rules.ts`, `world.ts`, `src/save.ts`.

**Interfaces — Produces:**
```ts
// rules.ts
DRAFT_ROUNDS = 20
DRAFT_SLOT_POINTS = [[1, 10_500], [30, 3_100], [75, 1_100], [150, 450], [300, 180], [301, 150], [600, 150]] // [전체 순위, K$]
DRAFT_AGE = [18, 22], INTL_AGE = [16, 24]
INTL_BONUS_MIN_K = 10, INTL_BONUS_MAX_K = 5_000
DRAFT_SCORE_SD = 3
// world.ts
export type Entry = { kind: 'draft' | 'intl' | 'free'; round: number; pick: number; bonusK: number } // draft가 아니면 round·pick 0
MyState.entry: Entry
World.draftOrder: string[]      // 30개 팀 id, 지명 순서
SAVE_VERSION = 8
// draft.ts
export function slotBonusK(pick: number): number                 // DRAFT_SLOT_POINTS 선형 보간, 반올림
export function entryFor(player: Player, level: Level): Entry
export function initialDraftOrder(seed: number): string[]        // createRng(hashSeed(seed, 'draftOrder'))로 섞기
```

`entryFor`: `s = (overall(player) − LEVEL_MEAN[level]) / DRAFT_SCORE_SD`, `q = clamp(0.5 − 0.4·s, 0, 1)`(0이 최고).
- `USA`이고 나이가 DRAFT_AGE 안: `pick = 1 + round(q × 599)`, `round = ceil(pick / 30)`, `bonusK = slotBonusK(pick)`.
- `USA`가 아니고 INTL_AGE 안: `bonusK = round(MAX × (MIN / MAX)^q)`.
- 그 밖: `free`, 0.

`createWorld`: 기존 `pick(rng, TEAMS)` 호출은 그대로 둔다(난수 흐름 유지). `draft`면 팀은 `draftOrder[(pick − 1) % 30]`, 아니면 기존 값. `earningsK = round(bonusK × (1 − feePct/100))`. 입단 소식: 드래프트 `"…에 전체 N순위(R라운드)로 지명되어 입단했습니다"`, 국제 `"…과 국제 계약을 맺고 입단했습니다"`.

- [ ] **Step 1: 실패하는 테스트**
  - `slotBonusK`: 1 → 10500, 30 → 3100, 600 → 150, 1~600 단조 감소(같음 허용).
  - `entryFor`: USA 19 → draft, pick 1~600, round·bonusK 일치. KOR 19 → intl, 10~5000. USA 17·23, KOR 25·40 → free, 0.
  - 능력치를 전부 99로 둔 선수 pick 1, 전부 1이면 600.
  - `createWorld`(USA 19): 팀이 `draftOrder[(pick-1)%30]`, `earningsK`가 수수료 뺀 계약금, `draftOrder`에 30팀이 한 번씩.
  - 저장: 버전 7 → 호환 안 됨, `me.entry` 없음 또는 `draftOrder`가 배열이 아니면 invalid.
- [ ] **Step 2:** `npx vitest run tests/career/draft.test.ts` → FAIL
- [ ] **Step 3:** 구현
- [ ] **Step 4:** `npx vitest run` 전부 PASS(시작 `earningsK`를 0으로 가정한 기존 테스트는 고친다), `npx tsc --noEmit`
- [ ] **Step 5:** `git commit -m "feat: 드래프트 지명·국제 계약 입단"`

---

### Task 2: 신인 반입

**Files:** Modify `draft.ts`, `generate.ts`, `rules.ts`. Test `tests/career/draft.test.ts`.

**Interfaces:**
- Consumes: `World.draftOrder`, `DRAFT_ROUNDS` (Task 1).
- Produces:
```ts
// generate.ts: generatePlayer opts에 nationality?: Nationality 추가(없으면 지금과 같은 난수 순서)
// rules.ts
DRAFT_TOP_BONUS = 8, DRAFT_LAST_BONUS = -3            // ROK 평균에 더하는 값, 순위 1 → 600 선형
INTL_AGE_NEW = [16, 18], INTL_MEAN_BONUS = [4, 1, -1, -2, -3]   // 길이 = 팀당 국제 계약 수
// draft.ts
export type Prospect = { nationality: Nationality; age: number; mean: number }
export function intake(world: World, rng: Rng, teamId: string, prospects: Prospect[], usedNames: Set<string>): string[]  // 추가된 id
export function runAmateurDraft(world: World): { teamId: string; id: string; pick: number }[]
export function runIntlSigning(world: World): { teamId: string; id: string }[]
```

`intake`: 먼저 교체 대상 목록을 정한다(해당 팀 ROK에서 제외 조건에 안 걸리는 선수, `overall` 오름차순, 동률 id). k번째 신인이 k번째 대상의 포지션으로 만들어져 그 자리에 들어간다. 대상보다 신인이 많으면 남는 신인은 버린다(이번 반입으로 들어온 선수는 대상이 아니다). 대상은 `players`·`status`·`stats`·클럽에서 지운다. id 중복은 `addRookie`처럼 접미사.

`runAmateurDraft`: 전체 600순위를 `draftOrder` 순환으로 배정, `USA`, 나이 DRAFT_AGE. `runIntlSigning`: 팀당 `INTL_MEAN_BONUS.length`명, 국적은 `NATIONALITY_WEIGHTS`에서 USA를 뺀 가중치, 나이 INTL_AGE_NEW. `usedNames`는 현재 모든 선수 이름.

- [ ] **Step 1: 실패하는 테스트**
  - `드래프트 뒤 rosterProblems [], 구단별 ROK 포지션 구성과 전체 선수 수 불변`
  - `내 선수가 ROK 꼴찌여도 남고, 40인·IL·웨이버·pendingTrade 상대도 남는다`
  - `삭제된 선수의 stats가 없다`
  - `1순위 신인 평균이 20라운드 신인 평균보다 높다`(30팀 평균 비교)
  - `같은 world 복제 두 번 → 같은 결과, world.rngState 불변`
  - `새 선수 이름이 겹치지 않는다`
  - `국제 계약: 팀당 5명, USA 없음, 16~18세`
- [ ] **Step 2~4:** FAIL → 구현 → 전체 PASS + tsc
- [ ] **Step 5:** `git commit -m "feat: 드래프트와 국제 계약 신인 반입"`

---

### Task 3: 시즌·비시즌 연결

**Files:** Modify `career.ts`, `offseason.ts`, `draft.ts`. Test `tests/career/draft-season.test.ts`.

**Interfaces:**
- Consumes: `runAmateurDraft`, `runIntlSigning` (Task 2).
- Produces: `export function nextDraftOrder(world: World): string[]` — MLB 승률 오름차순, 동률 id.

- `career.ts`: 올스타 선정과 같은 지점(올스타전 전날, 한 시즌에 한 번)에서 `runAmateurDraft`. 소식 2줄: 전체 1순위, 내 팀 1라운드(`kind: 'news'`, 빠르게 넘기기를 멈추지 않는다).
- 정규시즌 성적이 지워지기 전(시즌 종료 처리)에 `world.draftOrder = nextDraftOrder(world)`.
- `offseason.ts` 4주차: `runIntlSigning`, 소식 `"국제 계약: <내 팀>이 신인 N명과 계약했습니다"`. FA 영입(`runFreeAgency`) 뒤에 둔다.

- [ ] **Step 1: 실패하는 테스트**
  - `올스타 전날 드래프트가 열리고 소식이 남으며 그날과 다음 날이 진행된다`
  - `드래프트 전날 저장→불러오기 후 진행하면 같은 선수들이 들어온다`, `드래프트 날 저장→불러오기 후 다음 날에는 다시 열리지 않는다`
  - `시즌 종료 뒤 draftOrder 첫 팀이 승률 최저 팀`
  - `비시즌 4주차에 국제 계약, rosterProblems []`
- [ ] **Step 2~4:** FAIL → 구현 → 전체 PASS + tsc
- [ ] **Step 5:** `git commit -m "feat: 시즌에 드래프트·국제 계약 연결"`

---

### Task 4: 화면

**Files:** Modify `src/ui/format.ts`, `ui/screens/create.ts`, `ui/screens/records.ts`. Test `tests/ui/format.test.ts`.

**Interfaces:**
- Consumes: `entryFor`, `Entry`, `me.entry`.
- Produces: `export function formatEntry(e: Entry): string` — `드래프트 3라운드(전체 74순위) · 계약금 1.1M$` / `국제 계약 · 계약금 450K$` / `마이너 계약 입단`. 1000K 미만은 `K$`.

- 선수 생성 미리보기: 시작 레벨 아래에 `예상 입단: <formatEntry>`(국적·나이·능력치를 바꾸면 갱신).
- 기록 화면: `입단: <formatEntry>`.

- [ ] **Step 1:** `formatEntry` 세 경우 테스트 → FAIL → 구현 → PASS
- [ ] **Step 2:** `npm run build`, 브라우저(헤드리스)에서 USA·KOR 선수 생성 화면의 문구를 확인하고 한 명 시작해 기록 화면 확인
- [ ] **Step 3:** `git commit -m "feat: 입단 경로 표시"`

---

### Task 5: 여러 시즌 안정성

**Files:** Modify `tests/career/draft-season.test.ts`(필요하면 `rules.ts`의 평균 보정값).

- [ ] **Step 1:**
  - `5시즌+비시즌을 선택 없이 돌린다`: 매년 `rosterProblems []`, 전체 선수 수가 시작 값 ±10%, MLB 클럽 평균 `overall`이 시작 값 ±4, ROK 평균이 시작 값 ±6.
  - 범위를 벗어나면 `DRAFT_TOP_BONUS`·`DRAFT_LAST_BONUS`·`INTL_MEAN_BONUS`만 조정하고 근거를 보고한다.
  - 오래 걸리므로 timeout을 명시한다.
- [ ] **Step 2:** `npx vitest run`, `npx tsc --noEmit`, `npm run build` 모두 통과
- [ ] **Step 3:** `git commit -m "test: 드래프트 여러 시즌 안정성"`
