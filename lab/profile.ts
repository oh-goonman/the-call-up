import type { PaResult } from '../src/sim/pa'
import { resolvePaPhysics } from '../src/sim/physics/plate'
import { createRng } from '../src/sim/rng'
import type { BatterStyles, PitcherStyles } from '../src/sim/types'
import { indoor, styledBatter, styledPitcher } from '../tests/support/sim'
import { BAT_S1, PIT_S1 } from './style-variants'
import { list, num, sec, table, type Opts, type Pool } from './stats'

// 스타일 프로필: 능력치 50인 타자(또는 투수)에게 1축 스타일만 주고 같은 상대와 타석 단위로 겨뤄
// 삼진·볼넷·홈런·2루타·땅볼·뜬공 비율을 본다. 스타일이 성적 모양을 서로 다르게 만드는지 보는 용도다.

export type ProfileTask = { kind: 'profile'; who: string; vs: string; seed: number; n: number }
type Counts = { n: number; k: number; bb: number; hr: number; d: number; h: number; ab: number; gb: number; fb: number; bip: number }

export function profileTask(t: ProfileTask): Counts {
  const [axis, s] = t.who.split(':')
  const batter = axis === 'bat' ? styledBatter(s as BatterStyles['s1']) : styledBatter(t.vs as BatterStyles['s1'])
  const pitcher = axis === 'pit' ? styledPitcher(s as PitcherStyles['s1']) : styledPitcher(t.vs as PitcherStyles['s1'])
  const r = createRng(t.seed), c: Counts = { n: 0, k: 0, bb: 0, hr: 0, d: 0, h: 0, ab: 0, gb: 0, fb: 0, bip: 0 }
  for (let i = 0; i < t.n; i++) {
    const x = resolvePaPhysics({ batter, pitcher, defenseFielding: 50, weather: indoor, clutch: false, timesFaced: 1, guessTarget: null, postseason: false }, r) as PaResult
    c.n++
    if (x.outcome === 'K') c.k++
    if (x.outcome === 'BB') c.bb++
    if (x.outcome === 'HR') c.hr++
    if (x.outcome === '2B') c.d++
    if (['1B', '2B', '3B', 'HR'].includes(x.outcome)) c.h++
    if (x.outcome !== 'BB' && x.outcome !== 'HBP') c.ab++
    if (x.bbType) { c.bip++; if (x.bbType === 'GB') c.gb++; if (x.bbType === 'FB' || x.bbType === 'PU') c.fb++ }
  }
  return c
}

export async function runProfile(o: Opts, pool: Pool): Promise<void> {
  const only = list(o, 'only'), n = num(o, 'pa', 60000), shards = num(o, 'shards', 6), t0 = performance.now()
  const vsBat = o['vs-bat'] ?? 'allround', vsPit = o['vs-pit'] ?? 'funky'
  const who = [...BAT_S1.map(s => `bat:${s}`), ...PIT_S1.map(s => `pit:${s}`)].filter(v => !only || only.some(q => v.includes(q)))
  const per = Math.ceil(n / shards)
  const res = await pool.run<Counts>(who.flatMap(w => Array.from({ length: shards }, (_, i) => ({ kind: 'profile', who: w, vs: w.startsWith('bat') ? vsPit : vsBat, seed: 1 + i, n: per }))))
  const pct = (a: number, b: number) => (100 * a / b).toFixed(1)
  const rows = [['스타일', '상대', 'K%', 'BB%', 'HR%', '2B%', '타율', '땅볼%', '뜬공%']]
  who.forEach((w, i) => {
    const c = res.slice(i * shards, (i + 1) * shards).reduce((a, b) => Object.fromEntries(Object.keys(a).map(k => [k, a[k as keyof Counts] + b[k as keyof Counts]])) as Counts)
    rows.push([w, w.startsWith('bat') ? `pit:${vsPit}` : `bat:${vsBat}`, pct(c.k, c.n), pct(c.bb, c.n), pct(c.hr, c.n), pct(c.d, c.n), (c.h / c.ab).toFixed(3), pct(c.gb, c.bip), pct(c.fb, c.bip)])
  })
  console.log(table(rows))
  console.log(`\n스타일 ${who.length}개 × ${(per * shards).toLocaleString()}타석 · ${sec(performance.now() - t0)}`)
}
