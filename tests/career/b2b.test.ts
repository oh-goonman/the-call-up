import { absDay } from '../../src/career/form'
import { nextGameDay, preparedForB2b } from '../../src/career/lineup'
import { REQUEST_LINES } from '../../src/career/request-lines'
import { ask, asksFor } from '../../src/career/requests'
import { npcOf } from '../../src/npc/state'
import { newWorld } from './fixtures'

const reliever = () => {
  const w = newWorld(1, { position: 'P', pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout' } })
  w.phase = 'season'; w.dayIndex = 20; npcOf(w, 'manager').trust = 95; w.status[w.me.playerId].fatigue = 0
  return w
}

test('연투 대비: 수락되면 다음 경기 하루만 대비하고 부상 위험이 조금 오른다', () => {
  let got = null as ReturnType<typeof reliever> | null
  for (let d = 20; d < 80 && !got; d++) { const w = reliever(); w.dayIndex = d; if (ask(w, 'mgr.b2b').ok) got = w }
  const w = got!, day = nextGameDay(w)
  expect(w.me.usage!.b2b).toBe(absDay(w, day))
  expect(preparedForB2b(w, day)).toBe(true)
  expect(preparedForB2b(w, day + 1)).toBe(false)
  expect(w.me.health!.risk!.at(-1)!.mult).toBeGreaterThan(1)
  expect(asksFor(w, 'manager').find(a => a.id === 'mgr.b2b')!.why).toMatch(/이미 연투에 대비/)
})

test('연투 대비는 3연투째까지만 요청할 수 있다', () => {
  const w = reliever(), day = nextGameDay(w), me = w.status[w.me.playerId]
  const why = () => asksFor(w, 'manager').find(a => a.id === 'mgr.b2b')!.why
  me.lastPitchDay = day - 1; me.streak = 2
  expect(why()).toBeNull() // 오늘이 3연투째
  me.streak = 3
  expect(why()).toMatch(/3연투/)
})

test('연투 대비 대사는 가능한 결과마다 8개 이상 있다', () => {
  for (const k of ['yes.trust', 'yes.ok', 'no.tired', 'no.lowTrust', 'no.need']) expect(REQUEST_LINES[`mgr.b2b.${k}`]?.length, k).toBeGreaterThanOrEqual(8)
})
