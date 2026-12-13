import { expect, test } from 'vitest'
import { teamDisplayName } from '../../src/data/teams'
import { formatDate, saveSummary } from '../../src/ui/format'
import { newWorld } from '../career/fixtures'

test('이어하기 정보: 선수·소속·시점', () => {
  const w = newWorld(1)
  const me = w.players[w.me.playerId]
  const s = saveSummary(w)
  expect(s.player).toContain(me.name)
  expect(s.player).toContain(`${me.age}세`)
  expect(s.team).toBe(teamDisplayName(w.me.teamId, w.me.level))
  expect(s.when).toBe(`2027년 ${formatDate(0)} · 정규시즌`)
})

test('비시즌은 몇 주째인지, 은퇴는 소속 대신 은퇴', () => {
  const w = newWorld(1)
  w.phase = 'offseason'; w.offseasonWeek = 2
  expect(saveSummary(w).when).toBe('2027년 · 비시즌 3/20주')
  w.me.retired = true
  expect(saveSummary(w).team).toBe('은퇴')
})
