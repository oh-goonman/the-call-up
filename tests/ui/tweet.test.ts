import { expect, test } from 'vitest'
import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { npcOf } from '../../src/npc/state'
import { inboxItems, tweetOf } from '../../src/ui/format'
import { newWorld } from '../career/fixtures'

test('기사는 쓴 기자 이름·아이디·본문으로 보여 주고, 팀을 옮겨도 쓴 사람이 유지된다', async () => {
  const w = newWorld(1)
  for (let i = 0; i < 60 && !w.news.some(n => n.kind === 'media'); i++) await stepDay(w, { kind: 'rest' }, ruleDecisions)
  const item = inboxItems(w).find(n => n.kind === 'media')!
  const team = w.me.teamId, name = npcOf(w, 'media', team).name
  w.me.teamId = team === 'NYY' ? 'LAD' : 'NYY'
  expect(tweetOf(w, item)).toEqual({ name, handle: `@${team.toLowerCase()}_beat`, body: item.text, popularity: null })
})

test('예전 기사: 쓴 사람이 없으면 지금 담당 기자, 인기도 표시는 따로 떼어 보여 준다', () => {
  const w = newWorld(1)
  const who = { name: npcOf(w, 'media').name, handle: `@${w.me.teamId.toLowerCase()}_beat` }
  expect(tweetOf(w, { year: w.year, dayIndex: 0, text: '예전 기사', kind: 'media' })).toEqual({ ...who, body: '예전 기사', popularity: null })
  expect(tweetOf(w, { year: w.year, dayIndex: 0, text: '예전 기사 (인기도 +3)', kind: 'media' })).toEqual({ ...who, body: '예전 기사', popularity: '+3' })
})
