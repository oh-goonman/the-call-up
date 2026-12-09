# 계획 1: 기반과 경기 엔진 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 브라우저·LLM 없이 Vitest로 검증되는 경기 시뮬레이션 라이브러리를 만든다: 시드 랜덤, MLB 30개 팀 데이터, 선수 생성(플레이스타일 3축), 날씨, 타석 3단계 계산, 작전 계획을 따르는 한 경기 시뮬레이션, 리그 평균 맞추기.

**Architecture:** `src/sim/`과 `src/career/generate.ts`는 순수 TypeScript 모듈이다. DOM·LLM·localStorage를 import하지 않는다. 모든 랜덤은 `Rng` 하나를 인자로 받는다. 숫자 상수(리그 평균, 확률표)는 `src/sim/league.ts` 한 곳에 모으고, Task 9에서 실제 시뮬레이션 결과로 맞춘다.

**Tech Stack:** Vite, TypeScript(strict), Vitest, Node 24. 런타임 의존성 없음.

**Spec:** `docs/superpowers/specs/2026-12-09-baseball-career-design.md` (3~6절, 7절 날씨, 16·17절)

**전체 계획 순서:** 1 기반·경기 엔진(이 문서) → 2 시즌·커리어·저장·화면 → 3 NPC·LLM → 4 명단·이적시장·계약·협상·트레이드·구단 AI → 5 2단계 제도. 각 계획은 앞 계획이 끝난 뒤 따로 작성한다.

## Global Constraints

- 런타임 의존성 0개. 개발 의존성은 `vite`, `typescript`, `vitest`만.
- TypeScript `strict: true`.
- `src/sim/**`, `src/career/**`는 `document`, `window`, `localStorage`, `fetch`, `src/llm/**`, `src/ui/**`를 참조하지 않는다.
- 모든 랜덤은 `Rng`를 통해서만. `Math.random()` 금지.
- 능력치는 정수 1~99, 50 = MLB 평균.
- 화면에 나오는 문자열은 한국어. 팀 이름은 실제 MLB 팀 이름, 마이너 팀은 `LA 다저스 산하 AAA` 형식(실제 마이너 구단명 금지).
- 리그 평균 상수는 기억에 의존한 값이다: 타율 .245, 경기당 실점 4.1(실책 없음 → 리그 평균자책점 기준), 삼진율 22%, BABIP .290, 팀당 경기당 도루 0.7, 도루 성공률 78%.
- 2023년 이후 MLB 규칙을 따른다: 지명타자(투수는 타격하지 않음), 정규시즌 연장 10회부터 2루 자동 주자, 포스트시즌은 자동 주자 없음.

## Review Focus

1. 연장전이 끝나지 않거나 동점으로 끝나는 경기 → 모든 경기는 승자가 있어야 한다. Task 8에 1,000경기 종료 테스트.
2. 불펜이 바닥나거나 벤치가 빈 팀 → 마지막 투수가 계속 던지고, 대타 조건이 와도 교체하지 않으며 경기는 정상 종료. Task 8에 빈 불펜·빈 벤치 테스트.
3. 스타일·신체·편차가 겹쳐 능력치가 1~99를 벗어나거나 타구 분포가 음수가 되는 선수 → 생성 결과는 항상 범위 안. Task 4에 극단 입력 테스트.
4. 저장했던 랜덤 상태에서 이어서 돌렸을 때 다른 결과 → 같은 상태면 같은 수열. Task 1에 상태 복원 테스트(계획 2의 저장이 의존).
5. LLM이 만든 엉터리 작전 계획(범위 밖 숫자, 없는 선수, 같은 선수 중복) → `validatePlan`이 거부하고 기본 계획을 쓴다. Task 7에 테스트.

## 파일 구조

```
package.json, tsconfig.json, vite.config.ts, index.html
src/main.ts                  "준비 중" 표시만(화면은 계획 2)
src/sim/rng.ts               Rng
src/sim/types.ts             능력치·선수·스타일·경기 타입
src/sim/styles.ts            25개 플레이스타일 효과 표
src/sim/league.ts            리그 평균, 확률표, 조정 상수
src/sim/weather.ts           날씨 생성과 홈런 보정
src/sim/pa.ts                타석 3단계
src/sim/plan.ts              작전 계획 타입, 기본 계획, 검증
src/sim/game.ts              한 경기
src/data/teams.ts            30개 팀, 레벨, 산하 팀 이름
src/data/names.ts            국적별 이름 목록
src/career/generate.ts       선수 생성, 내 선수 생성
tests/sim/*.test.ts, tests/data/*.test.ts, tests/career/*.test.ts
```

---

### Task 1: 프로젝트 뼈대와 Rng

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.ts`, `.gitignore`
- Create: `src/sim/rng.ts`
- Test: `tests/sim/rng.test.ts`

**Interfaces:**
- Produces:
  - `type Rng = { next(): number; getState(): number }` — `next()`는 [0,1)
  - `createRng(seed: number): Rng`
  - `rngFromState(state: number): Rng`
  - `randInt(rng: Rng, min: number, max: number): number` (양끝 포함)
  - `pick<T>(rng: Rng, items: readonly T[]): T`
  - `pickWeighted<T extends string>(rng: Rng, weights: Record<T, number>): T`
  - `normal(rng: Rng, mean: number, sd: number): number`

- [ ] **Step 1: 뼈대 만들기**

`npm create vite@latest . -- --template vanilla-ts`로 만들지 말고 직접 작성한다(템플릿의 예제 파일이 섞이지 않게). `package.json` 스크립트: `"dev": "vite"`, `"build": "tsc --noEmit && vite build"`, `"test": "vitest run"`. `npm i -D vite typescript vitest`. `tsconfig.json`: `strict`, `target: ES2022`, `module: ESNext`, `moduleResolution: bundler`, `include: ["src", "tests"]`. `vite.config.ts`의 `test.include`는 `tests/**/*.test.ts`. `src/main.ts`는 `#app`에 `준비 중`을 쓴다. `.gitignore`: `node_modules`, `dist`.

- [ ] **Step 2: 실패하는 테스트 작성**

```ts
// tests/sim/rng.test.ts
test('같은 시드는 같은 수열', () => {
  const a = createRng(42), b = createRng(42)
  expect([a.next(), a.next(), a.next()]).toEqual([b.next(), b.next(), b.next()])
})
test('다른 시드는 다른 수열', () => {
  expect(createRng(1).next()).not.toBe(createRng(2).next())
})
test('상태에서 복원하면 이어지는 수열이 같다', () => {
  const a = createRng(7); a.next(); a.next()
  const b = rngFromState(a.getState())
  expect([a.next(), a.next()]).toEqual([b.next(), b.next()])
})
test('randInt는 양끝 포함, pickWeighted는 가중치 0인 항목을 고르지 않는다', () => {
  const r = createRng(3)
  const ints = new Set(Array.from({ length: 2000 }, () => randInt(r, 1, 3)))
  expect([...ints].sort()).toEqual([1, 2, 3])
  for (let i = 0; i < 500; i++) expect(pickWeighted(r, { a: 1, b: 0 })).toBe('a')
})
test('normal의 평균과 표준편차', () => {
  const r = createRng(5)
  const xs = Array.from({ length: 20000 }, () => normal(r, 50, 7))
  const m = xs.reduce((s, x) => s + x, 0) / xs.length
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length)
  expect(m).toBeCloseTo(50, 0); expect(sd).toBeGreaterThan(6.5); expect(sd).toBeLessThan(7.5)
})
```

- [ ] **Step 3: 실패 확인** — `npx vitest run tests/sim/rng.test.ts` → FAIL (모듈 없음)

- [ ] **Step 4: `src/sim/rng.ts` 구현** — mulberry32. 상태는 uint32 하나라 `getState()`가 그 값을 돌려준다. `normal`은 Box-Muller.

- [ ] **Step 5: 통과 확인** — 같은 명령 → PASS. `npm run build`도 오류 없이 끝나야 한다.

- [ ] **Step 6: 커밋**

```bash
git add -A
git commit -m "feat: 프로젝트 뼈대와 시드 랜덤"
```

---

### Task 2: 팀 데이터와 이름 목록

**Files:**
- Create: `src/data/teams.ts`, `src/data/names.ts`
- Test: `tests/data/teams.test.ts`

**Interfaces:**
- Produces:
  - `type Level = 'ROK' | 'A' | 'A+' | 'AA' | 'AAA' | 'MLB'`
  - `const LEVELS: readonly Level[]` (낮은 순)
  - `const LEVEL_NAME_KO: Record<Exclude<Level,'MLB'>, string>` = `{ ROK: '루키', A: '싱글A', 'A+': '하이A', AA: '더블A', AAA: '트리플A' }`
  - `type Roof = 'open' | 'retractable' | 'dome'`, `type Climate = 'cold' | 'mild' | 'hot'`
  - `type Team = { id: string; nameKo: string; league: 'AL' | 'NL'; division: 'East' | 'Central' | 'West'; roof: Roof; climate: Climate }`
  - `const TEAMS: readonly Team[]`
  - `teamDisplayName(teamId: string, level: Level): string` — MLB면 `nameKo`, 아니면 `${nameKo} 산하 ${표기}`. 표기: AAA→`AAA`, AA→`AA`, A+→`하이A`, A→`싱글A`, ROK→`루키`
  - `type Nationality = 'USA' | 'DOM' | 'VEN' | 'CUB' | 'MEX' | 'PUR' | 'CAN' | 'PAN' | 'COL' | 'KOR' | 'JPN'`
  - `const NATIONALITY_WEIGHTS: Record<Nationality, number>` (생성 선수용: USA 70, DOM 11, VEN 8, 나머지 합 11)
  - `const NAMES: Record<Nationality, { first: readonly string[]; last: readonly string[] }>` (한국어 표기, 국적마다 각 10개 이상)

**팀 데이터(그대로 사용):**

| id | nameKo | 리그·지구 | roof | climate |
|---|---|---|---|---|
| BAL | 볼티모어 오리올스 | AL East | open | mild |
| BOS | 보스턴 레드삭스 | AL East | open | cold |
| NYY | 뉴욕 양키스 | AL East | open | cold |
| TB | 탬파베이 레이스 | AL East | dome | hot |
| TOR | 토론토 블루제이스 | AL East | retractable | cold |
| CWS | 시카고 화이트삭스 | AL Central | open | cold |
| CLE | 클리블랜드 가디언스 | AL Central | open | cold |
| DET | 디트로이트 타이거스 | AL Central | open | cold |
| KC | 캔자스시티 로열스 | AL Central | open | mild |
| MIN | 미네소타 트윈스 | AL Central | open | cold |
| ATH | 애슬레틱스 | AL West | open | hot |
| HOU | 휴스턴 애스트로스 | AL West | retractable | hot |
| LAA | LA 에인절스 | AL West | open | hot |
| SEA | 시애틀 매리너스 | AL West | retractable | mild |
| TEX | 텍사스 레인저스 | AL West | retractable | hot |
| ATL | 애틀랜타 브레이브스 | NL East | open | hot |
| MIA | 마이애미 말린스 | NL East | retractable | hot |
| NYM | 뉴욕 메츠 | NL East | open | cold |
| PHI | 필라델피아 필리스 | NL East | open | mild |
| WSH | 워싱턴 내셔널스 | NL East | open | mild |
| CHC | 시카고 컵스 | NL Central | open | cold |
| CIN | 신시내티 레즈 | NL Central | open | mild |
| MIL | 밀워키 브루어스 | NL Central | retractable | cold |
| PIT | 피츠버그 파이리츠 | NL Central | open | cold |
| STL | 세인트루이스 카디널스 | NL Central | open | mild |
| ARI | 애리조나 다이아몬드백스 | NL West | retractable | hot |
| COL | 콜로라도 로키스 | NL West | open | mild |
| LAD | LA 다저스 | NL West | open | hot |
| SD | 샌디에이고 파드리스 | NL West | open | mild |
| SF | 샌프란시스코 자이언츠 | NL West | open | mild |

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('30개 팀, 리그별 15, 지구별 5', () => {
  expect(TEAMS).toHaveLength(30)
  expect(TEAMS.filter(t => t.league === 'AL')).toHaveLength(15)
  for (const lg of ['AL', 'NL'] as const) for (const d of ['East', 'Central', 'West'] as const)
    expect(TEAMS.filter(t => t.league === lg && t.division === d)).toHaveLength(5)
  expect(new Set(TEAMS.map(t => t.id)).size).toBe(30)
})
test('산하 팀 표기', () => {
  expect(teamDisplayName('LAD', 'AAA')).toBe('LA 다저스 산하 AAA')
  expect(teamDisplayName('LAD', 'A+')).toBe('LA 다저스 산하 하이A')
  expect(teamDisplayName('LAD', 'A')).toBe('LA 다저스 산하 싱글A')
  expect(teamDisplayName('LAD', 'ROK')).toBe('LA 다저스 산하 루키')
  expect(teamDisplayName('LAD', 'MLB')).toBe('LA 다저스')
})
test('모든 국적에 이름이 10개 이상', () => {
  for (const n of Object.keys(NATIONALITY_WEIGHTS) as Nationality[]) {
    expect(NAMES[n].first.length).toBeGreaterThanOrEqual(10)
    expect(NAMES[n].last.length).toBeGreaterThanOrEqual(10)
  }
})
```

- [ ] **Step 2: 실패 확인** — `npx vitest run tests/data` → FAIL
- [ ] **Step 3: `src/data/teams.ts`, `src/data/names.ts` 작성** — 위 표 그대로. 레벨 표기: AAA→`AAA`, AA→`AA`, A+→`하이A`, A→`싱글A`, ROK→`루키`.
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: 커밋** — `git commit -m "feat: MLB 30개 팀과 국적별 이름"`

---

### Task 3: 선수 타입과 플레이스타일 표

**Files:**
- Create: `src/sim/types.ts`, `src/sim/styles.ts`
- Test: `tests/sim/styles.test.ts`

**Interfaces:**
- Produces (`src/sim/types.ts`):
  - `type BatRating = 'contact' | 'power' | 'eye' | 'speed' | 'fielding' | 'arm'`
  - `type PitchRating = 'velocity' | 'stuff' | 'movement' | 'control' | 'stamina'`
  - `type Position = 'P' | 'C' | '1B' | '2B' | '3B' | 'SS' | 'LF' | 'CF' | 'RF' | 'DH'`
  - `type BattedBallType = 'GB' | 'LD' | 'FB' | 'PU'`
  - `type BattedBallDist = Record<BattedBallType, number> & { pull: number }` (네 비율 합 1, `pull`은 0~1)
  - `type BatterStyles = { s1: 'power' | 'contact' | 'eye' | 'gap'; s2: 'firstPitch' | 'grind' | 'speed' | 'guess'; s3: 'clutch' | 'teamBatting' | 'oppo' | 'calm' }`
  - `type PitcherStyles = { s1: 'power' | 'command' | 'funky' | 'groundball' | 'flyball'; s2: 'aggressive' | 'cat' | 'contact' | 'maxEffort'; s3: 'strikeout' | 'doublePlay' | 'mind' | 'calculated' }`
  - `type FieldPosition = Exclude<Position, 'P' | 'DH'>`
  - `type Player = { id: string; name: string; nationality: Nationality; age: number; heightCm: number; weightKg: number; bats: 'L' | 'R' | 'S'; throws: 'L' | 'R'; position: Position; bat: Record<BatRating, number>; pitch: Record<PitchRating, number> | null; batStyles: BatterStyles; pitchStyles: PitcherStyles | null; dist: BattedBallDist; posSkill: Record<FieldPosition, number> | null }` — 투수는 `pitch`·`pitchStyles`가 있고 `dist`는 허용 타구 분포, `posSkill`은 `null`. 야수는 `pitch`·`pitchStyles`가 `null`이고 `dist`는 자기 타구 분포, `posSkill`은 8개 포지션 숙련도(0~100). 지명타자(`DH`)의 `posSkill`은 1B 기준으로 채운다.
- Produces (`src/sim/styles.ts`):
  - `type PaMods = Partial<{ k: number; bb: number; inPlay: number; hard: number; weak: number; hr: number; hit: number; pitches: number; dp: number; advance: number; sacFly: number; steal: number; tactic: number; ratingDelta: number }>` — `ratingDelta`만 덧셈(능력치 점수), 나머지는 곱셈 배수
  - `type StyleEffect = { nameKo: string; originalKo: string; ratings?: Partial<Record<BatRating | PitchRating, number>>; dist?: Partial<BattedBallDist>; pa?: PaMods; clutch?: PaMods }`
  - `const BATTER_STYLES: { s1: Record<BatterStyles['s1'], StyleEffect>; s2: Record<...>; s3: Record<...> }`, `const PITCHER_STYLES` 같은 모양

**표의 값 규칙(스펙 5절의 ↑↓를 숫자로):**
- `ratings`: 강점 +8, 약점 −8, "약간"은 ±4. 한 스타일의 `ratings` 합은 0. 1축에만 둔다.
- `dist`: 스타일 기준 타구 분포(1축만). 기준값: 평균 GB .43 / LD .21 / FB .27 / PU .09 / pull .40. 뜬공↑는 FB +.06, GB −.06 식으로 ±.03~.08.
- 배수(`pa`, `clutch`): ↑ = 1.10, ↓ = 0.90, "약간" = 1.05/0.95. 모든 배수는 0.85~1.15.
- 이름은 스펙 5절 표의 짧은 이름(`nameKo`)과 괄호 안 원래 이름(`originalKo`).
- 효과가 표의 한 줄에 대응하지 않는 스타일은 아래처럼 처리한다.
  - 변칙파: `pa.weak = 1.20`. 세 번째 대결부터 `weak` 1.05로 떨어지는 처리는 `pa.ts`가 한다(Task 6).
  - 노림수: `StyleEffect`에 배수를 두지 않는다. `pa.ts`가 처리(Task 6).
  - 전력투구: `pa.ratingDelta = 3`, `pa.pitches = 1.15`.
  - 심리전: `clutch.ratingDelta = -4`(상대 타자에게 적용), `clutch.pitches = 1.10`.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
const all = [BATTER_STYLES, PITCHER_STYLES].flatMap(g => [g.s1, g.s2, g.s3]).flatMap(o => Object.values(o))
test('스타일 수: 타자 12, 투수 13', () => {
  expect([BATTER_STYLES.s1, BATTER_STYLES.s2, BATTER_STYLES.s3].map(o => Object.keys(o).length)).toEqual([4, 4, 4])
  expect([PITCHER_STYLES.s1, PITCHER_STYLES.s2, PITCHER_STYLES.s3].map(o => Object.keys(o).length)).toEqual([5, 4, 4])
})
test('1축 능력치 배분 합은 0', () => {
  for (const e of [...Object.values(BATTER_STYLES.s1), ...Object.values(PITCHER_STYLES.s1)])
    expect(Object.values(e.ratings ?? {}).reduce((a, b) => a + b, 0)).toBe(0)
})
test('배수는 0.85~1.15, ratingDelta 제외', () => {
  for (const e of all) for (const m of [e.pa, e.clutch]) for (const [k, v] of Object.entries(m ?? {}))
    if (k !== 'ratingDelta') { expect(v).toBeGreaterThanOrEqual(0.85); expect(v).toBeLessThanOrEqual(1.2) }
})
test('2·3축 스타일은 효과가 비어 있지 않다(노림수 제외)', () => {
  for (const g of [BATTER_STYLES, PITCHER_STYLES]) for (const e of [...Object.values(g.s2), ...Object.values(g.s3)]) {
    if (e.nameKo === '노림수') continue
    expect(Object.keys({ ...e.pa, ...e.clutch }).length).toBeGreaterThan(0)
  }
})
```

(변칙파 `weak` 1.20은 0.85~1.15 규칙의 유일한 예외라 위 테스트 상한을 1.2로 둔다. 장점과 단점이 함께 있는지는 Task 9의 스타일 균형 테스트가 결과로 확인한다.)

- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: `types.ts`, `styles.ts` 작성** — 위 규칙대로 25개 스타일을 채운다. `Nationality`는 `src/data/teams.ts`에서 import.
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: 커밋** — `git commit -m "feat: 선수 타입과 플레이스타일 25종"`

---

### Task 4: 선수 생성

**Files:**
- Create: `src/career/generate.ts`
- Test: `tests/career/generate.test.ts`

**Interfaces:**
- Consumes: `Rng`, `normal`, `pick`, `pickWeighted` (Task 1), `Level`, `NAMES`, `NATIONALITY_WEIGHTS` (Task 2), `Player`, 스타일 표 (Task 3)
- Produces:
  - `const LEVEL_MEAN: Record<Level, number>` = `{ ROK: 30, A: 35, 'A+': 39, AA: 43, AAA: 47, MLB: 52 }`, 표준편차 `RATING_SD = 7`
  - `generatePlayer(rng: Rng, opts: { level: Level; position: Position; mean?: number }): Player` — `mean`이 있으면 `LEVEL_MEAN` 대신 사용(Task 9의 평균 리그용). 국적은 `NATIONALITY_WEIGHTS`, 스타일 3축은 무작위.
  - `type MyPlayerInput = { name: string; position: Position; nationality: Nationality; age: number; heightCm: number; weightKg: number; bats: 'L' | 'R' | 'S'; throws: 'L' | 'R'; batStyles: BatterStyles; pitchStyles: PitcherStyles | null }`
  - `createMyPlayer(rng: Rng, input: MyPlayerInput, level: Level): Player`
  - `clampRating(x: number): number` (반올림 후 1~99)

**생성 규칙:**
- 능력치 = `normal(mean, 7)` + 1축 `ratings` 배분 + 신체 기울기, 마지막에 `clampRating`.
- 신체 기울기(±3 이내): 타자는 BMI가 높을수록 파워↑ 스피드↓(BMI 24 기준, 1당 ±1, 최대 ±3). 투수는 키 188cm 기준 5cm당 구속 +1·제구 −1(최대 ±3).
- 투수(`position === 'P'`)의 `bat`은 평균 25로 생성(지명타자 규칙이라 타석에 서지 않지만 타입은 채운다).
- 타구 분포 = 1축 `dist` 기준값 + 항목마다 `normal(0, 0.02)` 편차를 더하고 ±0.04로 자른 뒤, 0.02 미만은 0.02로 올리고, 네 비율을 합 1로 다시 나눈다. `pull`은 0.2~0.6으로 자른다.
- 내 선수: `mean`은 `LEVEL_MEAN[level]`, 스타일은 입력값, 이름·국적·신체는 입력값.
- 포지션 숙련도(야수만): 주 포지션 100, 아래 인접 표의 값, 나머지는 30. `DH`는 1B를 주 포지션으로 보고 채운다.

| 주 포지션 | 인접 숙련도 |
|---|---|
| C | 1B 50 |
| 1B | 3B 40, LF 40, RF 40 |
| 2B | SS 60, 3B 60, 1B 60 |
| 3B | 1B 70, SS 50, 2B 50 |
| SS | 2B 80, 3B 70 |
| LF | RF 75, CF 50, 1B 40 |
| CF | LF 85, RF 85 |
| RF | LF 75, CF 50, 1B 40 |

  - 생성 선수(내 선수 제외) 중 야수의 10%는 유틸리티 후보로, 무작위 포지션 1~2개의 숙련도를 70~85로 올린다.
  - Produces 추가:
    - `const ADJACENT_SKILL: Record<FieldPosition, Partial<Record<FieldPosition, number>>>` (위 표)
    - `const ELIGIBLE_SKILL = 70`
    - `eligiblePositions(p: Player): FieldPosition[]` — 숙련도 70 이상, 투수는 빈 배열
    - `isUtility(p: Player): boolean` — 가능 포지션 3개 이상이고 내야(1B·2B·3B·SS)와 외야(LF·CF·RF)에 각각 하나 이상

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('능력치는 항상 1~99, 타구 분포 합은 1이고 각 0.02 이상', () => {
  const r = createRng(1)
  for (let i = 0; i < 2000; i++) {
    const p = generatePlayer(r, { level: pick(r, LEVELS), position: pick(r, ['P', 'C', 'SS', 'CF', 'DH'] as const) })
    for (const v of [...Object.values(p.bat), ...Object.values(p.pitch ?? {})]) { expect(v).toBeGreaterThanOrEqual(1); expect(v).toBeLessThanOrEqual(99) }
    const { GB, LD, FB, PU } = p.dist
    expect(GB + LD + FB + PU).toBeCloseTo(1, 6)
    for (const x of [GB, LD, FB, PU]) expect(x).toBeGreaterThanOrEqual(0.02 - 1e-9)
  }
})
test('극단 신체 입력도 범위 안', () => {
  const r = createRng(2)
  const base: MyPlayerInput = { name: '테스트', position: 'P', nationality: 'KOR', age: 18, heightCm: 230, weightKg: 160, bats: 'R', throws: 'R',
    batStyles: { s1: 'power', s2: 'grind', s3: 'clutch' }, pitchStyles: { s1: 'power', s2: 'maxEffort', s3: 'strikeout' } }
  const p = createMyPlayer(r, base, 'MLB')
  for (const v of Object.values(p.pitch!)) { expect(v).toBeGreaterThanOrEqual(1); expect(v).toBeLessThanOrEqual(99) }
})
test('포지션 숙련도: 유격수는 SS 100, 2B 80, C 30. 투수는 null', () => {
  const r = createRng(5)
  const ss = generatePlayer(r, { level: 'AA', position: 'SS' })
  expect(ss.posSkill).toMatchObject({ SS: 100, '2B': 80, '3B': 70, C: 30 })
  expect(generatePlayer(r, { level: 'AA', position: 'P' }).posSkill).toBeNull()
  expect(generatePlayer(r, { level: 'AA', position: 'DH' }).posSkill?.['1B']).toBe(100)
})
test('가능 포지션과 유틸리티 판정', () => {
  const r = createRng(6)
  const base = generatePlayer(r, { level: 'AA', position: 'SS' })
  const skill = (s: Partial<Record<FieldPosition, number>>) => ({ ...base, posSkill: { C: 30, '1B': 30, '2B': 30, '3B': 30, SS: 100, LF: 30, CF: 30, RF: 30, ...s } })
  expect(eligiblePositions(skill({ '2B': 70, '3B': 69 })).sort()).toEqual(['2B', 'SS'])
  expect(isUtility(skill({ '2B': 80, '3B': 80 }))).toBe(false)          // 3개지만 내야만
  expect(isUtility(skill({ '2B': 80, CF: 75 }))).toBe(true)              // 내야 2 + 외야 1
  expect(eligiblePositions(generatePlayer(r, { level: 'AA', position: 'P' }))).toEqual([])
})
test('생성 야수 중 일부는 유틸리티', () => {
  const r = createRng(7)
  const n = Array.from({ length: 2000 }, () => generatePlayer(r, { level: 'MLB', position: pick(r, ['2B', 'SS', '3B', 'LF', 'CF'] as const) })).filter(isUtility).length
  expect(n).toBeGreaterThan(20); expect(n).toBeLessThan(300)
})
test('레벨이 높을수록 평균 능력치가 높다', () => {
  const r = createRng(3)
  const avg = (lv: Level) => { let s = 0; for (let i = 0; i < 300; i++) s += generatePlayer(r, { level: lv, position: 'SS' }).bat.contact; return s / 300 }
  expect(avg('ROK')).toBeLessThan(avg('AA')); expect(avg('AA')).toBeLessThan(avg('MLB'))
})
test('스타일 방향: 장타형은 컨택형보다 파워가 높고 뜬공이 많다', () => {
  const r = createRng(4)
  const mk = (s1: BatterStyles['s1']) => createMyPlayer(r, { name: 'a', position: '1B', nationality: 'USA', age: 22, heightCm: 185, weightKg: 85, bats: 'R', throws: 'R', batStyles: { s1, s2: 'firstPitch', s3: 'calm' }, pitchStyles: null }, 'AA')
  let dp = 0, dfb = 0
  for (let i = 0; i < 300; i++) { const a = mk('power'), b = mk('contact'); dp += a.bat.power - b.bat.power; dfb += a.dist.FB - b.dist.FB }
  expect(dp).toBeGreaterThan(0); expect(dfb).toBeGreaterThan(0)
})
```

- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: `src/career/generate.ts` 구현** — 위 규칙. `id`는 `rng`로 만든 36진수 문자열 8자리.
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: 커밋** — `git commit -m "feat: 선수 생성과 내 선수 생성"`

---

### Task 5: 날씨

**Files:**
- Create: `src/sim/weather.ts`
- Test: `tests/sim/weather.test.ts`

**Interfaces:**
- Consumes: `Rng`, `normal` (Task 1), `Team` (Task 2)
- Produces:
  - `type Weather = { tempC: number; windOut: number; rain: boolean; indoor: boolean }` — `windOut`은 −1(안으로)~1(밖으로)
  - `rollWeather(rng: Rng, team: Team, month: number): Weather` — `month`는 3~11
  - `hrMultiplier(w: Weather): number`

**규칙:**
- `dome`·`retractable`: `{ tempC: 22, windOut: 0, rain: false, indoor: true }`(rng를 소비하지 않는다).
- `open`: 기온 평균 = 월별 기준(3월 8, 4월 11, 5월 16, 6월 22, 7월 25, 8월 24, 9월 20, 10월 13, 11월 9) + 기후 보정(cold 0, mild +3, hot +7), 표준편차 4. `windOut`은 −1~1 균등. `rain`은 확률 0.06.
- `hrMultiplier = 1 + 0.01 × (tempC − 22) + 0.10 × windOut`, `indoor`면 1.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
const team = (roof: Roof): Team => ({ id: 'X', nameKo: 'x', league: 'AL', division: 'East', roof, climate: 'hot' })
test('지붕 구장은 비·바람·보정 없음', () => {
  const r = createRng(1)
  for (const roof of ['dome', 'retractable'] as const) for (let i = 0; i < 100; i++) {
    const w = rollWeather(r, team(roof), 7)
    expect(w.rain).toBe(false); expect(hrMultiplier(w)).toBe(1)
  }
})
test('개방 구장은 비가 가끔 온다', () => {
  const r = createRng(2)
  const rains = Array.from({ length: 5000 }, () => rollWeather(r, team('open'), 5).rain).filter(Boolean).length
  expect(rains / 5000).toBeGreaterThan(0.04); expect(rains / 5000).toBeLessThan(0.08)
})
test('덥고 바람이 밖으로 불면 홈런 보정이 커진다', () => {
  const base = { rain: false, indoor: false }
  expect(hrMultiplier({ ...base, tempC: 32, windOut: 1 })).toBeGreaterThan(hrMultiplier({ ...base, tempC: 10, windOut: -1 }))
})
```

- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: 커밋** — `git commit -m "feat: 날씨와 홈런 보정"`

---

### Task 6: 타석 3단계

**Files:**
- Create: `src/sim/league.ts`, `src/sim/pa.ts`
- Test: `tests/sim/pa.test.ts`

**Interfaces:**
- Consumes: Task 1, 3, 5
- Produces (`league.ts`, 모든 값은 Task 9에서 조정):
  - `LEAGUE = { k: 0.22, bb: 0.085, hbp: 0.011, dist: { GB: .43, LD: .21, FB: .27, PU: .09 }, quality: { weak: .35, medium: .35, hard: .22, barrel: .08 } }`
  - `RATING_BETA = 1.0` — 능력치→오즈 변환 기울기
  - `HIT_TABLE: Record<BattedBallType, Record<Quality, { hit: number; xbh: number; triple: number; hr: number }>>` — 안타 확률, 안타 중 2루타 이상 비율, 장타 중 3루타 비율, 홈런 확률(안타와 별도로 먼저 판정)
  - `PITCHES_BY_OUTCOME = { K: 4.8, BB: 5.7, HBP: 3.0, BIP: 3.4 }`
- Produces (`pa.ts`):
  - `type Quality = 'weak' | 'medium' | 'hard' | 'barrel'`
  - `type PaOutcome = 'K' | 'BB' | 'HBP' | '1B' | '2B' | '3B' | 'HR' | 'OUT'`
  - `type PaContext = { batter: Player; pitcher: Player; defenseFielding: number; weather: Weather; clutch: boolean; timesFaced: number; guessTarget: PitcherStyles['s1'] | null; postseason: boolean }`
  - `type PaResult = { outcome: PaOutcome; bbType: BattedBallType | null; quality: Quality | null; pitches: number }`
  - `ratingToOdds(rating: number, leagueRate: number): number` — `leagueOdds × exp(RATING_BETA × (rating − 50) / 50)`
  - `log5(batterOdds: number, pitcherOdds: number, leagueRate: number): number` — 결합 오즈 `bo × po / lo`를 확률로 바꿔 돌려준다
  - `resolvePa(ctx: PaContext, rng: Rng): PaResult`

**`HIT_TABLE` 시작값:**

| | weak | medium | hard | barrel |
|---|---|---|---|---|
| GB | hit .12, xbh .02 | hit .22, xbh .05 | hit .45, xbh .10 | hit .55, xbh .15 |
| LD | hit .45, xbh .15 | hit .62, xbh .25 | hit .72, xbh .35, hr .03 | hit .75, xbh .45, hr .15 |
| FB | hit .05, xbh .10 | hit .10, xbh .30, hr .02 | hit .15, xbh .60, hr .15 | hit .20, xbh .80, hr .55 |
| PU | hit .02 | hit .02 | hit .03 | hit .03 |

`triple`은 모든 칸 0.05. 비어 있는 `hr`·`xbh`는 0.

**계산 순서:**
1. 유효 능력치: 각 능력치 + 2축 `pa.ratingDelta` + (clutch면 3축 `clutch.ratingDelta`). 전력투구는 `postseason`이면 추가 +3. 심리전 투수의 `clutch.ratingDelta`는 타자 능력치에 더한다.
2. 1단계: 삼진 확률 = `log5(ratingToOdds(100 − contact, LEAGUE.k), ratingToOdds((stuff + velocity) / 2, LEAGUE.k), LEAGUE.k)` × 스타일 `k` 배수들. 볼넷 확률 = `log5(ratingToOdds(eye, LEAGUE.bb), ratingToOdds(100 − control, LEAGUE.bb), LEAGUE.bb)` × `bb` 배수. 몸에 맞는 볼 = `LEAGUE.hbp`. 나머지는 인플레이(`inPlay` 배수는 K·BB를 그만큼 줄이는 방식으로 적용).
3. 2단계: 타구 종류 = 타자 `dist` × 투수 `dist` ÷ `LEAGUE.dist`, 정규화.
4. 3단계: 품질 분포 = `LEAGUE.quality`에서 hard·barrel을 `exp((power − (stuff+movement)/2) / 50)`배, weak를 그 역수배 한 뒤 스타일 `hard`·`weak` 배수를 곱하고 정규화. 변칙파는 `timesFaced >= 3`이면 `weak` 배수 1.05.
5. 노림수: `guessTarget === 투수 s1`이면 `hard`·`barrel` ×1.25, 아니면 ×0.92.
6. 결과: 먼저 `hr × hrMultiplier(weather) × 스타일 hr 배수`로 홈런 판정 → 아니면 `hit × (1 − 0.003 × (defenseFielding − 50)) × 스타일 hit 배수`로 안타 판정 → 안타면 `xbh`, `triple`로 종류. 스피드 60 이상 타자의 GB weak/medium 안타 확률은 `+ (speed − 60) × 0.004`(내야안타).
7. 투구 수: `PITCHES_BY_OUTCOME` × 양쪽 `pitches` 배수, 반올림, 최소 1.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
const avgBatter = (s: Partial<BatterStyles> = {}) => ({ ...generatePlayer(createRng(9), { level: 'MLB', position: '1B', mean: 50 }),
  bat: { contact: 50, power: 50, eye: 50, speed: 50, fielding: 50, arm: 50 },
  batStyles: { s1: 'gap', s2: 'firstPitch', s3: 'calm', ...s } as BatterStyles })
const avgPitcher = () => ({ ...generatePlayer(createRng(8), { level: 'MLB', position: 'P', mean: 50 }),
  pitch: { velocity: 50, stuff: 50, movement: 50, control: 50, stamina: 50 } })
const ctx = (b: Player, p: Player): PaContext => ({ batter: b, pitcher: p, defenseFielding: 50,
  weather: { tempC: 22, windOut: 0, rain: false, indoor: true }, clutch: false, timesFaced: 1, guessTarget: null, postseason: false })
const run = (c: PaContext, n = 20000, seed = 1) => { const r = createRng(seed); return Array.from({ length: n }, () => resolvePa(c, r)) }
const rate = (rs: PaResult[], f: (x: PaResult) => boolean) => rs.filter(f).length / rs.length

test('같은 시드 같은 결과', () => {
  expect(run(ctx(avgBatter(), avgPitcher()), 200, 5)).toEqual(run(ctx(avgBatter(), avgPitcher()), 200, 5))
})
test('평균 대 평균의 삼진율은 리그 평균 근처', () => {
  const k = rate(run(ctx(avgBatter(), avgPitcher())), x => x.outcome === 'K')
  expect(k).toBeGreaterThan(0.18); expect(k).toBeLessThan(0.26)
})
test('컨택이 높으면 삼진이 줄고, 구위가 높으면 삼진이 는다', () => {
  const hiC = avgBatter(); hiC.bat.contact = 80
  const hiS = avgPitcher(); hiS.pitch!.stuff = 80
  const base = rate(run(ctx(avgBatter(), avgPitcher())), x => x.outcome === 'K')
  expect(rate(run(ctx(hiC, avgPitcher())), x => x.outcome === 'K')).toBeLessThan(base)
  expect(rate(run(ctx(avgBatter(), hiS)), x => x.outcome === 'K')).toBeGreaterThan(base)
})
test('실내가 아니면 더울수록 홈런이 많다', () => {
  const hot = { ...ctx(avgBatter(), avgPitcher()), weather: { tempC: 35, windOut: 1, rain: false, indoor: false } }
  const cold = { ...ctx(avgBatter(), avgPitcher()), weather: { tempC: 5, windOut: -1, rain: false, indoor: false } }
  expect(rate(run(hot), x => x.outcome === 'HR')).toBeGreaterThan(rate(run(cold), x => x.outcome === 'HR'))
})
test('투구 수 평균은 3.6~4.2', () => {
  const rs = run(ctx(avgBatter(), avgPitcher()))
  const m = rs.reduce((s, x) => s + x.pitches, 0) / rs.length
  expect(m).toBeGreaterThan(3.6); expect(m).toBeLessThan(4.2)
})
```

- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: `league.ts`, `pa.ts` 구현** — 위 계산 순서. 스타일 배수는 타자 s1·s2와 투수 s1·s2의 `pa`, clutch면 양쪽 s3의 `clutch`를 모두 곱한다.
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: 커밋** — `git commit -m "feat: 타석 3단계 계산"`

---

### Task 7: 작전 계획

**Files:**
- Create: `src/sim/plan.ts`
- Test: `tests/sim/plan.test.ts`

**Interfaces:**
- Consumes: `Player` (Task 3)
- Produces:
  - `type GamePlan = { stealAggression: number; buntPolicy: 'none' | 'lateClose' | 'aggressive'; buntBatterIds: string[]; hitAndRunAggression: number; starterPitchLimit: number; starterRunLimit: number; closerId: string | null; setupIds: string[]; longReliefIds: string[]; bullpenOrder: string[]; pinch: { fromInning: number; maxRunDiff: number; hitterIds: string[]; runnerIds: string[]; defenseSubs: { outId: string; inId: string }[] } }`
  - `type PlanRoster = { lineupIds: string[]; benchIds: string[]; availableRelieverIds: string[] }`
  - `defaultPlan(roster: PlanRoster, players: Map<string, Player>): GamePlan`
  - `validatePlan(raw: unknown, roster: PlanRoster): GamePlan | null`

**검증 규칙(스펙 6절):**
- `stealAggression`, `hitAndRunAggression`: 정수 0~100
- `buntPolicy`: 세 값 중 하나. `buntBatterIds` ⊂ `lineupIds`
- `starterPitchLimit` 60~130, `starterRunLimit` 1~8
- `closerId`, `setupIds`, `longReliefIds`, `bullpenOrder` ⊂ `availableRelieverIds`, 각 배열 안 중복 없음, 마무리는 셋업·롱릴리프와 겹치지 않음
- `pinch.fromInning` 1~9, `pinch.maxRunDiff` 0~10, `hitterIds`·`runnerIds` ⊂ `benchIds`, `defenseSubs`의 `outId` ⊂ `lineupIds`, `inId` ⊂ `benchIds`, `inId` 중복 없음
- 하나라도 어기면 `null`. 필드가 빠져도 `null`.

**기본 계획:** 도루 40, 번트 `lateClose`(대상 없음), 히트앤드런 30, 투구 수 100, 실점 5, 불펜은 `availableRelieverIds`를 (stuff+control)/2 내림차순으로 정렬해 1위 마무리, 2·3위 셋업, 마지막 1명 롱릴리프, 순서는 정렬 순. 대타는 7회부터 점수 차 3 이내, 벤치를 (contact+power)/2 내림차순, 대주자는 벤치 스피드 상위 1명, 대수비 없음.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
const roster: PlanRoster = { lineupIds: ['a', 'b'], benchIds: ['c', 'd'], availableRelieverIds: ['r1', 'r2', 'r3', 'r4'] }
const r0 = createRng(1)
const players = new Map<string, Player>([
  ...['a', 'b', 'c', 'd'].map(id => [id, { ...generatePlayer(r0, { level: 'MLB', position: 'SS' }), id }] as const),
  ...['r1', 'r2', 'r3', 'r4'].map(id => [id, { ...generatePlayer(r0, { level: 'MLB', position: 'P' }), id }] as const),
])
test('기본 계획은 검증을 통과한다', () => {
  expect(validatePlan(defaultPlan(roster, players), roster)).not.toBeNull()
})
test.each([
  ['범위 밖 투구 수', { starterPitchLimit: 200 }],
  ['없는 대타', { pinch: { ...defaultPlan(roster, players).pinch, hitterIds: ['zzz'] } }],
  ['마무리가 셋업과 중복', { closerId: 'r1', setupIds: ['r1'] }],
  ['잘못된 번트 방침', { buntPolicy: 'always' }],
  ['불펜 순서 중복', { bullpenOrder: ['r1', 'r1'] }],
])('거부: %s', (_, patch) => {
  expect(validatePlan({ ...defaultPlan(roster, players), ...patch }, roster)).toBeNull()
})
test('객체가 아니거나 필드가 빠지면 거부', () => {
  expect(validatePlan('plan', roster)).toBeNull()
  const { closerId, ...rest } = defaultPlan(roster, players)
  expect(validatePlan(rest, roster)).toBeNull()
})
```

- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: 구현** — 검증은 손으로 작성한 타입 가드(스키마 라이브러리 추가 금지).
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: 커밋** — `git commit -m "feat: 경기 작전 계획과 검증"`

---

### Task 8: 한 경기 시뮬레이션

**Files:**
- Create: `src/sim/game.ts`
- Test: `tests/sim/game.test.ts`

**Interfaces:**
- Consumes: Task 1, 3, 5, 6, 7
- Produces:
  - `type LineupSpot = { player: Player; position: Exclude<Position, 'P'> }`
  - `type TeamGameSide = { teamId: string; lineup: LineupSpot[]; bench: Player[]; startingPitcher: Player; bullpen: Player[]; plan: GamePlan }` — `lineup` 9명, 지명타자 포함
  - `type GameInput = { home: TeamGameSide; away: TeamGameSide; weather: Weather; postseason: boolean; condition?: Record<string, number> }` — `condition`은 선수별 그날 능력치 가감(계획 2에서 사용)
  - `type BattingLine = { pa: number; ab: number; h: number; d: number; t: number; hr: number; r: number; rbi: number; bb: number; hbp: number; k: number; sb: number; cs: number; sh: number; sf: number }`
  - `type PitchingLine = { outs: number; h: number; r: number; bb: number; k: number; hr: number; pitches: number; bf: number }`
  - `type GameResult = { homeRuns: number; awayRuns: number; innings: number; batting: Record<string, BattingLine>; pitching: Record<string, PitchingLine>; fieldingChances: Record<string, number> }`
  - `simulateGame(input: GameInput, rng: Rng): GameResult`
  - `effectiveFielding(p: Player, pos: Exclude<Position, 'P'>): number` — `DH`면 0(수비에 서지 않음), 아니면 `bat.fielding × posSkill[pos] / 100`, 반올림. `posSkill`이 `null`이면 `bat.fielding × 0.3`.

**규칙(시작 상수는 `league.ts`에 추가, Task 9에서 조정):**
- 9회, 홈팀이 9회 초 종료 시 앞서면 9회 말 생략, 끝내기 시 즉시 종료.
- 연장: `postseason`이 아니면 10회부터 매 이닝 직전 타자를 2루 주자로 둔다. 연장 이닝 수 제한 없음.
- 실책 없음(모든 실점 = 자책).
- 주자 진루:
  - 1루타: 2루 주자 득점 0.60, 1루 주자 3루행 0.28
  - 2루타: 1루 주자 득점 0.42
  - 3루타·홈런: 모든 주자 득점
  - 볼넷·몸에 맞는 볼: 밀어내기만
  - 각 확률에 `(주자 speed − 50) × 0.004`와 스타일 `advance` 배수(기동력)를 적용
- 범타:
  - 땅볼 아웃, 1루 주자 있음, 2아웃 미만: 병살 0.40 × 투수 3축 `dp` 배수(clutch일 때) × 타자 팀배팅 `dp` 배수 × `(1 − (타자 speed − 50) × 0.006)`
  - 뜬공 아웃, 3루 주자 있음, 2아웃 미만: 희생플라이 0.70 × `sacFly` 배수
  - 땅볼 아웃, 2루 주자 있음: 3루 진루 0.50 × `advance` 배수
- 도루(타석 전, 1루 주자만 있고 2루가 비었을 때): 시도 확률 `0.03 + plan.stealAggression / 100 × 0.10 + (speed − 50) / 50 × 0.05`에 기동력 `steal` 배수. 성공 확률은 `0.78 + (주자 speed − 포수 arm) × 0.006`을 0.5~0.95로 자른다.
- 번트(타석 전): `buntPolicy`가 `aggressive`이거나, `lateClose`이고 7회 이후 2점 차 이내일 때. 조건은 무사 또는 1사, 주자 1루 또는 1·2루, 타자가 `buntBatterIds`에 있거나 (contact+power)/2 < 40. 결과: 성공 0.70(타자 아웃, 주자 진루), 실패 0.25(타자 아웃, 주자 그대로), 병살 0.05. 기동력 타자는 `tactic` 배수로 성공 확률 증가.
- 히트앤드런(타석 전, 주자 1루만, 2아웃 미만, 타자 contact ≥ 55): 시도 확률 `plan.hitAndRunAggression / 100 × 0.15`. 그 타석이 삼진이면 주자는 도루 판정을 받고, 인플레이 안타면 주자가 한 베이스 더 간다. 땅볼 아웃이면 병살이 없다.
- 투수 교체(타석 전): 선발은 투구 수 ≥ `starterPitchLimit` 또는 실점 ≥ `starterRunLimit`이면 교체. 구원은 한 투수가 투구 수 30을 넘으면 교체. 9회 이후 3점 차 이내 리드면 `closerId`, 7·8회 리드면 `setupIds` 순서, 그 밖에는 `bullpenOrder` 순서로 아직 안 던진 투수. 남은 투수가 없으면 현재 투수가 계속 던진다. 투수 체력: 선발 투구 수 한계는 `min(plan.starterPitchLimit, 70 + stamina × 0.5)`.
- 대타·대주자·대수비: `pinch.fromInning` 이후, 점수 차가 `maxRunDiff` 이내일 때. 대타는 타석 타자보다 (contact+power)/2가 8 이상 높은 `hitterIds` 중 첫 번째. 대주자는 2·3루 주자보다 speed가 15 이상 높은 `runnerIds` 중 첫 번째. 대수비는 8회부터 리드 중일 때 `defenseSubs`. 교체된 선수는 다시 나올 수 없고, 들어온 선수가 그 타순·포지션을 맡는다.
- `PaContext.defenseFielding` = 수비 팀 라인업에서 `DH`를 뺀 8명의 `effectiveFielding` 평균. 대수비가 들어오면 다시 계산한다.
- 수비 기회 기록: 아웃 처리된 타구만. GB → 3B .25 / SS .30 / 2B .25 / 1B .20, FB → LF .30 / CF .40 / RF .30, LD → 투수·포수 제외 7개 포지션 균등, PU → 1B·2B·3B·SS·C 균등.
- `clutch` = 주자가 2루나 3루에 있음, 또는 7회 이후 2점 차 이내. `timesFaced`는 이 경기에서 그 투수가 그 타자를 상대한 횟수(이번 포함). 노림수 타자의 `guessTarget`은 경기 시작 시 타자마다 투수 1축 5종 중 하나를 무작위로 정한다.
- `condition`이 있으면 해당 선수의 모든 능력치에 더해 사용(원본 `Player`는 바꾸지 않는다).

- [ ] **Step 1: 실패하는 테스트 작성**

`tests/sim/fixtures.ts`에 `makeSide(rng, teamId, opts?: { bullpen?: number; bench?: number; mean?: number })`를 만든다. `generatePlayer`로 야수 9명(C, 1B, 2B, 3B, SS, LF, CF, RF, DH), 벤치 `bench`명(기본 4), 선발 1명, 불펜 `bullpen`명(기본 8)을 만들고 `defaultPlan`을 붙인다.

```ts
test('1,000경기 모두 승자가 있고 끝난다', () => {
  const r = createRng(1)
  for (let i = 0; i < 1000; i++) {
    const g = simulateGame({ home: makeSide(r, 'LAD'), away: makeSide(r, 'SF'), weather: indoor, postseason: i % 2 === 0 }, r)
    expect(g.homeRuns).not.toBe(g.awayRuns); expect(g.innings).toBeGreaterThanOrEqual(9)
  }
})
test('기록 합이 맞는다: 팀 득점 = 타자 득점 합 = 상대 투수 실점 합', () => {
  const r = createRng(2)
  for (let i = 0; i < 200; i++) {
    const home = makeSide(r, 'LAD'), away = makeSide(r, 'SF')
    const g = simulateGame({ home, away, weather: indoor, postseason: false }, r)
    const ids = (s: TeamGameSide) => [...s.lineup.map(x => x.player), ...s.bench].map(p => p.id)
    const pids = (s: TeamGameSide) => [s.startingPitcher, ...s.bullpen].map(p => p.id)
    const sumR = (s: TeamGameSide) => ids(s).reduce((t, id) => t + (g.batting[id]?.r ?? 0), 0)
    const sumRA = (s: TeamGameSide) => pids(s).reduce((t, id) => t + (g.pitching[id]?.r ?? 0), 0)
    expect(sumR(home)).toBe(g.homeRuns); expect(sumRA(away)).toBe(g.homeRuns)
    expect(sumR(away)).toBe(g.awayRuns); expect(sumRA(home)).toBe(g.awayRuns)
  }
})
test('불펜과 벤치가 비어도 경기가 끝난다', () => {
  const r = createRng(3)
  for (let i = 0; i < 100; i++) {
    const g = simulateGame({ home: makeSide(r, 'LAD', { bullpen: 0, bench: 0 }), away: makeSide(r, 'SF', { bullpen: 0, bench: 0 }), weather: indoor, postseason: false }, r)
    expect(g.homeRuns).not.toBe(g.awayRuns)
  }
})
test('선발은 투구 수 한계 근처에서 내려간다', () => {
  const r = createRng(4)
  const counts: number[] = []
  for (let i = 0; i < 200; i++) {
    const home = makeSide(r, 'LAD'); home.plan = { ...home.plan, starterPitchLimit: 80, starterRunLimit: 8 }
    home.startingPitcher.pitch!.stamina = 99
    const g = simulateGame({ home, away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r)
    counts.push(g.pitching[home.startingPitcher.id].pitches)
  }
  expect(Math.max(...counts)).toBeLessThanOrEqual(80 + 12)  // 마지막 타석의 투구 수만큼 넘을 수 있음
})
test('교체되어 나간 선수는 다시 타석에 서지 않는다', () => {
  const r = createRng(6)
  for (let i = 0; i < 50; i++) {
    const home = makeSide(r, 'LAD')
    const weak = home.lineup[0].player, strong = home.bench[0]
    weak.bat = { ...weak.bat, contact: 5, power: 5 }; strong.bat = { ...strong.bat, contact: 95, power: 95 }
    home.plan = { ...home.plan, pinch: { ...home.plan.pinch, fromInning: 1, maxRunDiff: 10, hitterIds: [strong.id] } }
    const g = simulateGame({ home, away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r)
    expect(g.batting[weak.id]?.pa ?? 0).toBe(0)        // 첫 타석부터 대타로 바뀌고 다시 나오지 않는다
    expect(g.batting[strong.id].pa).toBeGreaterThan(0)
  }
})
test('숙련도가 낮은 포지션에 서면 수비가 약해진다', () => {
  const p = generatePlayer(createRng(7), { level: 'MLB', position: 'SS' })
  expect(effectiveFielding(p, 'SS')).toBe(p.bat.fielding)
  expect(effectiveFielding(p, 'C')).toBeLessThan(effectiveFielding(p, '2B'))
  expect(effectiveFielding(p, 'DH')).toBe(0)
})
test('같은 시드 같은 경기', () => {
  const mk = () => { const r = createRng(5); return simulateGame({ home: makeSide(r, 'LAD'), away: makeSide(r, 'SF'), weather: indoor, postseason: false }, r) }
  expect(mk()).toEqual(mk())
})
```

(`indoor = { tempC: 22, windOut: 0, rain: false, indoor: true }`)

- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: `src/sim/game.ts` 구현** — 위 규칙. 주자 상태는 `[Player | null, Player | null, Player | null]`. 타석 전 처리 순서: 투수 교체 → 대타·대주자 → 도루/번트/히트앤드런 → `resolvePa`.
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: 커밋** — `git commit -m "feat: 한 경기 시뮬레이션과 작전 실행"`

---

### Task 9: 리그 평균 맞추기와 스타일 균형

**Files:**
- Modify: `src/sim/league.ts` (상수 조정만)
- Test: `tests/sim/calibration.test.ts`

**Interfaces:**
- Consumes: Task 4, 8
- Produces: 조정된 `league.ts` 상수. 다른 파일의 시그니처는 바꾸지 않는다.

- [ ] **Step 1: 실패할 수 있는 테스트 작성**

```ts
// 30팀, 모든 선수 mean 50으로 생성(스타일은 무작위), 팀마다 같은 명단으로 1,500경기
test('리그 평균이 MLB 수준', () => {
  const s = runLeague(createRng(2026), 1500)   // tests/sim/fixtures.ts에 작성: 경기들의 BattingLine을 합산
  expect(s.avg).toBeGreaterThan(0.235); expect(s.avg).toBeLessThan(0.255)
  expect(s.runsPerTeamGame).toBeGreaterThan(4.1); expect(s.runsPerTeamGame).toBeLessThan(4.9)
  expect(s.kRate).toBeGreaterThan(0.205); expect(s.kRate).toBeLessThan(0.235)
  expect(s.babip).toBeGreaterThan(0.278); expect(s.babip).toBeLessThan(0.302)
  expect(s.sbPerTeamGame).toBeGreaterThan(0.5); expect(s.sbPerTeamGame).toBeLessThan(0.9)
  expect(s.sbSuccess).toBeGreaterThan(0.72); expect(s.sbSuccess).toBeLessThan(0.84)
})
// paLine(batter, pitcher, n, seed): tests/sim/fixtures.ts에 작성. resolvePa를 n번 돌려 { avg, obp, slg, kRate, hrRate }를 돌려준다.
// styledBatter(s1) / styledPitcher(s1): mean 50 생성 후 모든 능력치를 50으로 덮고 1축 ratings·dist 기준값만 적용한 선수.
test('스타일 방향: 장타형은 갭히터보다 홈런과 삼진이 많다', () => {
  const p = styledPitcher('command')
  const pw = paLine(styledBatter('power'), p, 20000, 1), gap = paLine(styledBatter('gap'), p, 20000, 1)
  expect(pw.hrRate).toBeGreaterThan(gap.hrRate); expect(pw.kRate).toBeGreaterThan(gap.kRate)
})
const dominates = (a: Line, b: Line) => a.avg > b.avg && a.obp > b.obp && a.slg > b.slg && a.kRate < b.kRate
test('어떤 타자 1축 스타일도 다른 스타일을 네 지표 모두에서 앞서지 않는다', () => {
  const p = styledPitcher('command')
  const lines = (['power', 'contact', 'eye', 'gap'] as const).map(s => paLine(styledBatter(s), p, 20000, 2))
  for (const a of lines) for (const b of lines) if (a !== b) expect(dominates(a, b)).toBe(false)
})
test('어떤 투수 1축 스타일도 다른 스타일을 네 지표 모두에서 앞서지 않는다', () => {
  const b = styledBatter('gap')
  const lines = (['power', 'command', 'funky', 'groundball', 'flyball'] as const).map(s => paLine(b, styledPitcher(s), 20000, 3))
  // 투수는 상대 타자의 지표가 낮을수록(탈삼진율은 높을수록) 좋다: 타자 기준 dominates를 뒤집어 비교
  for (const x of lines) for (const y of lines) if (x !== y) expect(dominates(y, x)).toBe(false)
})
```

`runLeague`가 돌려주는 값: `avg = H/AB`, `runsPerTeamGame = 총 득점 / (경기 수 × 2)`, `kRate = K/PA`, `babip = (H − HR) / (AB − K − HR + SF)`, `sbPerTeamGame = SB / (경기 수 × 2)`, `sbSuccess = SB / (SB + CS)`.

- [ ] **Step 2: 실행** — `npx vitest run tests/sim/calibration.test.ts`. 실패하면 어느 값이 벗어났는지 기록.
- [ ] **Step 3: `league.ts` 상수 조정** — 조정 순서: `LEAGUE.k`·`bb`(삼진율) → `HIT_TABLE.hit`(BABIP·타율) → `HIT_TABLE.hr`·`xbh`(득점) → 도루 상수(도루 수·성공률) → 스타일 균형이 깨지면 `styles.ts`의 해당 배수를 0.85~1.15 안에서 조정. 다른 파일의 로직은 바꾸지 않는다. 로직을 바꿔야만 맞출 수 있으면 멈추고 보고한다.
- [ ] **Step 4: 통과 확인** — `npm test` 전체 PASS. 테스트 실행 시간이 60초를 넘으면 경기 수를 줄이지 말고 보고한다.
- [ ] **Step 5: 커밋** — `git commit -m "chore: 리그 평균과 스타일 균형 조정"`

---

## 완료 기준

- `npm test` 전체 통과, `npm run build` 오류 없음.
- `src/sim/**`, `src/career/**`에서 `document|window|localStorage|fetch` 검색 결과 없음: `grep -rE "document|window|localStorage|fetch\(" src/sim src/career`가 아무것도 출력하지 않는다.
