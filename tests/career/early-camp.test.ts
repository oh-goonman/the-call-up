import { currentItem, openDay, resolveItem, runDay } from '../../src/career/agenda'
import { ruleDecisions as D } from '../../src/career/decisions'
import { injuryRisk } from '../../src/career/medical'
import type { World } from '../../src/career/world'
import { newWorld } from './fixtures'

function atWeek(patch: (w: World) => void = () => {}): World {
  const w = newWorld(1)
  w.phase = 'offseason'; w.offseasonWeek = 11; w.aflDone = w.year; w.me.offMet = true
  patch(w)
  return w
}
const invite = (w: World) => w.agenda!.items.find(i => i.kind === 'earlycamp')
async function week(w: World, answer?: 'join' | 'skip') {
  await openDay(w, D)
  for (let i = currentItem(w); i && i.kind !== 'week'; i = currentItem(w)) resolveItem(w, i.id, i.kind === 'earlycamp' ? answer! : 'ok')
  await runDay(w, D)
  while (w.agenda) { const i = currentItem(w); if (i) resolveItem(w, i.id, 'ok'); else delete w.agenda }
}
const exp = (w: World) => Object.values(w.status[w.me.playerId].exp).reduce((s, v) => s + v!, 0)
  + Object.values(w.status[w.me.playerId].prog ?? {}).reduce((s, v) => s + v!, 0)

test('어린 마이너 선수는 11주차에 초청을 받고, 참가하면 훈련이 두 배가 된다', async () => {
  const joined = atWeek(), skipped = atWeek()
  await openDay(joined, D)
  expect(invite(joined)).toBeDefined()
  delete joined.agenda
  await week(joined, 'join'); await week(skipped, 'skip')
  expect(joined.me.earlyCamp).toMatchObject({ kind: 'prospect', joined: true })
  expect(exp(joined)).toBeGreaterThan(exp(skipped))
  expect(invite((await openDay(joined, D), joined))).toBeUndefined() // 다시 묻지 않는다
})

test('해당하지 않으면 초청이 없다', async () => {
  const w = atWeek(w => { w.players[w.me.playerId].age = 30 })
  await openDay(w, D)
  expect(invite(w)).toBeUndefined()
})

test('다친 선수는 재활 캠프: 주마다 부상 일수가 7일 줄고, 마치면 다음 시즌 초반 부상 위험이 낮다', async () => {
  const w = atWeek(w => { w.players[w.me.playerId].age = 30; w.status[w.me.playerId].injury = { name: '햄스트링', daysLeft: 40, spec: { name: '햄스트링', severity: 'moderate', minDays: 20, maxDays: 40 } } as never })
  await week(w, 'join')
  expect(w.status[w.me.playerId].injury!.daysLeft).toBe(33)
  await week(w)
  expect(w.status[w.me.playerId].injury!.daysLeft).toBe(26)
  w.year++; w.dayIndex = 0
  expect(injuryRisk(w)).toBeLessThan(1)
})
