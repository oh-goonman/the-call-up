import { buildSide, rotationOf } from '../../src/career/lineup'
import { assignPen, refreshPen } from '../../src/career/pen'
import { clubKey } from '../../src/career/world'
import { newWorld } from './fixtures'

const setup = () => {
  const w = newWorld(1); w.me.level = 'MLB'; w.phase = 'season'; w.dayIndex = 30
  refreshPen(w)
  const ids = w.clubs[clubKey(w.me.teamId, 'MLB')]
  return { w, ids }
}

test('경기 계획에 주간 보직이 붙고, 마무리·셋업·롱릴리프 목록이 보직과 맞는다', () => {
  const { w } = setup()
  const side = buildSide(w, w.me.teamId, 'MLB', w.dayIndex), { plan } = side
  expect(plan.roles).toBeDefined()
  for (const p of side.bullpen) expect(plan.roles![p.id]).toBeDefined()
  const closer = side.bullpen.find(p => plan.roles![p.id] === 'closer')
  if (closer) expect(plan.closerId).toBe(closer.id)
  for (const id of plan.setupIds) expect(id).not.toBe(plan.closerId)
})

test('쉰 선발이 없으면 오프너가 선발 자리에서 던지고, 오프너 선발은 구원처럼 쉰다', () => {
  const { w, ids } = setup()
  const key = clubKey(w.me.teamId, 'MLB')
  const pen = w.pen![key]
  const rotation = rotationOf(w, ids), rot = new Set(rotation.map(p => p.id))
  const reliever = ids.find(id => w.players[id].position === 'P' && !rot.has(id) && w.status[id].injury === null && id !== w.me.playerId)!
  pen.roles = { ...assignPen(w, key), [reliever]: 'opener' }
  for (const p of rotation) w.status[p.id].availableFromDay = w.dayIndex + 5 // 선발이 모두 쉬는 날
  const side = buildSide(w, w.me.teamId, 'MLB', w.dayIndex)
  expect(side.startingPitcher.id).toBe(reliever)
  expect(side.plan.openerId).toBe(reliever)
  expect(side.bullpen.some(p => p.id === reliever)).toBe(false)
})
