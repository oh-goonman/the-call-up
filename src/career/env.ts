import { combineEnv, NEUTRAL, type Env } from '../sim/env'
import { createRng, hashSeed, normal } from '../sim/rng'
import type { Level } from '../data/teams'
import { parkGeometryOf } from '../data/parks-virtual'

const E = (e: Partial<Env>): Env => ({ ...NEUTRAL, ...e })

/** 레벨별 환경. 실제 2024 레벨별 통계(삼진·볼넷·홈런·도루·득점)에 맞춰 시뮬레이션으로 조정한 값 */
export const LEVEL_ENV: Record<Level, Env> = {
  MLB: E({ wp: 0.94, k: 1.056, bb: 0.85, hr: 0.853, hit: 1.012, xbh: 0.875, sb: 1.07 }),
  AAA: E({ wp: 1.146, k: 1.061, bb: 1.11, hr: 1.001, hit: 1.074, xbh: 1.06, sb: 1.92, err: 1.4 }),
  AA: E({ wp: 1.4, k: 1.152, bb: 1.02, hr: 0.715, hit: 1.035, xbh: 0.89, sb: 2.28, err: 1.3 }),
  'A+': E({ wp: 1.485, k: 1.195, bb: 1.09, hr: 0.737, hit: 1.049, xbh: 0.94, sb: 2.6, err: 1.41 }),
  A: E({ wp: 1.7, k: 1.252, bb: 1.2, hr: 0.64, hit: 1.08, xbh: 0.94, sb: 2.62, err: 1.6 }),
  ROK: E({ wp: 3.51, k: 1.133, bb: 1.47, hr: 0.702, hit: 1.117, xbh: 1.15, sb: 4.3, err: 2.38 }),
}

/**
 * 새 투타 엔진의 레벨별 환경. 배수는 결과 확률에 곱하지 않고 존 크기·타이밍·타구 비거리·야수 첫발이 된다(sim/physics/league.ts).
 * 교체 전 엔진의 레벨별 기록에 맞춘 값(npm run lab -- levels --engine physics).
 */
const phys = (level: Level, e: Partial<Env>): Env => ({ ...LEVEL_ENV[level], k: 1, bb: 1, hr: 1, hit: 1, xbh: 1, wp: 1, err: LEVEL_ENV[level].err, ...e })
export const PHYS_ENV: Record<Level, Env> = {
  MLB: phys('MLB', { err: 0.963 }),
  AAA: phys('AAA', { k: 0.985, bb: 1.028, hr: 1.164, hit: 1.058, wp: 1.008, err: 1.391 }),
  AA: phys('AA', { k: 0.981, bb: 0.888, hr: 0.964, hit: 1.075, wp: 1.289, err: 1.262 }),
  'A+': phys('A+', { k: 0.957, bb: 0.849, hr: 1.094, hit: 1.104, wp: 1.26, err: 1.395 }),
  A: phys('A', { k: 0.936, bb: 0.807, hr: 0.961, hit: 1.179, wp: 1.422, err: 1.506 }),
  ROK: phys('ROK', { k: 0.841, bb: 0.827, hr: 1.161, hit: 1.224, wp: 2.605, err: 2.344 }),
}

/** 시즌 지수 x(±7%)에 곱하는 계수. x가 ±0.07이면 메이저 득점이 대략 ±7% 움직이게 시뮬레이션으로 맞췄다 */
export const SEASON = { sigma: 0.035, max: 0.07, k: -0.18, bb: 0.3, hr: 0.96, hit: 0.36, xbh: 0.36 }

// ---- 규칙 상태: 공인구·스트라이크존 ----
/** 사건은 상태를 한 단계 옮긴다. 상태는 되돌아가지 않고, 시드·연도로만 계산하니 저장하지 않는다 */
export const RULES = { first: 2028, chance: 0.3, rest: 2, max: 2, bias: 0.15, react: 1.5, cap: 0.09 }
type RuleState = { ball: number; size: number; height: number }
type RuleEvent = { kind: keyof RuleState; dir: 1 | -1 }
/** 한 단계가 올라갈 때의 환경 배수 변화 */
const RULE_STEP: Record<keyof RuleState, Partial<Env>> = {
  ball: { hr: 0.07, xbh: 0.02, hit: 0.007 },
  size: { k: 0.03, bb: -0.04, hr: -0.03, hit: -0.015 },
  height: { k: 0.015, bb: 0.01, hr: -0.04, xbh: -0.015 },
}
const EVENT_WEIGHT: [keyof RuleState, number][] = [['ball', 0.4], ['size', 0.3], ['height', 0.3]]
const ZERO: RuleState = { ball: 0, size: 0, height: 0 }

/** 환경이 득점을 몇 % 움직이는지의 근사(시즌 노이즈로 맞춘 계수) */
export const runIndex = (e: Env): number => 0.45 * (e.hr - 1) + 0.75 * (e.hit - 1) + 0.4 * (e.bb - 1) - 0.3 * (e.k - 1) + 0.4 * (e.xbh - 1)

/** 상태의 환경 배수. 합친 득점 영향이 cap을 넘으면 비율로 줄인다 */
export function ruleEnv(s: RuleState): Env {
  const dev: Partial<Env> = {}
  for (const key of Object.keys(RULE_STEP) as (keyof RuleState)[]) for (const [m, v] of Object.entries(RULE_STEP[key]) as [keyof Env, number][]) dev[m] = (dev[m] ?? 0) + v * s[key]
  const raw = E(Object.fromEntries(Object.entries(dev).map(([m, v]) => [m, 1 + v])))
  const idx = runIndex(raw), scale = Math.abs(idx) > RULES.cap ? RULES.cap / Math.abs(idx) : 1
  return scale === 1 ? raw : E(Object.fromEntries(Object.entries(dev).map(([m, v]) => [m, 1 + v * scale])))
}

type RuleYears = { state: RuleState[]; event: (RuleEvent | null)[]; idx: number[] }  // 2027년부터 해마다
const ruleCache = new Map<number, RuleYears>()

function noiseEnv(seed: number, year: number): Env {
  const n = (y: number) => normal(createRng(hashSeed(seed, 'env', y)), 0, 1)
  const z = (0.6 * n(year) + 0.3 * n(year - 1) + 0.1 * n(year - 2)) / Math.sqrt(0.46) // 가중합의 분산을 1로 되돌린다
  const x = Math.max(-SEASON.max, Math.min(SEASON.max, z * SEASON.sigma))
  return E({ k: 1 + SEASON.k * x, bb: 1 + SEASON.bb * x, hr: 1 + SEASON.hr * x, hit: 1 + SEASON.hit * x, xbh: 1 + SEASON.xbh * x })
}

/** 그해 시즌의 규칙 상태와 그해 새로 난 사건(없으면 null). 직전 시즌의 득점·홈런 수준이 방향 확률에 든다 */
export function ruleOf(seed: number, year: number): { state: RuleState; event: RuleEvent | null } {
  const base = RULES.first - 1
  let c = ruleCache.get(seed)
  if (!c) ruleCache.set(seed, c = { state: [ZERO], event: [null], idx: [runIndex(noiseEnv(seed, base))] })
  for (let y = base + c.state.length; y <= year; y++) {
    const prev = c.state[c.state.length - 1], r = createRng(hashSeed(seed, 'rule', y))
    const gap = c.event.slice(-RULES.rest).some(Boolean)
    const roll = r.next(), pick = r.next(), side = r.next()
    let state = prev, event: RuleEvent | null = null
    if (!gap && roll < RULES.chance) {
      let u = pick, kind = EVENT_WEIGHT[EVENT_WEIGHT.length - 1][0]
      for (const [k, w] of EVENT_WEIGHT) { if (u < w) { kind = k; break } u -= w }
      const prevEnv = combineEnv(noiseEnv(seed, y - 1), ruleEnv(prev))
      const lean = kind === 'ball' ? -runIndex(prevEnv) : kind === 'size' ? runIndex(prevEnv) : prevEnv.hr - 1 // 직전 시즌이 타고면 공은 약화·존은 확대·존은 위로
      const up = Math.max(0.5 - RULES.bias, Math.min(0.5 + RULES.bias, 0.5 + RULES.react * lean))
      const dir: 1 | -1 = side < up ? 1 : -1
      if (Math.abs(prev[kind] + dir) <= RULES.max) { event = { kind, dir }; state = { ...prev, [kind]: prev[kind] + dir } }
    }
    c.state.push(state); c.event.push(event)
  }
  const i = Math.max(0, year - base)
  return { state: c.state[Math.min(i, c.state.length - 1)], event: c.event[Math.min(i, c.event.length - 1)] }
}

export const ruleNews = (e: RuleEvent, year: number): string => {
  const what = { ball: ['공인구의 반발력을 높인다고', '공인구의 반발력을 낮춘다고'], size: ['스트라이크 존을 넓힌다고', '스트라이크 존을 좁힌다고'], height: ['스트라이크 존을 위쪽으로 옮긴다고', '스트라이크 존을 아래쪽으로 옮긴다고'] }[e.kind][e.dir === 1 ? 0 : 1]
  return `MLB 사무국이 ${year} 시즌부터 ${what} 통보했습니다`
}

/** 시즌 환경: 양수면 타고투저, 음수면 투고타저. 최근 3년 노이즈를 섞어 전년 흐름을 이어받고, 규칙 상태를 곱한다. 저장하지 않는다 */
let last: { seed: number; year: number; env: Env } | null = null // 하루 수백 경기가 같은 해를 쓴다
export function seasonEnv(seed: number, year: number): Env {
  if (last && last.seed === seed && last.year === year) return last.env
  const env = combineEnv(noiseEnv(seed, year), ruleEnv(ruleOf(seed, year).state))
  last = { seed, year, env }
  return env
}

/** 새 투타 엔진의 시즌 환경: 스트라이크존 변화는 배수가 아니라 존 자체를 옮기므로(zoneRuleOf) 빼고 곱한다 */
const physSeason = (seed: number, year: number): Env => combineEnv(noiseEnv(seed, year), ruleEnv({ ...ruleOf(seed, year).state, size: 0, height: 0 }))
export const zoneRuleOf = (seed: number, year: number): { size: number; height: number } => {
  const { size, height } = ruleOf(seed, year).state
  return { size, height }
}

/** 한 경기의 환경: 레벨 × 시즌. 구장의 효과(홈런·장타·안타)는 담장 윤곽·고도·반발과 외야수 깊이로 물리가 정하므로 배수로 곱하지 않는다(physicsFor가 구장 윤곽을 넘긴다) */
export const envFor = (seed: number, year: number, level: Level, _home: string, engine?: 'pa' | 'pitch' | 'physics'): Env =>
  !engine || engine === 'physics' ? combineEnv(PHYS_ENV[level], physSeason(seed, year)) : combineEnv(LEVEL_ENV[level], seasonEnv(seed, year))
/** 한 경기의 구장 입력: 홈 구단·레벨의 구장 윤곽 */
export const physicsFor = (level: Level, home: string) => ({ park: parkGeometryOf(home, level) })
