# 계획 2B: 영문 선수 이름 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 생성되는 모든 선수의 이름을 영문(`Jake Smith`, `José Ramírez`)으로 바꾸고, 나라별 이름·성 목록을 늘려 한 리그 안에서 같은 이름이 나오지 않게 한다.

**Architecture:** 이름 목록은 CC0 데이터셋(sigpwned/popular-names-by-country-dataset)을 개발 때 한 번 내려받아 `scripts/build-names.mjs`로 가공한 정적 파일 `src/data/names.ts`로 커밋한다. 런타임 의존성은 늘지 않는다. 데이터에 없거나 부족한 나라는 `scripts/names-supplement.mjs`에 직접 쓴 목록으로 채운다. `NAMES`의 모양(`{ first, last }`)은 그대로 두어 `generate.ts` 변경을 최소화한다.

**Tech Stack:** Node 24 스크립트(`.mjs`, 개발용), TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-09-baseball-career-design.md` (선수 생성·표시 부분). 선행: 계획 2(`master`에 병합됨). 결정 근거: 한글 변환 수천 개를 사람이 검수할 수 없어 영문 표기로 확정(사용자 결정, 2026-12-09).

## Global Constraints

- 런타임 의존성 0개. 스크립트는 `scripts/`에만 두고 `src/`·`tests/`가 import하지 않는다.
- 화면 문구는 한국어, **선수 이름만 영문**. 내가 직접 입력하는 이름은 지금처럼 1~30자(공백 제외), 한글도 허용한다.
- 생성 이름은 `이름 성`(서양식 순서, 한국·일본 선수도 같음) 한 가지 형식이고 전체 길이 30자 이하.
- `NAMES`는 `Record<Nationality, { first: readonly string[]; last: readonly string[] }>` 모양을 유지한다.
- 랜덤은 전달받은 `Rng`만 쓴다(`Math.random()` 금지). 이름 때문에 `generatePlayer`의 난수 소비 순서가 바뀌면 안 된다: 중복이 없을 때는 지금처럼 `pick` 두 번만 쓴다.
- `SAVE_VERSION`은 올리지 않는다(저장 구조 변경 없음). 이전 저장의 한글 이름은 그대로 둔다.
- 데이터 원본은 CC0이다. 가공 전 CSV는 `data-src/`에 커밋하고 출처·라이선스를 `data-src/README.md`에 적는다.

## Review Focus

1. 이름 길이 초과(30자): 긴 이름·성과 중복 방지용 중간 이니셜이 겹쳐도 30자 이하 → Task 1·2에 테스트.
2. 글꼴·입력에서 깨지는 문자(따옴표, 이상한 기호, 한글 섞임, 앞뒤 공백, 표 형식 찌꺼기) → Task 1 데이터 검사 테스트.
3. 한 월드 안의 같은 전체 이름 → Task 2 테스트(선수 4,680명 중 중복 0).
4. 데이터에 없는 나라(도미니카·쿠바·베네수엘라 등)가 빈 목록이 되어 `pick`이 `undefined`를 돌려주는 경우 → Task 1 최소 개수 테스트.
5. 내가 한글로 이름을 입력하는 경우와 이전 저장의 한글 이름이 그대로 동작 → Task 2 테스트.

---

## 파일 구조

```
data-src/README.md                      출처·라이선스·내려받은 날짜
data-src/forenames.csv, surnames.csv    원본 CSV(CC0)
scripts/names-supplement.mjs            부족한 나라를 채우는 직접 쓴 목록
scripts/build-names.mjs                 CSV → src/data/names.ts 생성 + 나라별 개수 보고
src/data/names.ts                       생성 결과(커밋됨, 손으로 고치지 않는다)
src/career/generate.ts                  randomName 수정, 중복 방지
src/career/world.ts                     createWorld가 이름 집합을 들고 다님
tests/data/names.test.ts                데이터 품질
tests/career/generate.test.ts, world.test.ts
```

---

### Task 1: 이름 데이터 만들기

**Files:**
- Create: `data-src/README.md`, `data-src/forenames.csv`, `data-src/surnames.csv`, `scripts/names-supplement.mjs`, `scripts/build-names.mjs`, `tests/data/names.test.ts`
- Modify: `src/data/names.ts`(생성물로 교체), `tests/data/teams.test.ts`(이름 개수 검사 기준 갱신)

**Interfaces:**
- Consumes: `Nationality`(`src/data/teams.ts`: `USA DOM VEN CUB MEX PUR CAN PAN COL KOR JPN`)
- Produces: `src/data/names.ts`의 `NAMES: Record<Nationality, { first: readonly string[]; last: readonly string[] }>`(모양 그대로), 스크립트 명령 `node scripts/build-names.mjs`(CSV가 있으면 `src/data/names.ts`를 다시 만들고 나라별 `first/last` 개수와 보충 여부를 출력), `node scripts/build-names.mjs --download`(원본 두 파일을 raw.githubusercontent.com에서 `data-src/`로 내려받음)

**규칙:**
- 원본 URL: `https://raw.githubusercontent.com/sigpwned/popular-names-by-country-dataset/main/common-forenames-by-country.csv`, `.../common-surnames-by-country.csv`. 이 저장소에서 확인한 열은 이름 파일 `Country,Country Group,Region,Population,Note,Year,Romanization,Index,Name Group,Gender,Localized Name,Romanized Name`, 성 파일 `Country,Rank,Index,Name Group,Localized Name,Romanized Name,Count,Percent`. **다운로드 후 열 이름을 먼저 확인하고** 다르면 스크립트를 맞춘다(확인 못 한 부분이 있다: 일부 나라의 이름 파일 포함 여부).
- 나라 코드는 데이터의 `Country`(ISO 3166 두 글자)를 `Nationality`로 옮긴다: US→USA, DO→DOM, VE→VEN, CU→CUB, MX→MEX, PR→PUR, CA→CAN, PA→PAN, CO→COL, KR→KOR, JP→JPN.
- 이름은 `Gender === 'M'`만, 성은 전부. 글자는 `Romanized Name`(있으면)을 쓴다. 다듬기: 앞뒤 공백 제거, 연속 공백 한 칸, 첫 글자만 대문자(나머지는 원본 유지: `McDonald`), 한글·숫자·괄호·쉼표·슬래시가 들어 있으면 버림, **12자 초과면 버림**, 같은 나라 안 중복 제거.
- 나라별로 이름이 20개 미만이거나 성이 30개 미만이면 `names-supplement.mjs`의 같은 나라 목록을 합친다(없으면 그 문화권 공용 목록: DOM·VEN·CUB·PUR·PAN·COL·MEX는 `latin`). 도미니카 성은 원본이 쿠바 성의 복사본이므로 항상 `latin` 보충과 합친다. 합친 뒤에도 기준 미달이면 스크립트가 오류로 끝난다.
- `names-supplement.mjs`: `{ latin: { first: [...], last: [...] }, KOR: ..., JPN: ... }` 형식으로 각 목록은 **이름 40개 이상·성 60개 이상**(스페인어권은 악센트 포함 정식 표기: `José`, `Ramírez`; 한국·일본은 로마자: `Min-jun`, `Kim`, `Sato`)을 직접 쓴다. 악센트가 있는 글자는 NFC로 쓴다.
- 출력 `names.ts` 맨 위에 `// 자동 생성: node scripts/build-names.mjs — 손으로 고치지 않는다`와 출처 한 줄. 나라당 `first`·`last`를 정렬된 문자열 배열로 낸다.

- [ ] **Step 1: 실패하는 테스트 작성** (`tests/data/names.test.ts`)

```ts
import { NAMES } from '../../src/data/names'
import { NATIONALITY_WEIGHTS } from '../../src/data/teams'

const NATS = Object.keys(NATIONALITY_WEIGHTS) as (keyof typeof NAMES)[]
const OK = /^\p{L}[\p{L}'.\- ]*$/u

test.each(NATS)('%s: 이름 20개 이상, 성 30개 이상, 중복 없음', n => {
  expect(NAMES[n].first.length).toBeGreaterThanOrEqual(20); expect(NAMES[n].last.length).toBeGreaterThanOrEqual(30)
  expect(new Set(NAMES[n].first).size).toBe(NAMES[n].first.length); expect(new Set(NAMES[n].last).size).toBe(NAMES[n].last.length)
})
test.each(NATS)('%s: 모든 항목이 12자 이하의 영문 표기(한글·숫자·기호 없음, 공백 정리됨)', n => {
  for (const s of [...NAMES[n].first, ...NAMES[n].last]) {
    expect(s.length, s).toBeLessThanOrEqual(12); expect(s, s).toMatch(OK)
    expect(s, s).toBe(s.trim()); expect(s, s).not.toMatch(/\s{2,}/); expect(s, s).not.toMatch(/[가-힣]/)
  }
})
test('나라마다 목록이 다르다(라틴 7개국이 한 목록을 공유하지 않는다)', () => {
  const latin = ['DOM', 'VEN', 'CUB', 'MEX', 'PUR', 'PAN', 'COL'] as const
  const sig = latin.map(n => NAMES[n].last.join('|'))
  expect(new Set(sig).size).toBeGreaterThanOrEqual(4)
})
test('최대 길이: 이름 12 + 공백 + 이니셜 3 + 성 12 = 28자 ≤ 30', () => { expect(12 + 1 + 3 + 12).toBeLessThanOrEqual(30) })
```
`tests/data/teams.test.ts`의 `first.length ≥ 10`, `last.length ≥ 10` 검사는 위 테스트가 대신하므로 지운다.

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/data/names.test.ts` — Expected: FAIL(한글 이름이 정규식·개수를 어김).
- [ ] **Step 3: 데이터 만들기** — `node scripts/build-names.mjs --download`로 원본을 내려받고 `data-src/README.md`에 출처·날짜·CC0를 적는다. `names-supplement.mjs`를 쓰고 `node scripts/build-names.mjs`로 `src/data/names.ts`를 만든다. 출력된 나라별 개수 표와 보충된 나라를 최종 보고에 그대로 옮긴다.
- [ ] **Step 4: 통과 확인** — Run: `npx vitest run tests/data` — Expected: PASS. 이어서 `npm test`에서 `generate.test.ts` 등이 한글 이름에 기대는 곳이 있으면(Task 2에서 고칠 것) 목록만 적어 둔다.
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 영문 이름 데이터와 생성 스크립트"`

---

### Task 2: 이름 생성과 월드 안 중복 방지

**Files:**
- Modify: `src/career/generate.ts`(`randomName`, `generatePlayer` 옵션), `src/career/world.ts`(`createWorld`)
- Test: `tests/career/generate.test.ts`, `tests/career/world.test.ts`

**Interfaces:**
- Consumes: Task 1의 `NAMES`, 기존 `generatePlayer(rng, opts)`
- Produces: `generatePlayer(rng, opts: { level; position; mean?: number; usedNames?: Set<string> })` — `usedNames`가 있으면 이미 있는 전체 이름과 겹치지 않는 선수를 만들고 새 이름을 집합에 넣는다. 없으면 지금처럼 겹침을 신경 쓰지 않는다. `randomName(rng, nat, used?)`는 내보내지 않는 내부 함수.

**규칙:**
- 전체 이름은 항상 `` `${first} ${last}` ``(국적 무관). 기존 KOR·JPN 분기를 없앤다.
- 중복 방지: `usedNames`가 있고 뽑은 이름이 이미 있으면 같은 목록에서 최대 20번 다시 뽑는다. 그래도 겹치면 `` `${first} ${initial}. ${last}` ``(`initial`은 `A`~`Z` 중 `rng`로 뽑음)로 바꿔 다시 확인하고, 이것도 겹치면 이니셜을 바꿔 가며 반복한다(26가지를 다 써 버리면 `Error`). 중복이 없을 때의 난수 소비는 기존과 같다(`pick` 두 번).
- `createWorld`는 `usedNames = new Set()`을 만들어 리그 선수 4,680명 생성에 모두 넘기고, 내 선수 이름(`input.me.name.trim()`)을 **먼저** 집합에 넣는다(내 이름과 같은 AI 선수가 나오지 않게). 내 선수 생성 자체는 이름을 건드리지 않는다. 롤백된 선수(내 선수와 자리를 바꿔 나간 선수)의 이름은 집합에 남겨도 된다.
- 선수 생성 시 시드가 같으면 월드가 같아야 한다(기존 테스트 유지).

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('생성 이름은 "이름 성" 영문 형식이고 30자 이하', () => {
  const r = createRng(1)
  for (let i = 0; i < 500; i++) { const p = generatePlayer(r, { level: 'MLB', position: 'SS' }); expect(p.name).toMatch(/^\p{L}[\p{L}'.\- ]*\p{L}$/u); expect(p.name).toContain(' '); expect(p.name.length).toBeLessThanOrEqual(30) }
})
test('usedNames: 같은 전체 이름이 두 번 나오지 않고 집합에 기록된다(목록이 작아도)', () => {
  const r = createRng(2), used = new Set<string>()
  const names = Array.from({ length: 3000 }, () => generatePlayer(r, { level: 'A', position: 'P', usedNames: used }).name)
  expect(new Set(names).size).toBe(3000); expect(used.size).toBe(3000)
  expect(names.every(n => n.length <= 30)).toBe(true)
})
test('usedNames가 없으면 난수 소비가 기존과 같다(같은 시드의 능력치가 같다)', () => {
  const a = generatePlayer(createRng(9), { level: 'MLB', position: '1B' }), b = generatePlayer(createRng(9), { level: 'MLB', position: '1B', usedNames: new Set() })
  expect(b.bat).toEqual(a.bat); expect(b.name).toBe(a.name) // 집합이 비어 있으면 첫 뽑기가 그대로 쓰인다
})
test('이니셜을 쓰는 가장 긴 경우도 30자 이하', () => { /* 12자 이름 + ' X. ' + 12자 성 = 28 */ })
```
`tests/career/world.test.ts`에 추가:

```ts
test('월드 전체에서 선수 전체 이름이 모두 다르고, 내 이름과 같은 AI 선수가 없다', () => {
  const w = newWorld(1)
  const names = Object.values(w.players).map(p => p.name)
  expect(new Set(names).size).toBe(names.length)
  const mine = newWorld(1, { name: names.find(n => n !== w.players[w.me.playerId].name)! }) // AI 이름을 그대로 입력해 본다
  const all = Object.values(mine.players).map(p => p.name); expect(new Set(all).size).toBe(all.length)
})
test('(RF5) 한글 이름 입력도 그대로 받아 쓴다', () => { expect(newWorld(1).players[newWorld(1).me.playerId].name).toBe('김테스트') })
```

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/career/generate.test.ts tests/career/world.test.ts` — Expected: 새 테스트 실패(`usedNames` 없음, 한글 이름 때문에 정규식 실패 또는 중복).
- [ ] **Step 3: 구현** — 위 규칙대로 `generate.ts`·`world.ts`를 고친다.
- [ ] **Step 4: 전체 테스트와 타입 검사** — Run: `npm test && npx tsc --noEmit` — Expected: 전부 통과(`calibration`의 득점 4.1~4.9 포함: 이름은 능력치 난수를 바꾸지 않아야 한다. 값이 흔들리면 난수 소비 순서가 바뀐 것이므로 원인을 먼저 확인한다).
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 영문 이름 생성과 월드 안 중복 방지"`

---

### Task 3: 화면 확인과 문서

**Files:**
- Modify: `src/ui/screens/create.ts`(이름 칸 안내), `docs/superpowers/specs/2026-12-09-baseball-career-design.md`(이름 표기 한 줄)

**Interfaces:**
- Consumes: Task 1·2
- Produces: 없음

- [ ] **Step 1: 변경** — 선수 생성 화면 이름 칸의 `placeholder`를 `'예: Jake Smith'`로 바꾼다(한글도 입력 가능). 설계 문서의 선수 생성 부분에 "AI 선수 이름은 영문 표기(`이름 성`)이며 한 월드 안에서 겹치지 않는다. 직접 입력하는 이름은 한글도 허용한다" 한 줄을 넣는다.
- [ ] **Step 2: 확인** — Run: `npm test && npm run build` — Expected: 통과.
- [ ] **Step 3: 직접 확인** — 브라우저(`npm run dev`)에서 소식함·팀 명단 표에 `José`·`Ramírez` 같은 악센트 글자와 `O'Brien` 같은 따옴표 이름이 깨지지 않는지 본다. **브라우저를 쓸 수 없으면 "확인 못 함"으로 최종 보고에 적는다.**
- [ ] **Step 4: 커밋** — `git add -A && git commit -m "docs: 영문 이름 안내"`
