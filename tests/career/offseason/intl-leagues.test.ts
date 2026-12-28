import { expect, test } from 'vitest'
import { ageLeagues, ensureLeagues, leagueOf } from '../../../src/career/intl/leagues'
import { createTournament, endTournament } from '../../../src/career/intl/tournament'
import { fromJson, toJson } from '../../../src/save'
import { newWorld } from '../../support/career'

test('리그 선수: 대표팀에 뽑히면 대회 동안만 선수 목록에 들어가고 리그에는 남으며, 저장해도 같고, 해마다 나이를 먹는다', () => {
  const w = newWorld(1)
  const s = createTournament(w, 'premier12')
  const picked = Object.values(s.rosters).flat().filter(id => leagueOf(w, id))
  expect(picked.length).toBeGreaterThan(0)
  for (const id of picked) { expect(w.players[id]).toBeDefined(); expect(s.temps).toContain(id) }
  const r = fromJson(toJson(w))
  expect(r.ok && toJson(r.world)).toBe(toJson(w))
  endTournament(w)
  for (const id of picked) { expect(w.players[id]).toBeUndefined(); expect(leagueOf(w, id)).toBeDefined() }
  const ages = new Map(ensureLeagues(w).map(p => [p.id, p.age]))
  ageLeagues(w)
  const stayed = w.leagues!.filter(p => ages.has(p.id))
  expect(stayed.length).toBeGreaterThan(w.leagues!.length * 0.8)
  for (const p of stayed) expect(p.age).toBe(ages.get(p.id)! + 1)
  expect(w.leagues!.length).toBe(ages.size)   // 은퇴한 자리는 같은 리그 신인이 채운다
})
