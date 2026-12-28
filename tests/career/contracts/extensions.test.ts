import { expect, test } from 'vitest'
import { aiExtensions, EXTENSION } from '../../../src/career/extensions'
import { clubKey } from '../../../src/career/world'
import { TEAMS } from '../../../src/data/teams'
import { newWorld } from '../../support/career'

test('AI 연장 계약: 내 선수는 빼고, 구단마다 상한 안에서 메이저 선수와 다년 계약을 맺으며 소식이 남는다', () => {
  const w = newWorld(1); w.phase = 'offseason'; w.offseasonWeek = 14
  const before = new Map(Object.entries(w.status).map(([id, s]) => [id, s.contract && { ...s.contract }]))
  const done = aiExtensions(w)
  expect(done.length).toBeGreaterThan(0)
  expect(done).not.toContain(w.me.playerId)
  for (const t of TEAMS) expect(done.filter(id => w.clubs[clubKey(t.id, 'MLB')].includes(id)).length).toBeLessThanOrEqual(EXTENSION.perTeam)
  for (const id of done) {
    const c = w.status[id].contract!
    expect(c.yearsLeft).toBeGreaterThanOrEqual(2)
    expect(c).not.toEqual(before.get(id))
  }
  expect(w.news.filter(n => n.tag === '연장 계약')).toHaveLength(done.length)
})
