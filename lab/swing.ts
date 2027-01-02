import { resolvePaPhysics, type Seen } from '../src/sim/physics/plate'
import { resolvePaPitches, CELL_CLASS, type PitchRec } from '../src/sim/pitch'
import { collide, SWING } from '../src/sim/physics/swing'
import { PITCH_INFO, PITCH_TYPES, type PitchType } from '../src/sim/repertoire'
import { CLUTCH_PITCH } from '../src/sim/physics/style-causes'
import { BASE_DIST, BATTER_STYLES, PITCHER_STYLES, type StyleEffect } from '../src/sim/styles'
import { cellOf, zoneOf } from '../src/sim/physics/strike-zone'
import { MLB_PARKS } from '../src/data/parks-geometry'
import { createRng } from '../src/sim/rng'
import type { PaContext, PaResult } from '../src/sim/pa'
import type { BatRating, PitchRating, Player } from '../src/sim/types'
import { indoor, makeSide } from '../tests/support/sim'
import { num, table, type Opts } from './stats'

// 새 타격 물리(아직 경기에는 안 쓴다). 존 안 비율이 낮은 문제가 남아 있어 전체 볼넷·삼진 비율은 그만큼 비틀려 있다.

const rng0 = createRng(1)
const sides = Array.from({ length: 8 }, (_, i) => makeSide(rng0, `t${i}`, { mean: 50 }))
const pitchers = sides.flatMap(s => [s.startingPitcher, ...s.bullpen]), batters = sides.flatMap(s => s.lineup.map(l => l.player))
const base = (batter: Player, pitcher: Player, o: Partial<PaContext> = {}): PaContext =>
  ({ batter, pitcher, defenseFielding: 50, weather: indoor, clutch: false, timesFaced: 2, guessTarget: null, postseason: false, ...o })

type Edit = { bat?: (p: Player) => Player; pit?: (p: Player) => Player; ctx?: Partial<PaContext> }
type Sum = { pa: number; results: PaResult[]; seen: (Seen & { cls: string; type?: PitchType; outcome?: string })[] }
function run(n: number, e: Edit = {}, keep = false): Sum {
  const rng = createRng(11), out: Sum = { pa: n, results: [], seen: [] }
  const bats = batters.map(e.bat ?? (p => p)), pits = pitchers.map(e.pit ?? (p => p))
  for (let i = 0; i < n; i++) {
    const batter = bats[(i * 7) % bats.length], zone = zoneOf(batter.heightCm)
    const log: PitchRec[] = [], from = out.seen.length
    const r = resolvePaPhysics(base(batter, pits[i % pits.length], e.ctx), rng, keep ? log : undefined, undefined,
      keep ? s => out.seen.push({ ...s, cls: CELL_CLASS[cellOf(s.th.x, s.th.z, zone)] }) : undefined)
    for (let k = from; k < out.seen.length; k++) { out.seen[k].type = log[k - from]?.type; out.seen[k].outcome = log[k - from]?.res }
    if (!('stopped' in r)) out.results.push(r)
  }
  return out
}

const pct = (a: number, b: number) => `${(100 * a / (b || 1)).toFixed(1)}%`
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1)
const sd = (xs: number[]) => Math.sqrt(avg(xs.map(x => (x - avg(xs)) ** 2)))
const rates = (s: Sum) => {
  const c = (o: string) => s.results.filter(r => r.outcome === o).length, n = s.results.length
  const k = c('K'), bb = c('BB'), hbp = c('HBP'), h1 = c('1B'), d = c('2B'), t = c('3B'), hr = c('HR'), h = h1 + d + t + hr, ab = n - bb - hbp
  return { n, k, bb, hbp, h, d, t, hr, avg: h / ab, babip: (h - hr) / (ab - k - hr), woba: (0.69 * bb + 0.72 * hbp + 0.89 * h1 + 1.27 * d + 1.62 * t + 2.1 * hr) / n }
}
const summary = (name: string, s: Sum) => { const r = rates(s); return [name, pct(r.k, r.n), pct(r.bb, r.n), pct(r.hr, r.n), pct(r.d + r.t, r.n), r.avg.toFixed(3), r.babip.toFixed(3), r.woba.toFixed(3)] }
const HEAD = ['', 'K', 'BB', 'HR', '2·3루타', '타율', 'BABIP', 'wOBA']
const gbShare = (s: Sum) => { const balls = s.results.filter(r => r.ball); return pct(balls.filter(r => r.bbType === 'GB').length, balls.length) }

export async function runSwing(o: Opts): Promise<void> {
  // 스타일 효과가 없는 비교 기준. 다른 실험에 섞이지 않게 이 실험을 돌릴 때만 등록한다
  for (const t of [BATTER_STYLES.s1, BATTER_STYLES.s2, PITCHER_STYLES.s2]) (t as Record<string, StyleEffect>).none = { nameKo: '없음', originalKo: '', descKo: '', legacy: true }
  const n = num(o, 'pa', 100000)
  const all = run(n, {}, true)

  console.log('위치별 타격(칸: 가운데, 존 가장자리, 존 밖 한 칸, 크게 벗어남)')
  const row = (name: string, xs: Sum['seen']) => { const sw = xs.filter(x => x.swung); return [name, pct(xs.length, all.seen.length), pct(sw.length, xs.length), pct(sw.filter(x => !x.contact).length, sw.length), pct(sw.filter(x => x.foul).length, sw.length), avg(sw.filter(x => x.contact && !x.foul).map(x => x.contact!.ev)).toFixed(1)] }
  console.log(table([['위치', '투구 몫', '스윙', '헛스윙/스윙', '파울/스윙', '페어 타구 속도'], row('존 안 전체', all.seen.filter(x => x.zoneD <= 0)), row('존 밖 전체', all.seen.filter(x => x.zoneD > 0)),
    ...(['heart', 'edge', 'ring', 'waste', 'off'] as const).map(c => row(c, all.seen.filter(x => x.cls === c)))]))

  const balls = all.results.flatMap(r => (r.ball ? [r] : []))
  console.log(`\n인플레이·홈런 타구 ${balls.length}개: 속도 ${avg(balls.map(r => r.ball!.ev)).toFixed(1)}±${sd(balls.map(r => r.ball!.ev)).toFixed(1)}mph, 발사각 ${avg(balls.map(r => r.ball!.la)).toFixed(1)}±${sd(balls.map(r => r.ball!.la)).toFixed(1)}°, 95mph 이상 ${pct(balls.filter(r => r.ball!.ev >= 95).length, balls.length)}`)
  console.log(table([['종류', '몫', '당겨침', '가운데', '밀어침', '안타(홈런 제외)', '홈런'], ...(['GB', 'LD', 'FB', 'PU'] as const).map(t => {
    const r = balls.filter(x => x.bbType === t), inPlay = r.filter(x => x.outcome !== 'HR')
    return [t, pct(r.length, balls.length), ...(['pull', 'center', 'oppo'] as const).map(d => pct(r.filter(x => x.dir === d).length, r.length)), pct(inPlay.filter(x => x.outcome !== 'OUT').length, inPlay.length), pct(r.length - inPlay.length, r.length)]
  })]))
  // 타이밍이 얼마나 어긋나야 파울 라인을 넘는가(정면 타격, 가운데 당김 기준)
  let ms = 0
  while (Math.abs(collide(85, 6, 72, 10, -SWING.spinPerMs * ms, 0, SWING.q)!.pull) < 45) ms += 0.1
  console.log(`\n정면으로 맞은 공은 타이밍이 ${ms.toFixed(1)}ms 어긋나면 파울 라인을 넘는다`)

  console.log('\n구종별 타구')
  console.log(table([['구종', '발사각', '땅볼', '헛스윙/스윙', '홈런/페어'], ...PITCH_TYPES.map(t => {
    const sw = all.seen.filter(x => x.type === t && x.swung), fair = sw.filter(x => x.contact && !x.foul)
    return [PITCH_INFO[t].nameKo, avg(fair.map(x => x.contact!.la)).toFixed(1), pct(fair.filter(x => x.contact!.la < 8).length, fair.length), pct(sw.filter(x => !x.contact).length, sw.length), pct(fair.filter(x => x.outcome === 'HR').length, fair.length)]
  })]))

  console.log('\n공 높이(존을 셋으로)별 타구')
  console.log(table([['높이', '발사각', '땅볼', '뜬공+팝업', '파울/스윙'], ...(['낮은 공', '가운데', '높은 공'] as const).map((name, i) => {
    const sw = all.seen.filter(x => x.swung && x.zoneD <= 0 && Math.min(2, Math.max(0, Math.floor((x.th.z - 50) / 16.5))) === i)
    const fair = sw.filter(x => x.contact && !x.foul)
    return [name, avg(fair.map(x => x.contact!.la)).toFixed(1), pct(fair.filter(x => x.contact!.la < 8).length, fair.length), pct(fair.filter(x => x.contact!.la >= 25).length, fair.length), pct(sw.filter(x => x.foul).length, sw.length)]
  })]))
  console.log('\n전체(존 안 비율 문제로 K·BB는 비틀려 있다)')
  console.log(table([HEAD, summary('전체', all)]))

  console.log('\n능력치 짝 비교(타자 능력치는 높을수록 wOBA가 올라야 하고, 투수 능력치는 내려가야 한다)')
  const bat = (k: BatRating, v: number): Edit => ({ bat: p => ({ ...p, bat: { ...p.bat, [k]: v } }) })
  const pit = (k: PitchRating, v: number): Edit => ({ pit: p => ({ ...p, pitch: { ...p.pitch!, [k]: v } }) })
  for (const [name, f] of [...(['contact', 'power', 'eye', 'speed'] as const).map(k => [`타자 ${k}`, (v: number) => bat(k, v)] as const), ...(['velocity', 'stuff', 'movement', 'control', 'command'] as const).map(k => [`투수 ${k}`, (v: number) => pit(k, v)] as const)]) {
    console.log(table([HEAD, ...[35, 50, 65].map(v => summary(`${name} ${v}`, run(n, f(v))))]))
  }

  console.log('\n같은 능력치, 다른 조건')
  const dist = (gb: number, fb: number) => (p: Player): Player => ({ ...p, dist: { ...p.dist, GB: gb, FB: fb } })
  const other: [string, Edit][] = [
    ['타자 키 175', { bat: p => ({ ...p, heightCm: 175 }) }], ['타자 키 198', { bat: p => ({ ...p, heightCm: 198 }) }],
    ['땅볼 스윙', { bat: dist(0.55, 0.18) }], ['뜬공 스윙', { bat: dist(0.32, 0.38) }],
    ['포심+슬라이더', { pit: p => ({ ...p, repertoire: { four: 80, slider: 70 } }) }], ['투심+스플리터', { pit: p => ({ ...p, repertoire: { two: 80, splitter: 70 } }) }],
    ['쿠어스', { ctx: { park: MLB_PARKS.COL } }], ['펫코', { ctx: { park: MLB_PARKS.SD } }]]
  console.log(table([[...HEAD, '땅볼'], ...other.map(([name, e]) => { const s = run(n, e); return [...summary(name, s), gbShare(s)] })]))

  console.log('\n스타일(모두에게 같은 스타일: 능력치 가감·타구 성향·물리 원인. 승부처 스타일은 아직 없음)')
  const apply = (p: Player, x: StyleEffect): Player => {
    const bat = { ...p.bat }, pitch = p.pitch && { ...p.pitch }
    for (const [k, v] of Object.entries(x.ratings ?? {})) { if (k in bat) bat[k as BatRating] += v!; else if (pitch) pitch[k as PitchRating] += v! }
    return { ...p, bat, pitch, dist: { ...BASE_DIST, ...x.dist } }
  }
  const plainBat = (p: Player): Player => ({ ...p, batStyles: { ...p.batStyles, s1: 'none' as never, s2: 'none' as never, s3: 'none' as never }, dist: BASE_DIST })
  const plainPit = (p: Player): Player => ({ ...p, pitchStyles: { ...p.pitchStyles!, s1: 'balanced', s2: 'none' as never, s3: 'none' as never }, dist: BASE_DIST })
  const plain = { bat: plainBat, pit: plainPit }
  const styled: [string, Edit][] = [['없음', plain]]
  for (const [k, x] of Object.entries(BATTER_STYLES.s1).filter(e => !e[1].legacy)) styled.push([x.nameKo, { ...plain, bat: p => apply({ ...plainBat(p), batStyles: { ...plainBat(p).batStyles, s1: k as never } }, x) }])
  for (const [k, x] of Object.entries(BATTER_STYLES.s2).filter(e => !e[1].legacy)) styled.push([x.nameKo, { ...plain, bat: p => ({ ...plainBat(p), batStyles: { ...plainBat(p).batStyles, s2: k as never } }), ctx: { guessTarget: k === 'guess' ? 'balanced' : null } }])
  for (const [k, x] of Object.entries(PITCHER_STYLES.s1)) styled.push([x.nameKo, { ...plain, pit: p => apply({ ...plainPit(p), pitchStyles: { ...plainPit(p).pitchStyles!, s1: k as never } }, x) }])
  for (const [k, x] of Object.entries(PITCHER_STYLES.s2).filter(e => !e[1].legacy)) styled.push([x.nameKo, { ...plain, pit: p => ({ ...plainPit(p), pitchStyles: { ...plainPit(p).pitchStyles!, s2: k as never } }) }])
  // 승부처 스타일: 승부처 타석만 돌려 스타일 없음과 견준다
  styled.push(['승부처·없음', { ...plain, ctx: { clutch: true } }])
  styled.push(['승부처·해결사', { ...plain, bat: p => ({ ...plainBat(p), batStyles: { ...plainBat(p).batStyles, s3: 'clutch' } }), ctx: { clutch: true } }])
  styled.push(['승부처·팀배팅', { ...plain, bat: p => ({ ...plainBat(p), batStyles: { ...plainBat(p).batStyles, s3: 'teamBatting' } }), ctx: { clutch: true } }])
  styled.push(['승부처·밀어치기', { ...plain, bat: p => ({ ...plainBat(p), batStyles: { ...plainBat(p).batStyles, s3: 'oppo' } }), ctx: { clutch: true } }])
  styled.push(['승부처·침착형', { ...plain, bat: p => ({ ...plainBat(p), batStyles: { ...plainBat(p).batStyles, s3: 'calm' } }), ctx: { clutch: true } }])
  styled.push(['승부처·정면승부', { ...plain, pit: p => ({ ...plainPit(p), pitchStyles: { ...plainPit(p).pitchStyles!, s3: 'strikeout' } }), ctx: { clutch: true } }])
  styled.push(['승부처·병살유도', { ...plain, pit: p => ({ ...plainPit(p), pitchStyles: { ...plainPit(p).pitchStyles!, s3: 'doublePlay' } }), ctx: { clutch: true } }])
  // 심리전: 옛 효과(타자 능력치 −4)를 견줄 기준과 후보(아직 엔진에는 없다)
  styled.push(['지금 효과(타자 −4)', { ...plain, bat: p => { const q = plainBat(p); return { ...q, bat: { ...q.bat, contact: q.bat.contact - 4, power: q.bat.power - 4, eye: q.bat.eye - 4 } } }, ctx: { clutch: true } }])
  for (const [key, name, c] of [['try1', '심리전 안 A', { tempo: 1.12, hide: 0.06 }], ['try2', '심리전 안 B(약하게)', { tempo: 1.07, hide: 0.03 }]] as const) {
    CLUTCH_PITCH[key] = c
    styled.push([name, { ...plain, pit: p => ({ ...plainPit(p), pitchStyles: { ...plainPit(p).pitchStyles!, s3: key as never } }), ctx: { clutch: true } }])
  }
  console.log(table([[...HEAD, '타석당 투구', '땅볼'], ...styled.map(([name, e]) => { const s = run(n, e), balls = s.results.filter(r => r.ball); return [...summary(name, s), avg(s.results.map(r => r.pitches)).toFixed(2), pct(balls.filter(r => r.bbType === 'GB').length, balls.length)] })]))

  const time = (f: typeof resolvePaPhysics) => { const rng = createRng(5), t0 = performance.now(); for (let i = 0; i < n; i++) f(base(batters[i % batters.length], pitchers[i % pitchers.length]), rng); return ((performance.now() - t0) * 1000) / n }
  time(resolvePaPhysics); time(resolvePaPitches as typeof resolvePaPhysics)
  console.log(`\n타석 하나: 지금 ${time(resolvePaPitches as typeof resolvePaPhysics).toFixed(2)}µs, 새 엔진 ${time(resolvePaPhysics).toFixed(2)}µs`)
}
