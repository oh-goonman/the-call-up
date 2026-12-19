import { openDay } from '../../src/career/agenda'
import { ruleDecisions as D } from '../../src/career/decisions'
import { OFFSEASON } from '../../src/career/rules'
import type { World } from '../../src/career/world'
import { newWorld } from './fixtures'

function campWeek(patch: (w: World) => void = () => {}): World {
  const w = newWorld(1)
  w.phase = 'offseason'; w.offseasonWeek = OFFSEASON.camp - 1; w.aflDone = w.year; w.me.offMet = true
  patch(w)
  return w
}
const notice = async (w: World) => (await openDay(w, D)).items.find(i => i.title === '스프링캠프 명단 발표')!

test('청백전 주에 메이저 캠프 명단(40인과 초청선수 20명)이 발표되고, 빠지면 지금 레벨 캠프로 간다', async () => {
  const w = campWeek(), item = await notice(w), forty = w.forty[w.me.teamId].length
  expect(item.roster).toHaveLength(forty + OFFSEASON.invitees)
  expect(item.roster!.some(r => r.me)).toBe(false)
  expect(item.text).toContain('캠프로 합류합니다')
  expect(item.text).not.toContain('메이저 캠프에 합류')
})
test('40인에 있으면 메이저 캠프에 합류한다', async () => {
  const w = campWeek(w => { w.forty[w.me.teamId].push(w.me.playerId) }), item = await notice(w)
  expect(item.text).toContain('메이저 캠프에 합류')
  expect(item.roster!.filter(r => r.me)).toHaveLength(1)
})
test('FA에게는 발표가 없다', async () => {
  const w = campWeek(w => { w.me.freeAgent = true })
  expect(await notice(w)).toBeUndefined()
})
