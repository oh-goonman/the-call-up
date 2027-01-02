/**
 * 투구 의도와 조준점(새 투타 엔진. 아직 경기에는 쓰지 않는다). 볼카운트가 의도를, 의도와 구종이 노리는 지점을 정한다.
 * 의도마다 빗나감을 정하는 능력이 다르다: 제구는 스트라이크를 던지는 능력, 커맨드는 원하는 곳에 던지는 능력.
 * 좌표는 throw.ts와 같다(x는 우타자 바깥쪽이 +, cm).
 */
import { clamp } from '../../util'
import type { PitchType } from '../repertoire'
import type { Rng } from '../rng'
import type { Player } from '../types'
import type { PitchCause } from './style-causes'
import type { Zone } from './strike-zone'

export type Intent = 'get' | 'count' | 'corner' | 'chase' | 'high' | 'waste' | 'around'
/** 노리는 결과: 땅볼(병살), 삼진·팝업(3루 주자의 희생플라이 막기) */
export type Goal = 'ground' | 'strikeout'
/** 공을 던지는 순간의 주자·아웃과 다음 타자 */
export type Situation = { on1: boolean; on2: boolean; on3: boolean; outs: number; next?: Player }

/** 빗나감에서 커맨드가 차지하는 몫(나머지는 제구) */
export const COMMAND_SHARE: Record<Intent, number> = { get: 0, count: 0.5, corner: 1, chase: 1, high: 1, waste: 1, around: 1 }

/** 볼카운트(볼-스트라이크)마다의 의도 비중. 클수록 자주 */
const BY_COUNT: Record<string, Partial<Record<Intent, number>>> = {
  '0-0': { count: 6, get: 2, corner: 2 },
  '0-1': { corner: 6, count: 2, chase: 2 },
  '0-2': { chase: 6, corner: 2, high: 2, waste: 2 },
  '1-0': { count: 6, get: 4, corner: 2 },
  '1-1': { count: 6, corner: 2, chase: 2 },
  '1-2': { chase: 6, corner: 2, high: 2 },
  '2-0': { get: 8, count: 2 },
  '2-1': { count: 6, get: 4, corner: 2 },
  '2-2': { corner: 6, chase: 6, count: 2, high: 2 },
  '3-0': { get: 6 },
  '3-1': { get: 8, count: 2 },
  '3-2': { count: 6, get: 5, corner: 1, chase: 1 },
}

/** 구종마다 존 안에서 잘 통하는 높이(0 아래 테두리, 1 위 테두리)와 좌우(1 팔 쪽, −1 글러브 쪽, 0 아무 쪽) */
const SPOT: Record<PitchType, { v: number; side: 1 | -1 | 0 }> = {
  four: { v: 0.78, side: 0 }, two: { v: 0.25, side: 1 }, cutter: { v: 0.5, side: -1 }, slider: { v: 0.22, side: -1 },
  curve: { v: 0.18, side: -1 }, sweeper: { v: 0.35, side: -1 }, change: { v: 0.2, side: 1 }, splitter: { v: 0.14, side: 1 }, fork: { v: 0.12, side: 1 },
}
/** 존 밖 유인구: x는 존 반너비의 배수에 cm를 더하고, 높이는 아래·위 테두리에서 잰다 */
const CHASE: Record<PitchType, { u: number; out: number; side: 1 | -1 | 0; from: 'bottom' | 'top'; dz: number }> = {
  four: { u: 0.4, out: 0, side: 0, from: 'top', dz: 8 }, two: { u: 1, out: 6, side: 1, from: 'bottom', dz: 8 },
  cutter: { u: 1, out: 7, side: -1, from: 'bottom', dz: 18 }, slider: { u: 1, out: 3, side: -1, from: 'bottom', dz: -4 },
  sweeper: { u: 1, out: 7, side: -1, from: 'bottom', dz: 8 }, curve: { u: 0.4, out: 0, side: -1, from: 'bottom', dz: -9 },
  change: { u: 0.6, out: 0, side: 1, from: 'bottom', dz: -7 }, splitter: { u: 0.5, out: 0, side: 1, from: 'bottom', dz: -8 },
  fork: { u: 0.3, out: 0, side: 1, from: 'bottom', dz: -9 },
}
const FASTBALLS = new Set<PitchType>(['four', 'two', 'cutter'])

export const INTENT = {
  get: 0.3, count: 0.45, corner: 1.1,     // 의도의 좌우(존 반너비의 배수). 모서리는 공이 걸치는 테두리(약 1.17) 바로 안
  getHeight: 0.4,                          // 넣는 공은 구종의 높이 차이를 이만큼만 남긴다
  high: 3,                                 // 높은 승부구: 위 테두리에서 cm
  wasteSide: 20, wasteLow: 15, wasteHigh: 18,
  aroundSide: 8, around: 0.7,              // 피해 가는 타석에서 공마다 존 밖을 노리는 몫
  aroundBat: 55, aroundGap: 10,            // 피해 갈 타자의 타격(교타·장타 평균)과 다음 타자와의 차이
  groundLow: 5, groundSink: 1.8,           // 땅볼 노리기: 존 안 목표를 낮추는 cm와 땅볼 구종 비중 배수
  popHigh: 6, popFour: 1.3, popHighWeight: 2,   // 삼진·팝업 노리기: 포심을 높이는 cm, 포심 비중 배수, 높은 승부구 비중 가산
  zoneLean: 8,                             // 스타일의 zone 1당 존 밖·넣는 의도 비중의 변화
}

export const goalOf = (sit?: Situation): Goal | undefined => (!sit || sit.outs >= 2 ? undefined : sit.on1 ? 'ground' : sit.on3 ? 'strikeout' : undefined)

const batting = (p: Player) => (p.bat.contact + p.bat.power) / 2
/** 1루가 비고 득점권에 주자가 있는데 타자가 다음 타자보다 훨씬 세면 피해 간다 */
export const pitchesAround = (batter: Player, sit?: Situation): boolean =>
  !!sit?.next && !sit.on1 && (sit.on2 || sit.on3) && batting(batter) >= INTENT.aroundBat && batting(batter) - batting(sit.next) >= INTENT.aroundGap

// 카운트·존 성향·삼진 노림이 같으면 의도 비중도 같다(공마다 다시 만들지 않는다)
const LIST_MEMO = new Map<string, { list: [Intent, number][]; total: number }>()
function intentList(b: number, s: number, goal: Goal | undefined, cause: Pick<PitchCause, 'zone'>): { list: [Intent, number][]; total: number } {
  const key = b + '-' + s + (goal === 'strikeout' ? 'k' : '') + cause.zone + '|' + INTENT.zoneLean
  const hit = LIST_MEMO.get(key)
  if (hit) return hit
  const w = BY_COUNT[`${b}-${s}`], lean = cause.zone * INTENT.zoneLean
  const out = clamp(1 - lean, 0.4, 1.6), inside = clamp(1 + lean, 0.6, 1.4)   // 존을 노리는 성향: 존 밖 의도는 줄고 넣는 의도는 는다
  const list = (Object.keys(w) as Intent[]).map(k => [k, w[k]! * (k === 'chase' || k === 'high' || k === 'waste' ? out : k === 'corner' ? 1 : inside)] as [Intent, number])
  if (goal === 'strikeout' && b < 3) list.push(['high', INTENT.popHighWeight])
  const made = { list, total: list.reduce((a, x) => a + x[1], 0) }
  LIST_MEMO.set(key, made)
  return made
}

export function pickIntent(b: number, s: number, around: boolean, goal: Goal | undefined, cause: Pick<PitchCause, 'zone'>, rng: Rng): Intent {
  if (around && rng.next() < INTENT.around) return 'around'
  const { list, total } = intentList(b, s, goal, cause)
  let pick = rng.next() * total, i = 0
  while (i < list.length - 1 && pick >= list[i][1]) { pick -= list[i][1]; i++ }
  return list[i][0]
}

export type Aim = { x: number; z: number; intent: Intent }
export type AimContext = { type: PitchType; throws: 'L' | 'R'; left: boolean; zone: Zone; goal?: Goal; cause: Pick<PitchCause, 'heart'> }

/** 의도와 구종으로 노리는 지점을 정한다. 흔들림은 더하지 않는다(빗나감은 throwPitch가 맡는다) */
export function aimFor(intent: Intent, c: AimContext, rng: Rng): Aim {
  const { halfW, bottom, top } = c.zone, h = top - bottom, arm = c.throws === 'L' ? 1 : -1
  const side = (s: 1 | -1 | 0) => (s === 0 ? (rng.next() < 0.5 ? -1 : 1) : s * arm)
  const spot = SPOT[c.type]
  // 높은 승부구는 빠른 공의 몫이다. 다른 구종이나 땅볼을 노릴 때는 유인구가 된다
  const what = intent === 'high' && (!FASTBALLS.has(c.type) || c.goal === 'ground') ? 'chase' : intent
  const aim = (x: number, z: number): Aim => ({ x, z, intent: what })
  if (what === 'around') return aim((c.left ? -1 : 1) * (halfW + INTENT.aroundSide), bottom + 0.3 * h)
  if (what === 'high') return aim(side(0) * 0.4 * halfW, top + INTENT.high)
  if (what === 'waste') return FASTBALLS.has(c.type)
    ? aim(side(0) * 0.4 * halfW, top + INTENT.wasteHigh)
    : aim(side(spot.side) * (halfW + INTENT.wasteSide), bottom - INTENT.wasteLow)
  if (what === 'chase') {
    const k = CHASE[c.type]
    return aim(side(k.side) * (k.u * halfW + k.out), (k.from === 'top' ? top : bottom) + k.dz)
  }
  // 모서리는 높이도 구종이 통하는 쪽의 위아래 테두리를 찌른다
  const v = what === 'get' ? 0.5 + INTENT.getHeight * (spot.v - 0.5) : what === 'count' ? clamp(spot.v, 0.25, 0.75) : spot.v < 0.5 ? 0 : spot.v > 0.5 ? 1 : 0.5
  const move = c.goal === 'ground' ? -INTENT.groundLow : c.goal === 'strikeout' && c.type === 'four' ? INTENT.popHigh : 0
  return aim(side(spot.side) * INTENT[what] * clamp(1 - c.cause.heart, what === 'corner' ? 0.85 : 0.5, 1.1) * halfW, bottom + v * h + move)
}
