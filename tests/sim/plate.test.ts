import { createRng } from '../../src/sim/rng'
import { resolvePaPhysics } from '../../src/sim/physics/plate'
import { play } from '../../src/sim/physics/play'
import { NO_LEGS } from '../../src/sim/body'
import { DEFAULT_PARK } from '../../src/sim/physics/park'
import type { PitchRec } from '../../src/sim/pitch'
import { indoor, makeSide } from '../support/sim'

const side = makeSide(createRng(1), 't')
const ctx = { batter: side.lineup[0].player, pitcher: side.startingPitcher, defenseFielding: 50, weather: indoor, clutch: false, timesFaced: 1, guessTarget: null, postseason: false }

test('같은 난수면 같은 타석이고, 투구 기록의 볼카운트가 결과와 맞는다', () => {
  const pa = (seed: number) => { const log: PitchRec[] = []; return { res: resolvePaPhysics(ctx, createRng(seed), log), log } }
  for (let seed = 0; seed < 300; seed++) {
    const { res, log } = pa(seed)
    expect(pa(seed).log).toEqual(log)
    if ('stopped' in res) throw new Error('훅이 없으면 타석은 끝까지 간다')
    expect(log.length).toBe(res.pitches)
    if (res.outcome === 'BB') expect(res.balls).toBe(4)
    if (res.outcome === 'K') expect(res.strikes).toBe(3)
  }
})

test('파울 라인 밖과 곧장 뒤로 뜬 공은 파울이고, 아주 센 뜬공은 홈런이다', () => {
  const at = (ev: number, la: number, sa: number) => play(ev, la, sa, indoor, DEFAULT_PARK, {}, 50, NO_LEGS, createRng(1))
  expect(at(95, 20, -3)).toBeNull()
  expect(at(95, 20, 95)).toBeNull()
  expect(at(70, 80, 45)).toBeNull()
  expect(at(112, 28, 45)!.outcome).toBe('HR')
})
