import { SAVE_VERSION } from '../../src/career/world'
import { fromJson, toJson } from '../../src/save'
import { adjustTrust, npcOf, remember, type NpcRole } from '../../src/npc/state'
import { newWorld } from '../career/fixtures'

const ROLES: NpcRole[] = ['manager', 'coach', 'medical', 'front', 'media']

test('npcOf: 같은 월드·팀·역할이면 같은 이름이고 월드 rngState를 바꾸지 않는다', () => {
  const w = newWorld(1), s = w.rngState
  const a = npcOf(w, 'manager').name
  expect(npcOf(newWorld(1), 'manager').name).toBe(a)
  expect(w.rngState).toBe(s)
  expect(npcOf(w, 'manager').trust).toBe(50)
})
test('npcOf: 팀이 바뀌면 다른 NPC(다른 키)이고 이전 팀 NPC는 남는다', () => {
  const w = newWorld(1)
  const before = npcOf(w, 'coach'); const oldKey = `${w.me.teamId}:coach`
  w.me.teamId = w.me.teamId === 'NYY' ? 'LAD' : 'NYY'
  expect(npcOf(w, 'coach')).not.toBe(before)
  expect(w.npcs[oldKey]).toBe(before)
})
test('역할마다 이름이 다르다(5개 중 4개 이상)', () => {
  const w = newWorld(1)
  expect(new Set(ROLES.map(r => npcOf(w, r).name)).size).toBeGreaterThanOrEqual(4)
})
test('adjustTrust: 0~100으로 자른다', () => {
  const w = newWorld(1)
  adjustTrust(w, 'manager', 80); expect(npcOf(w, 'manager').trust).toBe(100)
  adjustTrust(w, 'manager', -250); expect(npcOf(w, 'manager').trust).toBe(0)
})
test('remember: 11번째를 넣으면 가장 오래된 것이 빠지고 60자 넘는 문장은 잘린다', () => {
  const w = newWorld(1)
  for (let i = 0; i < 11; i++) remember(w, 'media', `m${i}`)
  expect(npcOf(w, 'media').memory).toEqual(Array.from({ length: 10 }, (_, i) => `m${i + 1}`))
  remember(w, 'media', 'x'.repeat(100))
  expect(npcOf(w, 'media').memory.at(-1)!.length).toBe(60)
})
test('새 월드는 npcs가 비어 있고 SAVE_VERSION은 10, 저장→불러오기에서 npcs가 보존된다', () => {
  const w = newWorld(1)
  expect(w.npcs).toEqual({}); expect(SAVE_VERSION).toBe(10)
  remember(w, 'manager', '테스트'); adjustTrust(w, 'manager', 7)
  const r = fromJson(toJson(w))
  expect(r.ok && r.world.npcs).toEqual(w.npcs)
})
test('에이전트 NPC는 팀과 무관하게 key agent 하나이고 이름은 내 에이전트', () => {
  const w = newWorld(1)
  const a = npcOf(w, 'agent')
  w.me.teamId = w.me.teamId === 'NYY' ? 'LAD' : 'NYY'
  expect(npcOf(w, 'agent', 'BOS')).toBe(a)
  expect(Object.keys(w.npcs)).toEqual(['agent'])
  expect(a.name).toBe(w.me.agent.name)
})
