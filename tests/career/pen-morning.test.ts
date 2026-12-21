import { openDay } from '../../src/career/agenda'
import { ruleDecisions } from '../../src/career/decisions'
import { refreshPen } from '../../src/career/pen'
import { clubKey } from '../../src/career/world'
import { newWorld } from './fixtures'

test('불펜 보직은 경기 전 아침 일정에서 알리고, 저녁에는 다시 알리지 않는다', async () => {
  const w = newWorld(1, { position: 'P', pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout' } })
  w.phase = 'season'; w.dayIndex = 21; delete w.me.debut; w.me.metTeam = w.me.teamId; delete w.me.review
  refreshPen(w)
  const key = clubKey(w.me.teamId, w.me.level)
  w.pen![key].roles[w.me.playerId] = 'closer' // 내 투수는 불펜 보직을 받았다
  const a = await openDay(w, ruleDecisions)
  const chat = a.items.map(i => w.me.chats?.find(c => c.id === i.ref)).find(c => c?.topic === 'usage.pen')
  expect(chat).toBeDefined(); expect(chat!.ctx).toMatchObject({ move: 'new', newRole: 'closer' })
  expect(a.items.findIndex(i => i.ref === chat!.id)).toBeLessThan(a.items.findIndex(i => i.kind === 'game' || i.kind === 'training'))
  expect(w.me.penTold).toEqual({ club: key, role: 'closer' })
  // 같은 보직이면 저녁(경기 뒤)에도 다시 알리지 않는다
  const { penTalk } = await import('../../src/career/talks')
  expect(penTalk(w)).toBeNull()
})
