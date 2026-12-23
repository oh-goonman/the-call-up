import { expect, test } from 'vitest'
import { expectedContact, styleMods, type PaContext } from '../../src/sim/pa'
import { resolvePaPitches } from '../../src/sim/pitch'
import { createRng } from '../../src/sim/rng'
import { BASE_DIST } from '../../src/sim/styles'
import { absDay } from '../../src/career/form'
import { diagnose, luckOf, slumpTalks, type XRec } from '../../src/career/slump'
import { indoor, styledBatter, styledPitcher } from '../sim/fixtures'
import { newWorld } from './fixtures'

test('기대 타구 결과: 실제 인플레이 결과의 평균과 맞는다(안타·홈런)', () => {
  const batter = { ...styledBatter('gap'), dist: { ...BASE_DIST } }, pitcher = { ...styledPitcher('flyball'), dist: { ...BASE_DIST } }
  const ctx: PaContext = { batter, pitcher, defenseFielding: 50, weather: indoor, clutch: false, timesFaced: 1, guessTarget: null, postseason: false }
  const ms = styleMods(ctx), rng = createRng(4)
  let n = 0, hits = 0, hr = 0, xh = 0, xhr = 0
  for (let i = 0; i < 60000; i++) {
    const r = resolvePaPitches(ctx, rng)
    if (!('bbType' in r) || !r.bbType || !r.quality) continue
    const x = expectedContact(ctx, ms, r.bbType, r.quality)
    n++; xh += x[0] + x[1] + x[2] + x[3]; xhr += x[0]
    if (['1B', '2B', '3B', 'HR'].includes(r.outcome)) hits++
    if (r.outcome === 'HR') hr++
  }
  expect(Math.abs(xh / hits - 1)).toBeLessThan(0.03); expect(Math.abs(xhr / hr - 1)).toBeLessThan(0.08)
  expect(n).toBeGreaterThan(20000)
})

const rec = (o: string, x?: XRec['x']): XRec => ({ o, ...(x && { x }), risp: false, on: 0, rbi: 0 })
const unlucky = (n: number): XRec[] => Array.from({ length: n }, () => rec('OUT', [0.05, 0.3, 0.08, 0.01])) // 늘 아웃이 되지만 안타가 날 만한 타구

test('통계적 불운: 타구 질에 견줘 결과가 나쁘면 점수가 오르고, 표본이 작으면 믿지 않으며, 투수는 반대로 본다', () => {
  const w = newWorld(1)
  w.me.xlog = unlucky(40)
  const bat = luckOf(w)
  expect(bat.score).toBeGreaterThan(0.4); expect(bat.label).toContain('불운')
  w.me.xlog = unlucky(6); expect(luckOf(w).score).toBe(0)
  w.me.xlog = [...Array.from({ length: 40 }, () => rec('1B', [0.05, 0.4, 0.08, 0.01])), ...Array.from({ length: 40 }, () => rec('1B', [0.05, 0.4, 0.08, 0.01]))]
  expect(luckOf(w).score).toBe(0) // 운이 좋았다
  // 기대 성적 자체가 떨어졌으면 불운이 아니다
  const good = Array.from({ length: 60 }, () => rec('OUT', [0.1, 0.5, 0.1, 0.02]))
  w.me.xlog = [...good, ...unlucky(40)]
  const dropped = luckOf(w).score
  w.me.xlog = [...Array.from({ length: 60 }, () => rec('OUT', [0.05, 0.3, 0.08, 0.01])), ...unlucky(40)]
  expect(dropped).toBeLessThan(luckOf(w).score)
})

test('진단: 체력 → 심리 → 불운 → 전술 → 기술 순으로 기준을 넘은 하나, 7일 간격', () => {
  const w = newWorld(1), me = w.me.playerId
  w.phase = 'season'
  const st = w.status[me]
  st.fatigue = 90; st.form = -3; st.press = 4
  expect(diagnose(w).cause).toBe('body')
  st.fatigue = 10
  expect(diagnose(w).cause).toBe('confidence')
  st.form = -1; expect(diagnose(w).cause).toBe('pressure')
  st.press = 0; w.me.xlog = unlucky(40); expect(diagnose(w).cause).toBe('luck')
  // 부진 중에만, 7일마다 한 번
  w.me.log = Array.from({ length: 10 }, (_, d) => ({ y: w.year, d, club: `${w.me.teamId}:${w.me.level}`, played: true, started: true, slot: 3, role: null, bat: null, pitch: null })) as never
  st.form = -1; expect(slumpTalks(w)).toEqual([])
  st.form = -3; st.fatigue = 90
  const talk = slumpTalks(w)
  expect(talk).toHaveLength(1); expect(talk[0].topic).toBe('slump.body')
  w.me.diagAt = absDay(w) - 3; expect(slumpTalks(w)).toEqual([])
  w.me.diagAt = absDay(w) - 7; expect(slumpTalks(w)).toHaveLength(1)
})
