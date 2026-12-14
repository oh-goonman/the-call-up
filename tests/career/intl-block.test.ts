import { expect, test } from 'vitest'
import { ruleDecisions } from '../../src/career/decisions'
import { onInjury } from '../../src/career/medical'
import { advanceWeek } from '../../src/career/offseason'
import { clubRefusal } from '../../src/career/intl/roster'
import { createTournament, intlSideIds } from '../../src/career/intl/tournament'
import { IL_LONG_DAYS, INTL } from '../../src/career/rules'
import type { World } from '../../src/career/world'
import { newWorld } from './fixtures'

const star = (w: World) => Object.assign(w.players[w.me.playerId].bat, { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 })
const wbc = (seed = 1) => { const w = newWorld(seed); star(w); Object.assign(w, { phase: 'offseason', year: 2029, offseasonWeek: INTL.wbcWeek }); return w }

test('젊고 건강하면 구단이 막지 않는다', () => {
  const w = wbc()
  createTournament(w, 'wbc')
  expect(intlSideIds(w)).toContain(w.me.playerId)
  expect(clubRefusal(w, 'wbc')).toBeNull()
})

test('35세 이상이거나 최근 긴 부상이 있으면 일부 해에 막는다', () => {
  for (const risk of [(w: World) => { w.players[w.me.playerId].age = 36 }, (w: World) => { w.me.longInjury = w.year - 1 }]) {
    const w = wbc()
    createTournament(w, 'wbc')
    risk(w)
    // 해(시드)마다 다르고, 같은 해에는 같은 답
    const said = Array.from({ length: 30 }, (_, i) => clubRefusal({ ...w, seed: i }, 'wbc'))
    expect(said.filter(Boolean).length).toBeGreaterThan(5)
    expect(said.filter(x => !x).length).toBeGreaterThan(2)
    expect(clubRefusal(w, 'wbc')).toBe(clubRefusal(w, 'wbc'))
  }
})

test('막히면 대표팀에서 빠지고 프런트가 알려 주며 주가 넘어간다', async () => {
  const w = wbc()
  w.players[w.me.playerId].age = 36
  w.seed = Array.from({ length: 30 }, (_, i) => i).find(i => { const c = wbc(); c.players[c.me.playerId].age = 36; createTournament(c, 'wbc'); return clubRefusal({ ...c, seed: i }, 'wbc') })!
  const events = await advanceWeek(w, ruleDecisions)
  expect(events.find(e => e.from === 'front' && e.text.includes('차출'))).toBeTruthy()
  expect(w.intl).toBeUndefined()
  expect(w.me.intl ?? []).toEqual([])
  expect(w.offseasonWeek).toBe(INTL.wbcWeek + 1)
})

test('프리미어12는 40인 명단이면 뽑힐 실력이어도 구단이 보내지 않는다', () => {
  const w = newWorld(1); star(w); Object.assign(w, { phase: 'offseason', year: 2027, offseasonWeek: INTL.premier12Week })
  createTournament(w, 'premier12')
  if (!w.forty[w.me.teamId].includes(w.me.playerId)) w.forty[w.me.teamId].push(w.me.playerId)
  expect(clubRefusal(w, 'premier12')).toContain('40인')
})

test('긴 부상은 해를 기록한다', () => {
  const w = newWorld(1)
  w.status[w.me.playerId].injury = { name: '골절', daysLeft: IL_LONG_DAYS, spec: { name: '골절', severity: 'major', minDays: 60, maxDays: 90 } }
  onInjury(w)
  expect(w.me.longInjury).toBe(w.year)
})
