import { stepDay } from '../../../src/career/career'
import { ruleDecisions } from '../../../src/career/decisions'
import { cbtTax } from '../../../src/career/market'
import { rosterProblems } from '../../../src/career/roster'
import { TEAMS } from '../../../src/data/teams'
import { newWorld, nextWeek } from '../../support/career'

/**
 * 5시즌+비시즌을 선택 없이 한 번 돌려 장기 불변식과 연도별 제도(룰5, QO·보상 지명권·유망주 표시·사치세)를 함께 본다.
 * 같은 월드를 따로 두 번 돌리던 두 시험을 하나로 합쳤다.
 */
test('5시즌+비시즌: 명단·선수 수 유지, 룰5 지명, QO·보상 지명권·유망주 표시·사치세가 돈다', async () => {
  const w = newWorld(2), start = Object.keys(w.players).length, offered = new Set<string>(), picks: number[] = []
  const rows: { year: number; qo: number; comp: number; ppi: number; marked: number; taxed: number }[] = []
  for (let year = 1; year <= 5; year++) {
    let drafted = false
    for (let d = 0; w.phase !== 'offseason' && d < 700; d++) {
      const draftDay = w.phase === 'season' && w.schedule[w.dayIndex + 1]?.kind === 'allstar'
      await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
      if (draftDay) { expect(w.extraPicks).toEqual([]); drafted = true }
    }
    expect(drafted).toBe(true)
    expect(w.phase).toBe('offseason')
    const ppi = w.extraPicks.filter(p => p.kind === 'ppi').length, taxed = TEAMS.filter(t => cbtTax(w, t.id) > 0).length
    const before = offered.size
    for (let i = 0; i < 20 && w.phase === 'offseason'; i++) {
      const week = w.offseasonWeek
      await nextWeek(w, ruleDecisions)
      if (week === 4) picks.push(Object.values(w.status).filter(s => s.rule5).length)
      for (const [id, s] of Object.entries(w.status)) if (s.qoUsed) offered.add(id)
    }
    expect(w.phase).toBe('season')
    expect(rosterProblems(w)).toEqual([])
    expect(Math.abs(Object.keys(w.players).length - start)).toBeLessThanOrEqual(start * 0.1)
    const marked = Object.values(w.status).filter(s => s.ppi).length
    expect(marked).toBeGreaterThan(0)
    rows.push({ year, qo: offered.size - before, comp: w.extraPicks.filter(p => p.kind === 'comp').length, ppi, marked, taxed })
  }
  console.log(rows.map(r => `${r.year}년차 QO ${r.qo} · comp ${r.comp} · ppi 지명권 ${r.ppi} · ppi 표시 ${r.marked} · 세금 팀 ${r.taxed}`).join('\n'))
  console.log(`룰5 지명(연도별): ${picks.join(', ')}`)
  expect(offered.size).toBeGreaterThanOrEqual(1)
  expect(rows.reduce((n, r) => n + r.comp, 0)).toBeGreaterThanOrEqual(1)
  expect(picks).toHaveLength(5)
  // 30개 구단 거의 전부가 지명하지 않는지 보는 상한. 시드에 따라 23까지 나와 25로 둔다.
  for (const n of picks) expect(n).toBeLessThanOrEqual(25)
  expect(picks.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(1)
}, 1_800_000)
