# 계획 4C-3: 계약 조항과 선수 선택권 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 계약에 계약금·지급 유예·인센티브·옵션·옵트아웃·거부권을 넣어 협상하고, 그 조항과 선수 권리(10-5, outright 거부, 마이너 계약 옵트아웃)를 시즌에서 행사한다.

**Architecture:** 새 모듈 `clauses.ts`가 조항을 "연 가치"로 환산한다. `negotiation.ts`는 구단 한도를 `salaryFor`로 "이 조항일 때 가능한 연봉"으로 바꿔 기존 라운드·결렬·클램프를 그대로 쓴다(LLM 인터페이스는 변경 없음). 선수의 선택은 `me.choice`(옵션·옵트아웃·outright)와 `me.pendingTrade`(거부권)에 담고 `choices.ts`가 처리한다.

**Tech Stack:** TypeScript, Vitest(`tests/career/fixtures.ts`의 `newWorld`), 런타임 의존성 0개.

**Spec:** `docs/superpowers/specs/2026-12-09-baseball-career-design.md` 11절(명단·계약·트레이드), 12절(협상), 9절(에이전트 교체), 14절 7번. 선행: 계획 4C-2(`master`).

## 이 계획의 범위

- 하는 것: 계약금(연도별 분할), 지급 유예, 인센티브 1개, 구단·선수·상호 옵션, 옵트아웃, 트레이드 거부권·10-5, 강등 거부 조항, outright 거부 FA, 마이너 계약 제안과 옵트아웃, 비시즌 에이전트 교체.
- 미룸: 4D(드래프트·국제 계약), 5(룰5·QO·사치세·PPI·마이너 FA).
- 스펙과 다른 점(의도):
  1. 구단은 조항을 먼저 제안하지 않는다. 내가 요구하면 값을 매겨 연봉에서 조정한다.
  2. 연봉 조정 계약에는 조항을 넣을 수 없다. 위임 협상은 연수·연봉만 낸다.
  3. 인센티브는 계약당 1개이고, 시즌을 MLB에서 끝냈을 때만 정산한다(기록에 레벨 구분이 없다).
  4. outright를 거부하면 남은 계약은 사라진다(이미 번 계약금·유예분은 받는다). 서비스 5년 이상의 잔여 연봉 보장은 넣지 않는다.
  5. AI 선수 계약에는 조항이 없다.

## Global Constraints

- `src/sim`, `src/career`, `src/npc`, `src/llm`은 `document`·`window`·`localStorage`를 쓰지 않는다. `Math.random()` 금지, 난수는 `createRng(hashSeed(...))` 또는 `worldRng`.
- 새 숫자는 전부 `src/career/rules.ts`. 금액은 K$ 정수.
- LLM 답과 무관하게 팀이 합의·역제안하는 조건의 `valueK`는 구단 한도를 넘지 않는다(±1K 반올림). 클램프는 `negotiation.ts`.
- `rosterProblems(world)`는 `[]`를 유지한다(비시즌 1주차 직후 기존 예외는 그대로). 내 계약은 `yearsLeft ≥ 1`, `salaryK ≥ MIN_SALARY_K`(마이너 계약 `minor: true`만 `MINOR_SALARY_K`).
- 사용자가 아무것도 안 눌러도 시즌과 비시즌이 끝까지 진행되거나, 화면에 해야 할 일이 보이고 그 화면에서 풀 수 있다.
- `SAVE_VERSION` 6 → 7. 화면·소식 문구는 한국어. 줄바꿈은 파일마다 보존.

## Review Focus

1. 선택을 미룬 채 주·시즌이 넘어감: `choice`·`pendingTrade`가 낡은 상태로 남아 다음 해 계약이나 명단을 덮어쓰지 않는다(Task 3·4·5).
2. 시즌 중 FA(outright 거부·옵트아웃): 부르는 MLB 팀이 없어도 진행이 막히지 않는다(Task 5·6).
3. 시즌 중 연장: 올해 수입·인센티브는 옛 계약, 새 계약금은 두 번 지급되지 않는다(Task 2).
4. 거부권으로 보류한 트레이드를 나중에 수락했을 때 상대 선수가 이미 이동·부상(Task 4).
5. 조항 값이 구단 한도보다 큰 요구(계약금 폭탄), 음수·소수 입력(Task 1).

## 파일 구조

```
src/career/rules.ts      조항 상수
src/career/clauses.ts    (새) 가치 환산, 검증
src/career/money.ts      (새) 시즌 정산, 지급 예정표
src/career/choices.ts    (새) 옵션·옵트아웃·outright 선택, 에이전트 교체
src/career/world.ts      Terms·Contract·MyState 확장, v7
src/career/negotiation.ts, contracts.ts, offseason.ts, career.ts, trade.ts, roster.ts, waivers.ts, my-contract.ts
src/ui/…                 조항 입력, 선택 패널
```

---

### Task 1: 조항 타입, 가치 환산, 협상에 반영

**Files:** Create `src/career/clauses.ts`, `tests/career/clauses.test.ts`. Modify `src/career/world.ts`, `rules.ts`, `negotiation.ts`.

**Interfaces — Produces:**
```ts
// world.ts
export type Incentive = { kind: 'pa' | 'ip' | 'g' | 'allstar' | 'award'; target: number; bonusK: number }
export type Clauses = {
  bonusK?: number; deferPct?: number; incentive?: Incentive
  option?: { by: 'club' | 'player' | 'mutual'; salaryK: number }
  optOutAfter?: number; noTrade?: boolean; noDemotion?: boolean
}
export type Terms = Clauses & { years: number; salaryK: number; minor?: boolean }
// clauses.ts
export function clausesOf(t: Terms): Clauses                 // years·salaryK·minor 제외, 빈 값(0·false·undefined) 제거
export function valueK(world: World, t: Terms): number       // 구단이 보는 연 가치
export function salaryFor(world: World, value: number, t: Terms): number  // valueK(..salaryK: 결과) <= value 인 최대 정수
export function clauseError(t: Terms): string | null
// rules.ts
DEFER_MAX_PCT = 0.5, DEFER_PAY_YEARS = 5, DEFER_RATE = 0.05
CLAUSE_PREMIUM = { clubOption: -0.04, playerOption: 0.04, mutualOption: 0, optOut: 0.06, noTrade: 0.04, noDemotion: 0.03 }
```

`valueK = salaryK × m + a`. `m = 1 − deferPct × (1 − f) + Σ premium`, `f = 평균_{k=1..DEFER_PAY_YEARS} (1+DEFER_RATE)^−(years/2 + k)`. `a = bonusK/years + incentive.bonusK × p`. `p`: `pa`/`ip`/`g`는 올해 `world.stats[me]`(ip = outs/3)가 target 이상이면 0.8, 아니면 0.3. `allstar`/`award`는 0.15.

`clauseError`: `bonusK` 0 이상 정수이고 `salaryK × years` 이하, `deferPct` 0~DEFER_MAX_PCT, `incentive.target > 0`·`bonusK` 0~salaryK 정수, `option.salaryK ≥ MIN_SALARY_K` 정수, `optOutAfter` 1~years−1 정수.

`offerTerms` 변경:
- 조정 협상에 조항이 있으면, 또는 `clauseError`가 있으면 Error.
- `capS = salaryFor(world, cap.salaryK, demand)`. `capS < MIN_SALARY_K`면 조항을 버리고(`clauses = {}`) `capS = cap.salaryK`.
- 기존의 `cap.salaryK`는 모두 `{ salaryK: capS, years: cap.years }`로 바꾼다. `decisions.negotiate`에는 이 cap과 `demand`(조항 포함)를 넘긴다.
- 역제안 = `{ ...clauses, salaryK, years }`. 역제안 연수가 줄어 `optOutAfter ≥ years`면 그 조항을 뺀다.
- 합의 = 요구 그대로(조항 포함). `hearing`은 조항 없음.

- [ ] **Step 1: 실패하는 테스트**

```ts
const base = { years: 4, salaryK: 10_000 }
it('조항 없으면 연봉이 곧 가치', () => expect(valueK(w, base)).toBe(10_000))
it('계약금은 연수로 나눠 더한다', () => expect(valueK(w, { ...base, bonusK: 4_000 })).toBe(11_000))
it('유예는 가치를 낮춘다', () => { const v = valueK(w, { ...base, deferPct: 0.5 }); expect(v).toBeLessThan(10_000); expect(v).toBeGreaterThan(5_000) })
it('salaryFor는 valueK의 역', () => {
  const t = { ...base, bonusK: 4_000, deferPct: 0.3, noTrade: true }
  const s = salaryFor(w, 12_000, t)
  expect(valueK(w, { ...t, salaryK: s })).toBeLessThanOrEqual(12_000)
  expect(valueK(w, { ...t, salaryK: s + 2 })).toBeGreaterThan(12_000)
})
it('잘못된 조항', () => { for (const bad of [{ bonusK: -1 }, { bonusK: 1.5 }, { deferPct: 0.6 }, { optOutAfter: 4 }]) expect(clauseError({ ...base, ...bad })).not.toBeNull() })
it('큰 계약금을 요구하면 합의 연봉이 그만큼 낮아진다', async () => { /* 서비스 4년, 연장 협상. 같은 world 복제에서 bonusK 유무로 3라운드까지 요구 → 두 최종 terms의 valueK가 모두 teamCap().salaryK+1 이하, bonus 쪽 salaryK가 더 작음 */ })
it('LLM이 한도 초과를 답해도 valueK가 한도 이내', async () => { /* negotiate가 salaryK 999_999를 돌려주는 decisions */ })
it('한도를 넘는 계약금 폭탄은 조항 없는 역제안', async () => { /* bonusK = salaryK*years */ })
it('조정 협상의 조항 요구는 Error', async () => {})
```

- [ ] **Step 2:** `npx vitest run tests/career/clauses.test.ts` → FAIL
- [ ] **Step 3:** 구현
- [ ] **Step 4:** `npx vitest run` 전부 PASS, `npx tsc --noEmit` 통과
- [ ] **Step 5:** `git commit -m "feat: 계약 조항 가치 환산과 협상 반영"`

---

### Task 2: 서명, 지급 예정표, 시즌 정산 (SAVE 7)

**Files:** Create `src/career/money.ts`, `tests/career/money.test.ts`. Modify `world.ts`, `negotiation.ts`(`sign`), `career.ts`(시즌 끝), `offseason.ts`(`requestRetire`와 은퇴 경로), `save.ts`.

**Interfaces:**
- Consumes: `Clauses`, `clausesOf` (Task 1).
- Produces:
```ts
// world.ts
export type Contract = Omit<Clauses, 'optOutAfter'> & { salaryK: number; yearsLeft: number; optOutAt?: number; minor?: boolean }
//   optOutAt: 정산 뒤 yearsLeft가 이 값이면 옵트아웃 가능 (= 계약 years − optOutAfter)
MyState: payments: { year: number; amountK: number }[]
         seasonContract: Contract | null     // seasonSalaryK를 대체: 시즌 중 연장 전의 올해 계약
SAVE_VERSION = 7
// money.ts
export function addSigningBonus(world: World, t: Terms): void   // bonusK를 years로 나눠(나머지는 첫 해) 올해(비시즌이면 다음 해)부터
export function settleSeasonMoney(world: World, newAwards: number): number  // 이번에 받은 금액(수수료 제외)을 earningsK에 더하고 돌려준다
export function payOutstanding(world: World): void              // 은퇴: 남은 지급 전부
```

`settleSeasonMoney`: 계약 = `seasonContract ?? contract`. 받는 돈 = 연봉 × (1−deferPct) + 달성 인센티브(시즌 끝에 `me.level === 'MLB'`일 때; `allstar`는 `world.allStars`, `award`는 `newAwards > 0`) + `year ≤ world.year`인 payments(지급 후 제거). 유예분은 `world.year + yearsLeft`(=종료 다음 해)부터 `DEFER_PAY_YEARS`년에 나눠 payments에 넣는다. 수수료를 한 번 뗀다. 끝나면 `seasonContract = null`.

`sign`: `status.contract = { ...clausesOf(terms) (optOutAfter 제외), salaryK, yearsLeft, optOutAt }`, `addSigningBonus`. `retired` 로 만드는 모든 곳에서 `payOutstanding`.

- [ ] **Step 1: 실패하는 테스트** (`money.test.ts`, fee 0으로 두고)
  - `계약금 3년 분할`: `sign`에 `bonusK: 1000, years: 3` → payments 합 1000, 해마다 하나, 첫 해에 나머지.
  - `유예분은 계약 종료 뒤에 받는다`: 연봉 1000·유예 0.5·1년 → 올해 500, 이후 5년 각 100.
  - `인센티브`: `pa 500` 달성/미달성, MLB가 아니면 0, `award`는 `newAwards`.
  - `시즌 중 연장`: 정산은 옛 연봉·옛 인센티브, 새 계약금은 payments에 한 번만.
  - `은퇴하면 남은 지급을 모두 받는다`.
  - `save.test`: 버전 6 → 호환 안 됨, `payments`가 배열이 아니면 invalid.
- [ ] **Step 2:** FAIL 확인 → **Step 3:** 구현 → **Step 4:** 전체 PASS + tsc → **Step 5:** `git commit -m "feat: 계약금·유예·인센티브 정산"`

---

### Task 3: 옵션·옵트아웃과 선수 선택

**Files:** Create `src/career/choices.ts`, `tests/career/choices.test.ts`. Modify `world.ts`, `contracts.ts`, `offseason.ts`, `negotiation.ts`/`my-contract.ts`(필요한 곳만).

**Interfaces — Produces:**
```ts
export type Choice = { kind: 'option' | 'optout' | 'outright' }   // world.ts, me.choice: Choice | null
export function respondChoice(world: World, yes: boolean): void   // yes = 행사(옵션 행사 / 옵트아웃 / outright 거부)
export function defaultChoice(world: World): void                  // option: option.salaryK >= marketValue 면 행사, optout: 안 함
export function expireMine(world: World): void                     // 내 계약 만료: 서비스 <3 최저 1년, 3~5 openArbitration, 6+ freeAgent
```

규칙(`settleContracts`, 내 선수만):
- 감소 후 `yearsLeft > 0`이고 `yearsLeft === optOutAt` → `choice = optout`. 행사하면 `freeAgent = true`, 계약 `{salaryK, yearsLeft: 1}`(조항 제거).
- 만료 + `option`: `club`/`mutual`은 `marketValue ≥ option.salaryK`일 때만 구단이 행사 의사. `club`이면 바로 `{salaryK: option.salaryK, yearsLeft: 1}`. `player`, 의사 있는 `mutual`은 잠정 `{기존 연봉, 1}` + `choice = option`. 그 밖(구단 거절·선수 거절)은 `expireMine`.
- 40인 밖의 내 선수도 정산한다: 서비스 6년 이상이거나 `minor` 계약이면 만료 시 `freeAgent`. 그 밖은 그대로.
- `advanceWeek`: 2주차 시작(FA 제안 열기 전)에 남은 `choice`가 있으면 `defaultChoice`. 1주차에 선택이 생기면 `'offer'` 이벤트로 알린다. `startNextSeason`은 `choice = null`.
- `outright`는 Task 5에서 만든다(타입만 둔다).

- [ ] **Step 1: 실패하는 테스트**
  - `구단 옵션: 시장 가치가 높으면 1년 연장, 낮으면 만료 처리`
  - `선수 옵션: 행사하면 옵션 연봉 1년, 거절하면 서비스 6년은 FA / 4년은 조정`
  - `상호 옵션: 구단이 원하지 않으면 선택지가 없다`
  - `옵트아웃: 2년 뒤에만 선택지, 행사하면 FA, 안 하면 남은 계약 유지`
  - `아무것도 안 하면 2주차에 기본값, 5주차까지 진행되어 다음 시즌이 열린다`
  - `40인 밖 서비스 6년 만료는 FA`
- [ ] **Step 2~4:** FAIL → 구현 → 전체 PASS + tsc → **Step 5:** `git commit -m "feat: 옵션과 옵트아웃"`

---

### Task 4: 트레이드 거부권·10-5, 강등 거부 조항

**Files:** Modify `world.ts`(`me.teamSince`, `me.pendingTrade`, `PlayerStatus.noDemotion` 삭제), `trade.ts`, `roster.ts`, `career.ts`/`offseason.ts`(이벤트). Test `tests/career/veto.test.ts`, `roster.test.ts`·`roster-flow.test.ts`의 `noDemotion`을 `contract.noDemotion`으로.

**Interfaces — Produces:**
```ts
MyState: teamSince: number; pendingTrade: { to: string; swapped: string } | null
export function hasVeto(world: World): boolean      // contract.noTrade || (서비스 >= 10 && year - teamSince >= 5)
export function respondTrade(world: World, accept: boolean): boolean   // 성사됐으면 true
// rules.ts: VETO_SERVICE = 10, VETO_TEAM_YEARS = 5, NEG_TRUST_VETO = -3
```

- `swapPlayers`에서 내 `teamId`가 바뀌면 `teamSince = world.year`, `pendingTrade = null`.
- `tradeMe`: 거부권이 있으면 교환하지 않고 `pendingTrade`를 두고 `null`이 아닌 `{to, swapped, pending: true}`를 돌려준다. `applyFront`는 `note('consent', '…트레이드를 추진합니다. 거부권이 있어 동의가 필요합니다')`. 이미 `pendingTrade`가 있으면 `canTradeMe`는 false.
- `respondTrade(true)`: 트레이드 창이 열려 있고 상대가 아직 `to` 팀 같은 레벨에 있고 둘 다 IL·웨이버가 아니고 같은 종류일 때만 교환(+`retarget`), 아니면 "무산" 소식. `false`: 프런트 신뢰 `NEG_TRUST_VETO`.
- 시즌 종료에 `pendingTrade = null`.
- `canSendDown`은 `st.contract?.noDemotion`.

- [ ] **Step 1: 실패하는 테스트**
  - `거부권 있으면 트레이드가 보류되고 팀은 그대로` / `수락하면 이동하고 teamSince 갱신` / `거절하면 신뢰 -3`
  - `10-5: 서비스 10년+5년째 true, 4년째 false, 이적 직후 false`
  - `수락 전에 상대가 부상이면 무산, 명단 불변`
  - `noDemotion 계약이면 canSendDown reason 'clause', 새 계약(조항 없음)이면 ok`
- [ ] **Step 2~4:** FAIL → 구현 → 전체 PASS + tsc → **Step 5:** `git commit -m "feat: 트레이드 거부권과 강등 거부 조항"`

---

### Task 5: 시즌 중 FA — outright 거부, 마이너 계약 제안

**Files:** Modify `waivers.ts`, `choices.ts`, `my-contract.ts`(`openFreeAgency`, `signWith`), `career.ts`, `offseason.ts`. Test `tests/career/inseason-fa.test.ts`.

**Interfaces:**
- Consumes: `me.choice`, `respondChoice` (Task 3).
- Produces: `openFreeAgency`가 마이너 제안도 연다. `stepDay`는 FA면 Error, `fastForward`는 `stoppedFor: 'offer'`.
```ts
// rules.ts: OUTRIGHT_REFUSE_SERVICE = 3, MINOR_OFFERS = 3, MINOR_OFFER_MARGIN = 5
```

- `settleWaivers`: 내가 outright됐고 (서비스 ≥ 3 또는 이번 전에 이미 `outrighted`) → `choice = outright` + `'consent'` 이벤트.
- 거부: `freeAgent = true`, `talks = []`, 계약 `{salaryK: max(MIN, 기존), yearsLeft: 1}`, `openFreeAgency(world)`. 시즌 중 제안의 `deadlineWeek`는 null.
- 마이너 제안: MLB 제안이 하나도 없고 `overall ≥ LEVEL_MEAN.AAA − MINOR_OFFER_MARGIN`이고 나이 < `FA_RETIRE_AGE`이면 `hashSeed(seed,'minorOffer',year,teamId)` 순 `MINOR_OFFERS`팀이 `{kind:'fa', state:'final', terms:{years:1, salaryK: MINOR_SALARY_K, minor: true}}`.
- `signWith`(minor): 필요하면 40인에서 빼고 AAA로 옮긴 뒤 새 팀 AAA 선수와 교환, 40인에 넣지 않는다.
- `moveMe(…, 'MLB')`: 계약이 `minor`면 `{MIN_SALARY_K, 1}`.
- 시즌 중 FA인데 제안이 0개(나이·능력 미달): 은퇴 처리하고 `'retired'` 이벤트.
- 비시즌 `settleFreeAgent`는 마이너 제안도 후보에 넣는다.

- [ ] **Step 1: 실패하는 테스트**
  - `서비스 3년 outright면 선택지, 2년 첫 outright는 없음`
  - `거부하면 FA, stepDay는 Error, fastForward는 offer로 멈춤`
  - `MLB 제안 서명하면 새 팀, 다음 날 진행 가능, rosterProblems 불변`
  - `MLB 제안이 없으면 마이너 제안, 서명하면 AAA·40인 밖·minor 계약`
  - `제안이 하나도 없으면 은퇴`
  - `승격하면 마이너 계약이 최저 연봉 계약으로`
- [ ] **Step 2~4:** FAIL → 구현 → 전체 PASS + tsc → **Step 5:** `git commit -m "feat: outright 거부와 마이너 계약 FA"`

---

### Task 6: 마이너 계약 옵트아웃, 에이전트 교체

**Files:** Modify `choices.ts`, `career.ts`, `offseason.ts`(`startNextSeason`). Test `tests/career/optout-dates.test.ts`.

**Interfaces — Produces:**
```ts
// rules.ts: MINOR_OPTOUT_SERVICE = 6, MINOR_OPTOUT_DATES = [{month:3,day:27},{month:5,day:1},{month:6,day:1}]
// world.ts Choice에 'minorOptout' 추가
export function changeAgent(world: World, index: 0 | 1 | 2): { ok: boolean; reason?: string }
```

- 날짜(첫 날짜는 시즌 시작 때, 나머지는 그날이 될 때)에 `contract.minor && 서비스 ≥ 6 && level !== 'MLB'`면 `choice = minorOptout` + `'consent'` 이벤트. 행사는 Task 5의 거부와 같은 FA 흐름. 안 하면 남는다.
- `changeAgent`: 비시즌이고 은퇴 전, 열린 협상이 없을 때만.

- [ ] **Step 1: 실패하는 테스트** — `각 날짜에 선택지, MLB면 없음`, `행사하면 FA`, `시즌 중 에이전트 교체 거부 / 비시즌 교체 / 열린 협상 있으면 거부`
- [ ] **Step 2~4:** FAIL → 구현 → 전체 PASS + tsc → **Step 5:** `git commit -m "feat: 마이너 계약 옵트아웃과 에이전트 교체"`

---

### Task 7: 화면

**Files:** Modify `src/ui/format.ts`, `ui/screens/contract.ts`, `ui/screens/day.ts`. Test `tests/ui/format.test.ts`.

- `termsLine`이 조항을 이어 붙인다: `4년 · 연 10.0M$ · 계약금 4.0M$ · 유예 30% · 구단 옵션 · 옵트아웃(2년 뒤) · 트레이드 거부권 · 강등 거부 · 인센티브 타석 500 → 1.0M$`. `contractLine`도 조항과 `마이너 계약`을 보여 준다.
- 계약 화면: 조정이 아닌 협상에 `<details>조항</details>` 안의 입력(계약금 M$, 유예 %, 옵션 종류, 옵트아웃 연차, 거부권·강등 거부 체크, 인센티브 종류·목표·금액 M$). 모든 입력에 `aria-label`. 입력값은 기존 `drafts`에 보관. 잘못된 값은 `clauseError` 문구를 `ctx.say`.
- 계약 화면: 앞으로 받을 돈(`payments` 합), `choice` 패널(행사/거절, outright 거부는 "남은 계약이 사라집니다" 안내), 비시즌 에이전트 선택.
- 하루 화면: `pendingTrade` 동의/거절, `choice`·FA면 "계약 화면에서 결정하세요" 안내, FA면 "다음 날"·빠르게 넘기기 비활성.

- [ ] **Step 1:** `termsLine`·`contractLine` 테스트 → FAIL → 구현 → PASS
- [ ] **Step 2:** `npm run build`, 브라우저(헤드리스)에서 계약 화면을 열어 조항 요청 1회, 선택 패널, 거부권 패널을 실제로 눌러 확인
- [ ] **Step 3:** `git commit -m "feat: 조항 입력과 선수 선택 화면"`

---

### Task 8: 통합 테스트

**Files:** Create `tests/career/clauses-season.test.ts`.

- [ ] **Step 1:**
  - `조항 계약으로 두 시즌+비시즌을 아무 선택 없이 돌려도 끝까지 진행, rosterProblems [], earningsK 증가`
  - `선택 대기 중 저장→불러오기 후 같은 응답은 같은 결과`
  - `outright 거부 → 마이너 서명 → 옵트아웃 → 재계약 연쇄`
- [ ] **Step 2:** `npx vitest run`, `npx tsc --noEmit`, `npm run build` 모두 통과
- [ ] **Step 3:** `git commit -m "test: 계약 조항 시즌 통합"`
