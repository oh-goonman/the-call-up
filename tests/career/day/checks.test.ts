import { slotDown, slotKey } from '../../../src/career/chat'
import { headOf } from '../../../src/career/checks'
import { decide, judge } from '../../../src/career/debut'
import { frontReason } from '../../../src/career/front-reason'
import { LEVEL_MEAN } from '../../../src/career/generate'
import { clubKey } from '../../../src/career/world'
import { newWorld, pitcherInput } from '../../support/career'

test('근거 표식은 결정 방향이 아니라 나에게 유리한지를 따른다', () => {
  const out = frontReason([{ key: 'season', text: '타율이 낮습니다.', side: 'down' }, { key: 'spot', text: '자리가 있습니다.', side: 'up' }], 'demote')
  expect(out).toBe('✕ 타율이 낮습니다\n✓ 자리가 있습니다')
  expect(headOf(`마이너로 내려갑니다.\n${out}`)).toBe('마이너로 내려갑니다.')
})

test('첫 면담: 종합은 높아도 성적을 더한 평가가 낮으면 둘 다 알린다', () => {
  const w = newWorld(1), me = w.players[w.me.playerId], mean = LEVEL_MEAN[w.me.level]
  const rival = w.clubs[clubKey(w.me.teamId, w.me.level)].map(id => w.players[id])
    .find(x => x.id !== me.id && x.position === me.position)!
  w.clubs[clubKey(w.me.teamId, w.me.level)] = [me.id, rival.id]
  w.status[rival.id].il = null
  const rate = (x: typeof me, v: number) => { for (const k of Object.keys(x.bat) as (keyof typeof x.bat)[]) x.bat[k] = v }
  me.age = 33
  w.me.entry = { ...w.me.entry, kind: 'overseas' } as typeof w.me.entry
  rate(me, mean - 2)
  rate(rival, mean - 4)
  delete w.stats[rival.id]; delete w.history?.[rival.id]
  ;(w.prev ??= {})[rival.id] = 4
  expect(decide(w, 'debut')[1].split('\n').map(line => line[0])).toEqual(['✕', '✕', '✓'])
})

test('성적으로 승격한 어린 선수는 나이가 아니라 성적이 근거다', () => {
  const w = newWorld(1), me = w.players[w.me.playerId]
  me.age = 21
  for (const k of Object.keys(me.bat) as (keyof typeof me.bat)[]) me.bat[k] = 20
  delete w.history?.[me.id]
  ;(w.prev ??= {})[me.id] = 3
  expect(judge(w, 'promoted')).toEqual({ role: 'ready', plan: 'play' })
  expect(decide(w, 'promoted')[1]).toContain('✓ 성적이 뛰어남')
})

test('불펜을 지망한 투수의 첫 면담은 불펜 투수진과 견준다', () => {
  const w = newWorld(2, pitcherInput)
  delete w.me.goal
  w.me.aim = 'reliever'
  expect(decide(w, 'debut')[1]).toContain('불펜 경쟁자 평균')
})

test('타순 이동의 방향은 감독이 하는 말을 따른다', () => {
  expect(slotDown(slotKey(2, 5, 'classic'))).toBe(false)
  expect(slotDown(slotKey(2, 5, 'analytic'))).toBe(true)
  expect(slotDown(slotKey(6, 3, 'analytic'))).toBe(false)
  expect(slotDown(slotKey(3, 7, 'specialist'))).toBe(true)
})

test('타순 근거는 결정 방향의 사실이 없으면 붙이지 않는다', () => {
  const bad = [{ key: 'form', text: '타율이 낮습니다.', side: 'down' as const }]
  expect(frontReason(bad, 'promote', undefined, true)).toBe('')
  expect(frontReason(bad, 'demote', undefined, true)).toBe('✕ 타율이 낮습니다')
})
