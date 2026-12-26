import { expect, test } from 'vitest'
import { pitchCandidate, respondPitch, startProficiency } from '../../src/career/pitch-offer'
import { recordPitches } from '../../src/career/pitch-stat'
import { npcOf } from '../../src/npc/state'
import type { PitchLogEntry } from '../../src/sim/game'
import { newWorld, pitcherInput } from './fixtures'

const setup = (rep: Record<string, number>) => {
  const w = newWorld(1, pitcherInput), me = w.players[w.me.playerId]
  me.pitchStyles = { ...me.pitchStyles!, s5: 'fastball' }; me.repertoire = rep
  me.pitch = { velocity: 50, stuff: 50, movement: 50, control: 50, command: 50, stamina: 50 }
  return { w, me }
}
const stat = (n: number, sw: number, wh: number, ab: number, h: number) => ({ n, sw, wh, ab, h, hr: 0 })

test('포기 제안: 성적이 나쁘거나 이 구종으로 거듭 다친 구종, 숙련도가 낮은 구종. 최소 구종 수 이하면 없다', () => {
  const { w } = setup({ four: 80, slider: 45, curve: 45, change: 45 })
  w.me.learning = ['change'] // 익히는 중인 구종은 건드리지 않는다
  expect(pitchCandidate(w)?.kind).not.toBe('drop')
  w.me.pitchStat = { four: stat(400, 150, 30, 120, 30), slider: stat(200, 80, 25, 60, 15), curve: stat(200, 80, 10, 60, 28) }
  const bad = pitchCandidate(w)!
  expect([bad.kind, bad.pitch]).toEqual(['drop', 'curve'])
  expect(bad.why).toContain('피안타율')
  w.me.pitchStat = {}; w.me.pitchHurt = [{ year: w.year, type: 'slider' }, { year: w.year, type: 'slider' }]
  const hurt = pitchCandidate(w)!
  expect([hurt.pitch, hurt.why]).toEqual(['slider', expect.stringContaining('다친')])
  w.me.pitchHurt = [{ year: w.year - 3, type: 'slider' }, { year: w.year - 3, type: 'slider' }] // 오래된 부상은 보지 않는다
  expect(pitchCandidate(w)?.kind).not.toBe('drop')
  const { w: w2 } = setup({ four: 80, slider: 20 }) // 둘뿐이면 더 줄일 수 없다
  expect(pitchCandidate(w2)?.kind).not.toBe('drop')
})

test('습득 제안·수락: 새 구종은 20 + 같은 계열 최고의 40%에서 시작하고, 동시에 2개까지', () => {
  const { w, me } = setup({ four: 80, slider: 45 })
  me.pitch!.movement = 75; me.pitch!.stuff = 70
  const c = pitchCandidate(w)!
  expect(c.kind).toBe('learn')
  const fam = c.pitch
  w.me.pendingPitch = c; respondPitch(w, true)
  expect(me.repertoire![fam]).toBe(startProficiency({ four: 80, slider: 45 }, fam))
  expect(w.me.learning).toEqual([fam]); expect(w.me.pendingPitch).toBeNull()
  w.me.learning = ['a', 'b'] as never
  expect(pitchCandidate(w)?.kind).not.toBe('learn')
})

test('거절하면 코치 신뢰가 깎이고, 투구 기록은 구종별로 쌓인다', () => {
  const { w } = setup({ four: 80, slider: 45 })
  const before = npcOf(w, 'coach').trust
  w.me.pendingPitch = { kind: 'drop', pitch: 'slider', why: 'x' }; respondPitch(w, false)
  expect(npcOf(w, 'coach').trust).toBeLessThan(before)
  const e = (type: string, kind: string, res?: string) => ({ pitcherId: w.me.playerId, type, kind, res, b: 0, s: 0 }) as unknown as PitchLogEntry
  recordPitches(w, [e('slider', 'S'), e('slider', 'F'), e('slider', 'X', 'HR'), e('slider', 'X', 'OUT'), e('slider', 'B')])
  expect(w.me.pitchStat!.slider).toMatchObject({ n: 5, sw: 4, wh: 1, ab: 2, h: 1, hr: 1 })
  expect(w.me.pitchStat!.slider!.rv).toBeTypeOf('number') // 구종가치도 쌓인다
})
