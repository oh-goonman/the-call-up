import { CELL_CLASS } from '../sim/pitch'
import { PITCH_TYPES } from '../sim/repertoire'
import { RATING_KO } from './decisions'
import type { ScoutRow } from './scout'
import type { Level } from '../data/teams'
import type { Rating, World } from './world'

/** 분석팀이 보는 약점 지표. 투구 지표는 내 선수가 던진(타자면 상대한) 공으로 센다 */
export type MetricKey = 'eye' | 'contact' | 'power' | 'control' | 'command' | 'stuff' | 'movement' | 'stamina'
export type Metric = { value: number; n: number }

const SWING = [2, 3, 4], WHIFF = 2, FOUR = PITCH_TYPES.indexOf('four')
const EARLY = 30, LATE = 75 // 체력: 그 경기 몇 번째 공까지를 초반, 몇 번째부터를 후반으로 보는가
const inZone = (cell: number) => CELL_CLASS[cell] === 'heart' || CELL_CLASS[cell] === 'edge'
const hard = (r: ScoutRow) => r.q === 'hard' || r.q === 'barrel'
const rate = (hit: number, n: number): Metric => ({ value: n ? hit / n : 0, n })

/** 같은 경기의 포심 구속이 초반보다 후반에 얼마나 떨어졌나(mph). n은 후반 포심 수 */
function veloDrop(rows: ScoutRow[]): Metric {
  const games = new Map<string, ScoutRow[]>()
  for (const r of rows) if (r.rl === 'SP') { const k = `${r.y}:${r.d}`, g = games.get(k); if (g) g.push(r); else games.set(k, [r]) }
  let sum = 0, n = 0
  for (const g of games.values()) {
    let count = 0, early = 0, earlyN = 0
    const late: number[] = []
    for (const r of g) for (const p of r.p) {
      count++
      if (p[0] !== FOUR) continue
      if (count <= EARLY) { early += p[2] / 10; earlyN++ } else if (count >= LATE) late.push(p[2] / 10)
    }
    if (earlyN) for (const v of late) { sum += early / earlyN - v; n++ }
  }
  return { value: n ? sum / n : 0, n }
}

export function weakMetrics(rows: ScoutRow[], pitcher: boolean): Partial<Record<MetricKey, Metric>> {
  let out = 0, chase = 0, zone = 0, middle = 0, swing = 0, whiff = 0, bip = 0, hit = 0, walk = 0
  for (const r of rows) {
    if (r.o === 'BB') walk++
    if (r.bt && r.q) { bip++; if (hard(r)) hit++ }
    for (const p of r.p) {
      const swung = SWING.includes(p[3])
      if (inZone(p[1])) { zone++; if (CELL_CLASS[p[1]] === 'heart') middle++ }
      else { out++; if (swung) chase++ }
      if (swung) { swing++; if (p[3] === WHIFF) whiff++ }
    }
  }
  return pitcher
    ? { control: rate(walk, rows.length), command: rate(middle, zone), stuff: rate(whiff, swing), movement: rate(hit, bip), stamina: veloDrop(rows) }
    : { eye: rate(chase, out), contact: rate(whiff, swing), power: rate(hit, bip) }
}

/** 레벨별 [평균, 선수 간 표준편차]. 한 시즌을 돌려 잰 값(표본 150타석 이상). 루키처럼 표본이 없는 칸은 싱글A 값 */
const BASE: Record<MetricKey, Record<Level, [number, number]>> = {
  eye: { MLB: [0.2894, 0.0475], AAA: [0.3023, 0.0505], AA: [0.3295, 0.0536], 'A+': [0.3292, 0.0546], A: [0.3448, 0.0571], ROK: [0.3355, 0.0605] },
  contact: { MLB: [0.1428, 0.0663], AAA: [0.1272, 0.0641], AA: [0.1306, 0.0608], 'A+': [0.1237, 0.0622], A: [0.1244, 0.0617], ROK: [0.0754, 0.0399] },
  power: { MLB: [0.2629, 0.0409], AAA: [0.3027, 0.0449], AA: [0.3281, 0.0456], 'A+': [0.3612, 0.0471], A: [0.3859, 0.0473], ROK: [0.4364, 0.0488] },
  control: { MLB: [0.0835, 0.0251], AAA: [0.107, 0.028], AA: [0.0986, 0.0296], 'A+': [0.1052, 0.028], A: [0.1102, 0.0278], ROK: [0.1051, 0.0293] },
  command: { MLB: [0.2681, 0.0287], AAA: [0.2911, 0.0364], AA: [0.3065, 0.0379], 'A+': [0.3334, 0.0459], A: [0.3496, 0.048], ROK: [0.3711, 0.0416] },
  stuff: { MLB: [0.147, 0.0729], AAA: [0.1302, 0.059], AA: [0.1282, 0.06], 'A+': [0.1207, 0.0546], A: [0.1202, 0.0532], ROK: [0.0754, 0.0376] },
  movement: { MLB: [0.2603, 0.0463], AAA: [0.2994, 0.0468], AA: [0.3286, 0.0461], 'A+': [0.3613, 0.0533], A: [0.3866, 0.054], ROK: [0.4036, 0.0439] },
  stamina: { MLB: [0.6489, 0.4159], AAA: [1.0552, 0.4391], AA: [1.0239, 0.5457], 'A+': [0.9914, 0.5192], A: [1.3131, 0.5195], ROK: [1.3131, 0.5195] },
}

type Info = { rating: (bat: Record<string, number>, pitch: Record<string, number> | null) => Rating; bad: 1 | -1; title: string; stat: string; show: (v: number) => string }
const pct = (v: number) => `${Math.round(v * 100)}%`
/** bad: 지표가 클수록 나쁘면 1, 작을수록 나쁘면 −1 */
export const WEAKNESS: Record<MetricKey, Info> = {
  eye: { rating: () => 'eye', bad: 1, title: '나쁜 공에 손이 나감', stat: '존 밖 공 스윙', show: pct },
  contact: { rating: () => 'contact', bad: 1, title: '헛스윙이 많음', stat: '스윙 중 헛스윙', show: pct },
  power: { rating: () => 'power', bad: -1, title: '타구가 약함', stat: '강한 타구', show: pct },
  control: { rating: () => 'control', bad: 1, title: '볼넷이 많음', stat: '볼넷 비율', show: pct },
  command: { rating: () => 'command', bad: 1, title: '실투가 많음', stat: '존 안 공 중 한가운데', show: pct },
  stuff: { rating: (_, p) => p && p.velocity < p.stuff ? 'velocity' : 'stuff', bad: -1, title: '방망이를 못 피함', stat: '헛스윙 유도', show: pct },
  movement: { rating: () => 'movement', bad: 1, title: '강하게 맞음', stat: '허용한 강한 타구', show: pct },
  stamina: { rating: () => 'stamina', bad: 1, title: '뒤로 갈수록 무너짐', stat: '후반 포심 구속 하락', show: v => `${v.toFixed(1)}mph` },
}

const MIN_PA = 150, MIN_LATE = 30, CLEAR = 0.8, MOST = 3

/** 한 해의 지표. z는 그 레벨 평균에서 나쁜 쪽으로 벗어난 정도(표준편차 단위)이고, 여러 레벨에서 뛰었으면 표본으로 나눠 평균한다 */
type Graded = { key: MetricKey; value: number; base: number; z: number }
function grade(rows: ScoutRow[], pitcher: boolean): Graded[] {
  const byLevel = new Map<Level, ScoutRow[]>()
  for (const r of rows) { const g = byLevel.get(r.lv as Level); if (g) g.push(r); else byLevel.set(r.lv as Level, [r]) }
  const sum: Partial<Record<MetricKey, { n: number; value: number; base: number; z: number }>> = {}
  for (const [level, part] of byLevel) for (const [key, m] of Object.entries(weakMetrics(part, pitcher)) as [MetricKey, Metric][]) {
    if (!m.n) continue
    const [mean, sd] = BASE[key][level], t = (sum[key] ??= { n: 0, value: 0, base: 0, z: 0 })
    t.n += m.n; t.value += m.value * m.n; t.base += mean * m.n; t.z += (m.value - mean) / sd * WEAKNESS[key].bad * m.n
  }
  return (Object.keys(sum) as MetricKey[]).filter(k => k !== 'stamina' || sum[k]!.n >= MIN_LATE)
    .map(key => { const t = sum[key]!; return { key, value: t.value / t.n, base: t.base / t.n, z: t.z / t.n } })
}

export type Weakness = { key: MetricKey; rating: Rating; title: string; detail: string; minor?: true }
const myRows = (world: World, year: number) => world.me.scout?.rows.filter(r => r.y === year) ?? []
const isPitcherMe = (world: World) => world.players[world.me.playerId].position === 'P'

/** 지난 시즌(비시즌에는 world.year)의 약점. 표본이 모자라면 null, 평균보다 나쁜 것이 없으면 빈 목록 */
export function weaknesses(world: World): Weakness[] | null {
  const rows = myRows(world, world.year)
  if (rows.length < MIN_PA) return null
  const p = world.players[world.me.playerId]
  const bad = grade(rows, isPitcherMe(world)).filter(g => g.z > 0).sort((a, b) => b.z - a.z)
  const clear = bad.filter(g => g.z >= CLEAR).slice(0, MOST)
  return (clear.length ? clear : bad.slice(0, 1)).map(g => {
    const info = WEAKNESS[g.key], rating = info.rating(p.bat, p.pitch)
    return { key: g.key, rating, title: `${info.title} → ${RATING_KO[rating]} 훈련`, detail: `${info.stat} ${info.show(g.value)} (리그 평균 ${info.show(g.base)})`, ...(!clear.length && { minor: true as const }) }
  })
}

/** 비시즌 과제를 고른다. 한 비시즌에 한 번 */
export function chooseFocus(world: World, key: MetricKey): boolean {
  if (world.phase !== 'offseason' || world.me.focus?.year === world.year) return false
  const found = weaknesses(world)?.find(w => w.key === key)
  if (!found) return false
  world.me.focus = { year: world.year, key, rating: found.rating }
  return true
}

/** 지난 겨울 과제가 이번 시즌에 얼마나 달라졌는지. 견줄 기록이 없으면 null */
export function focusReport(world: World): string | null {
  const f = world.me.focus
  if (!f || f.year !== world.year - 1) return null
  const before = myRows(world, f.year), after = myRows(world, world.year)
  if (after.length < MIN_PA) return null
  const pick = (rows: ScoutRow[]) => grade(rows, isPitcherMe(world)).find(g => g.key === f.key)
  const a = pick(before), b = pick(after), info = WEAKNESS[f.key]
  return a && b ? `지난겨울 과제 '${info.title}': ${info.stat} ${info.show(a.value)} → ${info.show(b.value)}` : null
}
