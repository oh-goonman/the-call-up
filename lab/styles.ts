import { list, meanSe, num, sec, table, f, type Opts, type Pool } from './stats'
import { gameNet, leagueSides, mapSide, VARIANTS, variantFn } from './style-variants'

// 스타일 균형: 각 스타일을 팀 전원에게 줬을 때 기본(base) 대비 경기당 득실차 변화.
// 같은 리그(같은 선수)·같은 경기 씨앗으로 짝지어 비교하고, 리그마다 짝 차이 하나를 표본으로 삼아
// 구간(평균 ± z·표준오차)이 한계 안이나 밖으로 확정되면 그 변형은 멈춘다.

export type StylesTask = { kind: 'styles'; league: number; from: number; to: number; variants: string[] }
type Acc = { s: number; ss: number; sd: number; ssd: number }
export type StylesResult = { league: number; n: number; base: { s: number; ss: number }; v: Record<string, Acc> }

export function stylesTask(t: StylesTask): StylesResult {
  const { h, a } = leagueSides(t.league)
  const sides = t.variants.map(v => { const fn = variantFn(v); return fn ? mapSide(h, fn) : h })
  const base = { s: 0, ss: 0 }, v: Record<string, Acc> = Object.fromEntries(t.variants.map(x => [x, { s: 0, ss: 0, sd: 0, ssd: 0 }]))
  for (let i = t.from; i < t.to; i++) {
    const b = gameNet(h, a, t.league, i)
    base.s += b; base.ss += b * b
    t.variants.forEach((name, k) => {
      const x = gameNet(sides[k], a, t.league, i), d = x - b, acc = v[name]
      acc.s += x; acc.ss += x * x; acc.sd += d; acc.ssd += d * d
    })
  }
  return { league: t.league, n: t.to - t.from, base, v }
}

/** 한 리그의 경기들을 chunk 크기 작업으로 나눈다 */
function leagueTasks(league: number, games: number, chunk: number, variants: string[]): StylesTask[] {
  const out: StylesTask[] = []
  for (let from = 0; from < games; from += chunk) out.push({ kind: 'styles', league, from, to: Math.min(games, from + chunk), variants })
  return out
}

export async function runStyles(o: Opts, pool: Pool): Promise<void> {
  const only = list(o, 'only')
  const all = VARIANTS.filter(v => v !== 'base' && (!only || only.some(q => v.includes(q))))
  const games = num(o, 'games', 200), chunk = num(o, 'chunk', 100), round = num(o, 'round', 16)
  const maxLeagues = num(o, 'max', 160), minLeagues = num(o, 'min', 16), z = num(o, 'z', 3), limit = num(o, 'limit', 0.35)
  if (games % 2) throw new Error('--games는 짝수여야 홈·원정이 같은 수가 된다')
  console.log(`스타일 균형: 변형 ${all.length}개 · 리그당 ${games}경기 · 한 바퀴 ${round}리그 · 한계 ±${limit} · ${z}σ · 최대 ${maxLeagues}리그`)

  // 리그별 합: per[v][league] = 그 리그에서의 경기당 짝 차이
  const per: Record<string, number[]> = Object.fromEntries(all.map(v => [v, []]))
  const pairVar = Object.fromEntries(all.map(v => [v, { n: 0, sd: 0, ssd: 0, s: 0, ss: 0, bs: 0, bss: 0 }]))
  const verdict: Record<string, string> = {}
  let active = [...all], next = 0, played = 0
  const t0 = performance.now()
  while (active.length && next < maxLeagues) {
    const leagues = Array.from({ length: Math.min(round, maxLeagues - next) }, (_, i) => next + i)
    next += leagues.length
    const res = await pool.run<StylesResult>(leagues.flatMap(l => leagueTasks(l, games, chunk, active)))
    played += res.reduce((s, r) => s + r.n * (1 + active.length), 0)
    for (const l of leagues) {
      const rs = res.filter(r => r.league === l)
      for (const v of active) {
        per[v].push(rs.reduce((s, r) => s + r.v[v].sd, 0) / games)
        const p = pairVar[v]
        for (const r of rs) { p.n += r.n; p.sd += r.v[v].sd; p.ssd += r.v[v].ssd; p.s += r.v[v].s; p.ss += r.v[v].ss; p.bs += r.base.s; p.bss += r.base.ss }
      }
    }
    // 바퀴가 끝난 뒤에만 판정해 결과가 작업 도착 순서와 무관하다
    active = active.filter(v => {
      if (per[v].length < minLeagues) return true
      const { mean, se } = meanSe(per[v])
      if (Math.abs(mean) + z * se < limit) { verdict[v] = '안' ; return false }
      if (Math.abs(mean) - z * se > limit) { verdict[v] = '밖'; return false }
      return true
    })
    console.log(`  ${next}리그까지 ${sec(performance.now() - t0)} · 남은 변형 ${active.length}`)
  }
  for (const v of active) verdict[v] = '미확정'

  const variance = (s: number, ss: number, n: number) => ss / n - (s / n) ** 2
  const rows = [['변형', '득실차', `±${z}σ`, '리그', '경기', '판정', '짝 효율']]
  for (const v of all) {
    const { mean, se } = meanSe(per[v]), p = pairVar[v]
    // 짝 효율: 따로 뽑았을 때의 분산(var a + var b) ÷ 짝 차이 분산. 1보다 크면 짝 비교가 그만큼 경기 수를 아낀다
    const eff = (variance(p.s, p.ss, p.n) + variance(p.bs, p.bss, p.n)) / variance(p.sd, p.ssd, p.n)
    rows.push([v, f(mean), (z * se).toFixed(3), String(per[v].length), String(p.n), verdict[v], `${eff.toFixed(2)}배`])
  }
  console.log('\n' + table(rows))
  console.log(`\n경기 ${played.toLocaleString()}개 · ${sec(performance.now() - t0)}`)
}
