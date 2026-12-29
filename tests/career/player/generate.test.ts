import { createRng, pick } from '../../../src/sim/rng'
import { LEVELS } from '../../../src/data/teams'
import { generatePlayer, createMyPlayer, type MyPlayerInput } from '../../../src/career/generate'
import { entryFor } from '../../../src/career/draft'
import { overall } from '../../../src/career/overall'
import { IMPORT_BONUS } from '../../../src/career/rules'

test('능력치는 항상 20~80, 타구 분포 합은 1이고 각 0.02 이상', () => {
  const r = createRng(1)
  for (let i = 0; i < 2000; i++) {
    const p = generatePlayer(r, { level: pick(r, LEVELS), position: pick(r, ['P', 'C', 'SS', 'CF', 'DH'] as const) })
    for (const v of [...Object.values(p.bat), ...Object.values(p.pitch ?? {})]) { expect(v).toBeGreaterThanOrEqual(20); expect(v).toBeLessThanOrEqual(80) }
    const { GB, LD, FB, PU } = p.dist
    expect(GB + LD + FB + PU).toBeCloseTo(1, 6)
    for (const x of [GB, LD, FB, PU]) expect(x).toBeGreaterThanOrEqual(0.02 - 1e-9)
  }
})
test('극단 신체 입력도 범위 안', () => {
  const r = createRng(2)
  const base: MyPlayerInput = { name: '테스트', position: 'P', nationality: 'KOR', age: 18, heightCm: 220, weightKg: 170, bats: 'R', throws: 'R',
    batStyles: { s1: 'power', s2: 'grind', s3: 'clutch' }, pitchStyles: { s1: 'power', s2: 'maxEffort', s3: 'strikeout' } }
  const p = createMyPlayer(r, base, 'MLB')
  for (const v of Object.values(p.pitch!)) { expect(v).toBeGreaterThanOrEqual(20); expect(v).toBeLessThanOrEqual(80) }
})
const validInput: MyPlayerInput = { name: '김하늘', position: '1B', nationality: 'KOR', age: 22, heightCm: 185, weightKg: 85, bats: 'R', throws: 'R',
  batStyles: { s1: 'power', s2: 'grind', s3: 'clutch' }, pitchStyles: null }
test.each([['이름', { name: '  ' }], ['이름', { name: 'a'.repeat(31) }], ['나이', { age: 15 }], ['나이', { age: 22.5 }], ['키', { heightCm: NaN }], ['몸무게', { weightKg: 0 }]])('입력 오류: %s', (word, patch) => {
  expect(() => createMyPlayer(createRng(1), { ...validInput, ...patch }, 'A')).toThrow(word)
})
test('경계값 입력은 통과', () => {
  expect(() => createMyPlayer(createRng(1), { ...validInput, name: 'a', age: 16, heightCm: 150, weightKg: 45 }, 'A')).not.toThrow()
  expect(() => createMyPlayer(createRng(1), { ...validInput, name: 'a'.repeat(30), age: 40, heightCm: 220, weightKg: 170 }, 'A')).not.toThrow()
})

test('해외 리그 출신 자유계약: 포스팅이 없는 나라 25세 이상, 시작 평균은 리그 평균 +3', () => {
  const me: MyPlayerInput = { ...validInput, nationality: 'USA', age: 30, route: 'overseas', league: 'npb' }
  expect(() => createMyPlayer(createRng(1), { ...me, nationality: 'KOR' }, 'AAA')).toThrow('국적')
  expect(() => createMyPlayer(createRng(1), { ...me, age: 24 }, 'AAA')).toThrow('25세')
  expect(() => createMyPlayer(createRng(1), { ...me, league: undefined }, 'AAA')).toThrow('출신 리그')
  const avg = (league: 'npb' | 'cpbl') => Array.from({ length: 60 }, (_, s) => overall(createMyPlayer(createRng(s), { ...me, league }, 'AAA'))).reduce((a, b) => a + b) / 60
  // 대표팀 리그 평균 NPB 51, CPBL 40
  expect(Math.abs(avg('npb') - (51 + IMPORT_BONUS))).toBeLessThan(2)
  expect(avg('npb') - avg('cpbl')).toBeCloseTo(11, 0)
  expect(entryFor(createMyPlayer(createRng(1), me, 'AAA'), 'AAA', 'overseas', 'npb')).toMatchObject({ kind: 'overseas', league: 'npb' })
})
