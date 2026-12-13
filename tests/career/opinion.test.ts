import { expect, test } from 'vitest'
import { opinionOf } from '../../src/career/opinion'
import { npcOf } from '../../src/npc/state'
import { newWorld, pitcherInput, playedLog } from './fixtures'

test('감독·코치·프런트만 생각이 있고, 신뢰도에 따라 말이 달라진다', () => {
  const w = newWorld(1)
  expect(opinionOf(w, 'medical')).toBeNull(); expect(opinionOf(w, 'media')).toBeNull()
  for (const role of ['manager', 'coach', 'front'] as const) {
    const seen = [0, 35, 50, 65, 90].map(trust => { npcOf(w, role).trust = trust; return opinionOf(w, role)! })
    expect(new Set(seen).size).toBe(5)
  }
})

test('감독은 기용 빈도를, 코치는 몸 상태와 약점을, FA면 프런트는 할 말이 없다', () => {
  const w = newWorld(1)
  expect(opinionOf(w, 'manager')).toContain('지켜보지 못했')
  playedLog(w, 10); expect(opinionOf(w, 'manager')).toContain('가장 먼저')
  playedLog(w, 10, { started: false, played: false }); expect(opinionOf(w, 'manager')).toContain('벤치')
  w.status[w.me.playerId].fatigue = 80; expect(opinionOf(w, 'coach')).toContain('지쳐')
  w.status[w.me.playerId].fatigue = 0; expect(opinionOf(w, 'coach')).toContain('과제')
  w.me.freeAgent = true; expect(opinionOf(w, 'front')).toContain('계약이 끝난')
})

test('투수는 등판 기록으로 말한다', () => {
  const w = newWorld(1, pitcherInput)
  playedLog(w, 10, { role: 'SP' }); expect(opinionOf(w, 'manager')).toContain('선발')
  playedLog(w, 10, { role: 'RP', started: false }); expect(opinionOf(w, 'manager')).toContain('불펜')
})
