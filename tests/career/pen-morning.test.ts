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

test('주중에 승격한 불펜 투수는 다음 주를 기다리지 않고 다음 아침에 새 클럽 보직을 통보받는다', async () => {
  const w = newWorld(1, { position: 'P', pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout' } })
  w.phase = 'season'; w.dayIndex = 22; delete w.me.debut; delete w.me.review
  const me = w.me.playerId
  w.players[me].pitch = { ...w.players[me].pitch!, stamina: 15 } // 선발진에 들지 않는 불펜 투수
  const from = clubKey(w.me.teamId, w.me.level), to = clubKey(w.me.teamId, 'MLB')
  refreshPen(w) // 22일(주간 평가 다음 날)의 보직
  w.clubs[from] = w.clubs[from].filter(id => id !== me); w.clubs[to] = [...w.clubs[to], me]; w.me.level = 'MLB'
  const { ensurePen, patchPen, myPenRole } = await import('../../src/career/pen')
  const { penTalk } = await import('../../src/career/talks')
  expect(w.pen![to].roles[me]).toBeUndefined()
  ensurePen(w); patchPen(w) // 다음 아침(주간 평가 날이 아니다)
  expect(myPenRole(w)).toBeDefined()
  expect(penTalk(w)).toMatchObject({ topic: 'usage.pen', ctx: { move: 'new', newRole: myPenRole(w) } })
})
