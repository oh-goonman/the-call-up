# 계획 8B: 감독·코치·기자의 새 이벤트 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 감독(기용·성적), 코치(코칭), 기자(인터뷰·논란)가 상황에 따라 말을 걸고, 사용자가 고른 대답이 규칙으로 정해진 효과를 낸다. 대사는 일정 항목을 열 때 LLM이 쓴다.

**Architecture:** 대화 하나를 `Chat`(주제, 사실 문구, 대사, 맥락)으로 두고 `me.chats`에 대기시킨다. 주제 표(`TOPICS`)가 주제마다 선택지와 효과 함수를 가진다. 경기를 마친 `stepDay`가 내 경기 기록(`me.log`)을 보고 발생 조건을 판정해 `Chat`을 만들고, 일정에는 `chat` 항목으로 올라온다. 효과는 새로 만든 두 장치를 통해서만 나간다: 라인업에 영향을 주는 `me.usage`(출전 제외·선발 보장·타순 이동·불펜 이동)와 훈련 효과를 올리는 `me.boosts`. 빠르게 넘기기는 기용 대화에서만 멈추고 나머지는 `auto` 대답으로 자동 처리한다.

**Tech Stack:** TypeScript, Vite, Vitest. 런타임 의존성 없음.

**Spec:** `docs/superpowers/specs/2026-12-12-day-agenda-design.md` (4.1, 4.2, 4.5, 5, 6, 7절의 8B). 8A 계획: `docs/superpowers/plans/2026-12-12-plan8a-day-agenda.md`.

## Global Constraints

- `src/sim`, `src/career`, `src/npc`, `src/llm`은 `document`/`window`/`localStorage`/`Math.random`을 쓰지 않는다. 규칙 수치는 `src/career/rules.ts`, 돈은 정수 K$.
- `SAVE_VERSION`은 10 그대로. 새 필드(`me.log`, `me.chats`, `me.cool`, `me.usage`, `me.boosts`, `me.posMark`)는 모두 선택이고, 없는 예전 저장도 읽힌다.
- **선택지와 효과는 규칙이 정한다. LLM은 대사 한 줄만 쓴다.** LLM이 없거나 실패하면 주제별 고정 문장을 쓴다.
- 이벤트 발생 판정은 `world.rngState`를 건드리지 않는 별도 난수(`hashSeed`)로 한다. 같은 상태에서 다시 판정해도 같다. 이벤트가 생겼는지 여부가 경기 결과 난수를 바꾸면 안 된다.
- 화면 표시는 `말하는 사람: 표제어`. "면담"이라는 말은 화면과 메시지에 쓰지 않는다. 표제어: 감독 기용·성적, 코치 코칭, 기자 인터뷰·논란.
- 정규시즌 경기만 본다. 포스트시즌과 비시즌에는 새 대화가 생기지 않는다.
- 가벼운 대화(성적, 코칭, 인터뷰, 논란)는 **하루 두 개까지**다. 기용은 제한이 없다. 한 번에 넘치면 성적 → 코칭 → 논란 → 인터뷰 순으로 남긴다.
- 모든 태스크는 `npm test`와 `npm run build`가 통과한 상태로 커밋한다. 커밋 끝에 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## 설계 문서에서 구체화한 것 (Rulings)

- **스타일 갈래(코치)는 뺀다.** "비시즌에 바꾸겠습니다"가 비시즌 일정을 요구하는데, 설계는 비시즌 진행을 바꾸지 않는다고 했다. 코치는 훈련 방향·기술 문제·포지션 점검 세 갈래만 만든다.
- **대화는 경기 뒤 저녁에 생기고 저녁에 답한다.** 효과는 다음 날부터 나간다. 아침에 새로 생기는 대화는 없다(훈련 방향도 직전 경기 뒤 저녁에 연다).
- **기자 논란의 이적 요청 갈래는 8C로 미룬다.** 8B에서는 긴 부진에서만 열린다. `queueChat`을 8C가 그대로 부른다.
- **같은 이유 재발 방지는 주제별 `me.cool`로 한다.** 단기 성적 14일, 장기 성적 60일, 기용 14일, 기술 문제 30일, 포지션 점검 21일, 인터뷰 5일, 논란 45일, 훈련 방향 21~28일. 단기와 장기 조건이 둘 다 맞으면 단기는 건너뛴다.
- **"일 없으면 안 나옴"**: 훈련 방향만 주기(21~28일, 시즌 첫 경기 뒤에도 한 번)이고 확률 0.8로 연다. 나머지는 조건이 맞아야 하고, 조건을 넘은 정도가 클수록 확률이 오른다(`fireP`).
- **"신뢰가 높으면"** = 그 NPC 신뢰 ≥ `50 + (고집 - 0.5) * 20`(40~60). 고집·인내는 팀·역할별 성향으로 `hashSeed(시드, 'persona', 팀, 역할)`에서 뽑는다(저장 없음, 팀이 바뀌면 달라진다).
- **내 평소 실력**: 타자의 단기·장기 타율 기준은 올 시즌 이전 기록 타율(타수 100 이상, 없으면 .250)과의 차이 × 0.6(±.030 상한)만큼 움직인다.

## 수치 표 (rules.ts의 `TALK`에 둔다)

| 항목 | 값 |
|---|---|
| 단기 타자 | 최근 5경기(타수 있는 경기), 타수 합 ≥ 12. 부진 타율 < .100, 호조 ≥ .400 |
| 장기 타자 | 최근 30경기, 타수 합 ≥ 90. 부진 < .200, 호조 ≥ .300 |
| 단기 투수 | 최근 선발 2경기가 모두 (아웃 ≤ 12 그리고 실점 ≥ 5)이면 부진, 모두 (아웃 ≥ 18 그리고 실점 ≤ 2)이면 호조 |
| 장기 투수 | 최근 선발 8경기, 아웃 합 ≥ 90. 평균자책(실점×27/아웃) 부진 ≥ 6.0, 호조 ≤ 3.0 |
| 기다림 `wait` | `(인내-0.5)*0.04 + (신뢰-50)/50*0.02` (타자 타율 단위). 부진 기준은 `기준 + adj - wait`, 호조 기준은 `기준 + adj`. 투수 부진 ERA 기준은 `6.0 + wait*25` |
| 확률 | `fireP(sev) = 0.4 + 0.5 * clamp(sev, 0, 1)`. 타자 sev = 기준과 실제 차이/0.1, 투수 장기 sev = 차이/3, 투수 단기 sev = 0.5 |
| 벤치 기용 | 이번 경기에 선발이 아니고, 직전 5경기 중 선발이 4 이상이거나, 최근 3경기가 모두 선발이 아님(타자만, 부상·IL 아님) |
| 타순·보직 | 직전 선발의 타순과 3칸 이상 다름(타자) / 선발↔불펜이 바뀜(투수) |
| 기술 문제 | 타자: 최근 15경기 타석 ≥ 50에서 삼진/타석 ≥ .32 → contact. 최근 20경기 타수 ≥ 60에서 장타 0 → power. 투수: 최근 선발 3경기 아웃 합 ≥ 27에서 볼넷/9 ≥ 5.0 → control, 피홈런/9 ≥ 2.0 → movement |
| 포지션 점검 | 연습 포지션 숙련도가 `me.posMark`보다 8 이상 올랐거나, 연습이 끝나(70 도달) 목록에서 빠짐. 타자만 |
| 인터뷰 | 기존 `tone`이 great/bad인 날 확률 0.5 |
| 논란 | 장기 부진 조건이 맞는 날 확률 0.4 |
| 효과 기간 | 보장·이동·훈련 효과 모두 14일 |
| 훈련 효과 | `mult` 1.5 (기존 `coachBonus`와 겹치면 큰 쪽 하나만) |

## Review Focus

- 같은 상태에서 판정을 두 번 돌려도 같은 결과이고, 대화가 생기든 말든 `world.rngState`와 경기 결과가 같다. (Task 3, 5)
- 부진이 계속돼도 같은 주제가 쿨다운 안에서 매일 나오지 않는다. 단기·장기 조건이 겹치면 장기만 나온다. (Task 5)
- 하루에 가벼운 대화가 세 개 이상 생기는 날 → 둘만 남고 우선순위가 지켜진다. 기용은 따로 센다. (Task 5, 6)
- 효과가 라인업을 망가뜨리지 않는다: 보장된 선수가 부상·IL·다른 레벨이면 무시, 타순 이동·보장이 끝나면 원래대로, 팀·레벨이 바뀌면 효과가 사라진다. (Task 2)
- 대기 중인 대화가 있는 채로 저장·불러오기, 계약 화면 갔다 오기, 빠르게 넘기기 → 대화가 사라지거나 두 번 적용되지 않는다. (Task 3, 7)
- LLM이 이상한 값이나 빈 대사를 주어도 선택지와 효과는 그대로이고 고정 문장으로 돌아간다. (Task 4)

---

### Task 1: 내 경기 기록과 판정 도구

**Files:**
- Modify: `src/career/day.ts` (`playScheduledGame`·`playDay`가 내 경기의 선발 여부·타순·보직을 돌려준다), `src/career/world.ts` (`MyState.log?`), `src/career/career.ts` (`stepDay`가 기록한다), `src/career/rules.ts` (`TALK` 수치 표)
- Create: `src/career/form.ts`
- Test: `tests/career/form.test.ts` (새 파일), `tests/save.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // world.ts
  export type GameEntry = { y: number; d: number; club: ClubKey; played: boolean; started: boolean; slot: number | null; role: 'SP' | 'RP' | null; bat: BattingLine | null; pitch: PitchingLine | null }
  // MyState.log?: GameEntry[]   (최대 60개, 정규시즌 내 팀 경기마다 하나, 결장 포함, 우천 취소 제외. `club`은 그때 내 클럽 키이고, 아래 창 함수는 지금 클럽의 기록만 센다)
  // day.ts: MyGameReport에 started: boolean; slot: number | null; role: 'SP' | 'RP' | null 추가
  // form.ts
  export const absDay = (w: World, d = w.dayIndex): number => w.year * 1000 + d
  export function roll(world: World, key: string, day: number): number            // hashSeed(world.seed,'talk',world.year,day,key)로 0~1. 월드 난수 불변
  export function persona(world: World, role: NpcRole, teamId?: string): { patience: number; firm: number }   // 각 0~1
  export const trustHigh = (world: World, role: NpcRole): boolean                  // 신뢰 ≥ 50 + (firm-0.5)*20
  export const fireP = (sev: number): number
  export function recordGame(world: World, report: DayReport): void              // 시즌 중 내 경기가 있었으면 log에 추가. 올해 것만 남긴다
  export function hitWindow(world: World, games: number): { ab: number; h: number; pa: number; k: number; xbh: number; n: number }
  export function startsWindow(world: World, starts: number): { n: number; outs: number; r: number; bb: number; hr: number; recent: { outs: number; r: number }[] }
  export function startedRecently(world: World, of: number): number                // 앞선 of경기(오늘 제외) 중 선발 수
  export function benchStreak(world: World): number                               // 끝에서부터 연속 비선발 경기 수
  export function baselineAvg(world: World): number                               // 올 시즌 이전 기록 타율(타수 100 이상) 없으면 .250
  ```

- [ ] **Step 1: 실패하는 테스트** (`newWorld`와 직접 만든 `log` 사용)
  - `'경기를 하면 log에 선발 여부와 타순이 남는다'`(타자 시드로 며칠 진행), `'우천 취소 날은 남지 않는다'`, `'log는 60개로 잘리고 지난 해 것은 버린다'`
  - `hitWindow`: 타수 없는 경기는 건너뛰고 최근 N경기를 센다. `startsWindow`: 보직 `SP`인 경기만. `benchStreak`, `startedRecently` 경계값.
  - `'roll은 같은 입력에서 같고 world.rngState를 바꾸지 않는다'`, `'persona는 팀이 다르면 달라질 수 있고 같은 입력에서 같다'`
  - `save.test.ts`: `'log 있는 저장 왕복'`, `'log 없는 예전 저장 읽기'`
- [ ] **Step 2:** `npx vitest run tests/career/form.test.ts tests/save.test.ts` → FAIL
- [ ] **Step 3: 구현.** `playScheduledGame`은 내 팀 쪽 `side`에서 내 선수의 타순(라인업 위치+1, 없으면 null)과 선발 여부(라인업에 있거나 선발 투수), 보직(투수면 선발 투수 `SP`, 아니면 등판했으면 `RP`)을 `MyGameReport`에 담을 수 있게 돌려준다. 포스트시즌 경로는 건드리지 않는다. `recordGame`은 `report.myGame`이 있고 `!postponed`일 때만 쓴다. `stepDay`는 `playDay` 직후에 부른다.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5: 커밋** `feat: 내 경기 기록과 이벤트 판정 도구`

---

### Task 2: 효과 장치 — 출전 조정과 훈련 효과

**Files:**
- Modify: `src/career/lineup.ts` (`buildSideFrom`, `managerOptions`), `src/career/training.ts` (`applyAction`), `src/career/world.ts` (`MyState.usage?`, `boosts?`), `src/career/career.ts` (`stepDay` 끝에서 만료 정리)
- Test: `tests/career/usage.test.ts` (새 파일), `tests/career/training.test.ts`

**Interfaces:**
- Consumes: Task 1의 `absDay`.
- Produces:
  ```ts
  // world.ts (모든 날짜는 absDay 기준)
  export type UsageMod = { sit?: number[]; start?: number; order?: { delta: number; until: number }; pen?: number }
  //  sit: 이 날들은 선발 제외 / start: 이 날까지 선발 보장 / order: 타순 delta칸 이동(양수=뒤로) / pen: 이 날까지 불펜(로테이션 제외)
  export type Boost = { rating: Rating | 'all'; mult: number; until: number; uses?: number }
  // MyState.usage?: UsageMod; MyState.boosts?: Boost[]
  // lineup.ts
  export function nextGameDay(world: World): number     // 오늘(dayIndex) 이후 내 클럽 경기가 있는 첫 날의 dayIndex(재편성 포함), 없으면 dayIndex+1
  export function addUsage(world: World, mod: Partial<UsageMod>): void   // sit은 합치고 나머지는 덮어쓴다
  // training.ts
  export function addBoost(world: World, b: Boost): void
  export function pruneEffects(world: World): void       // 지난 usage·boost 정리, 팀이나 레벨이 바뀌어 있으면 usage 삭제
  ```

**규칙:**
- 적용 대상은 내 팀·내 레벨 클럽의 `buildSideFrom`뿐이다. 다른 팀과 다른 레벨의 라인업은 그대로다.
- `sit`에 오늘이 들면 타자는 오늘 라인업 후보에서 빠진다(기존 `sitsToday`와 같은 방식). 투수면 오늘 선발 후보에서 빠진다.
- `start`가 유효하면 타자는 부상·IL이 아닌 한 라인업에 반드시 든다: 후보에 없으면 넣고, 그래도 9명에 못 들면 그가 설 수 있는 자리(`canPlayAt`, 없으면 DH)의 `hitterValue`가 가장 낮은 선발과 바꾼다. 투수는 `availableFromDay`가 지났고 건강하면 그날 선발이다. 부상·IL이면 무시한다.
- `order`는 라인업이 만들어진 뒤 내 선수를 `delta`칸 옮기고 (0~8로 자른다) 나머지 순서는 유지한다.
- `pen`이 유효하면 내 투수는 로테이션 후보에서 빠진다(불펜에 남는다).
- `applyAction`: 경험치를 얻는 능력치마다 곱을 `max(기존 coachBonus 1.5, 맞는 boost의 mult)`로 한다. `uses`가 있는 boost는 경험치를 실제로 올린 훈련 한 번에 1씩 줄고 0이 되면 사라진다. 휴식·코치 찾아가기(경험치 없음)는 소모하지 않는다.

- [ ] **Step 1: 실패하는 테스트**
  - `'sit: 그날만 타자가 라인업에서 빠진다'`, `'sit: 투수는 그날 선발이 아니다'`
  - `'start: 피로가 높고 실력이 낮아도 타자가 선발에 든다'`, `'start: 부상이면 무시'`, `'start: 투수는 쉬는 날이 지났으면 선발'`
  - `'order: 3칸 뒤로, 맨 앞·맨 뒤에서 넘치지 않는다'`, `'pen: 투수가 로테이션에서 빠져 불펜에 있다'`
  - `'기간이 지난 효과는 쓰이지 않고 pruneEffects가 지운다'`, `'다른 팀 라인업은 그대로'`, `'팀이 바뀌면 usage가 지워진다'`
  - `'boost: 맞는 능력치 경험치가 올라간다, all은 전부, uses 1은 한 번만'`, `'휴식은 boost를 소모하지 않는다'`, `'coachBonus와 겹치면 큰 쪽 하나만'`
  - `'nextGameDay: 경기 없는 날을 건너뛴다'`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5: 커밋** `feat: 출전 조정과 훈련 효과 장치`

---

### Task 3: 대화 모델과 주제 표

**Files:**
- Create: `src/career/chat.ts`
- Modify: `src/career/world.ts` (`MyState.chats?`, `cool?`, `posMark?`), `src/career/events.ts` (`CareerEvent`에 `chat?: string`, 종류 `usage`·`chat` 추가, `usage`는 `STOP_KINDS`에 추가)
- Test: `tests/career/chat.test.ts` (새 파일), `tests/save.test.ts`

**Interfaces:**
- Consumes: Task 1의 `absDay`·`roll`·`persona`·`trustHigh`, Task 2의 `addUsage`·`addBoost`·`nextGameDay`.
- Produces:
  ```ts
  export type TopicId =
    | 'usage.bench' | 'usage.slot'
    | 'form.shortCold' | 'form.shortHot' | 'form.longCold' | 'form.longHot'
    | 'coach.direction' | 'coach.tech' | 'coach.position'
    | 'media.interview' | 'media.controversy'
  export type Chat = { id: string; topic: TopicId; role: NpcRole; title: string; facts: string; line: string | null; ctx: Record<string, number | string> }
  export type ChatOption = { id: string; label: string; auto?: true }
  export const TOPICS: Record<TopicId, { role: NpcRole; title: string; light: boolean; cool: number | null; ruleLine: string; options(world: World, chat: Chat): ChatOption[]; apply(world: World, chat: Chat, optionId: string): void }>
  export function queueChat(world: World, topic: TopicId, facts: string, ctx?: Chat['ctx']): Chat    // me.chats에 넣고 cool 기록. id는 `${absDay}:${topic}`
  export function answerChat(world: World, chatId: string, optionId: string): void                  // 효과 적용, 신뢰·기억·소식, me.chats에서 제거. 없는 대화·선택지는 예외
  export function autoAnswer(world: World, chat: Chat): void                                        // auto 선택지로 answerChat
  export const isCool = (world: World, topic: TopicId, day: number, days?: number): boolean
  ```

**선택지와 효과** (`label`은 화면 문구, 모든 날짜는 `absDay(world)` 기준 + 14일, "높음"은 `trustHigh(world, role)`):

| 주제 | 선택지 id: 문구 → 효과 |
|---|---|
| `usage.bench` (감독) | `accept`(auto): 알겠습니다 → 감독 신뢰 +2 / `ask`: 뛰게 해 주세요 → 높으면 `usage.start` = 다음 경기일, 낮으면 감독 신뢰 -3 |
| `usage.slot` (감독) | `accept`(auto): 맡겨 주세요 → 신뢰 +2 / `old`: 전 자리가 좋습니다 → 높으면 타자 `order` 이동 = (이전 타순 - 지금 타순)을 14일, 투수는 선발→불펜이었으면 `start`·불펜→선발이었으면 `pen` 14일. 낮으면 신뢰 -3 |
| `form.shortCold` | `more`(auto): 더 해 보겠습니다 → boost all ×1.5, 훈련 1회(`uses` 1) / `rest`: 하루 쉬고 싶습니다 → `sit` = 다음 경기일, 피로 -20 |
| `form.shortHot` | `team`(auto): 팀 덕분입니다 → 신뢰 +2 / `keep`: 계속 내보내 주세요 → `start` 3일, 피로 +10 |
| `form.longCold` | `stay`(auto): 자리에서 버티겠습니다 → 높으면 변화 없음, 낮으면 타자 `order` +3(14일)과 `sit` 다음 경기일 / 투수는 `pen` 14일 / `lower`: 역할을 낮춰 다시 시작하겠습니다 → 신뢰 +3, 타자 `order` +3(14일) / 투수 `pen` 14일, boost all ×1.5 14일 |
| `form.longHot` | `same`(auto): 지금처럼 하겠습니다 → 신뢰 +2 / `ask`: 중심 타순(선발 자리)을 맡겨 주세요 → 높으면 타자 `order` -3(14일) / 투수 `start` 14일, 낮으면 신뢰 -3 |
| `coach.direction` (코치) | `weak`(auto): 약점을 채우겠습니다 → 가장 낮은 능력치 boost ×1.5, 다음 대화 때까지(`ctx.days`일) / `strong`: 강점을 살리겠습니다 → 가장 높은 능력치 같은 방식 |
| `coach.tech` | `follow`(auto): 처방대로 해 보겠습니다 → `ctx.rating` boost ×1.5 14일, 내 선수 `adaptDays` = max(현재, 3) / `own`: 제 폼을 지키겠습니다 → 코치 신뢰 -4 |
| `coach.position` | `continue`(auto): 계속 연습하겠습니다 → fielding boost ×1.5 14일, `posMark` 갱신 / `focus`: 본 포지션에 집중하겠습니다 → 그 포지션 연습 해제, `exp.fielding` +6, `posMark` 갱신 |
| `media.interview` (기자) | `team`: 팀 덕분입니다 → 감독 신뢰 +2 / `self`: 제 실력입니다 → 인기 +3, 감독 신뢰 -2 / `quiet`(auto): 말을 아낍니다 → 변화 없음 |
| `media.controversy` | `honest`: 솔직히 말합니다 → 인기 +3, 감독·코치 신뢰 -3 / `cover`: 팀을 감쌉니다 → 감독 신뢰 +3 / `quiet`(auto): 말을 아낍니다 → 변화 없음 |

모든 대답은 그 NPC의 `remember`에 `제목: 고른 문구`(60자 안)를 남기고 `addNews`로 `역할 제목: 고른 문구`를 남긴다. 신뢰는 `adjustTrust`(0~100)로 바꾼다. 투수·타자에 따라 다른 효과(`order`/`pen`)는 `players[me.playerId].position === 'P'`로 가른다.

`ruleLine`(LLM 대사가 없을 때): `usage.bench` "오늘은 벤치에서 지켜봤으면 합니다.", `usage.slot` "당분간 역할을 이렇게 가져가겠습니다.", `form.shortCold` "요즘 타이밍이 안 맞는 것 같네.", `form.shortHot` "요즘 감이 좋군.", `form.longCold` "한동안 결과가 좋지 않습니다. 어떻게 하겠습니까?", `form.longHot` "꾸준히 잘해 주고 있어요.", `coach.direction` "이번 달은 어디에 힘을 쏟겠습니까?", `coach.tech` "최근 기록에 문제가 보입니다.", `coach.position` "연습한 포지션이 성과를 보이고 있습니다.", `media.interview` "오늘 경기에 대해 한마디 부탁드립니다.", `media.controversy` "최근 부진에 대한 입장을 듣고 싶습니다."

- [ ] **Step 1: 실패하는 테스트** (`newWorld`, 표의 각 줄)
  - 주제마다 `'<topic>: 선택지마다 표의 효과가 난다'` (신뢰 증감, `usage`, `boosts`, 피로, `adaptDays`, 인기를 직접 확인). 높음/낮음 갈림이 있는 것은 신뢰를 `world.npcs`에 직접 넣어 둘 다 검사한다.
  - `'answerChat: 없는 대화나 선택지는 예외이고 상태가 변하지 않는다'`, `'답하면 me.chats에서 빠지고 기억과 소식에 남는다'`, `'autoAnswer는 auto 선택지를 쓴다'`(모든 주제에 auto가 하나)
  - `'queueChat은 cool을 기록하고 isCool이 기간 안에서 참'`
  - `save.test.ts`: `'chats·cool 있는 저장 왕복'`, `'없는 예전 저장 읽기'`
- [ ] **Step 2:** `npx vitest run tests/career/chat.test.ts tests/save.test.ts` → FAIL
- [ ] **Step 3: 구현.** `TOPICS`는 한 객체 안에서 주제별 `options`/`apply`로 쓴다. 효과는 Task 2의 장치로만 낸다.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5: 커밋** `feat: 대화 모델과 대답 효과`

---

### Task 4: 항목을 열 때 쓰는 대사

**Files:**
- Modify: `src/career/decisions.ts` (`Decisions.talk`, `ruleDecisions.talk`), `src/npc/schemas.ts` (`talkSchema`, `parseTalk`), `src/npc/decisions.ts`, `src/career/chat.ts` (`fillLine`)
- Test: `tests/npc/schemas.test.ts` 또는 기존 파서 테스트 파일, `tests/career/chat.test.ts`, `tests/career/npc-integration.test.ts`

**Interfaces:**
- Consumes: Task 3의 `Chat`, `TOPICS`.
- Produces:
  ```ts
  // decisions.ts
  talk(ctx: { role: NpcRole; topic: string; facts: string; options: string[] }): Promise<{ line: string }>
  // chat.ts
  export async function fillLine(world: World, chatId: string, decisions: Decisions): Promise<string>   // 이미 line이 있으면 그대로, 없으면 한 번 불러 저장하고 돌려준다
  export const chatLine = (chat: Chat): string                                                          // line ?? TOPICS[topic].ruleLine
  ```

**규칙:**
- 규칙 대답은 `{ line: TOPICS[topic].ruleLine }`을 줄 수 있어야 하므로 `ruleDecisions.talk`는 `ctx.topic`으로 그 문장을 찾는다(알 수 없는 주제는 빈 문장).
- LLM: `router.ask(role === 'manager' ? 'manager' : role === 'coach' ? 'coach' : 'media', buildRequest(world, role, { topic, facts, options }, '이 상황에서 선수에게 건넬 대사 한 문장을 쓰세요. 선택지는 말하지 마세요.', talkSchema), parseTalk, { fast })`. 빈 대사·비문자열이면 규칙 문장.
- 호출은 항목을 열 때만 한다. `fillLine`이 두 번 불려도 LLM은 한 번만 부른다.

- [ ] **Step 1: 실패하는 테스트**
  - `'규칙 결정자는 주제별 고정 문장을 준다'`, `'LLM 대사가 쓰인다'`, `'빈 대사나 이상한 값이면 고정 문장'`, `'fillLine은 두 번 불러도 LLM 한 번'`, `'선택지 효과는 LLM 응답과 무관'`(이상한 응답을 줘도 `answerChat` 결과가 같음)
- [ ] **Step 2:** → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5: 커밋** `feat: 대화 대사를 항목을 열 때 만들기`

---

### Task 5: 감독 이벤트 판정 (기용·성적)

**Files:**
- Create: `src/career/talks.ts`
- Modify: `src/career/career.ts` (`stepDay`가 `talks`를 부른다), `src/career/rules.ts`
- Test: `tests/career/talks-manager.test.ts` (새 파일)

**Interfaces:**
- Consumes: Task 1의 `hitWindow` 등·`roll`·`persona`·`fireP`·`baselineAvg`, Task 3의 `queueChat`·`isCool`·`autoAnswer`.
- Produces:
  ```ts
  // talks.ts
  export type Pending = { topic: TopicId; facts: string; ctx?: Chat['ctx']; sev: number }
  export function managerTalks(world: World, report: DayReport): Pending[]         // 판정만. 상태를 바꾸지 않는다
  export function openTalks(world: World, found: Pending[], o: { fast: boolean; day: number }): CareerEvent[]
  //   우선순위로 정렬해 가벼운 대화 둘까지 자르고(기용은 따로), 확률(`fireP`)과 `roll`로 걸러 queueChat. fast면 기용만 남기고 나머지는 autoAnswer로 즉시 처리. 이벤트: 기용은 kind 'usage', 나머지 'chat'. text는 facts, from은 역할, chat은 id
  ```
- `stepDay`: `recordGame` 뒤, 정규시즌이고 내 경기가 있었고 부상 중이 아닐 때만 `openTalks(world, [...managerTalks(world, report)], { fast: !!o.fast, day: report.dayIndex })`의 이벤트를 `events`에 넣는다. 지금 클럽의 `log`가 7경기 미만이면(팀·레벨을 옮긴 직후) 만들지 않는다. 같은 날 이미 있는 `me.chats` 주제는 다시 만들지 않는다.

**판정** (수치 표대로, `facts` 문구 예시):
- `usage.bench`: "최근 5경기 중 N경기 선발이었는데 오늘은 선발에서 빠졌습니다." / "3경기 연속 선발에서 빠졌습니다." 쿨다운 14일. 확률은 항상 `fireP(0.5)`.
- `usage.slot`: ctx에 `oldSlot`·`newSlot`(타자) 또는 `oldRole`·`newRole`(투수). facts "타순이 5번에서 8번으로 바뀌었습니다." / "보직이 선발에서 불펜으로 바뀌었습니다." 쿨다운 14일. 확률 `fireP(0.5)`.
- 성적 네 가지: 장기 조건이 맞으면(대화 쿨다운과 상관없이) 단기는 판정하지 않는다. 쿨다운 안의 주제는 건너뛴다. facts "최근 5경기 타율 .071(14타수 1안타)" 형식.
- 타자·투수는 `players[me.playerId].position`으로 가른다.
- 부진 기준은 위 표의 `wait`·`adj`로 움직인다. `persona(world, 'manager')`, `npcOf(world,'manager').trust`를 쓴다.

- [ ] **Step 1: 실패하는 테스트** (`log`를 직접 만들어 넣고 `managerTalks`를 부른다)
  - 기준 경계: `'타율 .099는 단기 부진, .100은 아님'`(기준 보정 0, 성향 0.5, 신뢰 50), `'.400은 호조, .399는 아님'`, 장기·투수 같은 경계, 타수 부족이면 판정 안 함
  - `'원래 타율이 낮은 선수는 같은 타율이 부진이 아니다'`(baseline .200이면 adj로 기준이 내려감), `'신뢰가 높으면 같은 타율에서 안 열린다'`, `'인내가 높은 성향은 더 기다린다'`
  - `'장기 조건이 맞으면 단기는 나오지 않는다'`, `'쿨다운 안에서는 같은 주제가 다시 안 나온다(단기 14일, 장기 60일), 지나면 다시 나온다'`
  - `'벤치: 주전이다가 빠지면, 3경기 연속 결장이면 열린다. 부상·IL이면 열리지 않는다'`, `'타순 3칸 이상, 보직 변경'`, 팀 이동 직후 7경기 동안은 없다
  - `openTalks`: `'가벼운 대화는 둘까지, 성적이 먼저'`, `'기용은 가벼운 대화 수에 들어가지 않는다'`, `'같은 상태에서 두 번 판정해도 같다'`, `'world.rngState가 변하지 않는다'`, `'fast면 기용만 남고 나머지는 자동 처리돼 me.chats에 없다'`, `'기용 이벤트는 kind usage라 빠르게 넘기기가 멈춘다'`(`stopEvent`)
  - `stepDay` 통합: `'부진한 날 stepDay 이벤트에 chat이 있고 me.chats에 대기한다'`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5: 커밋** `feat: 감독 기용·성적 이벤트`

---

### Task 6: 코치·기자 이벤트 판정

**Files:**
- Modify: `src/career/talks.ts`, `src/career/career.ts`
- Test: `tests/career/talks-coach-media.test.ts` (새 파일)

**Interfaces:**
- Consumes: Task 5의 `Pending`·`openTalks`.
- Produces:
  ```ts
  export function coachTalks(world: World, report: DayReport): Pending[]
  export function mediaTalks(world: World, report: DayReport, tone: 'great' | 'bad' | null, longCold: boolean): Pending[]
  ```
- `stepDay`: 기존 `tone` 계산 뒤에 `[...managerTalks, ...coachTalks, ...mediaTalks]`를 한 번에 `openTalks`에 넣는다(Task 5의 호출을 이 한 줄로 합친다). 기존 기자 기사(`decisions.media` → 인기·감독 신뢰·기억 자동 반영, 소식 `from: 'media'`)는 **그대로 둔다.** 인터뷰는 그 위에 얹는 대답이다.
- 판정:
  - `coach.direction`: 마지막 발생이 없거나 지난 해이거나 `absDay - 마지막 >= 21 + floor(roll(world,'dirgap',day)*8)`이고 부상 중이 아니고 확률 0.8이면. `ctx = { weak: 가장 낮은 능력치, strong: 가장 높은 능력치, days: 위 간격 }`. 쿨다운 키는 `coach.direction`(기록은 `queueChat`이 한다).
  - `coach.tech`: 수치 표. `ctx.rating` = 문제의 능력치. 쿨다운 30일. 확률은 `fireP(초과 비율)`.
  - `coach.position`: 수치 표의 `posMark` 방식. `ctx.pos`. 처음 본 연습 포지션은 `posMark`만 채우고 열지 않는다. 쿨다운 21일.
  - `media.interview`: `tone`이 있는 날 확률 0.5, 쿨다운 5일. `media.controversy`: `longCold`(타자·투수 장기 부진 조건, 대화 쿨다운과 무관)인 날 확률 0.4, 쿨다운 45일.

- [ ] **Step 1: 실패하는 테스트**
  - `direction`: `'시즌 첫 경기 뒤 열린다'`, `'21일 안에는 안 열리고 28일 뒤에는 열린다(성향에 따라 21~28일)'`, `'부상 중이면 안 열린다'`, `'약점·강점 능력치가 ctx에 맞게 들어간다'`(타자·투수)
  - `tech`: 삼진 급증(경계 .32), 장타 실종(경계), 투수 볼넷·피홈런 경계, 표본 부족이면 안 열림, 쿨다운
  - `position`: 처음엔 mark만 채움, 8 이상 오르면 열림, 70 도달로 목록에서 빠지면 열림, 투수는 없음
  - `media`: `'tone 없으면 인터뷰 없음'`, `'장기 부진인 날 논란이 열릴 수 있고 쿨다운 45일'`, 기존 기사 효과(인기·신뢰·소식)가 그대로 나는지(회귀)
  - 통합: `'하루에 성적·코칭·논란·인터뷰가 모두 조건에 맞으면 성적과 코칭만 남는다'`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5: 커밋** `feat: 코치·기자 이벤트`

---

### Task 7: 일정과 화면에 대화 올리기

**Files:**
- Modify: `src/career/agenda.ts` (`AgendaKind`에 `'chat'`, `itemsFromEvents`·`isDone`·`resolveItem`), `src/ui/screens/day.ts`, `src/ui/app.ts`, `src/ui/format.ts`, `index.html`(필요하면)
- Test: `tests/career/agenda.test.ts`, `tests/ui/format.test.ts`

**Interfaces:**
- Consumes: Task 3~6.
- Produces:
  ```ts
  // agenda.ts
  // AgendaKind에 'chat' 추가. 항목: kind 'chat', from = 말하는 사람, title = 표제어, text = facts, ref = chat id
  export function resolveItem(world, id, answer: string): void      // chat이면 answer는 선택지 id. 다른 종류는 지금 규칙 그대로
  export const chatOf = (world: World, item: AgendaItem): Chat | undefined
  // app.ts의 Ctx: answerChat(id, optionId)·fillLine(chatId)를 ctx.run 안에서 부른다
  ```
- 규칙:
  - `itemsFromEvents`: `e.chat`가 있으면 `chat` 항목. `isItemEvent`는 이미 `from`이 있으면 참이다.
  - `isDone(chat)`: `me.chats`에 그 id가 없으면 참(저장 후 다른 경로로 사라졌어도 막히지 않는다).
  - `resolveItem(chat)`: 현재 항목이어야 하고 `TOPICS[topic].options`에 있는 id만 받는다. `answerChat`을 부르고 `done`.
  - `fastAgenda`: 멈춘 날의 기용 대화는 항목으로 올리고, 자동 처리된 것은 올리지 않는다(Task 5가 이미 보장한다).
  - 화면: `chat` 항목이 지금 항목이면 오른쪽에 말하는 사람 이름, 사실 문구(`facts`), 대사(`chatLine`), 선택지 버튼(`button.opt[data-opt]`)을 보인다. 대사가 비어 있으면 한 번 `ctx.run`으로 `fillLine`을 부른다(실패해도 고정 문장). 선택지를 누르면 `resolveItem` 뒤 `openDay` 호출은 필요 없다(저녁 항목).
  - 빠르게 넘기기 버튼은 저녁 항목이 남았으면 이미 비활성이다.

- [ ] **Step 1: 실패하는 테스트**
  - `'chat 이벤트가 저녁 일정 항목이 된다'`, `'선택지 id로 답하면 완료되고 효과가 난다'`, `'모르는 선택지는 예외, 상태 불변'`, `'다른 곳에서 답이 사라지면 isDone'`, `'모든 저녁 항목을 끝내야 nextDay'`
  - `'chat 항목이 있는 저녁 일정을 저장하고 불러와도 대화가 그대로이고 한 번만 적용된다'`(`toJson/fromJson`)
  - `'fastAgenda: 기용에서 멈추면 chat 항목이 있는 저녁 일정, 성적 등은 자동 처리'`
  - `format.test.ts`: `agendaLabel({from:'manager', title:'성적'})` → `'감독: 성적'`, `{from:'media', title:'인터뷰'}` → `'기자: 인터뷰'`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4:** `npm test`, `npm run build` → PASS
- [ ] **Step 5: 브라우저 확인** (이미 떠 있는 개발 서버 http://localhost:5199/, 새로 띄우지 않는다): 저장 데이터를 편집해 `me.log`에 5경기 연속 무안타를 넣고 하루 진행 → 저녁에 `감독: 성적` 항목, 사실 문구, 선택지 버튼, 대답 뒤 다음 날 진행. 코치 `코칭`·기자 `인터뷰` 항목도 같은 방식으로 한 번씩. 선택지 두 개 이상의 효과가 다음 날 라인업·신뢰에 반영되는지 확인. 새로고침 후 이어하기. 375px. 콘솔 오류 없음(파비콘 404 제외). 캡처 경로를 보고서에 적는다. 연결된 LLM은 쓰지 않으니 "대사는 고정 문장으로만 확인했다"고 적는다.
- [ ] **Step 6: 커밋** `feat: 대화를 일정과 화면에 올리기`
