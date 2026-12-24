import { expect, test } from 'vitest'
import { createRng } from '../../src/sim/rng'
import { PITCH_INFO, OTHER_PROF, PROF, otherProf, randomRepertoire, repertoireProblem, buildRepertoire, REPERTOIRE_SIZE, type PitchType } from '../../src/sim/repertoire'
import { resolvePaPitches, type PitchRec } from '../../src/sim/pitch'
import { PITCHER_STYLES } from '../../src/sim/styles'
import { injuryMult } from '../../src/sim/repertoire'
import { indoor, styledBatter, styledPitcher } from './fixtures'
import { createMyPlayer } from '../../src/career/generate'
import { newWorld } from '../career/fixtures'

const paCtx = () => ({ batter: styledBatter('gap'), pitcher: styledPitcher('command'), defenseFielding: 50, weather: indoor, clutch: false, timesFaced: 1, guessTarget: null, postseason: false })
const S5 = ['fastball', 'breaking', 'offspeed', 'arsenal'] as const
const fam = (t: string) => PITCH_INFO[t as PitchType].family

test('AI 구종 구성: 5축별 개수·패스트볼 포함·숙련도 값', () => {
  const rng = createRng(7)
  for (const s5 of S5) for (let i = 0; i < 200; i++) {
    const r = randomRepertoire(rng, s5), types = Object.keys(r) as PitchType[], [lo, hi] = REPERTOIRE_SIZE[s5]
    expect(repertoireProblem(types, s5)).toBeNull()
    expect(types.length).toBeGreaterThanOrEqual(lo); expect(types.length).toBeLessThanOrEqual(hi)
    expect(r).toEqual(buildRepertoire(types, s5))   // 숙련도는 고른 구종과 5축만으로 정해진다(내 선수와 같다)
    if (r.four !== undefined) expect(r.four).toBe(s5 === 'fastball' ? PROF.fourMain : PROF.four)
  }
})

test('내 선수: 고른 구종 검증과 숙련도 부여, 생성된 선수에게도 구종이 있다', () => {
  const base = { name: '투수', position: 'P' as const, nationality: 'KOR' as const, age: 19, heightCm: 185, weightKg: 85, bats: 'R' as const, throws: 'R' as const,
    batStyles: { s1: 'contact', s2: 'speed', s3: 'calm' } as never, pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout', s5: 'breaking' } as never }
  const ok = createMyPlayer(createRng(1), { ...base, pitches: ['four', 'curve', 'change'] }, 'AA')
  expect(ok.repertoire).toEqual({ four: PROF.four, curve: PROF.main, change: OTHER_PROF[1] })   // 포심은 주무기 외 구종 수에 세지 않는다
  expect(() => createMyPlayer(createRng(1), { ...base, pitches: ['four', 'change'] }, 'AA')).toThrow('브레이킹볼')
  expect(() => createMyPlayer(createRng(1), { ...base, pitches: ['slider', 'curve'] }, 'AA')).toThrow('패스트볼')
  expect(createMyPlayer(createRng(1), base, 'AA').repertoire).toBeTruthy() // 고르지 않으면 기본 구성
  expect(buildRepertoire(['four', 'two', 'slider', 'curve', 'change'], 'arsenal').two).toBe(PROF.arsenal)
  const pit = Object.values(newWorld(3).players).filter(p => p.position === 'P')
  expect(pit.every(p => p.repertoire && Object.keys(p.repertoire).some(t => fam(t) === 'fastball'))).toBe(true)
})

test('5축: 확률 보정 없이 구종 구성이 성향을 만든다 — 팔색조는 고르게, 브레이킹 계열은 부상 배수가 크다', () => {
  const fast = { four: 80, two: 45, change: 45 }, brk = { four: 45, slider: 80, curve: 45 }
  expect(injuryMult({ repertoire: fast, pitchStyles: null })).toBeLessThan(injuryMult({ repertoire: brk, pitchStyles: null }))
  expect(injuryMult({ repertoire: { four: 80 }, pitchStyles: null })).toBe(1)
  const share = (s5: 'fastball' | 'arsenal', rep: Record<string, number>) => {
    const ctx = { ...paCtx(), pitcher: { ...paCtx().pitcher, repertoire: rep, pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout', s5 } as never } }
    const log: PitchRec[] = [], r = createRng(5)
    for (let i = 0; i < 4000; i++) resolvePaPitches(ctx, r, log)
    return Object.keys(rep).map(t => log.filter(x => x.type === t).length / log.length)
  }
  const rep = { four: 65, two: 65, slider: 65, curve: 65, change: 65 }
  expect(Math.max(...share('arsenal', rep)) - Math.min(...share('arsenal', rep))).toBeLessThan(Math.max(...share('fastball', rep)) - Math.min(...share('fastball', rep)))
  expect(PITCHER_STYLES.s5.breaking.pa).toBeUndefined()
})

test('주무기 외 구종은 적게 고를수록 숙련도가 높고, 포심은 항상 높으며 팔색조는 값이 같다', () => {
  expect([OTHER_PROF[1], OTHER_PROF[2], OTHER_PROF[3]]).toEqual([60, 50, 40])
  // 패스트볼 계열: 포심을 고르면 포심이 주무기(85), 주무기 외는 포심을 빼고 센다
  expect(buildRepertoire(['four', 'slider'], 'fastball')).toEqual({ four: PROF.fourMain, slider: 60 })
  expect(buildRepertoire(['four', 'slider', 'change'], 'fastball')).toEqual({ four: 85, slider: 50, change: 50 })
  expect(buildRepertoire(['four', 'slider', 'change', 'curve'], 'fastball')).toEqual({ four: 85, slider: 40, change: 40, curve: 40 })
  // 포심 없이 투심·커터를 고르면 첫 구종이 주무기(80)
  expect(buildRepertoire(['two', 'slider', 'change'], 'fastball')).toEqual({ two: PROF.main, slider: 50, change: 50 })
  expect(buildRepertoire(['cutter', 'two', 'slider'], 'fastball')).toEqual({ cutter: 80, two: 50, slider: 50 })
  // 다른 5축에서는 포심이 주무기가 아니어도 75이고, 주무기 외 구종 수에 세지 않는다
  expect(buildRepertoire(['four', 'slider'], 'breaking')).toEqual({ four: PROF.four, slider: PROF.main })
  expect(buildRepertoire(['four', 'slider', 'curve'], 'breaking')).toEqual({ four: 75, slider: 80, curve: 60 })
  expect(buildRepertoire(['four', 'change', 'splitter', 'slider'], 'offspeed')).toEqual({ four: 75, change: 80, splitter: 50, slider: 50 })
  expect(buildRepertoire(['two', 'slider'], 'breaking')).toEqual({ two: 60, slider: 80 })     // 투심은 일반 구종
  expect(buildRepertoire(['four', 'two', 'slider', 'curve', 'change'], 'arsenal')).toEqual({ four: 75, two: 65, slider: 65, curve: 65, change: 65 })
  expect(otherProf(0)).toBe(60); expect(otherProf(9)).toBe(40)   // 범위 밖은 가장 가까운 값
})
