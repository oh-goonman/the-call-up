import { openDay } from '../../src/career/agenda'
import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { newWorld } from './fixtures'

async function toAllStarDay() {
  const w = newWorld(1)
  while (w.schedule[w.dayIndex].kind !== 'allstar') await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  delete w.agenda
  return w
}

test('내 선수가 뽑히면 올스타전이 경기 일정으로 나오고 내 결과가 남는다', async () => {
  const w = await toAllStarDay(), id = w.me.playerId
  w.allStars!.AL = [...w.allStars!.AL, id]
  const stats = JSON.stringify([w.stats[id], w.me.splits])
  const items = (await openDay(w, ruleDecisions)).items
  expect(items.some(i => i.kind === 'game' && i.text.includes('올스타전'))).toBe(true)
  const { report } = await stepDay(w, { kind: 'rest' }, ruleDecisions)
  expect(report!.myGame).toMatchObject({ allStar: 'away', home: 'NL', away: 'AL', played: true })
  expect(report!.myGame!.bat).not.toBeNull()
  expect(JSON.stringify([w.stats[id], w.me.splits])).toBe(stats) // 시즌 기록에는 넣지 않는다
})
test('뽑히지 않으면 경기 일정이 없다', async () => {
  const w = await toAllStarDay()
  w.allStars!.AL = w.allStars!.AL.filter(x => x !== w.me.playerId); w.allStars!.NL = w.allStars!.NL.filter(x => x !== w.me.playerId)
  const { report } = await stepDay(w, { kind: 'rest' }, ruleDecisions)
  expect(report!.myGame).toBeNull()
})
