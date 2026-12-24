import { PITCH_TYPES, type PitchType } from '../../src/sim/repertoire'
import { previewProf, toggleBlock, wheelLayout } from '../../src/ui/pitch-wheel'

test('휠 배치: 9개 구종이 모두 있고 서로 겹치지 않으며 포심이 위쪽 가운데다', () => {
  const pos = wheelLayout('R')
  expect(Object.keys(pos).sort()).toEqual([...PITCH_TYPES].sort())
  expect(pos.four.x).toBe(0); expect(pos.four.y).toBeLessThan(0)
  let min = Infinity
  for (const a of PITCH_TYPES) for (const b of PITCH_TYPES) if (a < b) min = Math.min(min, Math.hypot(pos[a].x - pos[b].x, pos[a].y - pos[b].y))
  expect(min).toBeGreaterThanOrEqual(0.4)   // 112px 기준 39px 이상이라 눌리는 칸(38px)이 겹치지 않는다
})
test('휠 배치: 좌투수는 좌우만 뒤집히고, 가라앉는 구종일수록 아래에 놓인다', () => {
  const r = wheelLayout('R'), l = wheelLayout('L')
  for (const t of PITCH_TYPES) { expect(l[t].x).toBeCloseTo(-r[t].x); expect(l[t].y).toBe(r[t].y) }
  expect(r.fork.y).toBeGreaterThan(r.splitter.y); expect(r.splitter.y).toBeGreaterThan(r.four.y)
  expect(r.slider.x).toBeLessThan(0); expect(r.two.x).toBeGreaterThan(0)   // 글러브 쪽 / 팔 쪽
})
test('토글 막기: 더 담을 수 없을 때만 막고, 빼는 것은 늘 된다', () => {
  const p = (...t: PitchType[]) => t
  expect(toggleBlock(p('four', 'slider', 'change'), 'curve', 'fastball')).toBeNull()
  expect(toggleBlock(p('four', 'slider', 'change', 'curve'), 'fork', 'fastball')).toContain('최대 4개')
  expect(toggleBlock(p('four', 'slider', 'change', 'curve'), 'curve', 'fastball')).toBeNull()   // 이미 고른 구종은 빼면 된다
  expect(toggleBlock(p(), 'four', 'fastball')).toBeNull()                                         // 처음에는 아무것도 없다
  expect(toggleBlock(p('four', 'slider'), 'slider', 'fastball')).toBeNull()                       // 최소 개수 아래로 내려도 막지 않는다(다음 단계에서 본다)
  expect(toggleBlock(p('four', 'two', 'slider', 'curve', 'change', 'cutter', 'splitter'), 'fork', 'arsenal')).toContain('최대 7개')
})
test('숙련도 미리보기: 고르는 중에도 보이고, 주무기 계열이 아직 없으면 값이 없다', () => {
  expect(previewProf([], 'fastball')).toBeNull()
  expect(previewProf(['slider'], 'fastball')).toBeNull()                                          // 주무기(패스트볼 계열)가 아직 없다
  expect(previewProf(['four'], 'fastball')).toEqual({ four: 85 })
  expect(previewProf(['four', 'slider', 'change'], 'fastball')).toEqual({ four: 85, slider: 50, change: 50 })
  expect(previewProf(['four'], 'arsenal')).toEqual({ four: 75 })
})
