import { expect, test } from 'vitest'
import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { npcOf } from '../../src/npc/state'
import { inboxItems, tweetOf } from '../../src/ui/format'
import { newWorld } from '../career/fixtures'

const d = { ...ruleDecisions, media: async () => ({ line: '기사 한 줄', popularityDelta: 3 }) }

test('기사는 쓴 기자 이름·아이디·본문·인기도로 나눠 보여 주고, 팀을 옮겨도 쓴 사람이 유지된다', async () => {
  const w = newWorld(1)
  for (let i = 0; i < 60 && !w.news.some(n => n.kind === 'media'); i++) await stepDay(w, { kind: 'rest' }, d)
  const item = inboxItems(w).find(n => n.kind === 'media')!
  const team = w.me.teamId, name = npcOf(w, 'media', team).name
  w.me.teamId = team === 'NYY' ? 'LAD' : 'NYY'
  expect(tweetOf(w, item)).toEqual({ name, handle: `@${team.toLowerCase()}_beat`, body: '기사 한 줄', popularity: '+3' })
})

test('쓴 사람이 없는 예전 기사는 지금 담당 기자로 보여 주고, 인기도 표시가 없으면 본문만', () => {
  const w = newWorld(1)
  const t = tweetOf(w, { year: w.year, dayIndex: 0, text: '예전 기사', kind: 'media' })
  expect(t).toEqual({ name: npcOf(w, 'media').name, handle: `@${w.me.teamId.toLowerCase()}_beat`, body: '예전 기사', popularity: null })
})
