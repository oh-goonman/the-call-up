import { ROLE_OUTS, simulateGame, type TeamGameSide } from '../../src/sim/game'
import type { PenRole } from '../../src/sim/plan'
import { createRng } from '../../src/sim/rng'
import { indoor, makeSide } from './fixtures'

const ROLES: PenRole[] = ['closer', 'setup', 'setup', 'middle', 'middle', 'long', 'swing', 'chase']
const withRoles = (s: TeamGameSide): TeamGameSide => ({ ...s, plan: { ...s.plan, roles: Object.fromEntries(s.bullpen.map((p, i) => [p.id, ROLES[i]])) } })

test('구원 투수는 보직의 기준 길이를 채우면 다음 이닝 시작에 내려온다: 필승조·중간계투는 대개 1이닝, 롱릴리프는 더 길게', () => {
  const rng = createRng(5), outs: Record<string, number[]> = {}
  for (let i = 0; i < 300; i++) {
    const home = withRoles(makeSide(rng, 'H')), away = withRoles(makeSide(rng, 'A'))
    const r = simulateGame({ home, away, weather: indoor, postseason: false }, rng)
    for (const s of [home, away]) for (const p of s.bullpen) { const l = r.pitching[p.id]; if (l) (outs[s.plan.roles![p.id]] ??= []).push(l.outs) }
  }
  const avg = (r: string) => outs[r].reduce((a, x) => a + x, 0) / outs[r].length
  for (const r of ['setup', 'middle']) {
    expect(avg(r)).toBeLessThan(ROLE_OUTS.setup + 1)
    // 이닝 중간에 올라와 그 이닝을 마저 던지고 한 이닝을 더 던지는 경우까지 2이닝 안쪽이다(마지막 투수로 연장을 끄는 경우는 드물다)
    expect(outs[r].filter(x => x > 2 * ROLE_OUTS[r as PenRole]).length / outs[r].length).toBeLessThan(0.05)
  }
  expect(avg('long')).toBeGreaterThan(avg('setup'))
})
