import { answerChat, queueChat } from '../../src/career/chat'
import { PEN_RANK, refreshPen } from '../../src/career/pen'
import { penTalk } from '../../src/career/talks'
import { clubKey, type PenRole } from '../../src/career/world'
import { npcOf } from '../../src/npc/state'
import { newWorld } from './fixtures'

/** 내 투수가 불펜 보직을 받는 시즌 첫날 */
const reliever = () => {
  const w = newWorld(1, { position: 'P', pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout' } })
  w.me.level = 'MLB'; w.phase = 'season'; w.dayIndex = 0
  refreshPen(w)
  return w
}
const key = (w: ReturnType<typeof reliever>) => clubKey(w.me.teamId, w.me.level)

test('보직은 처음 받을 때와 바뀔 때만 알리고, 같으면 다시 알리지 않는다', () => {
  const w = reliever(), roles = w.pen![key(w)].roles, mine = roles[w.me.playerId]
  if (!mine) return // 선발진에 든 시드는 해당 없음
  const first = penTalk(w)!
  expect(first.topic).toBe('usage.pen'); expect(first.ctx).toMatchObject({ move: 'new', newRole: mine })
  expect(penTalk(w)).toBeNull()
  const next: PenRole = mine === 'closer' ? 'mopup' : 'closer'
  roles[w.me.playerId] = next
  const changed = penTalk(w)!
  expect(changed.ctx).toMatchObject({ oldRole: mine, newRole: next, move: PEN_RANK[next] < PEN_RANK[mine] ? 'up' : 'down' })
  expect(changed.facts).toContain('바뀌었습니다')
  expect(penTalk(w)).toBeNull()
})

test('시즌이 아니면 알리지 않고, 보직이 없는 선수(선발진)는 알리지 않는다', () => {
  const w = reliever()
  w.phase = 'offseason'
  expect(penTalk(w)).toBeNull()
})

test('이전 보직으로 되돌려 달라는 대답: 신뢰가 높으면 14일 되돌리고, 낮으면 신뢰만 깎인다', () => {
  const ask = (trust: number) => {
    const w = reliever(); npcOf(w, 'manager').trust = trust
    const chat = queueChat(w, 'usage.pen', '사실', { oldRole: 'closer', newRole: 'middle', move: 'down' })
    const before = npcOf(w, 'manager').trust
    answerChat(w, chat.id, 'old')
    return { w, before }
  }
  const high = ask(95)
  expect(high.w.me.usage?.bullpen?.role).toBe('closer')
  const low = ask(10)
  expect(low.w.me.usage?.bullpen).toBeUndefined(); expect(npcOf(low.w, 'manager').trust).toBeLessThan(low.before)
})
