import { expect, test } from 'vitest'
import { competitionFor, worldCompetition } from '../../src/career/competition'
import { entryOffers } from '../../src/career/offers'
import { overall } from '../../src/career/overall'
import { buildLeague, clubKey, createWorld, initialMlbDays, initialYearsLeft } from '../../src/career/world'
import { TEAMS } from '../../src/data/teams'
import { hitterInput, newWorld } from './fixtures'

test('경쟁 강도가 보는 메이저 주전의 계약은 실제 월드의 처음 계약과 같다', () => {
  const offers = entryOffers({ seed: 3, me: hitterInput })
  const w = createWorld({ seed: 3, me: hitterInput, teamId: offers[0].teamId })
  for (const id of w.clubs[clubKey(TEAMS[0].id, 'MLB')]) {
    const p = w.players[id]
    expect(initialYearsLeft(3, id, initialMlbDays(3, id, p.age))).toBe(w.status[id].contract!.yearsLeft)
  }
  for (const o of offers) expect(['low', 'mid', 'high']).toContain(o.competition!.tier)
}, 60000)

test('같은 포지션 경쟁자가 강해질수록 경쟁이 세지고, 메이저 주전이 늙으면 약해진다', () => {
  const { players, clubs, me, level } = buildLeague({ seed: 4, me: hitterInput })
  const team = TEAMS[5].id
  const score = () => competitionFor(4, me, level, players, clubs)(team).score
  const before = score()
  const rival = clubs[clubKey(team, level)].map(id => players[id]).filter(p => p.position === 'SS' && p.id !== me.id)
    .sort((a, b) => overall(b) - overall(a))[0]
  const bump = (d: number) => { for (const k of Object.keys(rival.bat) as (keyof typeof rival.bat)[]) rival.bat[k] += d }
  bump(15)
  expect(score()).toBeGreaterThan(before)
  bump(-15)
  const starter = clubs[clubKey(team, 'MLB')].map(id => players[id]).filter(p => p.position === 'SS').sort((a, b) => overall(b) - overall(a))[0]
  const age = starter.age
  starter.age = 26; const young = score()
  starter.age = 35; const old = score()
  starter.age = age
  expect(old).toBeLessThan(young)
})

test('경력 중 FA 제안의 경쟁 강도는 실제 잔여 계약을 보고, 마이너 계약이면 트리플A부터 센다', () => {
  const w = newWorld(1)
  const team = TEAMS.find(t => t.id !== w.me.teamId)!.id
  const ss = (l: 'MLB' | 'AAA') => w.clubs[clubKey(team, l)].filter(id => w.players[id].position === 'SS').length
  const major = worldCompetition(w, false)(team), minor = worldCompetition(w, true)(team)
  if (w.me.level === 'MLB') expect(major.rivals).toBe(ss('MLB'))
  expect([minor.rivals, minor.upper]).toEqual([ss('AAA'), ss('MLB')])
  const st = major.starter ?? minor.starter
  const p = w.clubs[clubKey(team, 'MLB')].map(id => w.players[id]).find(p => p.position === 'SS' && p.age === st?.age && Math.round(overall(p)) === st?.overall)
  expect(st && p && st.years).toBe(p && w.status[p.id].contract!.yearsLeft)
})
