import { expect, test } from 'vitest'
import { createRng } from '../../src/sim/rng'
import { PITCH_INFO, PROF, randomRepertoire, repertoireProblem, buildRepertoire, REPERTOIRE_SIZE, type PitchType } from '../../src/sim/repertoire'
import { createMyPlayer } from '../../src/career/generate'
import { newWorld } from '../career/fixtures'

const S5 = ['fastball', 'breaking', 'offspeed', 'arsenal'] as const
const fam = (t: string) => PITCH_INFO[t as PitchType].family

test('AI 구종 구성: 5축별 개수·패스트볼 포함·숙련도 값', () => {
  const rng = createRng(7)
  for (const s5 of S5) for (let i = 0; i < 200; i++) {
    const r = randomRepertoire(rng, s5), types = Object.keys(r) as PitchType[], [lo, hi] = REPERTOIRE_SIZE[s5]
    expect(repertoireProblem(types, s5)).toBeNull()
    expect(types.length).toBeGreaterThanOrEqual(lo); expect(types.length).toBeLessThanOrEqual(hi)
    const vals = Object.values(r)
    if (s5 === 'arsenal') expect(new Set(vals)).toEqual(new Set([PROF.arsenal]))
    else { expect(vals.filter(v => v === PROF.main)).toHaveLength(1); expect(vals.filter(v => v === PROF.other)).toHaveLength(types.length - 1) }
  }
})

test('내 선수: 고른 구종 검증과 숙련도 부여, 생성된 선수에게도 구종이 있다', () => {
  const base = { name: '투수', position: 'P' as const, nationality: 'KOR' as const, age: 19, heightCm: 185, weightKg: 85, bats: 'R' as const, throws: 'R' as const,
    batStyles: { s1: 'contact', s2: 'speed', s3: 'calm' } as never, pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout', s5: 'breaking' } as never }
  const ok = createMyPlayer(createRng(1), { ...base, pitches: ['four', 'curve', 'change'] }, 'AA')
  expect(ok.repertoire).toEqual({ four: PROF.other, curve: PROF.main, change: PROF.other })
  expect(() => createMyPlayer(createRng(1), { ...base, pitches: ['four', 'change'] }, 'AA')).toThrow('브레이킹볼')
  expect(() => createMyPlayer(createRng(1), { ...base, pitches: ['slider', 'curve'] }, 'AA')).toThrow('패스트볼')
  expect(createMyPlayer(createRng(1), base, 'AA').repertoire).toBeTruthy() // 고르지 않으면 기본 구성
  expect(buildRepertoire(['four', 'two', 'slider', 'curve', 'change'], 'arsenal').two).toBe(PROF.arsenal)
  const pit = Object.values(newWorld(3).players).filter(p => p.position === 'P')
  expect(pit.every(p => p.repertoire && Object.keys(p.repertoire).some(t => fam(t) === 'fastball'))).toBe(true)
})
