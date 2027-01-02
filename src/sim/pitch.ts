import { clamp, logit, sigmoid } from '../util'
﻿import type { Rng } from './rng'
import { resolveContact, styleMods, type ContactLoc, type PaContext, type PaOutcome, type PaResult } from './pa'
import type { ChallengeRec } from './physics/challenge'
import { RATING_BETA } from './league'
import { NEUTRAL } from './env'
import type { BattedBallType, Quality } from './types'
import { PITCH_INFO, repertoireOf, type PitchType } from './repertoire'
import { ARM, armSlotOf } from './arm-slot'

/**
 * 투구 단위 타석 계산. 투구마다 ① 투수가 목표 칸을 고르고 ② 커맨드·제구로 실제 칸이 정해지고 ③ 타자가 스윙·컨택·판정으로 반응한다.
 * 칸은 5×5 격자(포수 시점): 번호 1~25는 위에서 아래, 왼쪽에서 오른쪽 순서이고 가운데 3×3(7~9, 12~14, 17~19)이 스트라이크존이다.
 * 코드의 칸 번호는 0~24(번호 − 1), 격자 밖(큰 실수)은 OFF(25)다. 투구마다 구종도 고른다(투수의 구종 목록·숙련도·카운트·타자 좌우로) — 구종은 위력, 존을 노리는 몫, 낮게 던지는 정도, 유인구에 속는 정도, 컨택, 땅볼·뜬공 성향을 바꾼다.
 */
const OFF = 25
type CellClass = 'heart' | 'edge' | 'ring' | 'waste' | 'off'
export const CELLS: Record<Exclude<CellClass, 'off'>, number[]> = {
  heart: [12],
  edge: [6, 7, 8, 11, 13, 16, 17, 18],
  ring: [1, 2, 3, 5, 9, 10, 14, 15, 19, 21, 22, 23],
  waste: [0, 4, 20, 24],
}
export const CELL_CLASS: CellClass[] = Array.from({ length: 26 }, (_, c) =>
  c === OFF ? 'off' : (Object.keys(CELLS) as (keyof typeof CELLS)[]).find(k => CELLS[k].includes(c))!)

/** 모든 값은 리그 평균(능력치 50 기준)에 맞춰 보정한다. */
export const PITCH_PARAMS = {
  // 목표: 존 안을 노리는 몫(카운트별), 그 가운데 한가운데 몫, 존 밖 가운데 버리는 공의 몫
  zone0: 0.595, zoneBehind: 0.08, zoneAhead: 0.09, heart0: 0.20, heartBehind: 0.03, waste0: 0.15, wasteAhead: 0.12,
  // 커맨드: 목표에서 한 칸 벗어날 확률과 한가운데 실투가 될 확률(50일 때, 이만큼 낮을 때마다 2배)
  // 제구: 존을 노린 공이 존 밖으로 한 칸 빠질 확률, 격자 밖으로 크게 빠질 확률(각각 50일 때, 이만큼 낮을 때마다 2배)
  err0: 0.40, errDiv: 30, toMiddle: 0.5, meatball0: 0.05, meatballDiv: 15, zoneMiss0: 0.12, zoneMissDiv: 16, zoneControl: 0.10, gross0: 0.010, grossDiv: 18,
  swing: { heart: 0.70, edge: 0.62, ring: 0.32, waste: 0.07, off: 0.01 },
  called: { heart: 0.985, edge: 0.82, ring: 0.07, waste: 0, off: 0 },
  contact: { heart: 0.93, edge: 0.80, ring: 0.52, waste: 0.28, off: 0.2 },
  foul: { heart: 0.22, edge: 0.32, ring: 0.45, waste: 0.5, off: 0.5 },
  buntSwing: { heart: 0.9, edge: 0.85, ring: 0.3, waste: 0.02, off: 0 } as Record<CellClass, number>, buntMiss: 0.05, buntFoul: 0.15,
  // 스타일·환경의 삼진·볼넷·투구 수 배수를 투구 모델로 옮기는 계수(보정으로 정함): 삼진 배수의 로그를 컨택 판정 로짓에, 볼넷 배수의 로그를 존을 노리는 몫에, 투구 수 배수를 파울에 곱한다
  // 계수 행렬의 역행렬: (삼진, 볼넷, 투구 수) 로그 배수 → (컨택 로짓 이동, 존 몫 이동, 파울 로그 배수). 삼진·볼넷은 서로 영향을 주므로 함께 풀었다.
  // 투구 수 배수는 여기서 옮기지 않는다: 파울을 늘리면 삼진이 크게 늘어서 균형을 깨기 때문이다. 대신 resolvePaPitches가 결과를 정한 뒤 2스트라이크 파울 개수로 옮긴다
  knobInv: [[3.3924, 0.2752, 0], [0.0151, 0.2439, 0], [0, 0, 0]] as number[][],
  foul2: 0.06,
  // 구종별 효과: zone 존을 노리는 몫 배수, row 목표를 아래(+)·위(−)로 옮길 확률, chase 존 밖 스윙 배수, contact 컨택 로짓 이동(+ 맞히기 쉬움), gb 땅볼 배수, fb 뜬공 배수
  types: {
    four:     { zone: 1.10, row: -0.30, chase: 0.90, contact: 0.20, gb: 0.95, fb: 1.06 },
    two:      { zone: 1.05, row: 0.20, chase: 0.95, contact: 0.25, gb: 1.12, fb: 0.95 },
    cutter:   { zone: 1.00, row: 0.00, chase: 1.00, contact: 0.15, gb: 1.05, fb: 0.98 },
    slider:   { zone: 0.92, row: 0.40, chase: 1.15, contact: -0.20, gb: 1.00, fb: 1.00 },
    curve:    { zone: 0.88, row: 0.60, chase: 1.10, contact: -0.15, gb: 1.05, fb: 0.97 },
    sweeper:  { zone: 0.88, row: 0.40, chase: 1.15, contact: -0.25, gb: 1.00, fb: 1.00 },
    change:   { zone: 0.92, row: 0.50, chase: 1.10, contact: -0.10, gb: 1.08, fb: 0.96 },
    splitter: { zone: 0.85, row: 0.90, chase: 1.25, contact: -0.20, gb: 1.20, fb: 0.90 },
    fork:     { zone: 0.82, row: 1.00, chase: 1.25, contact: -0.25, gb: 1.20, fb: 0.90 },
  } as Record<PitchType, { zone: number; row: number; chase: number; contact: number; gb: number; fb: number }>,
  // 구종 고르기: 계열별 기본 비중(일반 / 타자가 유리한 카운트 / 2스트라이크), 같은 손 타자·반대 손 타자 보정, 계열 안의 포심 가산
  use: { fastball: [0.52, 0.66, 0.36], breaking: [0.27, 0.20, 0.38], offspeed: [0.21, 0.14, 0.26] } as Record<'fastball' | 'breaking' | 'offspeed', number[]>,
  sameHand: { breaking: 1.2, offspeed: 0.75 }, oppHand: { breaking: 0.85, offspeed: 1.3 }, fourBonus: 1.5,
  // 숙련도: 위력 배수 = profFloor + (1 − profFloor) × min(숙련도, 70) / 70, 사용 비중에는 숙련도/70(최대 1.15)을 곱한다
  profFloor: 0.7, typeMix: 0.5,
  contactShift: 1.2, chaseScale: 1, foulScale: 1.6307, hbp: 0.004268, eyeChase: 1.2, eyeContact: -0.5, calledCommand: 0.25, chaseCommand: 0.4, contactBeta: 2.4, pitchBeta: 3.6,
  // 높이: 위(0)에서 아래(4)로. 낮은 칸은 땅볼, 높은 칸은 뜬공·팝업
  height: [0.35, 0.18, 0, -0.18, -0.35],
  typeScale: { GB: 0.965, LD: 1.0014, FB: 1.03, PU: 0.9846 } as Record<BattedBallType, number>,
  quality: {
    heart: { weak: 0.55, medium: 0.85, hard: 1.7, barrel: 2.6 }, edge: { weak: 1.05, medium: 1.05, hard: 0.95, barrel: 0.8 },
    ring: { weak: 1.5, medium: 1, hard: 0.65, barrel: 0.35 }, waste: { weak: 1.6, medium: 1, hard: 0.6, barrel: 0.3 }, off: { weak: 1.6, medium: 1, hard: 0.6, barrel: 0.3 },
  } as Record<CellClass, Record<Quality, number>>,
  qualityScale: { weak: 1.1249, medium: 1.068, hard: 0.80, barrel: 0.54 } as Record<Quality, number>,
}
const P = PITCH_PARAMS
/** 칸별 스윙 확률(물리 엔진 실험에서 쓴다) */
export const SWING_BY_CLASS = P.swing

const sgn = (x: number) => (x > 0 ? 1 : x < 0 ? -1 : 0)
const toCell = (r: number, c: number) => (r < 0 || r > 4 || c < 0 || c > 4 ? OFF : r * 5 + c)
/** 한 칸 바깥쪽으로: 가운데에서 먼 방향(가운데 칸이면 아무 쪽) */
function outward(cell: number, rng: Rng): number {
  const r = Math.floor(cell / 5), c = cell % 5, dr = sgn(r - 2), dc = sgn(c - 2)
  if (!dr && !dc) return toCell(r + (rng.next() < 0.5 ? -1 : 1), c)
  if (dr && dc) return rng.next() < 0.5 ? toCell(r + dr, c) : toCell(r, c + dc)
  return toCell(r + dr, c + dc)
}
/** 한 칸 벗어난 공: 대개 가운데 쪽으로 몰리고(실투), 나머지는 이웃 칸 아무 쪽 */
function mistake(cell: number, toMiddle: number, rng: Rng): number {
  const r = Math.floor(cell / 5), c = cell % 5
  if ((r !== 2 || c !== 2) && rng.next() < toMiddle) {
    const dr = -sgn(r - 2), dc = -sgn(c - 2)
    return dr && dc ? (rng.next() < 0.5 ? toCell(r + dr, c) : toCell(r, c + dc)) : toCell(r + dr, c + dc)
  }
  const d = Math.floor(rng.next() * 8), k = d >= 4 ? d + 1 : d // 이웃 8칸
  return toCell(r + Math.floor(k / 3) - 1, c + (k % 3) - 1)
}

/** 타구가 지나간 칸이 타구 종류·질을 기울이는 배수 */
function contactLoc(cell: number, ty: { gb: number; fb: number }, left: boolean): ContactLoc {
  const h = P.height[Math.floor(cell / 5)] ?? 0, cls = CELL_CLASS[cell]
  const typeMult = { GB: clamp(1 - h, 0.3, 2) * P.typeScale.GB * ty.gb, LD: P.typeScale.LD, FB: (1 + h) * P.typeScale.FB * ty.fb, PU: clamp(1 + 1.4 * h, 0.2, 3) * P.typeScale.PU }
  const q = P.quality[cls], s = P.qualityScale
  const col = cell % 5, lat = cell === OFF ? 0 : (left ? col - 2 : 2 - col) / 2 // 몸쪽 +1, 바깥쪽 −1
  return { typeMult, qualityMult: { weak: q.weak * s.weak, medium: q.medium * s.medium, hard: q.hard * s.hard, barrel: q.barrel * s.barrel }, lat, lefty: left }
}

type PitchKind = 'B' | 'C' | 'S' | 'F' | 'X' | 'H'   // 볼, 루킹 스트라이크, 헛스윙, 파울, 인플레이, 몸에 맞는 공
export type PitchRec = { b: number; s: number; target: number; cell: number; mph: number; type: PitchType; kind: PitchKind; res?: PaOutcome; abs?: ChallengeRec }
type PitchPa = PaResult & { balls: number; strikes: number; bunt?: true }
/** 타석 도중에 일어나는 일(도루, 견제, 폭투 등)을 경기 쪽이 처리하는 자리. 'stop'이면 타석을 멈춘다(3아웃이나 끝내기) */
export type PitchHooks = {
  before?: (b: number, s: number, pitchNo: number) => 'stop' | void   // 투구 전: 도루, 견제, 보크
  after?: (cell: number, kind: PitchKind, at?: { x: number; z: number }) => 'stop' | void   // 투구 뒤: 폭투·포일. at은 공이 홈을 지난 자리(새 투타 엔진)
  bunt?: boolean       // 이 타석은 번트를 댄다
  hitAndRun?: boolean  // 주자가 달리니 타자는 스윙 쪽으로 기운다
}
type Stopped = { stopped: true; pitches: number }

/** 표시용 구속(mph). 구속 능력치 50이 약 93.5이고 10점에 3mph. 피로·연투 등 그날의 가감이 든 구속을 넣는다. 경기 결과에는 쓰지 않는다 */
export const mphOf = (velocity: number, n = 0): number => Math.round((93.5 + 0.3 * (velocity - 50) + ((n * 7) % 5 - 2) * 0.3) * 10) / 10

/** 투구 수 배수를 2스트라이크까지 간 타석의 파울로만 옮기므로 그 몫으로 나눠 키운다. 그런 타석은 원래 길어서 늘릴 때와 줄일 때를 따로 맞췄다(측정) */
const TWO_STRIKE_SHARE = { up: 0.8, down: 0.55 }

export function resolvePaPitches(ctx: PaContext, rng: Rng, log?: PitchRec[]): PitchPa
export function resolvePaPitches(ctx: PaContext, rng: Rng, log: PitchRec[] | undefined, hooks: PitchHooks): PitchPa | Stopped
/**
 * 한 타석을 투구 단위로 치른다. 스타일의 투구 수 배수(pitches)는 결과를 정한 뒤 2스트라이크 파울의 개수로만 옮긴다:
 * 2스트라이크 파울은 볼카운트를 바꾸지 않으니 삼진·볼넷·안타는 그대로이고 투구 수(투수의 체력 소모·교체)만 달라진다.
 * (파울 확률 자체를 바꾸면 2스트라이크에서 삼진 기회가 늘어 삼진·볼넷이 같이 흔들린다)
 */
export function resolvePaPitches(ctx: PaContext, rng: Rng, log?: PitchRec[], hooks?: PitchHooks): PitchPa | Stopped {
  const seen = { foul2: 0 }, ms = styleMods(ctx)
  const res = playPitches(ctx, ms, rng, log, hooks, seen)
  const mP = ms.mult('pitches')
  if ('stopped' in res || mP === 1 || res.strikes < 2 || res.bunt) return res
  const want = (mP - 1) * res.pitches / (mP > 1 ? TWO_STRIKE_SHARE.up : TWO_STRIKE_SHARE.down), u = rng.next()
  const change = want > 0 ? Math.floor(want + u) : -Math.min(seen.foul2, Math.floor(-want + u))
  if (!change) return res
  if (log?.length) {
    const last = log[log.length - 1]
    if (change > 0) log.splice(log.length - 1, 0, ...Array.from({ length: change }, () => ({ ...last, s: 2, kind: 'F' as const, res: undefined })))
    else { let k = -change; for (let i = log.length - 2; i >= 0 && k > 0; i--) if (log[i].kind === 'F' && log[i].s === 2) { log.splice(i, 1); k-- } }
  }
  return { ...res, pitches: res.pitches + change }
}

function playPitches(ctx: PaContext, ms: ReturnType<typeof styleMods>, rng: Rng, log: PitchRec[] | undefined, hooks: PitchHooks | undefined, seen: { foul2: number }): PitchPa | Stopped {
  const { batterDelta, pitcherDelta } = ms
  const bat = (k: 'contact' | 'eye') => ctx.batter.bat[k] + batterDelta
  const pit = ctx.pitcher.pitch!
  const pq = 0.45 * (pit.stuff + pitcherDelta) + 0.55 * (pit.velocity + pitcherDelta) // 투수가 공으로 이기는 힘(움직임은 타구 질에 쓴다)
  const control = pit.control + pitcherDelta, command = pit.command + pitcherDelta
  const veloNow = pit.velocity + pitcherDelta   // 표시 구속도 경기 계산과 같은 값: 지치거나 연투하면 떨어진다
  const err = clamp(P.err0 * 2 ** ((50 - command) / P.errDiv), 0.03, 0.9), meatball = clamp(P.meatball0 * 2 ** ((50 - command) / P.meatballDiv), 0.005, 0.4), zoneMiss = clamp(P.zoneMiss0 * 2 ** ((50 - control) / P.zoneMissDiv), 0.003, 0.7)
  const gross = clamp(P.gross0 * 2 ** ((50 - control) / P.grossDiv), 0.001, 0.15)
  const chaseCmd = clamp(1 + P.chaseCommand * (command - 50) / 50, 0.5, 1.5)   // 커맨드가 좋으면 존 바로 바깥 공이 스트라이크처럼 보여 더 속는다
  const env = ctx.env ?? NEUTRAL, mK = ms.mult('k') * env.k, mBB = ms.mult('bb') * env.bb, mP = ms.mult('pitches')
  const t = [Math.log(mK), Math.log(mBB), Math.log(mP)], inv = P.knobInv
  const u = [0, 1, 2].map(i => inv[i][0] * t[0] + inv[i][1] * t[1] + inv[i][2] * t[2])   // 손잡이 이동량
  const foulScale = P.foulScale * Math.exp(u[2]), zoneBB = -u[1]
  const eyeFactor = Math.exp(-P.eyeChase * (bat('eye') - 50) / 50)
  const leftBat = ctx.batter.bats === 'L' || (ctx.batter.bats === 'S' && ctx.pitcher.throws !== 'L'), insideCol = leftBat ? 4 : 0

  // 투수의 구종별 위력(숙련도 반영)과 사용 가능한 구종 목록
  const arm = ARM[armSlotOf(ctx.pitcher)], mphArm = arm.mph   // 투구폼: 구종 궁합, 땅볼·뜬공, 표시 구속
  const rep = repertoireOf(ctx.pitcher), kinds = Object.keys(rep) as PitchType[], sameHand = (ctx.batter.bats === 'L' || (ctx.batter.bats === 'S' && ctx.pitcher.throws !== 'L')) === (ctx.pitcher.throws === 'L')
  const power = (t: PitchType) => {
    const mix = PITCH_INFO[t].mix; let v = 0
    for (const k in mix) v += mix[k as keyof typeof mix]! * (pit[k as keyof typeof pit] + pitcherDelta)
    v = (1 - P.typeMix) * pq + P.typeMix * v + (arm.fit[t] ?? 0) // 구속·구위는 모든 구종에 조금씩 통하고, 구종마다의 배합이 그 위에 얹힌다. 폼에 맞는 구종은 위력이 더해진다
    return 50 + (v - 50) * (P.profFloor + (1 - P.profFloor) * Math.min(rep[t]!, 70) / 70)
  }
  const pw = new Map(kinds.map(t => [t, power(t)] as const))
  const baseShift = P.contactShift - u[0] + P.eyeContact * (bat('eye') - 50) / 50 + RATING_BETA * (P.contactBeta * (bat('contact') - 50)) / 50
  const arsenal = ctx.pitcher.pitchStyles?.s5 === 'arsenal' // 팔색조는 구종을 고르게 쓴다(사용 비중의 제곱근)
  // ⓪ 구종: 계열 비중 × 계열 안의 숙련도(포심 가산). 볼카운트 열(0: 보통, 1: 타자 유리, 2: 2스트라이크)마다 타석 시작에 한 번 계산한다
  const raw = kinds.map(t => Math.min(1.15, rep[t]! / 70) * (t === 'four' ? P.fourBonus : 1)), fam = { fastball: 0, breaking: 0, offspeed: 0 }, top = { fastball: 0, breaking: 0, offspeed: 0 }
  kinds.forEach((t, i) => { const f = PITCH_INFO[t].family; fam[f] += raw[i]; top[f] = Math.max(top[f], Math.min(1.15, rep[t]! / 70)) })
  const useCol = (col: number) => {
    let tot = 0; const wt = kinds.map((t, i) => { const f = PITCH_INFO[t].family; const w = P.use[f][col] * (f === 'fastball' ? 1 : sameHand ? P.sameHand[f] : P.oppHand[f]) * top[f] * raw[i] / fam[f]; const v = arsenal ? Math.sqrt(w) : w; tot += v; return v })
    return { wt, tot }
  }
  const useByCol = [useCol(0), useCol(1), useCol(2)]
  let b = 0, s = 0, n = 0
  for (;;) {
    if (hooks?.before?.(b, s, n + 1) === 'stop') return { stopped: true, pitches: n }
    n++
    const { wt, tot } = useByCol[s === 2 ? 2 : b > s ? 1 : 0]
    let pick = rng.next() * tot, ti = 0
    while (ti < kinds.length - 1 && pick >= wt[ti]) { pick -= wt[ti]; ti++ }
    const type = kinds[ti], ty0 = P.types[type], ty = arm.gb === 1 ? ty0 : { ...ty0, gb: ty0.gb * arm.gb, fb: ty0.fb * arm.fb }
    // ① 목표
    const z = clamp((P.zone0 + zoneBB + P.zoneControl * (control - 50) / 50 + P.zoneBehind * b - P.zoneAhead * s) * ty.zone, 0.25, 0.92)
    const heart = z * clamp(P.heart0 + P.heartBehind * b, 0.1, 0.5), out = 1 - z, waste = out * clamp(P.waste0 + P.wasteAhead * s, 0.05, 0.6)
    const u = rng.next()
    const targetClass: Exclude<CellClass, 'off'> = u < heart ? 'heart' : u < z ? 'edge' : u < z + (out - waste) ? 'ring' : 'waste'
    const list = CELLS[targetClass]
    let target = list.length === 1 ? list[0] : list[Math.floor(rng.next() * list.length)]
    if (ty.row && rng.next() < Math.abs(ty.row)) { const r = Math.floor(target / 5) + (ty.row > 0 ? 1 : -1); if (r >= 0 && r <= 4) target = r * 5 + target % 5 } // 구종에 따라 목표가 아래·위로 옮겨 간다
    const tc = CELL_CLASS[target] as Exclude<CellClass, 'off'>
    // ② 실제 칸
    let cell = target
    if (rng.next() < gross) cell = OFF
    else if ((tc === 'heart' || tc === 'edge') && rng.next() < zoneMiss) cell = outward(target, rng)
    else if (rng.next() < meatball) cell = 12 // 실투: 한가운데로 몰린 공
    else if (rng.next() < err) cell = mistake(target, P.toMiddle, rng)
    const cls = CELL_CLASS[cell], inZone = cls === 'heart' || cls === 'edge'
    // ③ 타자
    let swing = P.swing[cls]
    if (inZone) { if (b === 3 && s < 2) swing *= 0.55; else if (b === 0 && s === 0) swing *= 0.85; if (s === 2) swing *= 1.2; if (hooks?.hitAndRun) swing *= 1.18; swing = Math.min(0.97, swing) }
    else { swing = Math.min(0.9, swing * P.chaseScale * ty.chase * eyeFactor * (cls === 'ring' ? chaseCmd : 1) * (s === 2 ? 1.2 : 1) * (hooks?.hitAndRun ? 1.35 : 1)) }
    let kind: PitchKind
    if (hooks?.bunt && rng.next() < P.buntSwing[cls]) {
      // 번트: 헛스윙, 파울(2스트라이크면 삼진), 페어는 경기 쪽이 처리한다
      const u = rng.next()
      if (u < P.buntMiss) kind = 'S'
      else if (u < P.buntMiss + P.buntFoul) kind = s === 2 ? 'S' : 'F'
      else { if (log) log.push({ b, s, target, cell, mph: mphOf(veloNow, n) + Math.round((PITCH_INFO[type].mph + mphArm) * 10) / 10, type, kind: 'X' }); return { outcome: 'OUT', bbType: null, quality: null, pitches: n, balls: b, strikes: s, bunt: true } }
    } else if (rng.next() < swing) {
      if (rng.next() >= sigmoid(logit(P.contact[cls]) + baseShift + ty.contact - RATING_BETA * P.pitchBeta * (pw.get(type)! - 50) / 50)) kind = 'S'
      else kind = rng.next() < clamp(P.foul[cls] * foulScale + (s === 2 ? P.foul2 : 0), 0, 0.85) ? 'F' : 'X'
    } else if (rng.next() < P.called[cls] + (cls === 'edge' ? P.calledCommand * (command - 50) / 50 : 0)) kind = 'C'
    else if (!inZone && cell % 5 === insideCol && rng.next() < P.hbp * 2 ** ((50 - control) / 22) * 5) kind = 'H'
    else kind = 'B'
    if (log) log.push({ b, s, target, cell, mph: mphOf(veloNow, n) + Math.round((PITCH_INFO[type].mph + mphArm) * 10) / 10, type, kind })
    if (hooks?.after?.(cell, kind) === 'stop') return { stopped: true, pitches: n }

    if (kind === 'B') { if (++b === 4) return { outcome: 'BB', bbType: null, quality: null, pitches: n, balls: b, strikes: s } }
    else if (kind === 'H') return { outcome: 'HBP', bbType: null, quality: null, pitches: n, balls: b, strikes: s }
    else if (kind === 'C' || kind === 'S') { if (++s === 3) return { outcome: 'K', bbType: null, quality: null, pitches: n, balls: b, strikes: s } }
    else if (kind === 'F') { if (s < 2) s++; else seen.foul2++ }
    else {
      const rc = resolveContact(ctx, ms, rng, n, contactLoc(cell, ty, leftBat))
      if (rc.foul) { if (log) log[log.length - 1].kind = 'F'; if (s < 2) s++ }   // 옆바람에 밀려 파울 라인 밖: 파울
      else { if (log) log[log.length - 1].res = rc.outcome; return { ...rc, balls: b, strikes: s } }
    }
    if (n >= 30) { const rc = resolveContact(ctx, ms, rng, n, contactLoc(cell, ty, leftBat), false); if (log) log[log.length - 1].res = rc.outcome; return { ...rc, balls: b, strikes: s } } // 파울이 끝없이 이어지는 일을 막는다
  }
}
