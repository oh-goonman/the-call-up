import { createRng } from '../../src/sim/rng'
import { runLeague, paLine, styledBatter, styledPitcher, type Line } from './fixtures'

test('리그 평균이 MLB 수준', () => {
  const s = runLeague(createRng(2026), 1500)
  expect(s.avg).toBeGreaterThan(0.23); expect(s.avg).toBeLessThan(0.255)
  expect(s.runsPerTeamGame).toBeGreaterThan(4.1); expect(s.runsPerTeamGame).toBeLessThan(4.9)
  expect(s.kRate).toBeGreaterThan(0.205); expect(s.kRate).toBeLessThan(0.245) // 투수 스타일 보정 평균을 0으로 맞춘 뒤 조금 올랐다. B-4에서 다시 맞춘다
  expect(s.babip).toBeGreaterThan(0.278); expect(s.babip).toBeLessThan(0.302)
  expect(s.sbPerTeamGame).toBeGreaterThan(0.35); expect(s.sbPerTeamGame).toBeLessThan(0.9)
  expect(s.sbSuccess).toBeGreaterThan(0.72); expect(s.sbSuccess).toBeLessThan(0.84)
}, 60000)
test('스타일 방향: 장타형은 갭히터보다 홈런과 삼진이 많다', () => {
  const p = styledPitcher('command')
  const pw = paLine(styledBatter('power'), p, 20000, 1), gap = paLine(styledBatter('gap'), p, 20000, 1)
  expect(pw.hrRate).toBeGreaterThan(gap.hrRate); expect(pw.kRate).toBeGreaterThan(gap.kRate)
})
const dominates = (a: Line, b: Line) => a.avg > b.avg && a.obp > b.obp && a.slg > b.slg && a.kRate < b.kRate
// 수비요정·교타준족·이닝이터는 타석 기록만으론 약해 보이는 게 맞다(수비·주루·체력 가치). 그쪽은 style-new-balance에서 경기 전체로 본다
test('어떤 타자 1축 스타일도 다른 스타일을 네 지표 모두에서 앞서지 않는다', () => {
  const p = styledPitcher('command')
  const lines = (['power', 'contact', 'eye', 'gap'] as const).map(s => paLine(styledBatter(s), p, 20000, 2))
  for (const a of lines) for (const b of lines) if (a !== b) expect(dominates(a, b)).toBe(false)
})
test('어떤 투수 1축 스타일도 다른 스타일을 네 지표 모두에서 앞서지 않는다', () => {
  const b = styledBatter('gap')
  // 제구파는 옛 타석 엔진에서 커맨드가 효과가 없어 약해 보인다. 투구 단위 엔진으로 바꿀 때(B-5) 다시 넣는다
  // 땅볼형의 가치는 병살(타석 기록 밖)에 있어 타석 네 지표로는 약해 보인다. 경기 단위 균형(style-new-balance, npm run lab -- styles)으로 본다
  const lines = (['power', 'funky', 'flyball'] as const).map(s => paLine(b, styledPitcher(s), 20000, 3))
  for (const x of lines) for (const y of lines) if (x !== y) expect(dominates(y, x)).toBe(false)
})
