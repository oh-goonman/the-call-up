import { describe, expect, test } from 'vitest'
import { simulateGame, type TeamGameSide } from '../../src/sim/game'
import { createRng, hashSeed } from '../../src/sim/rng'
import type { Player } from '../../src/sim/types'
import { ARM_SHARE, ARM_SLOTS, armSlotOf, slotFromId, type ArmSlot } from '../../src/sim/arm-slot'
import { randomRepertoire } from '../../src/sim/repertoire'
import { platoonDelta } from '../../src/sim/platoon'
import { indoor, makeSide } from './fixtures'

describe('투구폼', () => {
  test('id로 정하는 폼은 리그 분포를 따르고, 저장된 폼이 우선한다', () => {
    const n = 20000, c: Record<ArmSlot, number> = { over: 0, three: 0, side: 0, under: 0 }
    for (let i = 0; i < n; i++) c[slotFromId(`p${i}`)]++
    for (const s of ARM_SLOTS) expect(Math.abs(c[s] / n * 100 - ARM_SHARE[s])).toBeLessThan(1.5)
    expect(armSlotOf({ id: 'p1', armSlot: 'under' })).toBe('under')
    expect(armSlotOf({})).toBe('three')
  })
  test('팔이 낮을수록 좌우 상성이 크다', () => {
    const b = { id: 'b1', bats: 'R' as const }, d = (a: ArmSlot) => platoonDelta(b, { throws: 'R', armSlot: a })
    expect(d('over')).toBeGreaterThan(d('three')); expect(d('side')).toBeLessThan(d('three')); expect(d('under')).toBeLessThan(d('side'))
  })

  // 한 팀 투수 전원에게 폼을 주고(구종도 그 폼으로 다시 고름) 같은 난수로 겨룬다
  const setArm = (s: TeamGameSide, a: ArmSlot | undefined, hand?: 'L' | 'R'): TeamGameSide => {
    // 폼이 없으면(섞인 리그) id로 정한 폼. 어느 쪽이든 구종은 같은 난수로 그 폼에 맞게 다시 고른다
    const f = (p: Player): Player => ({ ...p, armSlot: a, throws: 'R', repertoire: randomRepertoire(createRng(hashSeed(0, 'r', p.id)), p.pitchStyles!.s5 ?? 'fastball', a ?? slotFromId(p.id)) })
    const bat = (p: Player): Player => hand ? { ...p, bats: hand } : p
    return { ...s, lineup: s.lineup.map(x => ({ ...x, player: bat(x.player) })), bench: s.bench.map(bat), startingPitcher: f(s.startingPitcher), bullpen: s.bullpen.map(f) }
  }
  const run = (mine: ArmSlot | undefined, games: number, oppHand?: 'L' | 'R') => {
    let ra = 0, gb = 0, bip = 0
    for (let g = 0; g < 10; g++) {
      const gen = createRng(100 + g), hs = setArm(makeSide(gen, 'h', { mean: 50 }), mine), as = setArm(makeSide(gen, 'a', { mean: 50 }), mine && 'three', oppHand)
      for (let i = 0; i < games; i++) {
        const home = i % 2 === 0
        const r = simulateGame({ home: home ? hs : as, away: home ? as : hs, weather: indoor, postseason: false }, createRng(g * 100000 + i))
        ra += home ? r.awayRuns : r.homeRuns
        for (const x of [...as.lineup.map(l => l.player), ...as.bench]) { const l = r.batting[x.id]; if (l) { gb += l.gb ?? 0; bip += (l.gb ?? 0) + (l.ld ?? 0) + (l.fb ?? 0) } }
      }
    }
    return { ra: ra / (games * 10), gb: gb / bip }
  }
  test('폼마다 실점은 스리쿼터의 ±3% 안, 땅볼은 팔이 낮을수록 많고 좌우 격차도 커진다', () => {
    const r = Object.fromEntries(ARM_SLOTS.map(a => [a, run(a, 1200)])) as Record<ArmSlot, { ra: number; gb: number }>
    for (const a of ARM_SLOTS) expect(Math.abs(r[a].ra / r.three.ra - 1), a).toBeLessThan(0.03)
    expect(r.over.gb).toBeLessThan(r.three.gb); expect(r.three.gb).toBeLessThan(r.side.gb); expect(r.side.gb).toBeLessThan(r.under.gb)
    const gap = (a: ArmSlot) => run(a, 500, 'L').ra - run(a, 500, 'R').ra
    const g = ARM_SLOTS.map(gap)
    for (let i = 1; i < g.length; i++) expect(g[i], ARM_SLOTS[i]).toBeGreaterThan(g[i - 1])
  }, 1500000)
  test('리그에 폼이 섞여도 득점은 스리쿼터만 있을 때의 ±1.5% 안', () => {
    expect(Math.abs(run(undefined, 400).ra / run('three', 400).ra - 1)).toBeLessThan(0.015)
  }, 1500000)
})
