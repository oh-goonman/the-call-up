# 계획 4C-2: 에이전트와 계약 협상 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 내 선수가 에이전트를 두고 연봉 조정·연장·FA 계약을 직접(또는 위임해) 협상한다.

**Architecture:** 숫자는 규칙, 말과 흥정은 LLM. `negotiation.ts`가 구단 한도·라운드·결렬·클램프를 모두 정하고, `Decisions.negotiate`(LLM, 실패 시 규칙)는 한도 안에서 수락/역제안과 대사만 고른다. 진행 중인 협상은 `world.me.talks`에 저장한다. `my-contract.ts`가 비시즌·시즌 흐름(조정, 연장, FA 제안·마감·팀 이동)을 연다. 내 선수는 계속 어느 클럽에든 속해 있으므로(4C-1 불변식), FA 이적은 새 팀의 같은 종류 선수와의 1대1 교환(`swapPlayers`)이다.

**Tech Stack:** TypeScript, Vitest(`tests/career/fixtures.ts`의 `newWorld`), 런타임 의존성 0개.

**Spec:** `docs/superpowers/specs/2026-12-09-baseball-career-design.md` 12절(협상), 9절(에이전트), 8절(은퇴), 14절 2·7번 화면. 선행: 계획 4C-1(`master`).

## 이 계획의 범위

- 하는 것: 에이전트 선택·평가·수수료, 협상 항목 **연수·연봉**, 연봉 조정(합의 또는 청문회), 연장, FA(여러 팀 동시, 마감일·철회, 팀 이동, 제안 없으면 강제 은퇴), 위임, 계약 화면.
- 4C-3으로 미룸: 계약금·지급 유예·인센티브, 구단·선수 옵션, 옵트아웃, 트레이드 거부권·10-5, 강등 거부 조항, outright 거부 FA, 마이너 계약 옵트아웃.
- 스펙과 다른 점(의도): ① 위임 협상의 **에이전트 요구액은 규칙이 정한다**(스펙 10절은 Gemini). 에이전트 LLM은 평가 한 줄만 쓴다. ② 결렬 대사는 템플릿이다. ③ 청문회의 "같은 연차 선수 비교"는 4C-1의 조정 공식(`max(기존, 시장가치×ARB_FACTOR)`)을 기준 금액으로 쓴다.

## Global Constraints

- `src/sim`, `src/career`, `src/npc`, `src/llm`은 `document`·`window`·`localStorage`를 쓰지 않는다. `Math.random()` 금지. 협상의 난수는 `createRng(hashSeed(...))`만 써서 월드 RNG를 건드리지 않는다(불러오기로 다시 뽑기 불가).
- 새 숫자는 전부 `src/career/rules.ts`. 연봉 단위는 K$ 정수.
- LLM 답은 구단 한도를 넘을 수 없다. 클램프는 `negotiation.ts`에서 한다(결정 출처와 무관).
- 4C-1 불변식 유지: `rosterProblems(world)`는 `[]`(비시즌 1주차 직후 예외는 기존 그대로), 내 선수 계약은 항상 `salaryK ≥ MIN_SALARY_K`, `yearsLeft ≥ 1`. 협상 중에도 유지한다(만료 시 `{기존 연봉, 1}` 잠정 계약).
- `SAVE_VERSION` 5 → 6. 화면·소식 문구는 한국어. 줄바꿈은 파일마다 보존.

## Review Focus

1. 협상 도중 상황 변화(은퇴, 트레이드, 부상, 시즌 전환): 낡은 협상이 계약을 덮어쓰거나 예외를 던지지 않는다(Task 4·5).
2. 미결 상태로 주를 넘김: 사용자가 아무것도 안 눌러도 5주차에 계약이 확정되거나 은퇴하고, 다음 시즌이 열린다(Task 4·5·8).
3. FA 이적 뒤 명단·NPC·40인 일관성(`me.teamId`, `clubOf`, 40인 포함)(Task 5).
4. LLM이 한도 초과·음수·소수·NaN·거꾸로(요구보다 낮춘 "수락")를 답해도 계약이 규칙 안에 있다(Task 2·3).
5. 협상 중 저장·불러오기 후 같은 요구는 같은 결과(Task 2·8).

## 파일 구조

```
src/career/rules.ts         협상·에이전트 상수
src/career/agents.ts        (새) 후보 생성, 평가 범위
src/career/negotiation.ts   (새) 구단 한도, 라운드, 결렬, 클램프, 청문회
src/career/my-contract.ts   (새) 조정·연장·FA 열기/마감, 팀 이동, 위임
src/career/world.ts         Agent, Talk, me.agent/talks/earningsK/extensionAsked, v6
src/career/contracts.ts     내 선수 만료 → 협상 열기
src/career/offseason.ts     advanceWeek 연결
src/npc/…                   negotiate 스키마·프롬프트, 팀별 NPC 신뢰
src/ui/…                    에이전트 선택, '계약' 탭
```

---

### Task 1: 데이터와 에이전트

**Files:** Create `src/career/agents.ts`, `tests/career/agents.test.ts`. Modify `rules.ts`, `world.ts`, `generate.ts`(`MyPlayerInput.agentIndex?: 0|1|2`), `save.ts`.

**Interfaces — Produces:**
```ts
// world.ts
export type Agent = { name: string; skill: number; feePct: number }
export type Terms = { years: number; salaryK: number }
export type Talk = {
  kind: 'arbitration' | 'extension' | 'fa'; teamId: string; round: number   // 끝난 주고받기 수 0~3
  state: 'open' | 'final' | 'agreed' | 'failed'                             // final = 수락/거절만 가능
  terms: Terms                                                              // 팀의 현재 제시
  history: { by: 'me' | 'team'; terms: Terms; line: string }[]
  deadlineWeek: number | null
}
// MyState에 추가: agent: Agent; talks: Talk[]; earningsK: number; extensionAsked: number /* 마지막으로 연장 요청한 해, 0=없음 */
// agents.ts
export function agentCandidates(seed: number): Agent[]            // 3명, skill/fee = (0.3,4) (0.6,5) (0.9,6), 이름은 NAMES.USA를 hashSeed(seed,'agent',i)로
export function marketEstimate(world: World): { lo: number; hi: number }
```
`marketEstimate`: `err = (1 - skill) * AGENT_EVAL_SPREAD + 0.02`, `u1,u2 ∈ [0.5,1]`은 `hashSeed(seed,'eval',year)`, `lo = round(mv*(1-err*u1))`, `hi = round(mv*(1+err*u2))`, `mv = marketValue(world, me)`.
rules: `AGENT_EVAL_SPREAD = 0.2`.

- [ ] **Step 1: 실패하는 테스트**

```ts
it('에이전트 후보 3명, 같은 시드면 같은 이름', () => {
  expect(agentCandidates(7)).toEqual(agentCandidates(7))
  expect(agentCandidates(7).map(a => [a.skill, a.feePct])).toEqual([[0.3, 4], [0.6, 5], [0.9, 6]])
})
it('agentIndex가 me.agent를 정하고 월드의 나머지는 같다', () => {
  const a = newWorld(1), b = newWorld(1, { agentIndex: 2 })
  expect(b.me.agent).toEqual(agentCandidates(1)[2])
  expect(b.rngState).toBe(a.rngState)
  expect(b.me).toMatchObject({ talks: [], earningsK: 0, extensionAsked: 0 })
})
it('평가 범위는 시장 가치를 품고, 실력이 좋을수록 좁다', () => {
  const w = newWorld(1)
  const width = (i: number) => { w.me.agent = agentCandidates(1)[i]; const e = marketEstimate(w); const mv = marketValue(w, w.me.playerId); expect(e.lo).toBeLessThanOrEqual(mv); expect(e.hi).toBeGreaterThanOrEqual(mv); return (e.hi - e.lo) / mv }
  expect(width(2)).toBeLessThan(width(0))
})
```
- [ ] **Step 2:** `npx vitest run tests/career/agents.test.ts` → 모듈 없음으로 FAIL
- [ ] **Step 3:** 구현. 기본 `agentIndex` 1. `SAVE_VERSION = 6`, `fromJson`은 `me.talks`가 배열이 아니면 `invalid`(저장 테스트 1개 추가: `delete me.talks` → `{ok:false, reason:'invalid'}`).
- [ ] **Step 4:** `npm test && npx tsc --noEmit` PASS
- [ ] **Step 5:** `git commit -m "feat: 에이전트와 협상 저장 구조(v6)"`

### Task 2: 협상 규칙

**Files:** Create `src/career/negotiation.ts`, `tests/career/negotiation.test.ts`. Modify `rules.ts`, `decisions.ts`, `npc/state.ts`.

**Interfaces — Consumes:** Task 1 타입, `market.ts`, `freeagents.replaceable`.

**Produces:**
```ts
// npc/state.ts: npcOf / adjustTrust / remember에 마지막 선택 인자 teamId = world.me.teamId
// decisions.ts
export type NegotiateCtx = { teamId: string; kind: Talk['kind']; round: number; demand: Terms; cap: Terms; trust: number }
negotiate(ctx: NegotiateCtx): Promise<{ action: 'accept' | 'counter'; salaryK: number; years: number; line: string }>
// negotiation.ts
export function teamCap(world: World, teamId: string, kind: Talk['kind']): Terms | null   // null = 관심 없음(FA만)
export function counterAt(cap: Terms, round: number): Terms                               // round 1~3
export function openTalk(world: World, kind: Talk['kind'], teamId: string, deadlineWeek: number | null): Talk | null  // terms = counterAt(cap,1), me.talks에 추가
export async function offerTerms(world: World, teamId: string, demand: Terms, decisions: Decisions): Promise<'agreed' | 'counter' | 'broken'>
export function acceptTalk(world: World, teamId: string): void   // talk.terms로 계약 확정(조정·연장). FA의 팀 이동은 Task 5
export function hearing(world: World, talk: Talk, demand: Terms): Terms
```
rules: `NEG_ROUNDS = 3`, `NEG_COUNTER = [0.85, 0.9, 0.95]`, `NEG_BREAK_SLOPE = 1.5`, `NEG_BREAK_ROUND = 0.1`, `NEG_PUSH_RATIO = 1.2`, `NEG_NEED_BONUS = 0.1`, `AGENT_CAP_BONUS = 0.05`, `MAX_AGE_FOR_YEARS = 38`, `ARB_FILING = 0.85`.

규칙:
- `teamCap`: `need` = `replaceable(world, t, 내 포지션, 'MLB')`의 선수 w에 대해 내 overall ≥ w + `FA_SIGN_MARGIN`이면 `NEG_NEED_BONUS`. FA에서 w가 없거나 내 overall < w − `FA_SIGN_MARGIN`이면 null(단, 현재 소속팀도 같은 조건). `salaryK = clamp(round(mv * (1 + need + (trust-50)/500 + AGENT_CAP_BONUS*skill)), MIN, max(MIN, payrollRoom(t) + salaryOf(나 또는 w)))`(자기 팀이면 나, 남의 팀이면 w). `years = clamp(MAX_AGE_FOR_YEARS - age, 1, CONTRACT_MAX_YEARS)`, `kind==='arbitration'`이면 1.
- `counterAt`: `{ salaryK: max(MIN, round(cap.salaryK * NEG_COUNTER[round-1])), years: cap.years }`.
- `offerTerms`: 대상 talk가 `open`이 아니거나 은퇴면 throw. 요구는 `salaryK` 정수 ≥ MIN, `years` 정수 1~`CONTRACT_MAX_YEARS`가 아니면 throw. `round++`, history 기록.
  - within = `salaryK ≤ cap.salaryK && years ≤ cap.years`.
  - 요구가 `counterAt(cap, round)` 이하(연수 포함)면 LLM을 부르지 않고 합의.
  - 아니면 within이 아닐 때 결렬 판정: `p = clamp((salary/cap-1)*NEG_BREAK_SLOPE + NEG_BREAK_ROUND*(round-1), 0, 0.9)`, `u = createRng(hashSeed(seed,'talk',year,teamId,kind,round)).next()`, `u < p`면 `failed`.
  - 아니면 `decisions.negotiate`. `accept`는 within일 때만 유효(아니면 counter 취급). counter의 salary는 `[counterAt(round).salaryK, cap.salaryK]`로, years는 `[1, cap.years]`로 클램프. 숫자가 유한하지 않으면 규칙값. 역제안이 요구 이상이면(salary ≥ 요구, years 동일) 합의로 본다.
  - round가 `NEG_ROUNDS`에 도달: within이면 합의, 아니면 `failed`.
  - `salary > cap*NEG_PUSH_RATIO`면 그 팀 프런트 신뢰 −3, 결렬이면 −5.
  - 합의하면 계약 `{salaryK, yearsLeft: years}`, `state='agreed'`, 소식. FA이면 계약은 Task 5의 `signWith`가 하므로 여기서는 `terms`와 state만 바꾼다.
  - `kind==='arbitration'`이고 결렬이면 즉시 `hearing(world, talk, demand)`로 계약하고 `agreed`.
- `ruleDecisions.negotiate`: 요구가 `counterAt(round)` 이하면 accept, 아니면 counter(`counterAt(round)`). 대사는 템플릿.
- `hearing`: `fair = max(현재 연봉, round(mv*ARB_FACTOR[svc-ARB_MIN_SERVICE]))`, `filing = max(MIN, round(fair*ARB_FILING))`. `|demand - fair| < |filing - fair|`면 demand, 아니면 filing. years 1.

- [ ] **Step 1: 실패하는 테스트** (`setup(w)`: 내 선수를 `mlbDays = 7*172`, overall 70 안팎, `contract {salaryK: 3000, yearsLeft: 1}`로 만들고 `openTalk(w,'extension',w.me.teamId,null)`)

```ts
it('1라운드 역제안 이하 요구는 바로 합의', async () => {
  const cap = teamCap(w, t, 'extension')!, d = counterAt(cap, 1)
  expect(await offerTerms(w, t, d, ruleDecisions)).toBe('agreed')
  expect(w.status[me].contract).toEqual({ salaryK: d.salaryK, yearsLeft: d.years })
})
it('한도 안의 요구는 3라운드 안에 합의된다', async () => { /* demand = cap 그대로 → 최대 3번 반복 → 'agreed' */ })
it('LLM이 한도를 넘겨 답하면 한도로 자른다', async () => {
  const greedy = { ...ruleDecisions, negotiate: async () => ({ action: 'counter' as const, salaryK: 1e9, years: 99, line: '' }) }
  // 요구 = {salaryK: cap.salaryK*1.01, years: cap.years}, u>=p인 시드. 결과 talk.terms.salaryK === cap.salaryK, years === cap.years
})
it('NaN·음수 역제안은 규칙값 이상 한도 이하', async () => { /* salaryK: NaN, years: -3 */ })
it('한도의 3배 요구는 p=0.9: 결렬되거나 역제안, 신뢰 하락', async () => { /* 신뢰 < 50 */ })
it('같은 저장에서 같은 요구는 같은 결과', async () => { /* JSON 복제 두 월드, 결과·talks 동일, rngState 불변 */ })
it('청문회는 기준액에 가까운 쪽', () => { /* demand=fair → demand, demand=fair*2 → filing */ })
it('열려 있지 않은 협상·잘못된 요구는 throw', async () => { /* years 0, salaryK 1.5, state 'failed' */ })
```
- [ ] **Step 2:** FAIL 확인
- [ ] **Step 3:** 구현
- [ ] **Step 4:** `npm test && npx tsc --noEmit` PASS. 클램프 줄을 지우면 "한도로 자른다"가 실패하는지 확인 후 복구.
- [ ] **Step 5:** `git commit -m "feat: 협상 규칙(한도·라운드·결렬·청문회)"`

### Task 3: LLM 협상

**Files:** Modify `npc/schemas.ts`, `npc/decisions.ts`, `npc/state.ts`(`NpcRole`에 `agent`, key `agent` 하나·팀 무관), `llm/route.ts`·`settings.ts`(`TaskKind` `'agent'`, 기본 `local`), `ui/format.ts`/설정 화면 라벨. Test `tests/npc/*`.

**Interfaces — Produces:** `negotiationSchema`, `parseNegotiation(raw) => {action, salaryK, years, line} | null`(action 두 값, salaryK·years 정수 > 0), `Decisions.agentView(ctx: {lo: number; hi: number}) => Promise<{line: string}>`.

- `createNpcDecisions().negotiate`는 task `front`, state에 `{kind, round, demand, cap, trust}`와 질문 "cap을 넘지 않게 수락(accept) 또는 역제안(counter)". 해석 실패·라우터 null이면 `ruleDecisions.negotiate`.
- `agentView`는 task `agent`, 규칙 대사 `시장에서는 연 X~Y 정도로 봅니다.`

- [ ] **Step 1:** 테스트: 파서가 `{action:'sign'}`, `salaryK: 1.5`, `years: 0`을 거부 / 가짜 라우터가 정상 답을 주면 그대로, null이면 규칙값 / `sanitizeSettings(null).assign.agent === 'local'`
- [ ] **Step 2:** FAIL 확인 → **Step 3:** 구현 → **Step 4:** `npm test && npx tsc --noEmit` PASS
- [ ] **Step 5:** `git commit -m "feat: 협상·에이전트 NPC 결정"`

### Task 4: 연봉 조정과 연장

**Files:** Create `src/career/my-contract.ts`, `tests/career/my-contract.test.ts`. Modify `contracts.ts`, `offseason.ts`, `day.ts`/`career.ts`(수입 정산), `events.ts`(`'offer'` 추가, STOP_KINDS), `ui/format.ts`(`STOP_KO.offer = '계약 제안'`).

**Interfaces — Produces:**
```ts
export function openArbitration(world: World): Talk | null                // settleContracts가 호출, deadlineWeek 3
export function offerExtension(world: World): Talk | null                 // 4주차: yearsLeft 1, svc≥ARB_MIN_SERVICE, mv ≥ 현재 연봉, 조정 협상이 없을 때. deadlineWeek 5
export function requestExtension(world: World): { ok: boolean; reason?: string }  // 정규시즌, 해당 년 1회, yearsLeft ≤ 2, svc≥3
export function rejectTalk(world: World, teamId: string): void
export function closeTalks(world: World, week: number): CareerEvent[]     // 마감이 week 이하인 open/final 처리
```
- `settleContracts`: 내 선수가 만료이고 `3 ≤ svc < 6`이면 계약 `{old, 1}`, `openArbitration`, 이벤트 `offer`. svc<3은 기존 그대로. svc≥6은 Task 5(이 Task에서는 기존 자동 재계약 유지). `ContractResult.arbitrated`에는 내 선수도 넣는다.
- 조정의 `talk.terms`는 `{years:1, salaryK: filing}`이고 `acceptTalk`로 받을 수 있다. 마감(3주차 처리 시작)까지 미결이면 `hearing(world, talk, {years:1, salaryK: fair})` 결과로 확정(=요구를 안 냈으면 기준액).
- 연장 마감 미결·결렬: 계약 불변, 협상 제거. 합의: 계약 교체.
- 시즌 중 요청: 팀 `teamCap` 기반 `openTalk`; `deadlineWeek: null`; 시즌이 끝나 비시즌 1주차에 들어가면 닫는다.
- 비시즌 진입 시 `me.earningsK += round(salaryOf(world, me) * (1 - feePct/100))`.
- 은퇴하면 `me.talks = []`. 다음 시즌 시작(`startNextSeason`)에도 비운다.
- 트레이드되면 이전 팀과의 조정·연장 협상의 `teamId`를 새 팀으로 바꾼다(계약이 따라가므로). `tradeMe`와 `resolveWaivers` 청구 경로에서 호출: `export function retarget(world: World): void`.

- [ ] **Step 1:** 테스트
  - 서비스 4년 만료 → `settleContracts` 뒤 talk `arbitration`, 계약 `{old,1}`, `rosterProblems` 불변
  - 아무것도 안 하고 `advanceWeek` 반복 → 4주차 전에 계약 salary === fair, talk `agreed` 또는 제거
  - `requestExtension` 두 번 → 두 번째 `ok:false`; svc 1 → `ok:false`
  - 연장 수락 → 계약 교체; 은퇴 후 `offerTerms` → throw, 계약 불변
  - `tradeMe` 뒤 talk.teamId === 새 팀
  - 비시즌 진입 → `earningsK` 증가(`salary 1000, fee 5` → +950)
- [ ] **Step 2:** FAIL → **Step 3:** 구현 → **Step 4:** `npm test && npx tsc --noEmit` PASS
- [ ] **Step 5:** `git commit -m "feat: 연봉 조정과 연장 협상"`

### Task 5: FA

**Files:** Modify `my-contract.ts`, `contracts.ts`, `offseason.ts`, `gm-ai.ts`. Test `tests/career/my-fa.test.ts`.

**Interfaces — Produces:**
```ts
export function openFreeAgency(world: World): Talk[]              // 2주차(rebalance 뒤): teamCap≠null인 팀을 cap 내림차순 FA_OFFERS_MAX개, deadlineWeek = 3 또는 4(hashSeed)
export function signWith(world: World, teamId: string): void      // 그 팀 talk.terms로 계약, 팀 이동, 나머지 FA talk 삭제
export const isFreeAgent: (world: World) => boolean               // 열린 FA 상태 여부
export function withdrawOffers(world: World, signed: { teamId: string; id: string }[]): void  // 내 포지션을 영입한 팀의 open 제안 삭제
```
rules: `FA_OFFERS_MAX = 5`. `MyState`에 `freeAgent: boolean`(Task 1 구조에 추가, 기본 false).
- 만료 && svc≥6: 계약 `{old,1}`, `me.freeAgent = true`(자동 재계약 `{mv,3}` 삭제).
- `signWith`: 새 팀이면 `p = replaceable(world, teamId, 내 포지션, me.level)`; `swapPlayers(world, me, p)`; `addToForty(world, teamId, me)`. 같은 팀이면 이동 없음. `freeAgent=false`, `pendingConsent=null`, `pendingOffer=null`.
- FA인 동안: 2주차 `decisions.front`·`applyFront` 건너뜀, `canTradeMe` false.
- `offerTerms`가 FA에서 `agreed`면 talk는 `final`이 되어 `signWith`(= 사용자의 팀 선택)를 기다린다. 열린 제안도 `signWith`로 바로 수락 가능.
- 마감 지난 제안은 `closeTalks`가 삭제. `runFreeAgency` 결과의 `signed`로 `withdrawOffers`.
- 5주차(`startNextSeason` 전) 아직 FA: 남은 제안 중 연봉 최고로 `signWith`. 없으면 `openFreeAgency`를 한 번 더 부르고, 그래도 없으면 `retired = true`, 이벤트 `retired`("계약해 주는 팀이 없어 은퇴합니다").
- 내 선수 팀 이동 뒤 `world.me.level`이 'MLB'가 아니어도 40인에 넣는다.

- [ ] **Step 1:** 테스트
  - svc 7년 만료 → `freeAgent`, 계약 `{old,1}`, 팀 그대로
  - 2주차 뒤 제안 ≤ 5개, 모두 `salaryK ≥ MIN`
  - 다른 팀 `signWith` → `me.teamId`, `clubOf`, 40인 포함, 상대 선수는 옛 팀, `rosterProblems(w)` 비어 있음, `npcOf(w,'front')`가 새 팀 key
  - 아무것도 안 하고 5주차까지 → 시즌 시작, `freeAgent === false`, talks `[]`
  - overall을 20으로 낮춘 36세 → 은퇴
  - `withdrawOffers`: 내 포지션 영입 팀의 제안만 사라짐
- [ ] **Step 2:** FAIL → **Step 3:** 구현 → **Step 4:** `npm test && npx tsc --noEmit` PASS
- [ ] **Step 5:** `git commit -m "feat: 내 선수의 FA 협상과 이적"`

### Task 6: 에이전트 위임

**Files:** Modify `my-contract.ts`, `rules.ts`. Test `tests/career/delegate.test.ts`.

**Interfaces — Produces:** `export async function delegate(world: World, teamId: string, decisions: Decisions): Promise<void>`
- 라운드 r의 요구 = `{ salaryK: max(MIN, round(mid * AGENT_ASK[r-1])), years: talk.terms.years }`, `mid = (lo+hi)/2`, `AGENT_ASK = [1.15, 1.05, 0.97]`. `offerTerms`를 `agreed`/`broken`까지 반복.
- 합의해도 **바로 계약하지 않는다**: `state = 'final'`, `terms` = 합의 조건. 나는 `acceptTalk`(조정·연장) / `signWith`(FA) / `rejectTalk`만. 이를 위해 `offerTerms`에 `opts?: { hold?: boolean }`(hold면 계약 대신 `final`)를 더한다.
- 거절·마감: 조정이면 청문회(요구 = 기준액), 그 밖은 협상 삭제.

- [ ] **Step 1:** 테스트: 위임 뒤 계약 불변·state `final` 또는 `failed` / `acceptTalk` 뒤 계약 = terms / `final`에서 `offerTerms` throw / 조정에서 `final` 거절 → salary === fair
- [ ] **Step 2:** FAIL → **Step 3:** 구현 → **Step 4:** PASS
- [ ] **Step 5:** `git commit -m "feat: 에이전트 위임 협상"`

### Task 7: 화면

**Files:** Create `src/ui/screens/contract.ts`. Modify `ui/app.ts`(`Screen`에 `'contract'`, 탭 '계약', `Ctx.talk(fn)`은 기존 `run` 사용), `ui/format.ts`, `screens/create.ts`, `screens/day.ts`(열린 제안이 있으면 "계약 화면에서 확인하세요" 한 줄). Test `tests/ui/format.test.ts`.

**Interfaces — Produces:** `talkRows(world): { teamId: string; team: string; kind: string; terms: string; deadline: string; state: string }[]`, `termsLine(t: Terms): string`(`"3년 · 연 5.0M$"`).

화면 내용: 현재 계약, 누적 수입, 에이전트(이름·수수료), 평가 범위와 에이전트 한 줄, 협상별 [연수 select][연봉 입력(M$)] 요청 / 수락 / 거절 / 위임, 주고받은 기록, 시즌 중 '연장 요청'. 팀 한도(`cap`)는 **표시하지 않는다**. 선수 생성에 에이전트 3명 select(이름·수수료·평가 정확도 상/중/하). 연봉 입력은 `Math.round(Number(v)*1000)`, 숫자가 아니면 `ctx.say`.

- [ ] **Step 1:** `talkRows`·`termsLine` 테스트(문구 exact) → **Step 2:** FAIL → **Step 3:** 구현 → **Step 4:** `npm test && npx tsc --noEmit && npm run build` PASS
- [ ] **Step 5:** `git commit -m "feat: 계약 화면과 에이전트 선택"`

### Task 8: 통합 테스트

**Files:** Create `tests/career/talks-season.test.ts`.

- [ ] **Step 1:** 시드 2개 × 비시즌 3번(시즌은 `phase='offseason'`로 건너뜀, 4C-1 `fa-season.test.ts` 방식): 서비스 4년·yearsLeft 1로 시작해 조정 → (연수 조작으로) FA를 거친다. 매주 단언: 예외 없음, 2주차부터 `rosterProblems` `[]`, 내 계약 `salaryK ≥ MIN && yearsLeft ≥ 1`, 시즌 시작 시 `talks.length === 0 && !freeAgent`(은퇴 제외).
- [ ] **Step 2:** 협상 중간에 `toJson`→`fromJson` 후 `offerTerms` 결과가 원본과 같음.
- [ ] **Step 3:** `npm test` PASS(추가 시간 25초 이내)
- [ ] **Step 4:** `git commit -m "test: 협상·FA 비시즌 통합"`
