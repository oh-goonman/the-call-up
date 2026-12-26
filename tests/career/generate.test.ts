import { createRng, pick } from '../../src/sim/rng'
import { LEVELS, type Level } from '../../src/data/teams'
import type { BatterStyles, FieldPosition } from '../../src/sim/types'
import { generatePlayer, createMyPlayer, eligiblePositions, isUtility, type MyPlayerInput } from '../../src/career/generate'
import { overall } from '../../src/career/overall'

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
test('포지션 숙련도: 유격수는 SS 100, 2B 80, C 30. 투수는 null', () => {
  const r = createRng(5)
  let ss = generatePlayer(r, { level: 'AA', position: 'SS' })
  while (isUtility(ss) || ss.posSkill!.C !== 30) ss = generatePlayer(r, { level: 'AA', position: 'SS' }) // 유틸리티 보정을 받지 않은 선수
  expect(ss.posSkill).toMatchObject({ SS: 100, '2B': 80, '3B': 70, C: 30 })
  expect(generatePlayer(r, { level: 'AA', position: 'P' }).posSkill).toBeNull()
  expect(generatePlayer(r, { level: 'AA', position: 'DH' }).posSkill?.['1B']).toBe(100)
})
test('가능 포지션과 유틸리티 판정', () => {
  const r = createRng(6)
  const base = generatePlayer(r, { level: 'AA', position: 'SS' })
  const skill = (s: Partial<Record<FieldPosition, number>>) => ({ ...base, posSkill: { C: 30, '1B': 30, '2B': 30, '3B': 30, SS: 100, LF: 30, CF: 30, RF: 30, ...s } })
  expect(eligiblePositions(skill({ '2B': 70, '3B': 69 })).sort()).toEqual(['2B', 'SS'])
  expect(isUtility(skill({ '2B': 80, '3B': 80 }))).toBe(false)
  expect(isUtility(skill({ '2B': 80, CF: 75 }))).toBe(true)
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

const validInput: MyPlayerInput = { name: '김하늘', position: '1B', nationality: 'KOR', age: 22, heightCm: 185, weightKg: 85, bats: 'R', throws: 'R',
  batStyles: { s1: 'power', s2: 'grind', s3: 'clutch' }, pitchStyles: null }
test.each([['이름', { name: '  ' }], ['이름', { name: 'a'.repeat(31) }], ['나이', { age: 15 }], ['나이', { age: 22.5 }], ['키', { heightCm: NaN }], ['몸무게', { weightKg: 0 }]])('입력 오류: %s', (word, patch) => {
  expect(() => createMyPlayer(createRng(1), { ...validInput, ...patch }, 'A')).toThrow(word)
})
test('경계값 입력은 통과', () => {
  expect(() => createMyPlayer(createRng(1), { ...validInput, name: 'a', age: 16, heightCm: 150, weightKg: 45 }, 'A')).not.toThrow()
  expect(() => createMyPlayer(createRng(1), { ...validInput, name: 'a'.repeat(30), age: 40, heightCm: 220, weightKg: 170 }, 'A')).not.toThrow()
})

test('생성 이름은 "이름 성" 영문 형식이고 30자 이하', () => {
  const r = createRng(1)
  for (let i = 0; i < 500; i++) {
    const p = generatePlayer(r, { level: 'MLB', position: 'SS' })
    expect(p.name).toMatch(/^\p{L}[\p{L}'.\- ]*\p{L}$/u)
    expect(p.name).toContain(' ')
    expect(p.name.length).toBeLessThanOrEqual(30)
  }
})
test('usedNames: 같은 전체 이름이 두 번 나오지 않고 집합에 기록된다', () => {
  const r = createRng(2), used = new Set<string>()
  const names = Array.from({ length: 3000 }, () => generatePlayer(r, { level: 'A', position: 'P', usedNames: used }).name)
  expect(new Set(names).size).toBe(3000)
  expect(used.size).toBe(3000)
  expect(names.every(n => n.length <= 30)).toBe(true)
})
test('usedNames가 비어 있으면 난수 소비와 결과가 기존과 같다', () => {
  const a = generatePlayer(createRng(9), { level: 'MLB', position: '1B' })
  const b = generatePlayer(createRng(9), { level: 'MLB', position: '1B', usedNames: new Set() })
  expect(b).toEqual(a)
})

test('내 선수는 다시 뽑아도 나이대 평균 근처에서만 바뀐다', () => {
  const base: MyPlayerInput = { name: '테스트', position: 'SS', nationality: 'KOR', age: 19, heightCm: 185, weightKg: 82, bats: 'R', throws: 'R',
    batStyles: { s1: 'contact', s2: 'speed', s3: 'calm' }, pitchStyles: null }
  const ranges = (level: 'A' | 'AA', position: 'SS' | 'P') => {
    const seen: Record<string, number[]> = {}
    for (let s = 1; s <= 300; s++) {
      const p = createMyPlayer(createRng(s), { ...base, position, pitchStyles: position === 'P' ? { s1: 'power', s2: 'aggressive', s3: 'strikeout' } : null }, level)
      for (const [k, v] of Object.entries(position === 'P' ? p.pitch! : p.bat)) (seen[k] ??= []).push(v)
    }
    return Object.values(seen).map(v => ({ width: Math.max(...v) - Math.min(...v), mean: v.reduce((a, b) => a + b, 0) / v.length }))
  }
  for (const position of ['SS', 'P'] as const) {
    const young = ranges('A', position), older = ranges('AA', position)
    for (const r of [...young, ...older]) expect(r.width).toBeLessThanOrEqual(10)
    expect(older.every((r, i) => r.mean > young[i].mean)).toBe(true)
  }
})

test('같은 레벨 선수끼리 종합 능력치 편차가 충분하다(재능이 모든 능력치에 같이 얹힌다)', () => {
  const r = createRng(7)
  const ovr = Array.from({ length: 1500 }, () => overall(generatePlayer(r, { level: 'MLB', position: 'SS' })))
  const m = ovr.reduce((s, x) => s + x, 0) / ovr.length
  const sd = Math.sqrt(ovr.reduce((s, x) => s + (x - m) ** 2, 0) / ovr.length)
  expect(sd).toBeGreaterThan(4.3); expect(sd).toBeLessThan(6.2)
  expect(m).toBeGreaterThan(50); expect(m).toBeLessThan(54)
})

test('내 야수는 추가 포지션을 최대 둘 고를 수 있고, 고를수록 숙련도를 나눈다(추가 포지션도 출전 기준 이상)', async () => {
  const { MY_POS_SPLIT, mySkillFor } = await import('../../src/career/generate')
  const { ELIGIBLE_SKILL } = await import('../../src/sim/types')
  expect(mySkillFor('SS')!.SS).toBe(MY_POS_SPLIT[1][0])
  const two = mySkillFor('SS', ['2B'])!
  expect([two.SS, two['2B']]).toEqual(MY_POS_SPLIT[2]); expect(two.SS).toBeLessThan(mySkillFor('SS')!.SS)
  const three = mySkillFor('SS', ['2B', '3B', 'CF'])! // 셋째는 버린다
  expect([three.SS, three['2B'], three['3B'], three.CF]).toEqual([MY_POS_SPLIT[3][0], MY_POS_SPLIT[3][1], MY_POS_SPLIT[3][1], 0])
  for (const k of [2, 3] as const) expect(MY_POS_SPLIT[k][1]).toBeGreaterThanOrEqual(ELIGIBLE_SKILL)
  const dh = mySkillFor('DH', ['1B'])! // 지명타자는 추가 포지션만 수비 숙련도가 있다
  expect(dh['1B']).toBe(MY_POS_SPLIT[2][1])
})

test('추가 포지션은 주 포지션과 같은 묶음(포수·내야·외야)이면 더, 다른 묶음이면 덜 받아 출전 기준 아래다', async () => {
  const { MY_POS_FAR, MY_POS_SPLIT, mySkillFor } = await import('../../src/career/generate')
  const { ELIGIBLE_SKILL } = await import('../../src/sim/types')
  expect(mySkillFor('SS', ['2B'])!['2B']).toBe(MY_POS_SPLIT[2][1])   // 내야끼리
  expect(mySkillFor('SS', ['CF'])!.CF).toBe(MY_POS_FAR[2])            // 내야 → 외야
  expect(mySkillFor('C', ['1B'])!['1B']).toBe(MY_POS_FAR[2])          // 포수는 따로
  const mix = mySkillFor('CF', ['LF', 'SS'])!
  expect([mix.CF, mix.LF, mix.SS]).toEqual([MY_POS_SPLIT[3][0], MY_POS_SPLIT[3][1], MY_POS_FAR[3]])
  for (const k of [2, 3] as const) expect(MY_POS_FAR[k]).toBeLessThan(ELIGIBLE_SKILL)
})
