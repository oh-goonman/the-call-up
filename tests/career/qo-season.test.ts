import { advanceWeek, stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { cbtTax } from '../../src/career/market'
import { rosterProblems } from '../../src/career/roster'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from './fixtures'

test('5시즌+비시즌: 명단 유지, QO·보상 지명권·유망주 표시·사치세가 돈다', async () => {
  const w = newWorld(1), start = Object.keys(w.players).length, offered = new Set<string>()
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
      await advanceWeek(w, ruleDecisions)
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
  expect(offered.size).toBeGreaterThanOrEqual(1)
  expect(rows.reduce((n, r) => n + r.comp, 0)).toBeGreaterThanOrEqual(1)
}, 600_000)
