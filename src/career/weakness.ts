import { CELL_CLASS } from '../sim/pitch'
import { PITCH_TYPES } from '../sim/repertoire'
import { RATING_KO } from './decisions'
import { isHardHit, isSwing, type ScoutRow } from './scout'
import { roleOf } from './scout-view'
import type { Level } from '../data/teams'
import type { Rating, World } from './world'
import { pc } from '../util'

/** 분석팀이 보는 약점 지표. 투구 지표는 내 선수가 던진(타자면 상대한) 공으로 센다 */
export type MetricKey = 'eye' | 'contact' | 'power' | 'control' | 'command' | 'stuff' | 'movement' | 'stamina'
export type Metric = { value: number; n: number }

const WHIFF = 2, FOUR = PITCH_TYPES.indexOf('four')
const EARLY = 30, LATE = 75 // 체력: 그 경기 몇 번째 공까지를 초반, 몇 번째부터를 후반으로 보는가
const inZone = (cell: number) => CELL_CLASS[cell] === 'heart' || CELL_CLASS[cell] === 'edge'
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
    if (r.bt && r.q) { bip++; if (isHardHit(r.q)) hit++ }
    for (const p of r.p) {
      const swung = isSwing(p[3])
      if (inZone(p[1])) { zone++; if (CELL_CLASS[p[1]] === 'heart') middle++ }
      else { out++; if (swung) chase++ }
      if (swung) { swing++; if (p[3] === WHIFF) whiff++ }
    }
  }
  return pitcher
    ? { control: rate(walk, rows.length), command: rate(middle, zone), stuff: rate(whiff, swing), movement: rate(hit, bip), stamina: veloDrop(rows) }
    : { eye: rate(chase, out), contact: rate(whiff, swing), power: rate(hit, bip) }
}

/** 레벨별 [평균, 선수 간 표준편차]. 한 시즌을 돌려 전 선수의 투구를 잰 값(표본 150타석 이상, 투타 물리 기준). 표본이 모자란 칸(루키 체력)은 싱글A 값 */
const BASE: Record<MetricKey, Record<Level, [number, number]>> = {
  eye: { MLB: [0.29, 0.0489], AAA: [0.2853, 0.0533], AA: [0.2911, 0.053], 'A+': [0.3079, 0.0551], A: [0.3248, 0.0598], ROK: [0.3465, 0.0694] },
  contact: { MLB: [0.246, 0.0716], AAA: [0.2418, 0.0809], AA: [0.2484, 0.0817], 'A+': [0.2433, 0.0844], A: [0.2422, 0.084], ROK: [0.2318, 0.0807] },
  power: { MLB: [0.3648, 0.0639], AAA: [0.3686, 0.0689], AA: [0.3325, 0.0649], 'A+': [0.3184, 0.0623], A: [0.2857, 0.0554], ROK: [0.2847, 0.065] },
  control: { MLB: [0.0844, 0.0422], AAA: [0.1038, 0.0447], AA: [0.1016, 0.0448], 'A+': [0.0961, 0.0448], A: [0.103, 0.0422], ROK: [0.0957, 0.0388] },
  command: { MLB: [0.1498, 0.0156], AAA: [0.1457, 0.0157], AA: [0.1483, 0.0175], 'A+': [0.1475, 0.0177], A: [0.146, 0.0166], ROK: [0.1466, 0.0227] },
  stuff: { MLB: [0.2464, 0.078], AAA: [0.2433, 0.0721], AA: [0.2484, 0.0697], 'A+': [0.2458, 0.069], A: [0.2442, 0.0645], ROK: [0.2355, 0.0612] },
  movement: { MLB: [0.3677, 0.0599], AAA: [0.3703, 0.0552], AA: [0.3374, 0.0524], 'A+': [0.3195, 0.0467], A: [0.2874, 0.0432], ROK: [0.2859, 0.0496] },
  stamina: { MLB: [0.7701, 0.5406], AAA: [1.0121, 0.6432], AA: [1.0735, 0.5833], 'A+': [0.7846, 0.5509], A: [1.0234, 0.5258], ROK: [1.0234, 0.5258] },
}

type Info = { rating: (bat: Record<string, number>, pitch: Record<string, number> | null) => Rating; bad: 1 | -1; title: string; stat: string; show: (v: number) => string }
/** bad: 지표가 클수록 나쁘면 1, 작을수록 나쁘면 −1 */
export const WEAKNESS: Record<MetricKey, Info> = {
  eye: { rating: () => 'eye', bad: 1, title: '나쁜 공에 손이 나감', stat: '존 밖 공 스윙', show: pc },
  contact: { rating: () => 'contact', bad: 1, title: '헛스윙이 많음', stat: '스윙 중 헛스윙', show: pc },
  power: { rating: () => 'power', bad: -1, title: '타구가 약함', stat: '강한 타구', show: pc },
  control: { rating: () => 'control', bad: 1, title: '볼넷이 많음', stat: '볼넷 비율', show: pc },
  command: { rating: () => 'command', bad: 1, title: '실투가 많음', stat: '존 안 공 중 한가운데', show: pc },
  stuff: { rating: (_, p) => p && p.velocity < p.stuff ? 'velocity' : 'stuff', bad: -1, title: '방망이를 못 피함', stat: '헛스윙 유도', show: pc },
  movement: { rating: () => 'movement', bad: 1, title: '강하게 맞음', stat: '허용한 강한 타구', show: pc },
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

/** 지난 시즌(비시즌에는 world.year)의 약점. 표본이 모자라면 null, 평균보다 나쁜 것이 없으면 빈 목록 */
export function weaknesses(world: World): Weakness[] | null {
  const rows = myRows(world, world.year)
  if (rows.length < MIN_PA) return null
  const p = world.players[world.me.playerId]
  const bad = grade(rows, roleOf(world) === 'pit').filter(g => g.z > 0).sort((a, b) => b.z - a.z)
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
  const pick = (rows: ScoutRow[]) => grade(rows, roleOf(world) === 'pit').find(g => g.key === f.key)
  const a = pick(before), b = pick(after), info = WEAKNESS[f.key]
  return a && b ? `지난겨울 과제 '${info.title}': ${info.stat} ${info.show(a.value)} → ${info.show(b.value)}` : null
}
