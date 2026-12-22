import { welcomeOf } from '../../src/career/debut'
import { replaceManager } from '../../src/career/manager-review'
import { npcOf } from '../../src/npc/state'
import { newWorld } from './fixtures'

/** 입단 면담을 끝낸 월드 */
const settled = () => { const w = newWorld(1); welcomeOf(w); w.me.chats = []; return w }

test('감독이 바뀌면 다음 아침에 새 감독이 인사하는 면담이 한 번 뜨고, 다음 날에는 없다', () => {
  const w = settled()
  expect(welcomeOf(w)).toBeNull() // 감독이 그대로면 없다
  const { hired } = replaceManager(w, w.me.teamId)
  const got = welcomeOf(w)!
  expect(got.chats[0].topic).toBe('meet.team')
  expect(got.chats[0].line).toBe(`새로 부임한 ${hired}입니다. 앞으로 잘 부탁합니다. 잠깐 얘기 좀 합시다.`)
  expect(npcOf(w, 'manager').trust).toBe(50)
  w.me.chats = []
  expect(welcomeOf(w)).toBeNull()
})

test('다른 구단의 감독 교체에는 면담이 없다', () => {
  const w = settled(), other = w.me.teamId === 'NYY' ? 'LAD' : 'NYY'
  replaceManager(w, other)
  expect(welcomeOf(w)).toBeNull()
})

test('부상 중에는 미루고 나으면 한 번 뜬다', () => {
  const w = settled(), st = w.status[w.me.playerId]
  replaceManager(w, w.me.teamId)
  st.injury = { name: '근육통', daysLeft: 5, spec: {} as never }
  expect(welcomeOf(w)).toBeNull()
  st.injury = null
  expect(welcomeOf(w)!.chats[0].line).toContain('새로 부임한')
})

test('감독이 두 번 바뀌어도 면담은 한 번이고, 마지막 감독이 인사한다', () => {
  const w = settled()
  replaceManager(w, w.me.teamId); const { hired } = replaceManager(w, w.me.teamId)
  expect(welcomeOf(w)!.chats[0].line).toContain(hired)
})
