import { chooseTraining, currentItem, isWelcome, openDay, resolveItem, runDay, canPlay, nextDay } from '../../src/career/agenda'
import { stepDay } from '../../src/career/career'
import { chatOf } from '../../src/career/agenda'
import { TOPICS } from '../../src/career/chat'
import { ruleDecisions as D } from '../../src/career/decisions'
import { moveMe } from '../../src/career/offseason'
import { newWorld } from './fixtures'

const IL_TEXT = '부상자 명단에 올랐습니다'
/** 다친 지 얼마 안 됐지만 곧 부상자 명단에 오르는 긴 부상 */
const longHurt = () => {
  const w = newWorld(1); w.phase = 'season'; w.dayIndex = 30; moveMe(w, 'MLB', true); delete w.me.debut; w.me.metTeam = w.me.teamId; delete w.me.review
  w.status[w.me.playerId].injury = { name: '염좌', daysLeft: 40, spec: { name: '염좌', severity: 'major', minDays: 30, maxDays: 50 } as never }
  return w
}

test('부상자 명단 등재: 아침 일정을 따르면 다음 날 아침에, 그 밖의 진행은 그날 바로 알린다', async () => {
  // 일정 없이 진행: 그날 저녁에 알린다(예전과 같다)
  const plain = longHurt()
  const r = await stepDay(plain, { kind: 'rest' }, D)
  expect(plain.status[plain.me.playerId].il).not.toBeNull()
  expect(r.events.some(e => e.text.includes(IL_TEXT))).toBe(true); expect(plain.me.ilNotice).toBeUndefined()

  // 아침 일정을 따라 진행: 등재는 같은 날 일어나지만 알림은 다음 날 아침 일정에 나온다
  const w = longHurt()
  await openDay(w, D)
  for (let i = currentItem(w); i && i.kind !== 'game'; i = currentItem(w)) {
    if (i.kind === 'training') await chooseTraining(w, { kind: 'rest' })
    else resolveItem(w, i.id, i.kind === 'chat' ? TOPICS[chatOf(w, i)!.topic].options(w, chatOf(w, i)!)[0].id : 'ok')
  }
  expect(canPlay(w)).toBe(true)
  const events = await runDay(w, D)
  expect(w.status[w.me.playerId].il).not.toBeNull()
  expect(events.some(e => e.text.includes(IL_TEXT))).toBe(false); expect(w.agenda!.items.some(i => i.text.includes(IL_TEXT))).toBe(false)
  expect(w.me.ilNotice).toBe(true)
  for (let i = currentItem(w); i; i = currentItem(w)) resolveItem(w, i.id, i.kind === 'chat' ? TOPICS[chatOf(w, i)!.topic].options(w, chatOf(w, i)!)[0].id : 'ok')
  nextDay(w)
  const next = await openDay(w, D)
  expect(next.items.some(i => i.kind === 'notice' && i.text.includes(IL_TEXT))).toBe(true)
  expect(w.me.ilNotice).toBeUndefined()
  expect(isWelcome(next.items[0])).toBe(false)
})
