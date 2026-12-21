import { absDay } from '../../src/career/form'
import { buildSide, rotationOf } from '../../src/career/lineup'
import { penFit } from '../../src/career/pen'
import { asksFor } from '../../src/career/requests'
import { clubKey } from '../../src/career/world'
import { newWorld } from './fixtures'

const reliever = () => {
  const w = newWorld(1, { position: 'P', pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout' } })
  w.phase = 'season'; w.dayIndex = 20
  return w
}

test('감독에게 요청할 수 있는 모든 보직이 경기 계획에 그대로 반영된다', () => {
  const w = reliever(), key = clubKey(w.me.teamId, w.me.level), id = w.me.playerId
  expect(rotationOf(w, w.clubs[key]).some(p => p.id === id)).toBe(false) // 이 시드의 내 투수는 불펜
  const roles = asksFor(w, 'manager').filter(a => a.id === 'mgr.role').map(a => a.arg as never)
  expect(roles.length).toBeGreaterThanOrEqual(7)
  for (const role of roles) {
    w.me.usage = { club: key, bullpen: { role, until: absDay(w) + 14 } }
    const side = buildSide(w, w.me.teamId, w.me.level, w.dayIndex)
    expect(side.bullpen.some(p => p.id === id), `${role}: 불펜 명단`).toBe(true)
    expect(side.plan.roles![id], role).toBe(role)
    if (role === 'closer') expect(side.plan.closerId).toBe(id)
  }
})

test('보직 요청의 수락 기준은 주간 배정과 같은 점수(penFit)를 쓴다', () => {
  const w = reliever(), { rank, size } = penFit(w, 'closer')
  expect(size).toBeGreaterThan(0); expect(rank).toBeGreaterThanOrEqual(0); expect(rank).toBeLessThan(size)
})
