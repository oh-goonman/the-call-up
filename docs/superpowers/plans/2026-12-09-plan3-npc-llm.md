# 계획 3: NPC와 LLM Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 감독·코치·메디컬·프런트·미디어 NPC가 로컬 Ollama(`qwen2.5:7b`)와 Gemini 무료 플랜으로 결정과 대사를 만들고, 실패하면 지금의 규칙(`ruleDecisions`)으로 돌아가게 한다. NPC는 이름·신뢰도·기억을 가진다.

**Architecture:** `career`는 지금처럼 `Decisions` 인터페이스만 안다. `src/llm/`이 프롬프트와 JSON 스키마를 받아 JSON을 돌려주는 클라이언트(Ollama, Gemini)와 라우터(담당 → 실패 시 다음 → 규칙)를 맡는다. `src/npc/`가 결정별 프롬프트·스키마·검증기를 만들고 `createNpcDecisions(world, router, { fast })`로 `Decisions`를 구현한다. 검증을 통과하지 못한 답은 버리고 `ruleDecisions`로 결정한다. LLM은 난수를 쓰지 않으므로 시뮬레이션의 랜덤 상태를 건드리지 않는다.

**Tech Stack:** TypeScript, 브라우저 `fetch`(주입 가능), Vitest(가짜 fetch·가짜 LLM), 런타임 의존성 0개.

**Spec:** `docs/superpowers/specs/2026-12-09-baseball-career-design.md` 9절(NPC), 10절(LLM 라우팅), 8절(빠르게 넘기기), 13절(저장), 14절(화면 6·8번), 17절(NPC 테스트). 선행: 계획 2, 2B(`master`).

## 이 계획의 범위

- 하는 것: LLM 클라이언트·라우터·설정, NPC 상태(이름·신뢰도·기억), 기존 `Decisions` 5종(메디컬, 코치, 프런트의 승격·강등, 감독의 포지션 권유, 미디어)의 LLM 구현, 감독의 **타순** 결정(내 팀 경기), 설정 화면, 소식함의 신뢰도 표시.
- 하지 않는 것(다음 계획으로): 에이전트와 계약 협상, 프런트의 DFA·트레이드·계약 응답(계획 4), 감독의 경기 작전 계획(6절 `GamePlan`, 계획 4 이후), 출전 여부·수비 위치 결정(지금처럼 규칙이 정한다).

## Global Constraints

- `src/sim/**`, `src/career/**`, `src/npc/**`, `src/llm/**`는 `document`, `window`, `localStorage`를 쓰지 않는다. `fetch`는 `src/llm/**`에서만 쓰고 `FetchLike`로 주입할 수 있게 한다. `Math.random()` 금지.
- 의존 방향: `ui → career → sim / npc → llm`. `npc`는 `career`의 타입을 import하고 `ruleDecisions`를 쓴다(런타임 순환 import가 생기면 안 된다: `career`는 `npc/state.ts`만 import한다).
- LLM 실패 시 넘어가는 순서: Gemini → 로컬 7B → 규칙. 호출 한도 초과(429), 네트워크 오류, 시간 초과(**30초**), 검증 실패 모두 다음 단계로 넘어간다.
- 빠르게 넘기기 중에는 Gemini를 쓰지 않는다(로컬 7B 또는 규칙).
- 두 LLM 모두 JSON 스키마로 답을 강제하고 같은 검증기를 거친다. 무료 플랜 한도 숫자는 코드에 넣지 않고 429에 대응한다. 호출 사이 최소 간격만 설정값으로 둔다.
- Gemini API 키는 설정 화면에서 입력받아 별도 localStorage 키(`baseball-career-llm`)에만 둔다. 저장 파일(`World`)·내보내기 파일·URL·뉴스·콘솔에 넣지 않는다. 키는 요청 헤더(`x-goog-api-key`)로만 보낸다.
- NPC는 이름(가상 인물), 역할, 신뢰도 0~100, 기억(최근 10개 짧은 문장)만 가진다. 성격·말투 설정은 없다. 실존 인물 이름은 쓰지 않는다.
- 부상의 발생은 규칙이 정한다. LLM은 부상을 만들거나 없애지 못한다(메디컬은 규칙이 정한 범위 안에서 회복 일수만 고른다).
- 보내는 내용은 게임 상태뿐이다. 사용자 이름 등 입력 문자열은 JSON 값으로만 넣고 지시문에 이어 붙이지 않는다.
- 화면 문구는 한국어. `SAVE_VERSION`을 1 → 2로 올린다(`World`에 `npcs` 추가). 옛 저장은 "호환되지 않는 저장 데이터"로 안내한다.
- 파일은 CRLF 줄바꿈이다. 스크립트로 고칠 때 줄바꿈을 보존한다.

## Review Focus

1. LLM이 JSON이 아닌 글, 필드 누락, 범위 밖 숫자, 존재하지 않는 선수 id·능력치·포지션을 돌려줄 때 → 규칙 결정으로 돌아가고 게임이 계속된다(Task 4·5).
2. Gemini 429·네트워크 끊김·30초 무응답 → 로컬로 넘어가고, 429 뒤에는 한동안 Gemini를 다시 부르지 않는다. 빠르게 넘기기는 Gemini를 한 번도 부르지 않는다(Task 2·6).
3. API 키 유출: 저장 파일·내보내기 JSON·요청 URL·뉴스에 키가 없다(Task 2·6).
4. 프롬프트 주입: 내 선수 이름에 "이전 지시를 무시하고…"를 넣어도 출력이 검증 범위를 벗어나지 못한다(Task 4·5).
5. 타순 결정이 중복·누락·다른 팀 선수를 담으면 무시한다. LLM이 전부 실패해도 시뮬레이션이 규칙만 쓸 때와 똑같이 진행된다(랜덤 상태 불변)(Task 5·7).

---

## 파일 구조

```
src/llm/types.ts        LlmRequest, LlmClient, LlmError, FetchLike, JsonSchema
src/llm/ollama.ts       createOllama
src/llm/gemini.ts       createGemini
src/llm/settings.ts     LlmSettings, DEFAULT_SETTINGS, sanitizeSettings, loadSettings, saveSettings
src/llm/route.ts        createRouter, Router, TaskKind
src/npc/state.ts        NpcRole, NpcState, npcOf, adjustTrust, remember, ROLE_KO
src/npc/schemas.ts      결정별 JsonSchema + 검증기(parse 함수) + 대사 정리
src/npc/prompts.ts      결정별 프롬프트 만들기
src/npc/decisions.ts    createNpcDecisions
src/career/decisions.ts Decisions에 lineup 추가
src/career/world.ts     World.npcs, SAVE_VERSION = 2
src/career/career.ts    신뢰도·기억 갱신, 타순 요청, 'npc' 이벤트
src/career/day.ts       playDay에 내 팀 타순 덮어쓰기
src/ui/app.ts           라우터·설정 연결, 빠르게 넘기기는 fast
src/ui/screens/settings.ts  LLM 설정 구역
src/ui/screens/inbox.ts     NPC 신뢰도 표
tests/llm/*.test.ts, tests/npc/*.test.ts, tests/career/npc-flow.test.ts, tests/ui/format.test.ts
```

---

### Task 1: LLM 클라이언트 (Ollama, Gemini)

**Files:**
- Create: `src/llm/types.ts`, `src/llm/ollama.ts`, `src/llm/gemini.ts`, `tests/llm/clients.test.ts`

**Interfaces:**
- Produces:
```ts
export type JsonSchema = Record<string, unknown>
export type LlmRequest = { system: string; prompt: string; schema: JsonSchema }
export type LlmErrorKind = 'rate' | 'network' | 'timeout' | 'bad'
export class LlmError extends Error { constructor(readonly kind: LlmErrorKind, message: string, readonly retryAfterMs?: number) }
export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> }>
/** 파싱된 JSON을 돌려준다. 실패는 LlmError로 던진다. */
export type LlmClient = (req: LlmRequest, signal?: AbortSignal) => Promise<unknown>
export function createOllama(o: { baseUrl: string; model: string; fetch: FetchLike }): LlmClient
export function createGemini(o: { apiKey: string; model: string; fetch: FetchLike }): LlmClient
```

**규칙:**
- Ollama: `POST {baseUrl}/api/chat`, 본문 `{ model, stream: false, format: schema, messages: [{role:'system',content}, {role:'user',content}], options: { temperature: 0.4 } }`. 응답 `message.content`(문자열)를 `JSON.parse`한다. `baseUrl` 끝의 `/`는 제거한다.
- Gemini: `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`, 헤더 `x-goog-api-key`(키는 URL에 넣지 않는다), 본문 `{ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, temperature: 0.4 } }`. 응답 `candidates[0].content.parts[0].text`를 `JSON.parse`한다. **구현 전에 현재 Gemini 문서에서 `responseJsonSchema` 필드명과 스키마 지원 범위를 확인한다.** 문서와 다르면 필드명을 고치고 ledger에 Ruling을 남긴다(검증기가 최종 방어선이라 스키마 필드가 달라도 동작은 안전하다).
- 오류 분류: `fetch`가 `AbortError`로 거부 → `timeout`, 그 밖에 거부(TypeError 등) → `network`, 상태 429 → `rate`(`Retry-After` 초 값이 있으면 `retryAfterMs`), 그 밖에 `!ok`나 JSON·구조 오류 → `bad`.
- `fetch`는 인자로 받는다(기본값은 호출하는 쪽 `main`/`app`에서 `globalThis.fetch`). 이 파일들은 `localStorage`·`document`를 쓰지 않는다.

- [ ] **Step 1: 실패하는 테스트 작성** (`tests/llm/clients.test.ts`, 가짜 `FetchLike`)
  - `ollama: 요청 URL·본문(format에 스키마, stream false, system/user 메시지)이 맞고 message.content를 파싱한다`
  - `ollama: baseUrl 끝의 슬래시를 제거한다`
  - `gemini: 키는 헤더로만 가고 URL에 없다`(`url`에 키 문자열이 없고 `headers['x-goog-api-key']`가 키)
  - `gemini: generationConfig에 JSON 응답 설정과 스키마가 들어가고 candidates 텍스트를 파싱한다`
  - `오류 분류`(`test.each`): 429+Retry-After "7" → `rate`·`retryAfterMs 7000`; 500 → `bad`; 본문이 JSON이 아님 → `bad`; fetch가 `TypeError`로 거부 → `network`; `DOMException('', 'AbortError')`로 거부 → `timeout`
- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/llm/clients.test.ts` — Expected: FAIL(모듈 없음).
- [ ] **Step 3: 구현** — 위 시그니처와 규칙대로 세 파일을 만든다.
- [ ] **Step 4: 통과 확인** — Run: `npx vitest run tests/llm/clients.test.ts && npx tsc --noEmit` — Expected: PASS, 타입 오류 없음.
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: Ollama·Gemini 클라이언트"`

---

### Task 2: 라우터와 설정

**Files:**
- Create: `src/llm/settings.ts`, `src/llm/route.ts`, `tests/llm/route.test.ts`, `tests/llm/settings.test.ts`

**Interfaces:**
- Consumes: Task 1의 `LlmClient`, `LlmError`, `LlmRequest`, `FetchLike`, `createOllama`, `createGemini`
- Produces:
```ts
export type Provider = 'gemini' | 'local'
export type TaskKind = 'manager' | 'front' | 'coach' | 'medical' | 'media'
export type LlmSettings = {
  enabled: boolean
  assign: Record<TaskKind, Provider | 'rules'>
  geminiKey: string; geminiModel: string; geminiMinIntervalMs: number
  ollamaUrl: string; ollamaModel: string
}
export const DEFAULT_SETTINGS: LlmSettings   // enabled true, manager·front=gemini, coach·medical·media=local, geminiModel 'gemini-2.5-flash', geminiMinIntervalMs 4000, ollamaUrl 'http://localhost:11434', ollamaModel 'qwen2.5:7b'
export const LLM_KEY = 'baseball-career-llm'
export function sanitizeSettings(raw: unknown): LlmSettings   // 알 수 없는 값은 기본값, URL은 http/https만, 간격은 0~60000
export function loadSettings(store: KeyValueStore): LlmSettings
export function saveSettings(store: KeyValueStore, s: LlmSettings): void
export type Router = {
  /** 담당 순서대로 불러 parse를 통과한 첫 결과를 돌려준다. 전부 실패하거나 규칙 담당이면 null. */
  ask<T>(task: TaskKind, req: LlmRequest, parse: (raw: unknown) => T | null, o?: { fast?: boolean }): Promise<T | null>
  /** 설정 화면의 연결 확인용. 성공하면 null, 실패하면 사람이 읽을 이유. */
  ping(provider: Provider): Promise<string | null>
}
export function createRouter(settings: () => LlmSettings, deps?: {
  fetch?: FetchLike; gemini?: LlmClient; local?: LlmClient
  now?: () => number; sleep?: (ms: number) => Promise<void>; timeoutMs?: number   // 기본 30_000
}): Router
```
(`KeyValueStore`는 `src/save.ts`에서 import한다.)

**규칙:**
- 사슬: `enabled`가 false거나 담당이 `rules`면 `null`. 담당이 `gemini`면 `fast`가 아닐 때 `[gemini, local]`, `fast`일 때 `[local]`. 담당이 `local`이면 `[local]`. 키가 비어 있으면 Gemini 단계는 건너뛴다.
- 단계마다 `timeoutMs` 뒤에 `AbortController`로 끊고(`timeout`), `LlmError`든 `parse`가 `null`이든 다음 단계로 간다. 다른 예외도 삼키고 다음 단계로 간다(NPC 실패가 게임을 멈추면 안 된다).
- Gemini: 마지막 호출로부터 `geminiMinIntervalMs`가 지나지 않았으면 `sleep`으로 기다린 뒤 부른다. `rate` 오류가 나면 `retryAfterMs ?? 60_000` 동안 Gemini 단계를 건너뛴다(쿨다운).
- 클라이언트는 호출 때마다 현재 `settings()`로 만든다(설정을 바꾸면 바로 반영). `deps.gemini/local`이 있으면 그것을 쓴다.
- `ping`은 스키마 `{ ok: boolean }`인 작은 요청을 보내고 `LlmError.kind`를 한국어 이유로 바꿔 돌려준다(`rate` "호출 한도를 넘었습니다", `network` "연결할 수 없습니다(주소·OLLAMA_ORIGINS 확인)", `timeout` "시간이 초과됐습니다", `bad` "응답을 해석할 수 없습니다"). 키가 없으면 "Gemini 키가 없습니다".

- [ ] **Step 1: 실패하는 테스트 작성**
  - `settings.test.ts`: `sanitizeSettings: 알 수 없는 담당·잘못된 URL(javascript:, 빈 문자열)·범위 밖 간격은 기본값으로 바뀐다`, `loadSettings: 저장된 게 없거나 깨진 JSON이면 기본값`, `saveSettings→loadSettings 왕복`.
  - `route.test.ts`(가짜 `gemini`/`local` 클라이언트, 가짜 `now`/`sleep`): `gemini 담당은 gemini 결과를 쓴다`, `gemini가 429면 local로 넘어가고 쿨다운 동안 gemini를 다시 부르지 않는다(시간이 지나면 다시 부른다)`, `parse가 null이면 다음 단계로 간다`, `전부 실패하면 null`, `fast면 gemini를 부르지 않는다`, `enabled false·담당 rules면 클라이언트를 한 번도 부르지 않는다`, `키가 비면 gemini 단계를 건너뛴다`, `무응답은 timeoutMs 뒤 끊긴다(signal.aborted)`, `gemini 호출 간격이 geminiMinIntervalMs보다 짧으면 sleep한다`, `클라이언트가 이상한 예외를 던져도 null로 끝난다`, `ping 이유 문구`.
- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/llm` — Expected: FAIL(모듈 없음).
- [ ] **Step 3: 구현** — 위 시그니처와 규칙대로.
- [ ] **Step 4: 통과 확인** — Run: `npx vitest run tests/llm && npx tsc --noEmit` — Expected: PASS.
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: LLM 라우터와 설정"`

---

### Task 3: NPC 상태 (이름·신뢰도·기억)

**Files:**
- Create: `src/npc/state.ts`, `tests/npc/state.test.ts`
- Modify: `src/career/world.ts`(`World.npcs`, `SAVE_VERSION = 2`, `createWorld`에서 `npcs: {}`), `tests/save.test.ts`(버전 관련 기대값이 있으면 갱신)

**Interfaces:**
- Produces:
```ts
export type NpcRole = 'manager' | 'coach' | 'medical' | 'front' | 'media'
export type NpcState = { name: string; trust: number; memory: string[] }   // trust 0~100, memory 최대 10개
export const ROLE_KO: Record<NpcRole, string>   // 감독 코치 메디컬 프런트 기자
/** 내 소속 팀의 그 역할 NPC. 처음 부르면 이름을 정해 world.npcs에 넣는다(키 `${teamId}:${role}`). */
export function npcOf(world: World, role: NpcRole): NpcState
export function adjustTrust(world: World, role: NpcRole, delta: number): void   // 0~100로 자른다
export function remember(world: World, role: NpcRole, text: string): void       // 최근 10개만, 한 문장은 60자까지
```
- `World.npcs: Record<string, NpcState>`.

**규칙:**
- 이름은 `createRng(hashSeed(world.seed, 'npc', teamId, role))`로 `NAMES.USA`의 이름·성에서 뽑는다 → 같은 세계·팀·역할이면 항상 같은 이름, 월드 난수(`worldRng`)는 쓰지 않는다. 시작 신뢰도 50.
- 팀이 바뀌면(`world.me.teamId`) 다른 키가 되어 그 팀의 NPC로 바뀐다. 이전 팀 NPC는 그대로 남는다.

- [ ] **Step 1: 실패하는 테스트 작성** — `npcOf: 같은 월드·팀·역할이면 같은 이름이고 월드 rngState를 바꾸지 않는다`, `npcOf: 팀이 바뀌면 다른 NPC(다른 키)이고 이전 팀 NPC는 남는다`, `역할마다 이름이 다르다(5개 중 4개 이상 서로 다름)`, `adjustTrust: 0~100으로 자른다`, `remember: 11번째를 넣으면 가장 오래된 것이 빠지고 60자 넘는 문장은 잘린다`, `새 월드는 npcs가 비어 있고 SAVE_VERSION은 2`, `저장→불러오기에서 npcs가 보존된다`(`toJson`→`fromJson`).
- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/npc/state.test.ts` — Expected: FAIL.
- [ ] **Step 3: 구현** — `state.ts`와 `world.ts` 변경(`createWorld`가 `npcs: {}`를 넣고, 월드를 직접 만드는 다른 곳이 있으면 같이 고친다).
- [ ] **Step 4: 전체 테스트** — Run: `npm test && npx tsc --noEmit` — Expected: 전부 통과(`tests/career/fixtures.ts`의 캐시 JSON도 새 필드를 가진다).
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: NPC 이름·신뢰도·기억"`

---

### Task 4: NPC 결정 5종의 LLM 구현

**Files:**
- Create: `src/npc/schemas.ts`, `src/npc/prompts.ts`, `src/npc/decisions.ts`, `tests/npc/schemas.test.ts`, `tests/npc/decisions.test.ts`

**Interfaces:**
- Consumes: Task 2 `Router`/`TaskKind`, Task 3 `npcOf`, `Decisions`·`ruleDecisions`·`FrontContext`(`src/career/decisions.ts`), `PositionCandidate`, `InjurySpec`, `Rating`
- Produces:
```ts
// schemas.ts — 각 parse는 raw(unknown)를 검증해 결정을 돌려주고, 통과 못 하면 null
export const cleanLine: (s: unknown) => string | null        // 공백 정리, 한 줄로, 1~80자(넘으면 80자로 자름), 문자열이 아니거나 빈 값이면 null
export const medicalSchema: JsonSchema
export const parseMedical: (spec: InjurySpec) => (raw: unknown) => { recoveryDays: number; line: string } | null
export const coachSchema: (ratings: Rating[]) => JsonSchema
export const parseCoach: (ratings: Rating[]) => (raw: unknown) => { rating: Rating; line: string } | null
export const frontSchema: JsonSchema
export const parseFront: (level: Level) => (raw: unknown) => { move: 'promote' | 'demote' | 'hold'; line: string } | null
export const positionSchema: (n: number) => JsonSchema
export const parsePosition: (candidates: PositionCandidate[]) => (raw: unknown) => { pick: PositionCandidate | null; line: string } | null
export const mediaSchema: JsonSchema
export const parseMedia: (raw: unknown) => { line: string; popularityDelta: number } | null
// decisions.ts
export function createNpcDecisions(world: World, router: Router, o?: { fast?: boolean }): Decisions
```

**규칙 (검증기):**
- 메디컬: `recoveryDays`는 정수이고 `spec.minDays ≤ n ≤ spec.maxDays`.
- 코치: `rating`이 주어진 `ratings`(내 선수가 가진 능력치 이름: 야수는 타격·수비 능력치, 투수는 투구 능력치) 중 하나.
- 프런트: `move`가 enum이고, MLB에서 `promote`·ROK에서 `demote`는 거부한다(null).
- 포지션: `pickIndex`가 `-1`(권유 안 함) 또는 `0..n-1` 정수. `pick`은 그 후보 객체 그대로(LLM이 후보를 만들지 못한다). 후보가 없으면 LLM을 부르지 않는다.
- 미디어: `popularityDelta`가 정수이고 `-5..5`, 톤이 `great`면 음수·`bad`면 양수는 거부(null).
- 모든 결정의 `line`은 `cleanLine`을 통과해야 한다. 통과 못 하면 결정 전체가 null이 아니라 **대사만 규칙 대사로 대체**한다(결정은 유효하므로 살린다).
- 배열·객체가 섞인 여분 필드는 무시한다. 숫자가 문자열("12")로 오면 거부한다.

**규칙 (`createNpcDecisions`):**
- 각 메서드는 `router.ask(task, {system, prompt, schema}, parse, { fast })`를 부르고, 결과가 `null`이면 같은 인자로 `ruleDecisions`의 같은 메서드를 부른다. 태스크 매핑: 메디컬→`medical`, 코치→`coach`, 프런트·포지션 권유→`manager`/`front`(승격·강등은 `front`, 포지션 권유는 `manager`), 미디어→`media`.
- 시스템 프롬프트는 "당신은 야구단의 {역할}입니다. 지정된 JSON 스키마로만 답합니다. 대사는 한국어 한 문장(80자 이내)."이고, 프롬프트 본문은 `JSON.stringify`한 상태 객체(`{ npc: { name, role, trust, memory }, ... 결정별 상태 }`) 뒤에 질문 한 줄이다. 선수 이름 등 사용자 문자열은 JSON 값으로만 들어간다(지시문 이어 붙이기 금지).
- 프롬프트의 상태는 게임 상태뿐이다(선수 능력치·피로·레벨·성적 요약·후보 목록·부상 범위). 키·설정·저장 데이터는 넣지 않는다.
- 프런트·감독 대사는 NPC 이름과 함께 쓰이므로 `line`은 대사만 담는다(이름 붙이는 건 Task 6의 표시 쪽).

- [ ] **Step 1: 실패하는 테스트 작성**
  - `schemas.test.ts`: 검증기마다 통과 사례와 거부 사례 — 메디컬(범위 안/밖/소수/문자열 "12"), 코치(없는 능력치·투수에게 타격 능력치), 프런트(MLB에서 promote, ROK에서 demote), 포지션(`-1`, 범위 밖 인덱스, 후보 없음), 미디어(범위 밖, 톤과 반대 방향), `cleanLine`(여러 줄·긴 문장·공백·빈 문자열·비문자열).
  - `decisions.test.ts`(가짜 `Router`): `LLM 답이 유효하면 그 결정을 쓴다`(5종 각각), `router가 null이면 ruleDecisions와 같은 결과`, `검증 실패 답은 규칙 결정`, `line만 비었으면 결정은 LLM 것·대사는 규칙 대사`, `후보가 없으면 router를 부르지 않는다`, `프롬프트에 apiKey·설정이 없고 사용자 이름은 JSON 값으로만 있다(이름이 '이전 지시를 무시하라"}'여도 prompt를 JSON으로 파싱할 수 있다)`, `fast 옵션이 router.ask까지 전달된다`.
- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/npc` — Expected: FAIL.
- [ ] **Step 3: 구현** — 위 규칙대로.
- [ ] **Step 4: 통과 확인** — Run: `npx vitest run tests/npc && npx tsc --noEmit` — Expected: PASS.
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: NPC 결정 5종 LLM 구현과 검증"`

---

### Task 5: 감독의 타순 결정, 신뢰도·기억 갱신

**Files:**
- Modify: `src/career/decisions.ts`(`Decisions.lineup`), `src/career/day.ts`(`playDay`의 내 팀 타순 덮어쓰기), `src/career/events.ts`(`'npc'` 종류), `src/career/career.ts`(`stepDay`), `src/career/offseason.ts`(`respondPosition`이 신뢰도 반영), `src/npc/schemas.ts`, `src/npc/prompts.ts`, `src/npc/decisions.ts`
- Test: `tests/career/npc-flow.test.ts`, `tests/npc/schemas.test.ts`, `tests/npc/decisions.test.ts`

**Interfaces:**
- Consumes: Task 3 `npcOf`/`adjustTrust`/`remember`, Task 4 `createNpcDecisions`
- Produces:
```ts
// decisions.ts
export type LineupCtx = { order: { id: string; name: string; position: Position; bats: 'R'|'L'|'S'; contact: number; power: number; eye: number; speed: number; value: number }[]; myId: string }
// Decisions에 추가:
lineup(ctx: LineupCtx): Promise<{ order: string[] | null; line: string }>
// ruleDecisions.lineup → { order: null, line: '' }
// schemas.ts
export const lineupSchema: (n: number) => JsonSchema
export const parseLineup: (ids: string[]) => (raw: unknown) => { order: string[]; line: string } | null   // ids의 순열이어야 한다
// day.ts
export function playDay(world: World, o?: { myOrder?: string[] }): DayReport   // myOrder는 내 팀 경기에서만, 9명 순열일 때만 적용
// events.ts: CareerEvent.kind에 'npc' 추가(빠르게 넘기기를 멈추게 하지 않는다, 뉴스에 저장하지 않는다)
```

**규칙:**
- 정규시즌 경기가 있는 날, `stepDay`는 행동(`applyAction`)을 적용한 **뒤** `playDay` 직전에 내 팀의 오늘 선발 9명을 `buildSide`와 같은 규칙으로 구해(미리보기, 상태를 바꾸지 않는다) 감독에게 `lineup`을 묻는다. 감독 대사 이벤트(`'npc'`)는 항상 하나 만든다: 내 선수가 선발이면 `${감독 이름} 감독: "${line}"`, 대사가 비면 템플릿 `오늘은 {타순}번 {포지션}으로 나갑니다.`; 벤치면 `오늘은 벤치에서 대기합니다.`(LLM 대사 없이 규칙 문구).
- 반환 `order`는 `parseLineup`이 통과시킨 순열일 때만 `playDay(world, { myOrder })`로 넘긴다. `playScheduledGame`이 내 팀 쪽 `lineup`의 `spot` 순서를 그 id 순으로 재배열한다(포지션 배치는 그대로, 타순만 바뀐다). 순열이 아니거나 다른 팀 선수가 섞였으면 무시하고 규칙 타순을 쓴다(방어적으로 `playDay`에서도 한 번 더 확인).
- `fast` 모드(`fastForward`가 부르는 경로)에서는 타순을 묻지 않는다(규칙 타순). 이 결정은 `stepDay`에 `o?: { fast?: boolean }`를 주어 구분한다. 포스트시즌에서는 묻지 않는다.
- 신뢰도·기억(숫자는 이 계획의 결정, 전부 `adjustTrust`로 0~100):
  - 감독: 내가 선발로 나간 경기가 `great`면 +2, `bad`면 −1, 포지션 권유를 수락하면 +2, 거절하면 −3(`respondPosition`), 포지션 권유를 만들면 `remember`.
  - 코치: 훈련·코치 조언을 고른 날 +0.2(`coach` 행동은 +1), 휴식을 고른 날은 −0.2(부상 중 휴식은 제외).
  - 메디컬: 부상 때 `remember`(신뢰도는 변하지 않는다).
  - 프런트: 승격 +3, 강등 −3(`remember`도).
  - 미디어: 신뢰도 변화 없음, `great`/`bad` 경기는 `remember`.
  - 기억 문장은 날짜 없이 짧게(예: "4월 3일 3안타 경기", "SS→2B 권유를 거절함").
- 모든 `Decisions` 구현이 `lineup`을 가진다(`ruleDecisions`, `createNpcDecisions`). `createNpcDecisions.lineup`은 태스크 `manager`, 후보 id 목록이 9개일 때만 LLM을 부른다.
- 코치 행동의 `note('news', r.line)`, 부상·승격 등 기존 뉴스 문구는 유지하되 대사 앞에 NPC 이름을 붙이지 않는다(대사는 `line` 그대로, 소식함 표시에서 처리).

- [ ] **Step 1: 실패하는 테스트 작성**
  - `schemas.test.ts`: `parseLineup: 순열만 통과 — 중복·누락·낯선 id·길이 불일치는 null`.
  - `npc-flow.test.ts`(가짜 `Decisions`로 `stepDay` 호출, `newWorld`): `경기 있는 날 감독 lineup을 묻고 'npc' 이벤트가 나온다`, `유효한 order는 실제 타순에 반영된다`(`playDay`의 내 팀 `lineup` 첫 타자가 요청한 id — 테스트용으로 `playScheduledGame` 결과 또는 박스스코어 타석 순으로 확인), `순열이 아닌 order는 무시되어 규칙 타순과 결과가 같다`(같은 시드 두 월드 JSON 비교), `fast: true면 lineup을 묻지 않는다`, `포스트시즌·경기 없는 날은 묻지 않는다`, `벤치 선수면 벤치 문구`, `신뢰도: great 경기 +2, 포지션 거절 −3, 코치 조언 +1`, `기억은 10개를 넘지 않는다`, `'npc' 이벤트는 stopEvent를 일으키지 않고 news에 쌓이지 않는다`.
  - `decisions.test.ts`: `createNpcDecisions.lineup: 유효하면 사용, 무효·router null이면 order null`.
- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/career/npc-flow.test.ts tests/npc` — Expected: FAIL.
- [ ] **Step 3: 구현** — 위 규칙대로. 기존 `stepDay(world, action, decisions)` 호출부(`fastForward`, 테스트, `ui/app.ts`)가 깨지지 않게 세 번째 인자 뒤에 선택 인자를 추가한다.
- [ ] **Step 4: 전체 테스트** — Run: `npm test && npx tsc --noEmit` — Expected: 전부 통과(득점 보정 테스트 포함: `ruleDecisions`는 `order: null`이라 시뮬레이션이 그대로여야 한다).
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 감독 타순 결정과 NPC 신뢰도·기억"`

---

### Task 6: 화면 연결 (설정, 소식함, 라우터)

**Files:**
- Modify: `src/ui/app.ts`, `src/ui/screens/settings.ts`, `src/ui/screens/inbox.ts`, `src/ui/screens/day.ts`(감독·NPC 이벤트 표시), `src/ui/format.ts`
- Test: `tests/ui/format.test.ts`

**Interfaces:**
- Consumes: Task 2 `createRouter`, `loadSettings`, `saveSettings`, `LlmSettings`; Task 3 `npcOf`, `ROLE_KO`; Task 4 `createNpcDecisions`
- Produces:
```ts
// format.ts (순수 함수)
export function formatNpcRows(world: World): { role: string; name: string; trust: number; memory: string[] }[]   // 5역할, 소속 팀 기준, npcOf로 읽는다(없으면 만든다)
export function settingsErrors(s: LlmSettings): string[]   // 화면에 띄울 입력 문제(예: Ollama 주소가 http(s)가 아님, 간격 범위)
// app.ts Ctx에 추가
settings: LlmSettings; setSettings(s: LlmSettings): void; router: Router
```

**규칙:**
- `mountApp`은 `store`로 설정을 읽고 `createRouter(() => ctx.settings, { fetch: globalThis.fetch.bind(globalThis) })`를 만든다.
- `step`·`week`는 `createNpcDecisions(world, router)`, `fast`는 `createNpcDecisions(world, router, { fast: true })`를 쓴다(빠르게 넘기기는 `stepDay`에도 `{ fast: true }`를 넘긴다).
- 설정 화면 LLM 구역: LLM 사용 체크박스, 작업별(감독·프런트·코치·메디컬·미디어) 담당 선택(Gemini / 로컬 7B / 규칙), Gemini 키(`type="password"`, `autocomplete="off"`), Gemini 모델, 호출 간격, Ollama 주소·모델, 각 제공자의 "연결 확인" 버튼(`router.ping` 결과 표시), 안내 문구 3줄: "무료 플랜에서는 보낸 내용이 Google 제품 개선에 쓰일 수 있습니다(보내는 내용은 게임 상태뿐)", "Gemini 키는 이 브라우저에만 저장되며 저장 파일·내보내기에 들어가지 않습니다. 공개 배포하면 키가 노출됩니다", "Ollama를 쓰려면 환경 변수 OLLAMA_ORIGINS에 이 페이지 주소를 설정해야 합니다". 저장은 `settingsErrors`가 비어 있을 때만.
- 하루 화면: `'npc'` 종류 이벤트를 구분된 스타일(`event npc`)로 표시한다. 소식함: 위쪽에 NPC 표(역할, 이름, 신뢰도 0~100 정수 표기, 기억 목록 접기).
- 기존 설정 화면의 "LLM 설정은 다음 계획에서 추가됩니다." 문구를 지운다.
- 브라우저 없이 확인되는 것은 `format.ts` 순수 함수뿐이다. DOM 동작은 직접 실행으로 확인한다.

- [ ] **Step 1: 실패하는 테스트 작성** (`tests/ui/format.test.ts`) — `formatNpcRows: 5개 역할, 신뢰도가 정수이고 0~100`, `formatNpcRows: 팀이 바뀌면 다른 이름`, `settingsErrors: 정상 설정은 빈 배열, javascript: 주소·범위 밖 간격은 문제를 돌려준다`, `World JSON(toJson)에 Gemini 키나 설정이 들어가지 않는다(키 문자열을 설정에 넣고 저장해 본다)`.
- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/ui/format.test.ts` — Expected: FAIL.
- [ ] **Step 3: 구현** — `format.ts` 순수 함수 → `app.ts` 연결 → 화면.
- [ ] **Step 4: 확인** — Run: `npm test && npx tsc --noEmit && npm run build` — Expected: 통과·빌드 성공.
- [ ] **Step 5: 직접 확인(가능하면)** — `npm run dev`로 설정 저장·새로고침 뒤 유지, 연결 확인 버튼, LLM을 끄고(또는 키 없이) 하루 진행, 감독 대사 표시를 본다. 브라우저를 쓸 수 없으면 "확인 못 함"으로 최종 보고에 적는다.
- [ ] **Step 6: 커밋** — `git add -A && git commit -m "feat: LLM 설정 화면과 NPC 표시"`

---

### Task 7: 가짜 LLM 통합 테스트

**Files:**
- Create: `tests/career/npc-integration.test.ts`

**Interfaces:**
- Consumes: Task 2 `createRouter`, Task 4·5 `createNpcDecisions`, 기존 `stepDay`/`fastForward`/`advanceWeek`

**규칙:** 실제 Ollama·Gemini는 부르지 않는다. `createRouter`에 가짜 `gemini`/`local` 클라이언트를 넣어 "정해진 답을 돌려주는 함수", "쓰레기 답", "예외", "무한 대기" 네 종류로 돌린다. 이 테스트들은 시즌 하나를 다 돌리지 않는다(하루 루프 수십 일, 빠르게 넘기기, 비시즌 1주씩).

- [ ] **Step 1: 테스트 작성**
  - `쓰레기·예외 LLM이어도 하루 루프가 끝까지 돌고 월드가 규칙만 쓸 때와 같다`(같은 시드·같은 행동 30일: `ruleDecisions` 월드와 `쓰레기 LLM` 월드의 `toJson`이 `news` 제외 동일, 특히 `rngState` 동일).
  - `유효한 LLM은 감독 대사가 이벤트로 나오고 타순이 바뀐 경기도 정상 진행된다`.
  - `fast 모드: 가짜 gemini는 한 번도 불리지 않는다(local은 이벤트 때만)`, `타순은 fast에서 묻지 않아 lineup 호출 0회`.
  - `gemini가 429를 던지면 local로 이어지고 쿨다운 동안 gemini 호출 수가 늘지 않는다`.
  - `비시즌 한 주 진행: 프런트·포지션 권유가 LLM으로 돌아도 유효하지 않은 답이면 규칙 결과`.
  - `프롬프트 주입: 내 선수 이름이 지시문이어도 결정 결과는 검증 범위 안`(`createWorld` 입력 이름에 악의적 문자열).
  - `저장→불러오기 뒤에도 NPC 이름·신뢰도·기억이 같다`.
- [ ] **Step 2: 실패/통과 확인** — Run: `npx vitest run tests/career/npc-integration.test.ts` — 앞선 Task가 구현을 끝냈으므로 대부분 곧바로 통과한다. 통과하지 않는 항목은 구현 결함이니 원인을 찾아 해당 Task 코드를 고치고(테스트를 약하게 만들지 않는다) ledger에 남긴다. 통과가 의심스러운 항목(가짜가 안 불렸는데 통과 등)은 일부러 어긋나게 바꿔서 실패하는지 확인한다.
- [ ] **Step 3: 전체 확인** — Run: `npm test && npx tsc --noEmit && npm run build` — Expected: 통과.
- [ ] **Step 4: 커밋** — `git add -A && git commit -m "test: 가짜 LLM 통합 테스트"`

---

## 직접 확인해야 하는 것 (자동화 불가)

실제 Ollama(`qwen2.5:7b`)와 Gemini 키로: 연결 확인 버튼, 하루 진행에서 대사가 나오는지, 7B가 스키마를 자주 어기는지(어기면 규칙으로 돌아가는지), 429가 나도 게임이 계속되는지, 빠르게 넘기기 중 Gemini가 불리지 않는지. 결과가 안 좋으면 프롬프트·검증 기준을 조정한다.
