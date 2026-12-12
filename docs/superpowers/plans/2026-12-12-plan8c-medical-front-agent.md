# 계획 8C: 메디컬·프런트의 새 대답과 에이전트 페이지 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 메디컬(부상·재활·피로·검진)과 프런트(통보·이적·평가)가 일정에서 말을 걸고 대답이 규칙대로 효과를 낸다. 에이전트 페이지에서 계약 방침, 위임 현황, 에이전트 교체를 본다.

**Architecture:** 8B의 `Chat`/`TOPICS`/`queueChat`/`openTalks`를 그대로 쓰고 주제 7개를 더한다. 새 장치는 셋이다: 내 선수에게만 걸리는 부상 확률 배수와 현재 부상의 메모(`me.health`), 트레이드 요청(`me.tradeRequest`), 계약 방침(`me.strategy`). 발생 판정은 `medical.ts`와 `front-talks.ts`에 둔다.

**Tech Stack:** TypeScript, Vite, Vitest. 런타임 의존성 없음.

**Spec:** `docs/superpowers/specs/2026-12-12-day-agenda-design.md` (4.3, 4.4, 4.6, 5, 6, 7절의 8C). 앞 계획: `docs/superpowers/plans/2026-12-12-plan8b-npc-talks.md`.

## Global Constraints

- `src/sim`, `src/career`, `src/npc`, `src/llm`은 `document`/`window`/`localStorage`/`Math.random`을 쓰지 않는다. 규칙 수치는 `src/career/rules.ts`의 `TALK`, 돈은 정수 K$.
- `SAVE_VERSION`은 10 그대로. 새 필드(`me.health`, `me.tradeRequest`, `me.strategy`, `Talk.delegated`)는 모두 선택이고, 없는 예전 저장도 읽힌다.
- **선택지와 효과는 규칙이 정한다. LLM은 대사 한 줄만 쓴다.** LLM이 없거나 실패하면 주제별 고정 문장(`ruleLine`)을 쓴다.
- 부상의 발생과 심각도는 규칙이 정한다. 대답은 `spec.maxDays` 안에서 남은 일수와 확률 배수만 바꾼다.
- 발생 판정과 대답의 주사위는 `roll()`(시드에서 나온 별도 난수)을 쓰고 `world.rngState`를 건드리지 않는다. 확률 배수가 없으면 경기 결과는 지금과 똑같다.
- 화면 표시는 `말하는 사람: 표제어`. 표제어: 메디컬 부상·몸 관리, 프런트 통보·이적·평가. "면담"이라는 말은 쓰지 않는다.
- 몸 관리·평가·이적 요청·논란은 8B의 가벼운 대화와 합쳐 **하루 두 개까지**. 부상과 통보는 제한이 없고 빠르게 넘기기를 멈춘다.
- 모든 태스크는 `npm test`와 `npm run build`가 통과한 상태로 커밋한다. 커밋 끝에 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## 설계 문서에서 구체화한 것 (Rulings)

- **"감각 회복"**: 30일 이상 부상에서 돌아오면 10일 동안 컨디션이 떨어진다(기존 `adaptDays` 재사용). 재활에서 "천천히"를 고르면 3일이다. 이 감각 저하는 새로 생기는 벌칙이다.
- **긴 부상** = 진단 일수 30일 이상. 재활 항목은 남은 일수가 절반 이하인 첫 경기 날(정규시즌) 한 번 나온다.
- **빠른 복귀**를 골라도 부상자 명단의 최소 일수(10/15일)는 그대로다.
- **피로 "쉬겠습니다"**는 다음 경기 선발에서 빠지고 피로 -20(8B의 "하루 쉬고 싶습니다"와 같은 효과). 항목이 저녁에 열리므로 "오늘"은 다음 경기다.
- **빠르게 넘길 때 피로 항목은 만들지 않는다.** "괜찮습니다"가 부상 확률을 올리므로, 자동으로 고르면 모르는 사이에 불리해진다.
- **통보**는 정규시즌·포스트시즌 하루 진행에서 프런트가 내린 승격·강등·DFA에만 답한다. 비시즌 결정은 지금처럼 알림만. 트레이드 성사 알림은 그대로 "확인"이다.
- **이적 요청**이 받아들여지면 30일 동안 주 1회 35% 확률로 트레이드를 시도한다. 받겠다는 팀이 없어도 소식을 남기지 않는다. 거부권이 있으면 기존 동의 항목이 뜬다.
- **평가가 좋다** = `overall + perfBonus ≥ LEVEL_MEAN[level]`. 좋을 때 "더 좋은 대우"는 50% 확률로 연장 협상을 연다(서비스 3년 이상, 잔여 2년 이하, 진행 중 협상이 없을 때). 올해의 연장 요청 횟수는 쓰지 않는다.
- **계약 방침** 셋: 정하지 않음(지금과 같음) / 연장(`extend`: 시즌 60일째부터 자격이 되면 에이전트가 올해 연장 요청을 자동으로 낸다) / FA(`market`: 비시즌 4주차의 구단 연장 제안을 에이전트가 받지 않는다). 계약 화면에서 직접 요청하는 것은 막지 않는다.
- **에이전트 교체**는 계약 화면에서 에이전트 페이지로 옮긴다. 시장 평가는 계약 화면에 남는다.

## 수치 표 (rules.ts의 `TALK`)

| 항목 | 값 |
|---|---|
| `medical.rush` | 남은 일수 × 0.75(부상의 `minDays` 아래로는 안 줄임), 복귀 후 30일 부상 확률 × 1.6 |
| `medical.longDays` / `rust` | 30 / `{ normal: 10, slow: 3 }` |
| `medical.hard` | 25% 확률로 남은 일수 × 1.5(`maxDays` 상한), 아니면 × 0.8(최소 1) |
| `medical.fatigue` | 피로 ≥ 80, 재발 방지 10일. "괜찮습니다" 3일 부상 확률 × 1.5 |
| `medical.checkup` | 시즌 30일째 이후 첫 경기, 그 뒤 60~74일마다. 프로그램: 21일 동안 훈련 효과 × 0.6, 부상 확률 × 0.7 |
| `front.notice` | 각오 +2 / 납득 어려움 -3 (8B의 `accept`/`refused` 재사용) |
| `front.trade` | 조건: (타자) 연속 벤치 10경기, 마이너 레벨이고 `proSeasons` ≥ 4, MLB에서 60경기 이상·승률 < .420·서비스 3년 이상 중 하나. 확률 0.5, 재발 방지 90일. 요청: 프런트 -8, 감독 -5. 남기: 프런트 +2 |
| `front.review` | 시즌 100일째 이후 첫 경기(연 1회)와 정규시즌 종료일. 기대 부응 +2, 나쁠 때 더 좋은 대우 -5 |

## Review Focus

- 부상 대답을 안 한 사이 회복·팀 이동·시즌 종료 → 효과는 조용히 무시되고 감각 저하·재발 위험은 한 번만 걸린다. (Task 2)
- 확률 배수가 없으면 같은 시드의 경기 결과가 지금과 같고, 배수는 내 선수에게만 걸린다. (Task 1)
- 빠르게 넘기기: 부상·재활·통보에서 멈춰 일정에 남고, 검진·평가는 자동 처리, 피로 항목은 안 생긴다. (Task 2, 3, 6)
- 트레이드 요청 중에 거부권·마감 뒤·FA·이미 트레이드됨 → 소식 도배나 두 번째 이동이 없고 요청이 만료된다. (Task 5)
- 평가·연장 방침이 이미 열린 협상과 겹쳐도 협상이 두 개 생기지 않는다. (Task 6, 7)

---

### Task 1: 부상 확률 배수와 훈련 효과 감소

**Files:**
- Create: `src/career/medical.ts`
- Modify: `src/career/world.ts` (`MyState`), `src/career/status.ts` (`rollInjury`), `src/career/day.ts` (`playScheduledGame`), `src/career/training.ts` (`applyAction`, `pruneEffects`), `src/career/rules.ts`
- Test: `tests/career/medical.test.ts`

**Interfaces:**
- Produces:
  - `MyState.health?: { risk?: { mult: number; until: number }[]; injury?: { total: number; rehab?: true; slow?: true; rushed?: true } }` (`until`은 absDay)
  - `addRisk(world: World, mult: number, days: number): void`
  - `injuryRisk(world: World, day?: number): number` — 유효한 배수의 곱, 없으면 1. `day`는 dayIndex.
  - `rollInjury(rng, o: { pitcher; pitches; fatigue; risk?: number })`

- [ ] **Step 1: 실패하는 테스트**
  - `injuryRisk는 유효한 배수를 곱한다`: `addRisk(w,1.5,3)`, `addRisk(w,0.7,21)` → `toBeCloseTo(1.05)`. `dayIndex += 4` → `0.7`. 배수 없음 → `1`.
  - `rollInjury는 risk만큼 확률을 올리고 rng 소비는 같다`: 같은 시드 2000회, `risk: 2`의 부상 수 > `risk` 없음. 부상이 안 난 호출 뒤 `getState()`가 같음.
  - `배수는 내 선수에게만`: 같은 월드 두 개, 한쪽에 `addRisk(w,1,30)` → `playDay` 뒤 `rngState`와 모든 `status`가 같음.
  - `1보다 작은 훈련 효과는 코치 보너스와 곱해진다`: `addBoost(w,{rating:'all',mult:0.6,until})` → 타격 훈련 contact 경험치 `2.4`. `coachBonus='contact'`면 `3.6`.
  - `pruneEffects는 지난 위험을 지운다`.
- [ ] **Step 2:** `npx vitest run tests/career/medical.test.ts` → FAIL
- [ ] **Step 3: 구현.** `applyAction`의 배수는 `max(코치 1.5 또는 1, 1 이상인 boost) * min(1, 1 미만인 boost)`. `day.ts`는 내 선수일 때만 `risk: injuryRisk(world, day)`를 넘긴다.
- [ ] **Step 4:** `npm test` → PASS, `npm run build` → 성공
- [ ] **Step 5:** `git commit -m "feat: 부상 확률 배수와 훈련 효과 감소"`

---

### Task 2: 부상 대답, 재활, 복귀

**Files:**
- Modify: `src/career/chat.ts` (`TopicId`, `TOPICS`), `src/career/medical.ts`, `src/career/career.ts` (`stepDay`의 부상·회복 처리), `src/career/talks.ts` (`openTalks`), `src/npc/decisions.ts` (`talk`의 task)
- Test: `tests/career/medical.test.ts`, `tests/npc/decisions.test.ts`

**Interfaces:**
- Consumes: `addRisk`, `me.health`, `queueChat(world, topic, facts, ctx): Chat`, `roll(world, key, day)`
- Produces:
  - 주제 `'medical.injury'`(title `부상`, light `false`, cool `null`): `full` "완전히 낫고 돌아오겠습니다"(auto), `rush` "빨리 복귀하겠습니다". ruleLine "무리하지 말고 회복 계획을 정합시다."
  - 주제 `'medical.rehab'`(title `부상`, light `false`, `stop: 'injury'`): `slow` "천천히 하겠습니다"(auto), `hard` "강하게 하겠습니다". ruleLine "재활 강도를 정해야 합니다."
  - `Topic.stop?: CareerEvent['kind']` — 가볍지 않은 대화의 이벤트 종류, 기본 `'usage'`
  - `onInjury(world): void`(`health.injury = { total: daysLeft }`), `onRecovery(world): void`, `rehabTalk(world): Pending | null`

- [ ] **Step 1: 실패하는 테스트**
  - `부상이 나면 메디컬 대화가 붙은 injury 이벤트`: `stepDay`에서 부상(상태를 직접 만들기 어려우면 `rollInjury`가 반드시 걸리게 `addRisk(w, 1000, 5)`) → `events`에 `{ kind:'injury', from:'medical', chat }`, `me.chats`에 `medical.injury`, `chat.line`은 `decisions.medical`의 대사.
  - `빨리 복귀`: `daysLeft 40, minDays 11` → `answerChat(w,id,'rush')` → `30`, `health.injury.rushed`. `daysLeft 12` → `11`.
  - `회복 처리`: rushed면 `injuryRisk` 1.6이 30일. `total 30` 이상이면 `adaptDays 10`, `slow`면 `3`, `total 29`면 변화 없음. `onRecovery`를 두 번 불러도 위험이 하나.
  - `부상이 끝난 뒤의 대답은 무시`: `status.injury = null` 상태에서 `rush`/`hard` → 예외 없음, 상태 그대로, 대화는 사라짐.
  - `재활은 절반이 지나면 한 번`: `total 40`, `daysLeft 21` → null, `20` → Pending, 답한 뒤 → null.
  - `강하게`: `roll`이 0.25 미만인 날과 이상인 날 각각 `daysLeft`가 `min(maxDays, round(d*1.5))` / `max(1, round(d*0.8))`.
  - `빠르게 넘기기는 부상에서 멈추고 대답이 일정에 남는다`: `fastAgenda` → `stoppedFor 'injury'`, `agenda.items`에 `kind 'chat'`, `from 'medical'`.
  - `저장하고 읽어도 대기 중인 부상 대화와 health가 남는다`(기존 `saveWorld`/`loadWorld`).
  - `메디컬 대화의 대사는 medical 담당에게 묻는다`(`tests/npc`): `talk({role:'medical',…})` → `router.ask('medical', …)`, `front` → `'front'`.
- [ ] **Step 2:** 실패 확인
- [ ] **Step 3: 구현.** `stepDay`의 기존 `note('injury', m.line, 'medical')`을 `onInjury` + `queueChat('medical.injury', '<부상명>: 약 N일')` + `chat.line = m.line` + `addNews(m.line)` + `{kind:'injury'}` 이벤트로 바꾼다. 회복 분기에서 `onRecovery`. `rehabTalk`은 `openTalks`에 넘기는 후보 목록에 더한다.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5:** `git commit -m "feat: 부상 대답과 재활"`

---

### Task 3: 몸 관리 (피로, 정기 검진)

**Files:**
- Modify: `src/career/chat.ts`, `src/career/medical.ts`, `src/career/talks.ts`, `src/career/career.ts`, `src/career/rules.ts`
- Test: `tests/career/medical.test.ts`

**Interfaces:**
- Consumes: `addRisk`, `addBoost`, `addUsage`, `nextGameDay`, `Topic.stop`
- Produces:
  - 주제 `'medical.fatigue'`(title `몸 관리`, light, cool 10): `rest` "쉬겠습니다", `fine` "괜찮습니다"(auto). ruleLine "몸이 많이 지쳐 있습니다."
  - 주제 `'medical.checkup'`(title `몸 관리`, light, cool `null`): `same` "지금처럼 하겠습니다"(auto), `program` "관리 프로그램을 받겠습니다". ruleLine "정기 검진 결과를 말씀드리겠습니다."
  - `Topic.skipFast?: true` — 빠르게 넘길 때는 만들지 않는다(`medical.fatigue`)
  - `bodyTalks(world, report): Pending[]` — 부상이면 재활만, 건강하고 IL이 아니면 피로·검진

- [ ] **Step 1: 실패하는 테스트**
  - `피로 80부터`: 79 → 없음, 80 → `medical.fatigue`, 9일 전에 나왔으면 없음.
  - `rest`는 다음 경기 `usage.sit`과 피로 -20, `fine`은 3일 `injuryRisk` 1.5.
  - `검진은 30일째부터, 60~74일 간격, 해가 바뀌면 다시`: dayIndex 29 → 없음, 30 → 있음, 직후 +59 → 없음, +74 → 있음.
  - `program`은 21일 boost 0.6과 `injuryRisk` 0.7, `same`은 변화 없음.
  - `부상·IL이면 피로·검진이 없다`.
  - `빠르게 넘기기는 피로 대화를 만들지 않고 검진은 자동`: `openTalks(w, found, {fast:true, …})` → `me.chats`에 없음, `injuryRisk` 1.
  - `하루 두 개 제한과 순서`: 성적·코칭·검진이 같은 날 통과 → 성적·코칭만.
- [ ] **Step 2:** 실패 확인
- [ ] **Step 3: 구현.** `openTalks`의 순서는 성적 0, 코칭 1, 몸 관리 2, 평가 3, 이적 4, 논란 5, 인터뷰 6(`rank` 함수를 이 순서로 고친다). 검진 간격은 `60 + floor(roll(world,'checkupgap', 마지막 날) * 15)`.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5:** `git commit -m "feat: 피로와 정기 검진 항목"`

---

### Task 4: 통보 대답

**Files:**
- Modify: `src/career/chat.ts`, `src/career/career.ts` (`stepDay`의 `applyFront` 호출)
- Test: `tests/career/front-talks.test.ts`

**Interfaces:**
- Produces: 주제 `'front.notice'`(title `통보`, light `false`, cool `null`): `ready` "각오를 다지겠습니다"(auto), `complain` "납득하기 어렵습니다". ruleLine "구단의 결정을 알려 드립니다."

- [ ] **Step 1: 실패하는 테스트** (`decisions.front`를 가짜로 바꿔 `dayIndex % 14 === 0`인 날 `stepDay`)
  - `승격·강등·DFA는 통보 대화가 붙는다`: 각 경우 `events`에 `{ kind, from:'front', chat }`, `chat.line`은 프런트 대사, `chat.facts`에는 그 대사가 중복해 들어 있지 않음, 대화의 `club`은 옮긴 뒤 클럽.
  - `ready`는 프런트 신뢰 +2, `complain`은 -3.
  - `동의 요청·트레이드는 그대로`: 마이너행 동의가 필요하면 `consent` 이벤트에 `chat` 없음.
  - `비시즌 advanceWeek는 통보 대화를 만들지 않는다`.
  - `일정에서는 프런트: 통보 항목`: `itemsFromEvents` → `kind 'chat'`, `title '통보'`.
- [ ] **Step 2:** 실패 확인
- [ ] **Step 3: 구현.** `stepDay` 안에서 `applyFront`에 넘기는 `note`를 감싸, `from === 'front'`이고 `promotion`/`demotion`/`dfa`일 때만 `queueChat`. `offseason.ts`는 고치지 않는다. 승격·강등 `notice` 항목을 기대하던 기존 테스트는 `chat` 항목으로 고친다.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5:** `git commit -m "feat: 프런트 통보에 대답하기"`

---

### Task 5: 이적 요청, 논란, 트레이드 알아보기

**Files:**
- Create: `src/career/front-talks.ts`
- Modify: `src/career/chat.ts`, `src/career/world.ts`, `src/career/career.ts`, `src/career/agenda.ts` (`resolveItem`), `src/career/rules.ts`
- Test: `tests/career/front-talks.test.ts`

**Interfaces:**
- Consumes: `canTradeMe`, `benchStreak`, `serviceYears`, `applyFront`, `queueChat`
- Produces:
  - `MyState.tradeRequest?: { club: ClubKey; until: number }`
  - 주제 `'front.trade'`(title `이적`, light, cool 90): `request` "트레이드를 요청합니다", `stay` "남겠습니다"(auto). ruleLine "앞으로의 계획을 듣고 싶습니다."
  - `tradeTalk(world): Pending | null`, `pursueTrade(world, note): void`(`note`는 `applyFront`의 것)

- [ ] **Step 1: 실패하는 테스트**
  - `tradeTalk 조건`: 벤치 10경기(9는 없음) / AAA·proSeasons 4(3은 없음) / MLB 60경기 승률 .400·서비스 3년(.420, 59경기, 2년은 없음). 트레이드 마감 뒤·요청 중·IL이면 없음.
  - `request`: `tradeRequest.until = absDay+30`, 프런트 -8, 감독 -5, `me.chats`에 `media.controversy`(facts "트레이드를 요청했다는 이야기가 돌고 있습니다.").
  - `request 뒤에 논란 항목이 바로 이어 붙는다`: `resolveItem` → 다음 `currentItem`이 `기자: 논란`.
  - `pursueTrade`: `dayIndex % 7 === 3`이고 `roll < 0.35`인 날만 트레이드. 성사되면 요청 삭제. 받는 팀이 없으면 `news`가 늘지 않음. 거부권이면 `pendingTrade` + `consent` 이벤트 하나, 그 상태에서 다시 불러도 추가 없음. 기한이 지났거나 클럽이 바뀌면 요청 삭제.
  - `stay`와 빠르게 넘기기 자동 대답은 요청을 만들지 않는다.
- [ ] **Step 2:** 실패 확인
- [ ] **Step 3: 구현.** `resolveItem`의 `chat` 분기는 대답 전후의 `me.chats`를 비교해 새 대화를 지금 항목 바로 뒤에 붙인다. `pursueTrade`는 `applyFront(world,'trade',…)`에 `news`를 버리는 `note`를 넘긴다. `stepDay`는 정규시즌에 `pursueTrade`를 부르고 `tradeTalk`을 `openTalks` 후보에 더한다. `media.controversy`의 ruleLine은 "이번 일에 대한 입장을 듣고 싶습니다."로 바꾼다.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5:** `git commit -m "feat: 이적 요청"`

---

### Task 6: 평가

**Files:**
- Modify: `src/career/front-talks.ts`, `src/career/chat.ts`, `src/career/career.ts`
- Test: `tests/career/front-talks.test.ts`

**Interfaces:**
- Consumes: `perfBonus`, `overall`, `LEVEL_MEAN`, `openTalk(world,'extension',teamId,null)`
- Produces:
  - 주제 `'front.review'`(title `평가`, light, cool `null`): `meet` "기대에 부응하겠습니다"(auto), `better` "더 좋은 대우를 원합니다". ruleLine "지금까지의 평가를 말씀드리겠습니다."
  - `reviewTalk(world, when: 'mid' | 'end'): Pending | null` — `facts`는 "시즌 중간 평가" / "시즌 종료 평가" + "기대 이상" 또는 "기대 이하", `ctx: { good: 0 | 1 }`

- [ ] **Step 1: 실패하는 테스트**
  - `중간 평가는 100일째부터 연 1회`: 99 → 없음, 100 → 있음, 답한 뒤 → 없음, 다음 해 → 있음.
  - `정규시즌 마지막 날에 종료 평가 항목이 생긴다`(`stepDay`로 `phase`가 `postseason`이 되는 날).
  - `meet` +2. `better` + 나쁨 → -5. `better` + 좋음 + `roll < 0.5` → `me.talks`에 `extension` 하나, `extensionAsked` 그대로. 잔여 3년·서비스 2년·이미 협상 중 → 새 협상 없음, 신뢰 그대로, 소식 "지금은 연장을 논의하기 어렵다고 합니다".
  - `빠르게 넘기기는 meet으로 자동 처리`.
- [ ] **Step 2:** 실패 확인
- [ ] **Step 3: 구현.** 중간 평가는 `openTalks` 후보(`p: 1`), 종료 평가는 `stepDay`의 시즌 종료 분기에서 `openTalks(world, [reviewTalk(world,'end')], …)`.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5:** `git commit -m "feat: 시즌 평가 항목"`

---

### Task 7: 에이전트 페이지

**Files:**
- Create: `src/ui/screens/agent.ts`
- Modify: `src/career/world.ts` (`strategy`, `Talk.delegated`), `src/career/my-contract.ts` (`delegate`, `offerExtension`), `src/career/career.ts`, `src/ui/app.ts` (`Screen`, `TABS`), `src/ui/screens/contract.ts` (`agentSelect` 제거), `src/ui/format.ts`
- Test: `tests/career/my-contract.test.ts`, `tests/ui/format.test.ts`

**Interfaces:**
- Consumes: `agentCandidates`, `changeAgent`, `requestExtension`, `talkRows`, `termsLine`
- Produces:
  - `MyState.strategy?: 'extend' | 'market'`, `Talk.delegated?: true`
  - `agentRows(world): { index: 0 | 1 | 2; name: string; skill: number; feePct: number; current: boolean }[]` (`skill`은 0~100)
  - `STRATEGY_KO: Record<'' | 'extend' | 'market', string>` = 상황에 맞게 / 연장 계약 노리기 / FA까지 가기
  - `renderAgent(ctx: Ctx): HTMLElement`, `Screen`에 `'agent'`(탭 `에이전트`, 계약 다음)

- [ ] **Step 1: 실패하는 테스트**
  - `delegate`를 쓴 협상에 `delegated`가 남는다.
  - `strategy 'market'`이면 `offerExtension`은 null, 없으면 지금처럼 협상.
  - `strategy 'extend'`: 정규시즌 60일째 `stepDay` → `extension` 협상 하나와 `offer` 이벤트 "에이전트가 구단에 연장 계약을 요청했습니다". 59일째·자격 없음·이미 요청·이미 협상 중 → 없음.
  - `agentRows`: 3명, 현재 에이전트만 `current`.
- [ ] **Step 2:** 실패 확인
- [ ] **Step 3: 구현.** 페이지는 세 칸: 계약 방침(select, `ctx.run`으로 저장), 협상 위임 현황(`delegated` 협상의 `talkRows`·`history`와 "계약 화면으로" 버튼, 없으면 "맡긴 협상이 없습니다"), 에이전트 교체(후보 표와 바꾸기 버튼, 비시즌이 아니면 버튼 비활성 + "비시즌에만 바꿀 수 있습니다").
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5: 브라우저 확인.** `npm run dev -- --port 5201`로 띄워 확인: 에이전트 탭의 세 칸, 방침 저장 뒤 새로고침, 계약 화면에서 교체 UI가 사라짐, 부상 항목이 `메디컬: 부상`으로 뜨고 대답하면 다음으로 넘어감, 콘솔 오류 없음(favicon 404 제외). 확인 뒤 띄운 서버를 끈다.
- [ ] **Step 6:** `git commit -m "feat: 에이전트 페이지"`
