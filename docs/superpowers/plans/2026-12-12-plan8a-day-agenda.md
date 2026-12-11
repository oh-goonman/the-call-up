# 계획 8A: 하루 일정 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** "다음 날" 한 번으로 끝나던 하루를, 순서대로 처리하는 일정 목록(팀 미팅 → 훈련 → 경기 → 저녁 일)으로 바꾼다.

**Architecture:** 새 모듈 `src/career/agenda.ts`가 일정을 만들고 처리해 `world.agenda`에 담는다. 경기와 그 뒤 처리는 지금의 `stepDay`를 그대로 부르되, 아침에 이미 정한 것(감독 결정, 라인업 사본, 코치 조언)을 `prepared`로 넘긴다. `prepared`가 없으면 `stepDay`는 지금과 똑같이 동작한다.

**Tech Stack:** TypeScript, Vite, Vitest. 런타임 의존성 없음.

**Spec:** `docs/superpowers/specs/2026-12-12-day-agenda-design.md` (2, 3, 6, 7, 8, 9절의 8A)

## Global Constraints

- `src/sim`, `src/career`, `src/npc`는 `document`/`window`/`localStorage`/`Math.random`을 쓰지 않는다.
- `SAVE_VERSION`은 10 그대로. `world.agenda`, `me.seenTalks`는 없어도 읽힌다.
- 정규시즌과 포스트시즌만 바꾼다. 비시즌의 주 단위 진행은 그대로다.
- 일정 항목 표시는 `말하는 사람: 표제어`. 말하는 사람이 없으면 표제어만. "면담"이라는 말은 화면에 쓰지 않는다.
- 표제어와 말하는 사람: 팀 미팅·훈련·경기(없음), 기용(감독), 코칭(코치), 부상(메디컬), 통보·이적·계약(프런트), 인터뷰(기자).
- 항목은 순서대로만 처리한다.
- 8A에는 **새 대답 효과가 없다.** 지금 있는 선택(포지션 권유, 마이너행 동의, 트레이드 동의, 계약 선택)만 대답이 있고, 나머지는 확인만 한다.
- 모든 태스크는 `npm test`와 `npm run build`가 통과한 상태로 커밋한다. 커밋 끝에 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## 설계 문서에서 구체화한 것

- 팀이나 레벨이 바뀔 수 있는 항목(이적, 마이너행 통보, 계약)은 **팀 미팅보다 앞**에 둔다.
- 팀 미팅에서 알린 라인업은 사본으로 저장해 그날 첫 경기에 그대로 쓴다. 훈련으로 피로가 올라가도 바뀌지 않는다.
- 대사는 8A에서는 지금처럼 일이 생긴 때에 만든다. 항목을 열 때 부르는 방식은 8B에서 새 이벤트와 함께 넣는다.

## Review Focus

- 일정 중간(훈련 선택 뒤, 경기 뒤 저녁)에 저장하고 불러오기 → 같은 자리에서 이어지고 훈련·경기가 두 번 적용되지 않는다. (Task 3)
- 계약 화면 등 다른 화면에서 먼저 답함(트레이드 동의, 옵션, FA 서명) → 일정 항목이 완료로 보이고 두 번 적용되지 않는다. (Task 3)
- 답을 안 해도 되는 협상(연장·연봉 조정)이 몇 주 열려 있음 → 매일 막지 않는다. 새 제안이나 새 역제안일 때만 항목이 생긴다. (Task 3)
- 부상, 우천 취소, 벤치, 경기 없는 날 → 일정이 막히지 않고 다음 날로 갈 수 있다. (Task 3, 5)
- 처리 중 오류나 버튼 두 번 누르기 → 일정이 반쯤 처리된 채 남지 않는다. (Task 3, 5)

---

### Task 1: 라인업 사본으로 경기하기

**Files:**
- Modify: `src/career/lineup.ts`, `src/career/day.ts`
- Test: `tests/career/lineup.test.ts`, `tests/career/day.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // lineup.ts (JSON으로 저장할 수 있는 값만)
  export type SideSnapshot = {
    teamId: string; lineup: { id: string; position: LineupSpot['position'] }[]
    benchIds: string[]; starterId: string; bullpenIds: string[]; plan: GamePlan
  }
  export function snapshotSide(side: TeamGameSide): SideSnapshot
  export function restoreSide(world: World, s: SideSnapshot): TeamGameSide | null  // 없는 id가 있거나 그 선수가 그 팀 클럽에 없으면 null
  // day.ts
  playDay(world, o: { call?: ManagerCall; mySide?: SideSnapshot })
  playScheduledGame(world, g, day, o: { makeup; postseason; call?; mySide? })
  // postseason.ts
  playPostseasonDay(world, o: { call?: ManagerCall; mySide?: SideSnapshot })
  ```

**규칙:** `mySide`는 내 팀의 그날 **첫** 경기에만 쓴다(`restoreSide`가 `null`이면 지금처럼 만든다). 두 번째 경기는 `call`을 적용한다.

- [ ] **Step 1: 실패하는 테스트**
  - `'snapshotSide → restoreSide는 같은 라인업을 돌려준다'`: `buildSide` 결과의 lineup id·position, starter, bullpen, plan이 같다(`JSON.stringify` 왕복 포함).
  - `'restoreSide: 클럽에 없는 선수가 있으면 null'`.
  - `'playDay는 mySide의 선발과 타순으로 경기한다'`: 사본의 `starterId`를 규칙 선발과 다른 로테이션 투수로 바꿔 넘기면 그 투수의 `stats.gs`가 1. 사본을 만든 뒤 내 선수 피로를 100으로 올려도 사본에 있으면 선발로 출전(`report.myGame.played`).
- [ ] **Step 2:** `npx vitest run tests/career/lineup.test.ts tests/career/day.test.ts` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4:** `npm test`, `npm run build` → PASS (기존 고정 시드 결과는 그대로여야 한다)
- [ ] **Step 5: 커밋** `feat: 라인업 사본으로 경기`

---

### Task 2: 하루 진행에 미리 정한 값 넘기기

**Files:**
- Modify: `src/career/career.ts`, `src/career/events.ts`, `src/career/offseason.ts` (`applyFront`)
- Test: `tests/career/career.test.ts`, `tests/career/npc-flow.test.ts`

**Interfaces:**
- Consumes: `SideSnapshot`, `snapshotSide`
- Produces:
  ```ts
  // events.ts
  export type CareerEvent = { kind: /* 지금과 같음 */; text: string; from?: NpcRole }
  // career.ts
  export type Prepared = { call: ManagerCall | null; mySide: SideSnapshot | null; coached: boolean }
  export async function askLineup(world, decisions): Promise<{ call: ManagerCall; side: TeamGameSide; event: CareerEvent; quoted: boolean } | null>
  export function todaysGame(world): { g: ScheduledGame; makeup: boolean } | null
  export function logManager(world, text: string): void   // 지금 stepDay 안의 managerLog 저장
  export async function coachSession(world, decisions): Promise<CareerEvent>  // 조언을 받아 coachBonus 설정, 소식 기록
  stepDay(world, action, decisions, o: { fast?: boolean; prepared?: Prepared })
  ```

**규칙:**
- `prepared`가 있으면 감독에게 다시 묻지 않고, `coached`면 코치 조언을 다시 받지 않는다. 신뢰도 변화와 `applyAction`은 그대로 한다. `prepared`로 넘긴 것의 이벤트는 결과 `events`에 다시 넣지 않는다.
- `from`: 코치 조언 `coach`, 메디컬 대사 `medical`, 기자 반응 `media`, 승격·강등·DFA·트레이드·마이너행 요청 `front`, 포지션 권유 `manager`.

- [ ] **Step 1: 실패하는 테스트**
  - `'prepared가 있으면 감독과 코치를 다시 부르지 않는다'`: spy 결정 객체로 `lineup` 0번, `coachAdvice` 0번.
  - `'prepared의 라인업 사본으로 경기한다'`: 사본 선발의 `gs`가 1.
  - `'LLM 대사 이벤트에 from이 붙는다'`: 코치 행동 → `from: 'coach'`, 부상 → `'medical'`, 좋은 경기 → `'media'`.
- [ ] **Step 2:** `npx vitest run tests/career/npc-flow.test.ts` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5: 커밋** `refactor: 하루 진행에 미리 정한 값 전달`

---

### Task 3: 일정 모델

**Files:**
- Create: `src/career/agenda.ts`
- Modify: `src/career/world.ts` (`World.agenda?`, `MyState.seenTalks?`)
- Test: `tests/career/agenda.test.ts` (새 파일), `tests/save.test.ts`

**Interfaces:**
- Consumes: Task 2의 `askLineup`, `todaysGame`, `logManager`, `coachSession`, `stepDay`, `Prepared`
- Produces:
  ```ts
  export type AgendaKind = 'meeting' | 'training' | 'game' | 'notice' | 'position' | 'consent' | 'trade' | 'choice' | 'talk'
  export type AgendaItem = { id: string; kind: AgendaKind; from?: NpcRole; title: string; text: string; done: boolean; ref?: string }
  export type Agenda = {
    year: number; dayIndex: number; stage: 'morning' | 'evening'; items: AgendaItem[]
    action: MyAction | null; call: ManagerCall | null; side: SideSnapshot | null; coached: boolean; report: DayReport | null
  }
  export async function openDay(world, decisions): Promise<Agenda>          // 있으면 그대로 돌려준다
  export function isDone(world, item: AgendaItem): boolean
  export function currentItem(world): AgendaItem | null                    // 처음으로 안 끝난 항목
  export async function chooseTraining(world, action: MyAction, decisions): Promise<void>
  export function resolveItem(world, id: string, answer: 'ok' | 'yes' | 'no' | 'later'): void
  export function canPlay(world): boolean                                  // 아침 항목이 'game' 말고 모두 끝남
  export async function runDay(world, decisions): Promise<void>
  export function canNextDay(world): boolean                               // stage 'evening'이고 모두 끝남
  export function nextDay(world): void                                     // world.agenda 삭제
  export function itemsFromEvents(world, events: CareerEvent[]): AgendaItem[]
  ```

**규칙:**
- 아침 순서: `trade`(이적) → `consent`(통보) → `choice`·`talk`(계약) → `meeting`(팀 미팅) → `position`(기용) → `training`(훈련) → `game`(경기).
- `meeting`·`game`은 오늘 경기가 있고 우천이 아닐 때만. `meeting.text`는 `askLineup`의 이벤트 문구와 상대·홈/원정·날씨. `askLineup`의 `quoted`면 `logManager`.
- `training`은 부상 중이 아니고 FA가 아닐 때만. 부상 중이면 `action = { kind: 'rest' }`이고 대신 `notice`(메디컬: 부상, 남은 일수) 항목을 둔다.
- `chooseTraining`: `validateAction` 실패면 예외, 상태 불변. 선택하면 완료되고 바꿀 수 없다. `coach`면 `coachSession`을 부르고 `coached = true`, 바로 뒤에 `notice`(코치: 코칭) 항목을 넣는다.
- `resolveItem`: 현재 항목이 아니면 예외. `position`→`respondPosition`, `consent`→`respondConsent`, `trade`→`respondTrade`, `choice`→`respondChoice`(`later`면 답하지 않고 완료). `talk`은 `later`/`ok`만 받고 `me.seenTalks`에 키를 남긴다. 나머지는 `ok`.
- `talk` 항목: `state`가 `open`·`final`이고 키 `${year}:${teamId}:${kind}:${round}`가 `seenTalks`에 없는 협상마다 하나. `ref`는 이 키.
- FA이고 제안이 있으면 `talk` 항목은 `later`를 받지 않고 서명(`!isFreeAgent`)해야 완료. 다른 아침 항목과 `game` 없이 이 항목만 둔다.
- `isDone`: `item.done`이거나, 가리키는 대기 상태가 이미 사라졌으면 참(`position`: `!me.pendingOffer`, `consent`, `trade`, `choice` 같음, `talk`: 그 협상이 `open`·`final`이 아님).
- `runDay`: `canPlay`가 아니면 예외. `stepDay(world, action ?? { kind: 'rest' }, decisions, { prepared })`를 부른 뒤 `stage = 'evening'`, `report` 저장, `game` 항목 완료, `itemsFromEvents`를 덧붙인다. `stepDay`가 예외를 던지면 일정은 그대로 둔다.
- `itemsFromEvents`: `from` 있는 이벤트와 `consent`·`positionOffer`만 항목으로 만든다. 표제어: coach 코칭, medical 부상, media 인터뷰, front 통보(트레이드 거부권 요청은 `trade` 종류에 이적), manager 기용. 대기 중인 선택이 있으면 대답 가능한 종류(`position`/`consent`/`trade`/`choice`), 아니면 `notice`.
- 은퇴했거나 비시즌이면 `openDay`는 예외. 저녁 일정은 비시즌으로 넘어간 뒤에도 남아 처리할 수 있다.

- [ ] **Step 1: 실패하는 테스트** (`newWorld` 사용)
  - `'경기일 아침: 팀 미팅 → 훈련 → 경기 순서'`
  - `'앞 항목을 안 끝내면 runDay가 예외, 상태 불변'`(`dayIndex` 그대로)
  - `'훈련은 한 번만 고르고, runDay에서 한 번만 적용된다'`
  - `'코치 찾아가기: 코칭 항목이 생기고 코치는 한 번만 부른다'`
  - `'포지션 권유는 팀 미팅 뒤, yes면 수락'`, `'거부권 트레이드는 팀 미팅 앞'`
  - `'다른 곳에서 답하면 isDone, 다시 답하면 예외'`
  - `'연장 협상은 later 뒤 다음 날 다시 안 나오고, round가 오르면 다시 나온다'`
  - `'FA: 서명 전에는 runDay 불가'`
  - `'부상 중과 경기 없는 날에도 다음 날로 간다'`, `'우천이면 팀 미팅과 경기 항목이 없다'`
  - `'저녁: 대사 이벤트가 항목이 되고, 모두 확인해야 nextDay'`
  - `save.test.ts`: `'일정 중간 저장 → 불러오기 → 같은 결과로 이어짐'`(아침 훈련 선택 뒤, runDay 뒤 각각), `'agenda 없는 저장 읽기'`
- [ ] **Step 2:** `npx vitest run tests/career/agenda.test.ts tests/save.test.ts` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5: 커밋** `feat: 하루 일정 모델`

---

### Task 4: 빠르게 넘기기에서 멈추면 일정 띄우기

**Files:**
- Modify: `src/career/career.ts` (`fastForward`), `src/career/agenda.ts`
- Test: `tests/career/agenda.test.ts`

**Interfaces:**
- Produces:
  ```ts
  fastForward(...): Promise<{ days: number; stoppedFor: CareerEvent['kind'] | 'done'; events: CareerEvent[] }>  // events는 마지막 날의 것
  export async function fastAgenda(world, mode: FastMode, decisions): Promise<{ days: number; stoppedFor: CareerEvent['kind'] | 'done' }>
  ```

**규칙:**
- `fastAgenda`: 아침 단계의 일정은 버리고 시작한다. 저녁 단계에 안 끝난 항목이 있으면 예외. 이벤트 때문에 멈췄으면 `itemsFromEvents`로 `stage: 'evening'` 일정을 만들어 둔다(항목이 없으면 만들지 않는다). 멈추는 종류는 지금의 `STOP_KINDS` 그대로.

- [ ] **Step 1: 실패하는 테스트**: `'부상으로 멈추면 부상 항목이 있는 저녁 일정이 생긴다'`, `'그냥 끝나면 일정이 없다'`, `'안 끝난 저녁 항목이 있으면 예외'`, `'아침 일정(훈련 선택 전)은 버리고 넘긴다'`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5: 커밋** `feat: 빠르게 넘기기에서 일정 띄우기`

---

### Task 5: 하루 화면

**Files:**
- Modify: `src/ui/screens/day.ts`, `src/ui/app.ts`, `src/ui/format.ts`, `index.html`
- Test: `tests/ui/format.test.ts`

**Interfaces:**
- Consumes: Task 3·4의 `agenda.ts` 함수
- Produces: `format.ts`의 `agendaLabel(item: AgendaItem): string`; `Ctx`의 `step`을 `openDay()`, `chooseTraining(action)`, `resolve(id, answer)`, `play()`, `nextDay()`로 바꾼다(모두 `ctx.run` 안에서).

**화면:**
- 일정이 없으면(새 게임, 불러오기 직후) `button#open-day` "오늘 일정 보기". `nextDay`는 지운 뒤 바로 다음 날 일정을 연다.
- 왼쪽 `ul.agenda`: 항목마다 상태(`완료`/`지금`/`대기`)와 `agendaLabel`. 순서대로만 누를 수 있고, 끝난 항목은 눌러 다시 읽을 수 있다.
- 오른쪽: 지금 항목의 말하는 사람 이름, 내용, 버튼. 훈련은 지금의 행동 칩과 훈련 포지션 선택에 `button#decide` "결정". 선택 항목은 수락·거절(`choice`는 "나중에"도). `talk`은 "계약 화면으로"와 "나중에". 그 밖은 "확인".
- 경기 항목: `button#play` "경기 진행". 경기 항목이 없는 날은 아침 항목이 끝나면 `button#play` "하루 마치기". 끝나면 `lastResult`의 결과 한 줄을 보여 준다.
- 저녁 항목이 다 끝나면 `button#next-day` "다음 날".
- 지금의 날짜·선수 상태 줄은 위에, 빠르게 넘기기와 루틴은 아래에 둔다. 빠르게 넘기기는 저녁에 안 끝난 항목이 있거나 FA 서명이 필요하면 비활성.
- 비시즌·은퇴 화면은 지금 그대로. 비시즌이어도 저녁 일정이 남아 있으면 먼저 보여 준다.
- 좁은 창(900px 미만)은 한 줄로 쌓는다. 색·모서리는 지금 변수 사용.

- [ ] **Step 1: 실패하는 테스트**: `agendaLabel` — `{from:'manager', title:'기용'}` → `'감독: 기용'`, `{title:'팀 미팅'}` → `'팀 미팅'`
- [ ] **Step 2:** `npx vitest run tests/ui/format.test.ts` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5: 브라우저 확인** (이미 떠 있는 개발 서버 http://localhost:5199/): 새 게임에서 3일을 끝까지 눌러 넘기기, 코치 찾아가기 하루, 중간 새로고침 → 이어하기, 1주 빠르게 넘기기, 375px 폭. 콘솔 오류 없음(파비콘 404 제외). 데스크톱·375px 화면을 캡처해 보고서에 경로를 적는다.
- [ ] **Step 6: 커밋** `feat: 하루 일정 화면`
