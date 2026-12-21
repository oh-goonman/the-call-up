import { chatOf, currentItem, openDay, refreshLineup, resolveItem } from '../../src/career/agenda'
import { TOPICS } from '../../src/career/chat'
import { buildSide } from '../../src/career/lineup'
import { dayBrief } from '../../src/career/career'
import { ruleDecisions as D } from '../../src/career/decisions'
import { bodyTalks } from '../../src/career/medical'
import { morningUsageTalk } from '../../src/career/talks'
import { clubKey, type World } from '../../src/career/world'
import { newWorld } from './fixtures'

const ready = (): World => {
  const w = newWorld(1); w.phase = 'season'; w.dayIndex = 30; delete w.me.debut; w.me.metTeam = w.me.teamId; delete w.me.review
  return w
}
const gameDay = async (w: World) => { while (!dayBrief(w).game || dayBrief(w).game!.weather?.rain) w.dayIndex++; await openDay(w, D) }

test('경기 전 아침: 몸 관리 면담이 올라오고, 쉬겠다고 하면 라인업에서 빠지며 저녁에는 다시 묻지 않는다', async () => {
  const w = ready(); w.status[w.me.playerId].fatigue = 82
  await gameDay(w)
  const a = w.agenda!
  const item = a.items.find(i => chatOf(w, i)?.topic === 'medical.fatigue')!
  expect(item, a.items.map(i => `${i.kind}:${chatOf(w, i)?.topic ?? ''}`).join(',') + ` fatigue=${w.status[w.me.playerId].fatigue} chats=${(w.me.chats ?? []).map(c => c.topic)}`).toBeDefined()
  expect(a.items.findIndex(i => i === item)).toBeLessThan(a.items.findIndex(i => i.kind === 'game'))
  for (let i = currentItem(w); i && i !== item; i = currentItem(w)) resolveItem(w, i.id, 'ok') // 앞의 팀 미팅을 먼저 끝낸다
  resolveItem(w, item.id, 'rest')
  await refreshLineup(w, D)
  expect(a.side!.lineup.some(s => s.id === w.me.playerId)).toBe(false) // 쉬는 날은 라인업에서 빠진다
  expect(bodyTalks(w, { dayIndex: w.dayIndex, myGame: { postponed: false } } as never).some(p => p.topic === 'medical.fatigue')).toBe(false) // 저녁 판정은 건너뛴다
  expect(currentItem(w)).not.toBeNull()
})

test('경기 전 아침: 라인업에서 빠지면 기용 면담, 같은 자리면 면담 없음', () => {
  const w = ready(), club = clubKey(w.me.teamId, w.me.level), id = w.me.playerId
  w.me.log = Array.from({ length: 12 }, (_, d) => ({ y: w.year, d, club, played: true, started: true, slot: 3, pos: 'SS' as const, role: null, bat: null, pitch: null }))
  const side = buildSide(w, w.me.teamId, w.me.level, w.dayIndex)
  if (!side.lineup.some(s => s.player.id === id)) side.lineup[0] = { ...side.lineup[0], player: w.players[id] }
  const slot = side.lineup.findIndex(s => s.player.id === id)
  w.me.log.forEach(e => { e.slot = slot + 1 }) // 평소 자리 그대로
  expect(morningUsageTalk(w, side, w.dayIndex)).toBeNull()
  const benched = { ...side, lineup: side.lineup.filter(s => s.player.id !== id) }
  const p = morningUsageTalk(w, benched, w.dayIndex)
  expect(p?.topic).toBe('usage.bench'); expect(p?.facts).toMatch(/선발에서 빠졌/)
  expect(TOPICS[p!.topic]).toBeDefined()
})
