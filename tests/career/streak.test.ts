import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { rotationOf } from '../../src/career/lineup'
import { STREAK } from '../../src/career/rules'
import { streakOf, tickStreaks } from '../../src/career/streak'
import { applyAction } from '../../src/career/training'
import { withForm } from '../../src/sim/game'
import { formLevel } from '../../src/ui/format'
import { newWorld, pitcherInput } from './fixtures'

test('흐름 속에서 보내는 비율: 타자 약 30%, 선발은 더 적게, 불펜은 더 많이. 호조와 부진은 반반', () => {
  const w = newWorld(1)
  const groups = { bat: [] as string[], sp: [] as string[], rp: [] as string[] }
  for (const ids of Object.values(w.clubs)) {
    const sp = new Set(rotationOf(w, ids).map(p => p.id))
    for (const id of ids) groups[w.players[id].position !== 'P' ? 'bat' : sp.has(id) ? 'sp' : 'rp'].push(id)
  }
  const n = { bat: 0, sp: 0, rp: 0 }; let hot = 0, cold = 0
  for (let d = 0; d < 400; d++) {
    w.dayIndex = d
    tickStreaks(w)
    if (d < 100) continue
    for (const k of ['bat', 'sp', 'rp'] as const) for (const id of groups[k]) {
      const s = w.status[id].streak
      if (!s) continue
      n[k]++; if (s.d > 0) hot++; else cold++
      const r = STREAK[k]
      expect(s.total >= r.days[0] && s.total <= r.days[1] && Math.abs(s.d) >= r.power[0] && Math.abs(s.d) <= r.power[1]).toBe(true)
    }
  }
  const share = (k: 'bat' | 'sp' | 'rp') => n[k] / (groups[k].length * 300)
  expect(share('bat')).toBeGreaterThan(0.26); expect(share('bat')).toBeLessThan(0.34)
  expect(share('sp')).toBeLessThan(share('bat')); expect(share('rp')).toBeGreaterThan(share('bat'))
  expect(hot / (hot + cold)).toBeGreaterThan(0.47); expect(hot / (hot + cold)).toBeLessThan(0.53)
})
test('세기는 끝 무렵 3분의 1 동안 줄어든다', () => {
  const at = (left: number) => streakOf({ streak: { d: -6, left, total: 12 } })
  expect([12, 4, 3, 2, 1].map(at)).toEqual([-6, -6, -5, -3, -2])
  expect(streakOf({})).toBe(0)
})
test('타자는 컨택·파워·선구만, 투수는 구속·구위·무브먼트·제구만 오르내린다', () => {
  const w = newWorld(1, pitcherInput), pitcher = w.players[w.me.playerId]
  const hitter = Object.values(w.players).find(p => p.position !== 'P')!
  const h = withForm(hitter, undefined, { [hitter.id]: 4 }), p = withForm(pitcher, undefined, { [pitcher.id]: -4 })
  for (const k of ['contact', 'power', 'eye'] as const) expect(h.bat[k]).toBe(Math.min(99, hitter.bat[k] + 4))
  for (const k of ['speed', 'fielding', 'arm'] as const) expect(h.bat[k]).toBe(hitter.bat[k])
  for (const k of ['velocity', 'stuff', 'movement', 'control'] as const) expect(p.pitch![k]).toBe(Math.max(1, pitcher.pitch![k] - 4))
  expect(p.pitch!.stamina).toBe(pitcher.pitch!.stamina); expect(p.bat).toEqual(pitcher.bat)
  // 컨디션은 전부에, 흐름은 그 위에
  expect(withForm(hitter, { [hitter.id]: 1 }, { [hitter.id]: 4 }).bat.speed).toBe(Math.min(99, hitter.bat.speed + 1))
})
test('부진 중에 쉬면 하루 더 줄고, 호조는 그대로다', () => {
  const w = newWorld(1), st = w.status[w.me.playerId]
  st.streak = { d: -3, left: 5, total: 10 }; applyAction(w, { kind: 'rest' }); expect(st.streak!.left).toBe(4)
  st.streak = { d: 3, left: 5, total: 10 }; applyAction(w, { kind: 'rest' }); expect(st.streak!.left).toBe(5)
  st.streak = { d: -3, left: 1, total: 10 }; applyAction(w, { kind: 'rest' }); expect(st.streak).toBeUndefined()
})
test('하루를 진행하면 돌아간다', async () => {
  const w = newWorld(2)
  for (let i = 0; i < 10; i++) await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  expect(Object.values(w.status).filter(s => s.streak).length).toBeGreaterThan(100)
})
test('화면에는 다섯 단계로만 보여 준다', () => {
  const w = newWorld(3), st = w.status[w.me.playerId]
  const label = (d: number) => { st.streak = d ? { d, left: 10, total: 10 } : undefined; return formLevel(w).label }
  expect([5, 2, 0, -2, -5].map(label)).toEqual(['최상', '좋음', '보통', '부진', '깊은 부진'])
  expect(formLevel(newWorld(3, pitcherInput))).toEqual({ label: '보통', tone: 'normal' })
})
