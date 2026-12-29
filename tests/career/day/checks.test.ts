import { headOf } from '../../../src/career/checks'
import { meetingChecks } from '../../../src/career/debut'
import { frontReason } from '../../../src/career/front-reason'
import { LEVEL_MEAN } from '../../../src/career/generate'
import { clubKey } from '../../../src/career/world'
import { newWorld } from '../../support/career'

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
  expect(meetingChecks(w, 'debut').split('\n').map(line => line[0])).toEqual(['✕', '✕', '✓'])
})
