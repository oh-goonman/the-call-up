# 계획 6: 스펙 대조에서 나온 작은 빈틈 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 이름 중복 버그를 고치고, 스펙에 있는데 빠진 수비 훈련 포지션 선택·권유 거절 불이익·감독 대사 보관·능력치 변화·시작 화면 설정을 넣는다.

**Architecture:** 규칙은 `src/career`에, 화면이 쓰는 순수 함수는 `src/ui/format.ts`에 두고 테스트한다. 화면 파일은 그 함수를 연결만 하며 브라우저로 확인한다. 새 저장 필드는 모두 선택 필드라 이전 저장을 그대로 읽는다.

**Tech Stack:** Vite + TypeScript + Vitest, 런타임 의존성 없음.

**Spec:** [docs/superpowers/specs/2026-12-09-baseball-career-design.md](../specs/2026-12-09-baseball-career-design.md) 4·5·8·14절

## Global Constraints

- `src/sim`, `src/career`, `src/npc`, `src/llm`은 `document`, `window`, `localStorage`, `Math.random`을 쓰지 않는다.
- 규칙 숫자는 `src/career/rules.ts`에 둔다.
- `SAVE_VERSION`은 10 그대로다. 새 필드는 `?:` 선택 필드이고, 없을 때 오류 없이 동작해야 한다.
- 런타임 의존성을 추가하지 않는다.
- 화면 문구는 한국어.
- 각 작업은 `npm test`와 `npm run build`가 통과한 상태로 커밋한다.

## Review Focus

1. 이전 저장(새 필드 없음)을 불러와 기록·소식함·하루 화면을 열면: 오류 없이 변화 칸은 `-`, 감독 대사는 빈 상태 (작업 4·5의 테스트)
2. 선발에서 빼는 날인데 클럽의 건강한 야수가 9명뿐이면: 경기는 열리고 내 선수가 나간다 (작업 3)
3. 비시즌에 권유를 거절하면: 불이익은 다음 시즌에 적용된다 (작업 3)
4. 감독 대사가 시즌 내내 쌓여도: 최근 30개만 남고 이적·계약 소식을 밀어내지 않는다 (작업 4)
5. 수비 포지션을 고른 뒤 다치면: 휴식이 기본 행동이 되고 오류가 없다 (작업 2의 브라우저 확인)

## 이 계획에서 정한 것 (스펙이 숫자를 안 정한 곳)

- 자리가 막힌 권유를 거절하면, 그 시즌에 같은 클럽에 있는 동안 사흘에 하루(`dayIndex % 3 === 0`)는 선발에서 빠진다. 팀이나 레벨이 바뀌면 사라진다.
- 감독 대사는 LLM이 만든 대사만 저장한다. 규칙 문장("오늘은 3번 2루수")은 매일 반복이라 저장하지 않는다. 소식 200개 한도를 잠식하지 않게 별도 목록(30개)에 두고, 소식함에서는 날짜순으로 섞어 보여 준다.

---

### Task 1: 이름 중복 버그

**Files:**
- Modify: `src/career/growth.ts` (`addRookie`)
- Test: `tests/career/growth.test.ts`

**Interfaces:**
- `addRookie(world, rng, teamId, position): string` 서명은 그대로.

- [ ] **Step 1: 실패하는 테스트**

```typescript
test('빈자리를 메우는 신인은 기존 선수와 이름이 겹치지 않는다', () => {
  const w = newWorld(7), rng = worldRng(w)
  for (let i = 0; i < 2000; i++) addRookie(w, rng, w.me.teamId, 'SS')
  const names = Object.values(w.players).map(p => p.name)
  expect(names.length - new Set(names).size).toBe(0)
})
```

(import: `addRookie`는 `growth`, `worldRng`는 `world`, `newWorld`는 `./fixtures`에서.)

- [ ] **Step 2:** `npx vitest run tests/career/growth.test.ts` → 중복 수가 0이 아니어서 FAIL.
- [ ] **Step 3:** `addRookie`에서 `generatePlayer`에 `usedNames: new Set(Object.values(world.players).map(p => p.name))`를 넘긴다.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS. 중복이 났던 경우에만 난수 흐름이 달라지므로, 고정 시드 테스트가 깨지면 그 이유인지 확인한 뒤 기대값을 맞춘다.
- [ ] **Step 5:** `git commit -m "fix: 신인 이름 중복"`

### Task 2: 수비 훈련 포지션 선택

**Files:**
- Modify: `src/ui/format.ts`, `src/ui/app.ts` (`UiState`), `src/ui/screens/day.ts`
- Test: `tests/ui/format.test.ts`

**Interfaces:**
- Produces: `dayAction(kind: MyAction['kind'], position?: FieldPosition): MyAction` — `fielding`이고 `position`이 있을 때만 `{ kind, position }`, 그 밖에는 `{ kind }`.
- Produces: `fieldingOptions(p: Player): [string, string][]` — `['', '지정 안 함']` 뒤에 8개 포지션 `[pos, '2루수 (숙련 80)']`. `posSkill`이 없으면 `[]`.
- `UiState`에 `fieldingPos?: FieldPosition`. 날이 지나도 유지하고 `setWorld`에서 지운다.

- [ ] **Step 1: 실패하는 테스트**

```typescript
test('dayAction: 수비 훈련에만 포지션이 붙는다', () => {
  expect(dayAction('fielding', '2B')).toEqual({ kind: 'fielding', position: '2B' })
  expect(dayAction('fielding')).toEqual({ kind: 'fielding' })
  expect(dayAction('batting', '2B')).toEqual({ kind: 'batting' })
})
test('fieldingOptions: 지정 안 함 + 8개 포지션과 숙련도, 투수는 없음', () => {
  const w = newWorld(1), me = w.players[w.me.playerId]
  const opts = fieldingOptions(me)
  expect(opts).toHaveLength(9)
  expect(opts[0]).toEqual(['', '지정 안 함'])
  expect(opts).toContainEqual(['2B', '2루수 (숙련 80)'])
  expect(fieldingOptions({ ...me, posSkill: null })).toEqual([])
})
```

- [ ] **Step 2:** `npx vitest run tests/ui/format.test.ts` → FAIL (함수 없음).
- [ ] **Step 3:** 두 함수를 `format.ts`에 만든다. `day.ts`:
  - 지역 `act`를 `dayAction(k, ctx.ui.fieldingPos)`로 바꾼다. 루틴 선택은 `dayAction(k)`(포지션 없음).
  - 선택 표시(`className: 'on'`)는 `chosen.kind === k`로 비교한다.
  - `chosen.kind === 'fielding'`일 때 행동 버튼 아래에 "훈련 포지션" 선택 칸(`fieldingOptions`). 바꾸면 `ctx.ui.fieldingPos`와 `ctx.ui.selected`를 갱신하고 `ctx.refresh()`.
  - "다음 날" 버튼 문구는 포지션이 있으면 `다음 날 (수비 훈련 · 2루수)`.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS. 브라우저(`npm run dev`)에서 야수로 수비 훈련을 고르고 2루수를 지정해 하루를 넘긴 뒤 선택 칸의 숙련도가 2 오르는지, 투수에게는 칸이 없는지 확인한다.
- [ ] **Step 5:** `git commit -m "feat: 수비 훈련 포지션 선택"`

### Task 3: 자리가 막힌 권유를 거절하면 출장 감소

**Files:**
- Modify: `src/career/rules.ts`, `src/career/world.ts` (`MyState`), `src/career/positions.ts` (`declineCandidate`), `src/career/lineup.ts` (`buildSideFrom`)
- Test: `tests/career/positions.test.ts`

**Interfaces:**
- `rules.ts`: `DECLINED_BENCH_EVERY = 3`.
- `MyState.bench?: { year: number; club: ClubKey }`.
- `declineCandidate(world)`: `world.me.pendingOffer?.reason === 'blocked'`이면 `bench`를 `{ year, club: clubKey(me.teamId, me.level) }`로 두고 소식 `감독이 당분간 선발에서 자주 빼겠다고 합니다`를 남긴다. `year`는 `phase === 'offseason'`이면 `world.year + 1`, 아니면 `world.year`.
- `buildSideFrom(world, ids, teamId, day)`: 아래가 모두 참이면 내 선수를 첫 야수 후보(`pool`)에서 뺀다. 후보가 9명 미만이면 기존 보충 순서로 다시 들어온다.
  `bench.year === world.year`, `bench.club === clubKey(world.me.teamId, world.me.level)`, `teamId === world.me.teamId`, `day % DECLINED_BENCH_EVERY === 0`.

- [ ] **Step 1: 실패하는 테스트**

```typescript
const offer = (reason: 'blocked' | 'misfit') => ({ kind: 'change' as const, position: '2B' as const, reason })
const starts = (w: World, day: number) => buildSide(w, w.me.teamId, w.me.level, day).lineup.some(s => s.player.id === w.me.playerId)

test('자리가 막힌 권유를 거절하면 사흘에 하루 선발에서 빠진다', () => {
  const w = newWorld(1); setBat(w, w.me.playerId, 99)
  w.me.pendingOffer = offer('blocked'); declineCandidate(w)
  expect([starts(w, 3), starts(w, 4), starts(w, 5), starts(w, 6)]).toEqual([false, true, true, false])
  w.me.bench!.year++; expect(starts(w, 3)).toBe(true)
  w.me.bench = { year: w.year, club: 'other:MLB' }; expect(starts(w, 3)).toBe(true)
})
test('몸에 안 맞는다는 권유를 거절하면 출장은 그대로다', () => {
  const w = newWorld(1); w.me.pendingOffer = offer('misfit'); declineCandidate(w)
  expect(w.me.bench).toBeUndefined()
})
test('비시즌에 거절하면 다음 시즌에 적용된다', () => {
  const w = newWorld(1); w.phase = 'offseason'; w.me.pendingOffer = offer('blocked'); declineCandidate(w)
  expect(w.me.bench!.year).toBe(w.year + 1)
})
test('야수가 9명뿐이면 빠지는 날에도 선발로 나간다', () => {
  const w = newWorld(1), key = clubKey(w.me.teamId, w.me.level)
  const hit = w.clubs[key].filter(id => w.players[id].position !== 'P')
  const keep = new Set([w.me.playerId, ...hit.filter(id => id !== w.me.playerId).slice(0, 8)])
  w.clubs[key] = w.clubs[key].filter(id => w.players[id].position === 'P' || keep.has(id))
  w.me.pendingOffer = offer('blocked'); declineCandidate(w)
  expect(starts(w, 3)).toBe(true)
})
```

- [ ] **Step 2:** `npx vitest run tests/career/positions.test.ts` → 첫 번째와 세 번째가 FAIL.
- [ ] **Step 3:** Interfaces대로 구현한다. `bench`는 팀·레벨·해가 다르면 효과가 없으므로 지우는 코드는 두지 않는다.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS.
- [ ] **Step 5:** `git commit -m "feat: 포지션 권유 거절 시 출장 감소"`

### Task 4: 감독 타순 대사를 소식함에 남기기

**Files:**
- Modify: `src/career/rules.ts`, `src/career/world.ts` (`MyState`), `src/career/career.ts` (`askLineup`, `stepDay`), `src/ui/format.ts`, `src/ui/screens/inbox.ts`
- Test: `tests/career/npc-flow.test.ts`, `tests/ui/format.test.ts`

**Interfaces:**
- `rules.ts`: `MANAGER_LOG_LIMIT = 30`.
- `MyState.managerLog?: NewsItem[]`.
- `stepDay`: 감독 이벤트가 LLM 대사를 인용한 경우(`r.line`이 있고 선발 야수이거나 선발 투수)에만 같은 문장을 `managerLog`에 넣는다. 마지막 항목과 문장이 같으면 넣지 않고, 30개를 넘으면 오래된 것부터 버린다. `news`에는 넣지 않는다.
- Produces: `inboxItems(world: World): NewsItem[]` — `managerLog`와 `news`를 합쳐 최신이 앞. (연, `dayIndex`)로 안정 정렬하고, 같은 날은 감독 대사가 그날 소식보다 먼저 일어난 것으로 친다.

- [ ] **Step 1: 실패하는 테스트** (`npc-flow.test.ts`)

```typescript
test('LLM 감독 대사는 managerLog에 최대 30개 남고, 규칙 문장은 남지 않는다', async () => {
  const w = newWorld(1)
  setBatAll(w, w.me.playerId, 99)   // 선발이 보장되게. 파일 안에 bat 6개를 같은 값으로 두는 도우미를 만든다
  await toGameDay(w)
  await stepDay(w, REST, ruleDecisions)
  expect(w.me.managerLog ?? []).toEqual([])
  await toGameDay(w)
  w.me.managerLog = Array.from({ length: 30 }, (_, i) => ({ year: w.year, dayIndex: 0, text: `old${i}` }))
  const { d } = spy({ lineup: async () => ({ order: null, line: '오늘도 잘 부탁합니다' }) })
  await stepDay(w, REST, d)
  expect(w.me.managerLog).toHaveLength(30)
  expect(w.me.managerLog!.at(-1)!.text).toContain('오늘도 잘 부탁합니다')
  expect(w.me.managerLog![0].text).toBe('old1')
})
```

`format.test.ts`:

```typescript
test('inboxItems: 감독 대사와 소식을 날짜순으로 섞고 최신이 앞, managerLog가 없어도 된다', () => {
  const w = newWorld(1)
  w.news = [{ year: 2027, dayIndex: 1, text: 'n1' }, { year: 2027, dayIndex: 5, text: 'n5' }]
  expect(inboxItems(w).map(x => x.text)).toEqual(['n5', 'n1'])
  w.me.managerLog = [{ year: 2027, dayIndex: 5, text: 'm5' }, { year: 2027, dayIndex: 3, text: 'm3' }]
  expect(inboxItems(w).map(x => x.text)).toEqual(['n5', 'm5', 'm3', 'n1'])
})
```

- [ ] **Step 2:** `npx vitest run tests/career/npc-flow.test.ts tests/ui/format.test.ts` → FAIL.
- [ ] **Step 3:** Interfaces대로 구현한다. `inbox.ts`의 소식 목록은 `inboxItems(w)`를 쓴다.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS. 기존 "뉴스에는 쌓이지 않는다" 테스트는 그대로 통과해야 한다.
- [ ] **Step 5:** `git commit -m "feat: 감독 대사를 소식함에 보관"`

### Task 5: 기록 화면의 능력치 변화

**Files:**
- Modify: `src/career/world.ts` (`SeasonLine`, `MyState`, `createWorld`), `src/career/career.ts` (시즌 종료의 `me.seasons.push`), `src/ui/format.ts`, `src/ui/screens/records.ts`
- Test: `tests/ui/format.test.ts`, `tests/career/career.test.ts`

**Interfaces:**
- Produces: `myRatings(world): Partial<Record<Rating, number>>` (`world.ts`) — 투수는 `pitch`, 야수는 `bat`의 복사본.
- `SeasonLine.ratings?` — 시즌 종료 시점(성장 전)의 `myRatings`.
- `MyState.startRatings?` — `createWorld`가 입단 때의 `myRatings`를 넣는다.
- Produces: `ratingRows(world): [label: string, now: number, vsLast: string, vsStart: string][]` — 차이는 `+3`, `-2`, `0`, 기준이 없으면 `-`. `vsLast`의 기준은 `me.seasons.at(-1)?.ratings`, `vsStart`는 `me.startRatings`.

- [ ] **Step 1: 실패하는 테스트**

```typescript
test('ratingRows: 입단·지난 시즌 대비 차이, 기준이 없으면 -', () => {
  const w = newWorld(1), me = w.players[w.me.playerId]
  expect(ratingRows(w)[0].slice(2)).toEqual(['-', '0'])
  me.bat.contact += 3
  w.me.seasons = [{ year: 2027, teamId: w.me.teamId, level: 'A', stat: emptyStat(), ratings: { contact: me.bat.contact + 2 } }]
  expect(ratingRows(w)[0]).toEqual(['컨택', me.bat.contact, '-2', '+3'])
  delete w.me.startRatings
  expect(ratingRows(w)[0][3]).toBe('-')
})
```

`career.test.ts`: 시즌을 끝까지 돌려 `me.seasons`를 확인하는 기존 테스트에 `expect(w.me.seasons.at(-1)!.ratings).toBeDefined()` 한 줄을 더한다.

- [ ] **Step 2:** `npx vitest run tests/ui/format.test.ts tests/career/career.test.ts` → FAIL.
- [ ] **Step 3:** 구현한다. `records.ts`의 능력치 표 머리글은 `['능력치', '값', '지난 시즌 대비', '입단 대비']`.
- [ ] **Step 4:** `npm test`, `npm run build` → PASS.
- [ ] **Step 5:** `git commit -m "feat: 능력치 변화 표시"`

### Task 6: 시작 화면에서 설정 열기

**Files:**
- Modify: `src/ui/screens/start.ts`, `src/ui/app.ts` (`render`), `src/ui/screens/settings.ts`

월드 없이 그리는 화면 분기뿐이라 단위 테스트(node 환경, DOM 없음)는 두지 않고 브라우저로 확인한다.

- [ ] **Step 1:** 시작 화면에 `설정` 버튼(`ctx.go('settings')`). `render`는 월드가 없어도 `settings`를 그리고, 탭 막대는 월드가 있을 때만 그린다.
- [ ] **Step 2:** `renderSettings`는 `ctx.world`가 없으면 "지금 저장"·"파일로 내보내기"를 뺀다. "파일 불러오기", "처음 화면으로", LLM 설정은 그대로.
- [ ] **Step 3:** `npm test`, `npm run build` → PASS. 브라우저에서 새 탭 → 설정 → LLM 설정 저장 → 처음 화면으로 → 새 게임까지, 그리고 게임 중 설정 탭이 이전과 같은지 확인한다. 콘솔 오류가 없어야 한다.
- [ ] **Step 4:** `git commit -m "feat: 시작 화면에서 설정 열기"`
