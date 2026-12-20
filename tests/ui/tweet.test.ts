import { expect, test } from 'vitest'
import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { npcOf } from '../../src/npc/state'
import { careerLog, tweetOf } from '../../src/ui/format'
import { newWorld } from '../career/fixtures'

test('기사는 쓴 기자 이름·아이디·본문으로 보여 주고, 팀을 옮겨도 쓴 사람이 유지된다', async () => {
  const w = newWorld(1)
  for (let i = 0; i < 60 && !w.news.some(n => n.kind === 'media'); i++) await stepDay(w, { kind: 'rest' }, ruleDecisions)
  const item = careerLog(w).find(n => n.kind === 'media')!
  const team = w.me.teamId, name = npcOf(w, 'media', team).name
  w.me.teamId = team === 'NYY' ? 'LAD' : 'NYY'
  expect(tweetOf(w, item)).toEqual({ name, handle: `@${team.toLowerCase()}_beat` })
})

test('예전 기사: 쓴 사람이 없으면 지금 담당 기자', () => {
  const w = newWorld(1)
  expect(tweetOf(w, { year: w.year, dayIndex: 0, text: '예전 기사', kind: 'media' })).toEqual({ name: npcOf(w, 'media').name, handle: `@${w.me.teamId.toLowerCase()}_beat` })
})
