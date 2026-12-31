import { expect, test } from 'vitest'
import { paText } from '../../src/career/box'
import { simulateGame, type GameInput } from '../../src/sim/game'
import { createRng } from '../../src/sim/rng'
import { indoor, makeSide } from '../support/sim'

const play = (i: number, patch: Partial<GameInput>) => {
  const home = makeSide(createRng(100 + i), 'H', { bench: 5, bullpen: 8 }), away = makeSide(createRng(200 + i), 'A', { bench: 5, bullpen: 8 })
  const rng = createRng(i)
  return { r: simulateGame({ home, away, weather: indoor, postseason: false, ...patch }, rng), next: rng.next() }
}
const hurt: GameInput['hurt'] = (_p, pitching, pitches, inning) => (pitching ? pitches > 60 && inning % 3 === 0 : inning % 7 === 0)

test('기록지를 남겨도 경기는 같고, 타석과 자리가 선수 기록과 맞는다', () => {
  let subs = 0
  for (let i = 0; i < 120; i++) {
    const patch: Partial<GameInput> = i % 3 === 0 ? { exhibition: true } : i % 3 === 1 ? { hurt } : {}
    const plain = play(i, patch), boxed = play(i, { ...patch, box: true })
    const { box, ...r } = boxed.r
    expect(JSON.stringify(r)).toBe(JSON.stringify(plain.r))
    expect(boxed.next).toBe(plain.next)
    const spots = [...box!.away.bats, ...box!.home.bats]
    subs += spots.length - 18
    for (const [id, l] of Object.entries(r.batting)) {
      expect(spots.filter(x => x.id === id).length, id).toBe(1)
      const pas = box!.pas.filter(p => p.id === id)
      expect(pas.length).toBe(l.pa)
      expect(pas.filter(p => p.o === 'K').length).toBe(l.k)
      expect(pas.filter(p => ['1B', '2B', '3B', 'HR'].includes(p.o)).length).toBe(l.h)
    }
    expect([...box!.away.pitchers, ...box!.home.pitchers].sort()).toEqual(Object.keys(r.pitching).sort())
  }
  expect(subs).toBeGreaterThan(0)
})

test('타석 결과 표기', () => {
  const pa = { inning: 1, id: 'x' }
  expect([
    paText({ ...pa, o: 'OUT', bt: 'GB', at: '3B' }), paText({ ...pa, o: '1B', z: 'RF', at: 'RF' }), paText({ ...pa, o: 'HR', z: 'LF' }),
    paText({ ...pa, o: 'OUT', bt: 'FB', at: 'RF', fx: 'SF' }), paText({ ...pa, o: 'OUT', bt: 'GB', at: 'SS', fx: 'DP' }), paText({ ...pa, o: 'OUT', at: 'P', fx: 'SH' }),
  ]).toEqual(['3땅', '우안', '좌홈', '우희비', '유병', '투희번'])
})
