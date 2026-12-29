import { playDay } from '../src/career/day'
import { levelStats } from '../src/career/level-stats'
import { gloveScore, hitterScore, isStarter, levelBaselines, pitcherScore, woba } from '../src/career/metrics'
import { overall } from '../src/career/overall'
import { createWorld } from '../src/career/world'
import { hitterInput } from '../tests/support/career'
import { meanSe, num, sec, table, type Opts, type Pool } from './stats'

// 같은 overall에서 타자와 투수의 활약을 견준다. 개막 때 overall을 적어 두고 정규시즌을 치른 뒤 메이저 기록으로
// 리그 평균 대비 득점 가치(타자 wRAA, 투수 실점 억제)와 게임 안 평가 점수(statScore)를 overall 구간별로 낸다.
// 타자 득점 가치에는 수비가 빠져 있다(평가 점수에는 들어간다).

export type OvrTask = { kind: 'ovr'; seed: number }
type Row = { role: 'H' | 'SP' | 'RP'; ovr: number; runs: number; usage: number; score: number; rate: number; glove?: number }
export type OvrResult = { rows: Row[]; ovrs: { role: 'H' | 'P'; ovr: number; usage: number }[]; oae: Record<string, number>; ms: number }

export function ovrTask(t: OvrTask): OvrResult {
  const t0 = performance.now()
  const w = createWorld({ seed: t.seed, me: hitterInput })
  const start = new Map(Object.values(w.players).map(p => [p.id, overall(p)]))
  while (w.phase === 'season' && w.dayIndex < w.schedule.length) playDay(w)
  const bases = levelBaselines(w), base = bases.MLB
  const lines = Object.keys(w.players).flatMap(id => { const s = levelStats(w, id).find(r => r.level === 'MLB')?.stat; return s ? [{ id, s }] : [] })
  let r = 0, outs = 0
  for (const { s } of lines) { r += s.pitch.r; outs += s.pitch.outs }
  const lgRa9 = r * 27 / outs
  const rows: Row[] = [], ovrs: OvrResult['ovrs'] = []
  for (const { id, s } of lines) {
    const ovr = start.get(id)
    if (ovr === undefined) continue
    if (w.players[id].position === 'P') {
      const p = s.pitch
      if (!p.outs) continue
      ovrs.push({ role: 'P', ovr, usage: p.outs })
      const sp = isStarter(s)
      if (p.outs < (sp ? 150 : 90)) continue
      const ra9 = p.r * 27 / p.outs
      rows.push({ role: sp ? 'SP' : 'RP', ovr, runs: (lgRa9 - ra9) * p.outs / 27, usage: p.outs / 3, score: pitcherScore(s, base), rate: ra9 })
    } else {
      const b = s.bat
      if (!b.pa) continue
      ovrs.push({ role: 'H', ovr, usage: b.pa })
      if (b.pa < 300) continue
      const wo = woba(b)
      rows.push({ role: 'H', ovr, runs: (wo - base.woba) / 1.2 * b.pa, usage: b.pa, score: hitterScore(b, base, s.field, s.fld), rate: wo, glove: s.fld ? gloveScore(b, base, s.fld) : 0 })
    }
  }
  return { rows, ovrs, oae: Object.fromEntries(Object.entries(bases).map(([l, x]) => [l, x.oae ?? 0])), ms: performance.now() - t0 }
}

const FULL = { H: 600, SP: 180, RP: 65 } as const   // 한 시즌 주전의 타석·이닝
const NAME = { H: '타자(300타석+)', SP: '선발(50이닝+)', RP: '불펜(30이닝+)' } as const

export async function runOvr(o: Opts, pool: Pool): Promise<void> {
  const seeds = num(o, 'seeds', 6), seed = num(o, 'seed', 1), step = num(o, 'step', 5), t0 = performance.now()
  const res = await pool.run<OvrResult>(Array.from({ length: seeds }, (_, i) => ({ kind: 'ovr', seed: seed + i })))
  const rows = res.flatMap(r => r.rows)
  // 메이저에서 쓰인 선수의 overall 분포(타석·아웃으로 가중)
  const ovrs = res.flatMap(r => r.ovrs)
  const wq = (xs: { ovr: number; usage: number }[], p: number) => {
    const s = [...xs].sort((a, b) => a.ovr - b.ovr), tot = s.reduce((a, x) => a + x.usage, 0)
    let acc = 0
    for (const x of s) { acc += x.usage; if (acc >= p * tot) return x.ovr }
    return s[s.length - 1].ovr
  }
  console.log(table([['메이저 출전량 가중 overall', '10%', '25%', '50%', '75%', '90%', '평균'],
    ...(['H', 'P'] as const).map(role => { const xs = ovrs.filter(x => x.role === role), tot = xs.reduce((a, x) => a + x.usage, 0)
      return [role === 'H' ? '타자(타석)' : '투수(아웃)', ...[0.1, 0.25, 0.5, 0.75, 0.9].map(p => wq(xs, p).toFixed(1)), (xs.reduce((a, x) => a + x.ovr * x.usage, 0) / tot).toFixed(1)] })]))
  // 수비 기준선: 능력치 50 야수 기준 기대 아웃 대비, 레벨 평균 야수가 기회당 더 잡은 아웃
  console.log(`\n레벨별 기회당 기대 대비 아웃 ${Object.keys(res[0].oae).map(l => `${l} ${(res.reduce((a, r) => a + r.oae[l], 0) / res.length).toFixed(4)}`).join(' · ')}`)
  const hs = rows.filter(x => x.role === 'H'), share = (xs: Row[], f: (x: Row) => boolean) => `${(100 * xs.filter(f).length / xs.length).toFixed(1)}%`
  console.log(`타자 수비 점수 ±1.5 상한 ${share(hs, x => Math.abs(x.glove ?? 0) >= 1.499)} · 수비 점수 표준편차 ${meanSe(hs.map(x => x.glove ?? 0)).sd.toFixed(2)}`)
  console.log(`평가 점수 ±4 상한: ${(['H', 'SP', 'RP'] as const).map(r => `${r} ${share(rows.filter(x => x.role === r), x => Math.abs(x.score) >= 3.999)}`).join(' · ')}`)
  for (const role of ['H', 'SP', 'RP'] as const) {
    const xs = rows.filter(x => x.role === role)
    if (!xs.length) continue
    const full = FULL[role]
    // 득점 가치를 주전 한 시즌으로 환산한 값의 overall 기울기(출전량 가중 최소제곱)
    const sw = xs.reduce((a, x) => a + x.usage, 0), mx = xs.reduce((a, x) => a + x.ovr * x.usage, 0) / sw
    const ys = xs.map(x => x.runs / x.usage * full), my = xs.reduce((a, x, i) => a + ys[i] * x.usage, 0) / sw
    const slope = xs.reduce((a, x, i) => a + x.usage * (x.ovr - mx) * (ys[i] - my), 0) / xs.reduce((a, x) => a + x.usage * (x.ovr - mx) ** 2, 0)
    const sslope = xs.reduce((a, x) => a + (x.ovr - mx) * (x.score), 0) / xs.reduce((a, x) => a + (x.ovr - mx) ** 2, 0)
    const zero = mx - my / slope
    console.log(`\n${NAME[role]} ${(xs.length / seeds).toFixed(0)}명/시즌 · overall +1에 한 시즌(${role === 'H' ? `${full}타석` : `${full}이닝`}) ${slope.toFixed(2)}점 · 평가 점수 ${sslope.toFixed(3)} · 리그 평균이 되는 overall ${zero.toFixed(1)}`)
    const bins = new Map<number, Row[]>()
    for (const x of xs) { const b = Math.floor(x.ovr / step) * step; bins.set(b, [...(bins.get(b) ?? []), x]) }
    const out = [['overall', '인원', role === 'H' ? 'wOBA' : '9이닝 실점', `득점 가치/${role === 'H' ? `${full}타석` : `${full}이닝`}`, '±2σ', '평가 점수']]
    for (const b of [...bins.keys()].sort((a, c) => a - c)) {
      const g = bins.get(b)!, u = g.reduce((a, x) => a + x.usage, 0)
      const per = meanSe(g.map(x => x.runs / x.usage * full))
      out.push([`${b}~${b + step - 1}`, String(g.length), (g.reduce((a, x) => a + x.rate * x.usage, 0) / u).toFixed(role === 'H' ? 3 : 2),
        (g.reduce((a, x) => a + x.runs, 0) / u * full).toFixed(1), g.length > 1 ? (2 * per.se).toFixed(1) : '', meanSe(g.map(x => x.score)).mean.toFixed(2)])
    }
    console.log(table(out))
  }
  console.log(`\n시즌 ${seeds}개 · 시즌당 ${sec(meanSe(res.map(r => r.ms)).mean)} · 전체 ${sec(performance.now() - t0)}`)
}
