import { expect, test } from 'vitest'
import { patchPen, refreshPen } from '../../src/career/pen'
import { newWorld } from '../support/career'

const KEY = 'NYM:AAA'

/** 시즌 중 성적을 직접 정할 수 있게 기록을 지운 월드. 성적 점수는 prev(−4~4)를 그대로 읽는다 */
function setup() {
  const w = newWorld(1)
  for (const id of w.clubs[KEY]) { delete w.stats[id]; delete w.history?.[id]; (w.prev ??= {})[id] = 0 }
  refreshPen(w)
  const roles = w.pen![KEY].roles
  const of = (role: string) => Object.keys(roles).find(id => roles[id] === role && id !== w.me.playerId)!
  return { w, closer: of('closer'), setupMan: of('setup') }
}
const after = (w: ReturnType<typeof newWorld>) => { refreshPen(w); return w.pen![KEY].roles }

test('맡던 투수가 부진하기만 하거나 다른 투수가 좋기만 하면 보직은 그대로다', () => {
  for (const [who, score] of [['closer', -4], ['setupMan', 4]] as const) {
    const s = setup(), before = { ...s.w.pen![KEY].roles }
    s.w.prev![s[who]] = score
    s.w.players[s[who]].pitch!.stamina = 1
    expect(after(s.w)).toEqual(before)
  }
})

test('맡던 투수가 부진하고 아래 보직 투수가 좋으면 맞바꾸고, 다음 평가에서는 더 바뀌지 않는다', () => {
  const { w, closer, setupMan } = setup()
  w.prev![closer] = -4; w.prev![setupMan] = 4
  w.players[setupMan].pitch!.stamina = 1 // 성적이 좋아져도 선발진으로 빠지지 않게
  const roles = after(w)
  expect([roles[setupMan], roles[closer]]).toEqual(['closer', 'setup'])
  expect([w.pen![KEY].why![setupMan], w.pen![KEY].why![closer]]).toEqual(['won', 'lost'])
  expect(after(w)).toEqual(roles)
})

test('다쳤다 돌아온 클로저는 추격조부터 시작하고 까닭이 남으며, 대신 맡던 투수는 그대로 클로저다', () => {
  const { w, closer } = setup()
  w.status[closer].injury = { name: '어깨', daysLeft: 30 } as never
  patchPen(w)
  const stand = Object.keys(w.pen![KEY].roles).find(id => w.pen![KEY].roles[id] === 'closer')!
  w.status[closer].injury = null
  patchPen(w)
  expect([w.pen![KEY].roles[closer], w.pen![KEY].why![closer], w.pen![KEY].roles[stand]]).toEqual(['chase', 'rehabStart', 'closer'])
})
