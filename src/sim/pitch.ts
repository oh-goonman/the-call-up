import type { Rng } from './rng'
import { resolveContact, styleMods, type ContactLoc, type PaContext, type PaResult } from './pa'
import { RATING_BETA } from './league'
import { NEUTRAL } from './env'
import type { BattedBallType, Quality } from './types'

/**
 * 투구 단위 타석 계산. 투구마다 ① 투수가 목표 칸을 고르고 ② 커맨드·제구로 실제 칸이 정해지고 ③ 타자가 스윙·컨택·판정으로 반응한다.
 * 칸은 5×5 격자(포수 시점): 번호 1~25는 위에서 아래, 왼쪽에서 오른쪽 순서이고 가운데 3×3(7~9, 12~14, 17~19)이 스트라이크존이다.
 * 코드의 칸 번호는 0~24(번호 − 1), 격자 밖(큰 실수)은 OFF(25)다. 구종은 아직 하나뿐이라 투구 기록의 구종 칸은 비워 둔다.
 */
export const OFF = 25
export type CellClass = 'heart' | 'edge' | 'ring' | 'waste' | 'off'
export const CELLS: Record<Exclude<CellClass, 'off'>, number[]> = {
  heart: [12],
  edge: [6, 7, 8, 11, 13, 16, 17, 18],
  ring: [1, 2, 3, 5, 9, 10, 14, 15, 19, 21, 22, 23],
  waste: [0, 4, 20, 24],
}
export const CELL_CLASS: CellClass[] = Array.from({ length: 26 }, (_, c) =>
  c === OFF ? 'off' : (Object.keys(CELLS) as (keyof typeof CELLS)[]).find(k => CELLS[k].includes(c))!)

/** 모든 값은 리그 평균(능력치 50 기준)에 맞춰 보정한다(tests/sim/pitch.test.ts의 보정 시험). */
export const PITCH_PARAMS = {
  // 목표: 존 안을 노리는 몫(카운트별), 그 가운데 한가운데 몫, 존 밖 가운데 버리는 공의 몫
  zone0: 0.5694, zoneBehind: 0.08, zoneAhead: 0.09, heart0: 0.20, heartBehind: 0.03, waste0: 0.15, wasteAhead: 0.12,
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
  // 투구 수 배수는 따로 옮기지 않는다: 파울을 늘리면 삼진이 크게 늘어서 균형을 깨기 때문이다(구종이 들어오면 타석의 길이로 다시 본다)
  knobInv: [[3.3924, 0.2752, 0], [0.0151, 0.2439, 0], [0, 0, 0]] as number[][],
  foul2: 0.06,
  contactShift: 0.8225, chaseScale: 1, foulScale: 1.6307, hbp: 0.004268, eyeChase: 1.2, eyeContact: -0.5, calledCommand: 0.1, contactBeta: 2.4, pitchBeta: 2.6,
  // 높이: 위(0)에서 아래(4)로. 낮은 칸은 땅볼, 높은 칸은 뜬공·팝업
  height: [0.35, 0.18, 0, -0.18, -0.35],
  typeScale: { GB: 1.0082, LD: 1.0014, FB: 0.999, PU: 0.9846 } as Record<BattedBallType, number>,
  quality: {
    heart: { weak: 0.55, medium: 0.85, hard: 1.7, barrel: 2.6 }, edge: { weak: 1.05, medium: 1.05, hard: 0.95, barrel: 0.8 },
    ring: { weak: 1.5, medium: 1, hard: 0.65, barrel: 0.35 }, waste: { weak: 1.6, medium: 1, hard: 0.6, barrel: 0.3 }, off: { weak: 1.6, medium: 1, hard: 0.6, barrel: 0.3 },
  } as Record<CellClass, Record<Quality, number>>,
  qualityScale: { weak: 1.1249, medium: 1.068, hard: 0.8594, barrel: 0.68 } as Record<Quality, number>,
}
const P = PITCH_PARAMS

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
const logit = (p: number) => Math.log(p / (1 - p)), sigmoid = (x: number) => 1 / (1 + Math.exp(-x))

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
function contactLoc(cell: number): ContactLoc {
  const h = P.height[Math.floor(cell / 5)] ?? 0, cls = CELL_CLASS[cell]
  const typeMult = { GB: clamp(1 - h, 0.3, 2) * P.typeScale.GB, LD: P.typeScale.LD, FB: (1 + h) * P.typeScale.FB, PU: clamp(1 + 1.4 * h, 0.2, 3) * P.typeScale.PU }
  const q = P.quality[cls], s = P.qualityScale
  return { typeMult, qualityMult: { weak: q.weak * s.weak, medium: q.medium * s.medium, hard: q.hard * s.hard, barrel: q.barrel * s.barrel } }
}

export type PitchKind = 'B' | 'C' | 'S' | 'F' | 'X' | 'H'   // 볼, 루킹 스트라이크, 헛스윙, 파울, 인플레이, 몸에 맞는 공
export type PitchRec = { b: number; s: number; target: number; cell: number; mph: number; kind: PitchKind }
export type PitchPa = PaResult & { balls: number; strikes: number; bunt?: true }
/** 타석 도중에 일어나는 일(도루, 견제, 폭투 등)을 경기 쪽이 처리하는 자리. 'stop'이면 타석을 멈춘다(3아웃이나 끝내기) */
export type PitchHooks = {
  before?: (b: number, s: number, pitchNo: number) => 'stop' | void   // 투구 전: 도루, 견제, 보크
  after?: (cell: number, kind: PitchKind) => 'stop' | void           // 투구 뒤: 폭투·포일
  bunt?: boolean       // 이 타석은 번트를 댄다
  hitAndRun?: boolean  // 주자가 달리니 타자는 스윙 쪽으로 기운다
}
export type Stopped = { stopped: true; pitches: number }

/** 표시용 구속(mph). 구속 능력치 50이 약 93.5이고 10점에 3mph. 경기 결과에는 쓰지 않는다 */
export const mphOf = (velocity: number, n = 0): number => Math.round((93.5 + 0.3 * (velocity - 50) + ((n * 7) % 5 - 2) * 0.3) * 10) / 10

export function resolvePaPitches(ctx: PaContext, rng: Rng, log?: PitchRec[]): PitchPa
export function resolvePaPitches(ctx: PaContext, rng: Rng, log: PitchRec[] | undefined, hooks: PitchHooks): PitchPa | Stopped
export function resolvePaPitches(ctx: PaContext, rng: Rng, log?: PitchRec[], hooks?: PitchHooks): PitchPa | Stopped {
  const ms = styleMods(ctx), { batterDelta, pitcherDelta } = ms
  const bat = (k: 'contact' | 'eye') => ctx.batter.bat[k] + batterDelta
  const pit = ctx.pitcher.pitch!
  const control = pit.control + pitcherDelta, command = pit.command + pitcherDelta
  const pq = 0.45 * (pit.stuff + pitcherDelta) + 0.55 * (pit.velocity + pitcherDelta) // 투수가 공으로 이기는 힘(움직임은 타구 질에 쓴다)
  const err = clamp(P.err0 * 2 ** ((50 - command) / P.errDiv), 0.03, 0.9), meatball = clamp(P.meatball0 * 2 ** ((50 - command) / P.meatballDiv), 0.005, 0.4), zoneMiss = clamp(P.zoneMiss0 * 2 ** ((50 - control) / P.zoneMissDiv), 0.003, 0.7)
  const gross = clamp(P.gross0 * 2 ** ((50 - control) / P.grossDiv), 0.001, 0.15)
  const env = ctx.env ?? NEUTRAL, mK = ms.mult('k') * env.k, mBB = ms.mult('bb') * env.bb, mP = ms.mult('pitches')
  const t = [Math.log(mK), Math.log(mBB), Math.log(mP)], inv = P.knobInv
  const u = [0, 1, 2].map(i => inv[i][0] * t[0] + inv[i][1] * t[1] + inv[i][2] * t[2])   // 손잡이 이동량
  const foulScale = P.foulScale * Math.exp(u[2]), zoneBB = -u[1]
  const contactShift = P.contactShift - u[0] + P.eyeContact * (bat('eye') - 50) / 50 + RATING_BETA * (P.contactBeta * (bat('contact') - 50) - P.pitchBeta * (pq - 50)) / 50
  const eyeFactor = Math.exp(-P.eyeChase * (bat('eye') - 50) / 50)
  const leftBat = ctx.batter.bats === 'L' || (ctx.batter.bats === 'S' && ctx.pitcher.throws !== 'L'), insideCol = leftBat ? 4 : 0

  let b = 0, s = 0, n = 0
  for (;;) {
    if (hooks?.before?.(b, s, n + 1) === 'stop') return { stopped: true, pitches: n }
    n++
    // ① 목표
    const z = clamp(P.zone0 + zoneBB + P.zoneControl * (control - 50) / 50 + P.zoneBehind * b - P.zoneAhead * s, 0.25, 0.92)
    const heart = z * clamp(P.heart0 + P.heartBehind * b, 0.1, 0.5), out = 1 - z, waste = out * clamp(P.waste0 + P.wasteAhead * s, 0.05, 0.6)
    const u = rng.next()
    const targetClass: Exclude<CellClass, 'off'> = u < heart ? 'heart' : u < z ? 'edge' : u < z + (out - waste) ? 'ring' : 'waste'
    const list = CELLS[targetClass], target = list.length === 1 ? list[0] : list[Math.floor(rng.next() * list.length)]
    // ② 실제 칸
    let cell = target
    if (rng.next() < gross) cell = OFF
    else if ((targetClass === 'heart' || targetClass === 'edge') && rng.next() < zoneMiss) cell = outward(target, rng)
    else if (rng.next() < meatball) cell = 12 // 실투: 한가운데로 몰린 공
    else if (rng.next() < err) cell = mistake(target, P.toMiddle, rng)
    const cls = CELL_CLASS[cell], inZone = cls === 'heart' || cls === 'edge'
    // ③ 타자
    let swing = P.swing[cls]
    if (inZone) { if (b === 3 && s < 2) swing *= 0.55; else if (b === 0 && s === 0) swing *= 0.85; if (s === 2) swing *= 1.2; if (hooks?.hitAndRun) swing *= 1.18; swing = Math.min(0.97, swing) }
    else { swing = Math.min(0.9, swing * P.chaseScale * eyeFactor * (s === 2 ? 1.2 : 1) * (hooks?.hitAndRun ? 1.35 : 1)) }
    let kind: PitchKind
    if (hooks?.bunt && rng.next() < P.buntSwing[cls]) {
      // 번트: 헛스윙, 파울(2스트라이크면 삼진), 페어는 경기 쪽이 처리한다
      const u = rng.next()
      if (u < P.buntMiss) kind = 'S'
      else if (u < P.buntMiss + P.buntFoul) kind = s === 2 ? 'S' : 'F'
      else { if (log) log.push({ b, s, target, cell, mph: mphOf(pit.velocity, n), kind: 'X' }); return { outcome: 'OUT', bbType: null, quality: null, pitches: n, balls: b, strikes: s, bunt: true } }
    } else if (rng.next() < swing) {
      if (rng.next() >= sigmoid(logit(P.contact[cls]) + contactShift)) kind = 'S'
      else kind = rng.next() < clamp(P.foul[cls] * foulScale + (s === 2 ? P.foul2 : 0), 0, 0.85) ? 'F' : 'X'
    } else if (rng.next() < P.called[cls] + (cls === 'edge' ? P.calledCommand * (command - 50) / 50 : 0)) kind = 'C'
    else if (!inZone && cell % 5 === insideCol && rng.next() < P.hbp * 2 ** ((50 - control) / 22) * 5) kind = 'H'
    else kind = 'B'
    if (log) log.push({ b, s, target, cell, mph: mphOf(pit.velocity, n), kind })
    if (hooks?.after?.(cell, kind) === 'stop') return { stopped: true, pitches: n }

    if (kind === 'B') { if (++b === 4) return { outcome: 'BB', bbType: null, quality: null, pitches: n, balls: b, strikes: s } }
    else if (kind === 'H') return { outcome: 'HBP', bbType: null, quality: null, pitches: n, balls: b, strikes: s }
    else if (kind === 'C' || kind === 'S') { if (++s === 3) return { outcome: 'K', bbType: null, quality: null, pitches: n, balls: b, strikes: s } }
    else if (kind === 'F') { if (s < 2) s++ }
    else return { ...resolveContact(ctx, ms, rng, n, contactLoc(cell)), balls: b, strikes: s }
    if (n >= 30) return { ...resolveContact(ctx, ms, rng, n, contactLoc(cell)), balls: b, strikes: s } // 파울이 끝없이 이어지는 일을 막는다
  }
}
