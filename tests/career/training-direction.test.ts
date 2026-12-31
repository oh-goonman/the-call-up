import { expect, test } from 'vitest'
import { queueChat, TOPICS } from '../../src/career/chat'
import { teamNeed } from '../../src/career/talks'
import { newWorld, pitcherInput } from '../support/career'

const ids = (w: ReturnType<typeof newWorld>, ctx: Record<string, string>) =>
  TOPICS['coach.direction'].options(w, queueChat(w, 'coach.direction', '', ctx)).map(o => (o.auto ? `${o.id}*` : o.id))

test('훈련 방향: 팀에 필요한 것이 약점·강점과 다르면 셋 중에서 권한다', () => {
  const w = newWorld(1), base = { weak: 'contact', strong: 'power' }
  expect(ids(w, base)).toEqual(['weak*', 'strong'])
  expect(ids(w, { ...base, team: 'fielding' })).toEqual(['team*', 'weak', 'strong'])
  expect(ids(w, { ...base, team: 'contact' })).toEqual(['weak*', 'strong'])
  expect(ids(w, { ...base, team: 'power' })).toEqual(['weak', 'strong*'])
})

test('팀에 필요한 것: 같은 포지션 동료가 가장 처지는 능력치', () => {
  const w = newWorld(1), me = w.players[w.me.playerId]
  const mates = Object.values(w.clubs).flat().map(id => w.players[id]).filter(q => q.position === me.position && q.id !== me.id)
  const mine = w.clubs[`${w.me.teamId}:${w.me.level}`].map(id => w.players[id]).filter(q => q.position === me.position && q.id !== me.id)
  for (const q of mates) q.bat.fielding = 50
  for (const q of mine) q.bat.fielding = 20
  expect(teamNeed(w)?.rating).toBe('fielding')
  expect(teamNeed(w)?.facts).toMatch(/^우리 팀 \S+ 동료는 수비 쪽이 아쉽습니다\.$/)
})

test('투수도 팀에 필요한 것을 찾는다', () => {
  expect(teamNeed(newWorld(1, pitcherInput))?.facts).toMatch(/선발진|불펜/)
})
