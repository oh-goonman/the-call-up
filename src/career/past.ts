/**
 * 새 커리어의 AI 선수에게 지난 시즌 성적을 만들어 준다. 경기를 돌리지 않고, 실제로 돌린 시즌에서 잰
 * "능력치 → 타석 결과" 관계와 출전량 분포에서 시즌 합계를 뽑는다. 만든 기록은 지난 시즌 원본과 같은 자리에
 * 넣어 구단 평가에도 쓰인다. 월드 rng는 건드리지 않고 (시드, 선수)마다 따로 뽑는다.
 */
import { LEVELS, teamById, TEAMS, type Level } from '../data/teams'
import { emptyField, type BattingLine, type PitchingLine } from '../sim/game'
import { createRng, hashSeed, normal, randInt, type Rng } from '../sim/rng'
import type { Player } from '../sim/types'
import { clamp } from '../util'
import { HISTORY, rememberSeason, type Archive } from './archive'
import { AWARD_KO } from './awards'
import { ALL_STAR, type YearNote } from './year-notes'
import { setInitialSalaries } from './market'
import { era, levelBaselines, woba, type Baseline } from './metrics'
import { ARB_FACTOR, ARB_MIN_SERVICE, FA_SERVICE_YEARS, MIN_SALARY_K, MINOR_FA_SEASONS, ROTATION_SIZE, SERVICE_DAYS_PER_YEAR } from './rules'
import { overall } from './overall'
import { emptyStat, sumSeasons, type StatLine, type World } from './world'

// 아래 표는 모두 MLB, AAA, AA, A+, A, ROK 순서다(LADDER는 반대인 낮은 레벨부터)
const COL: Record<Level, number> = { MLB: 0, AAA: 1, AA: 2, 'A+': 3, A: 4, ROK: 5 }
const LADDER: readonly Level[] = ['ROK', 'A', 'A+', 'AA', 'AAA', 'MLB']

type Rate = { base: number[]; per: number[] } // per: 능력치가 레벨 평균보다 10 높을 때 더해지는 값
const r = (base: number[], per: number[]): Rate => ({ base, per })
/** contact, power, eye, speed */
const BAT = {
  bb: r([0.0847, 0.1057, 0.0968, 0.1015, 0.1048, 0.1176], [-0.0036, -0.0009, 0.029, -0.0008]),
  hbp: r([0.0081, 0.0115, 0.0126, 0.0149, 0.0172, 0.0217], [-0.0004, -0.0003, 0.001, 0.0001]),
  k: r([0.2287, 0.2034, 0.2062, 0.1951, 0.1912, 0.1535], [-0.0365, 0.0134, -0.0128, 0.0012]),
  hr: r([0.0302, 0.0349, 0.0246, 0.0232, 0.0216, 0.0246], [-0.0012, 0.0087, -0.0017, 0.0001]),
  d: r([0.0441, 0.0521, 0.0483, 0.0523, 0.0564, 0.0744], [0.005, 0.0016, -0.0013, 0.0028]),
  t: r([0.0045, 0.0049, 0.0041, 0.0045, 0.0045, 0.0064], [0.0005, 0.0005, 0, 0.0011]),
  s1: r([0.1421, 0.1385, 0.1475, 0.1485, 0.1534, 0.1536], [0.0185, -0.0052, -0.0042, -0.003]),
  sf: r([0.0039, 0.0049, 0.005, 0.0062, 0.0072, 0.0091], [0.0001, 0.0007, -0.0003, 0]),
  sh: r([0.0004, 0.0034, 0.0073, 0.0055, 0.0044, 0.0026], [-0.0019, -0.0019, 0, -0.0002]),
  sbTry: r([0.0167, 0.0296, 0.0387, 0.0519, 0.0595, 0.0918], [0.0028, -0.0008, 0.0035, 0.0173]),
  sbOk: r([0.8071, 0.7966, 0.7996, 0.8008, 0.8131, 0.8064], [0.0012, 0.001, -0.0025, 0.0591]),
  gidp: r([0.0215, 0.0226, 0.0226, 0.0228, 0.0225, 0.0206], [0.0025, -0.0009, -0.0008, -0.0016]),
  r: r([0.1138, 0.1426, 0.1264, 0.1356, 0.1493, 0.203], [0.0048, 0.0054, 0.005, 0.0096]),
  rbi: r([0.1091, 0.1341, 0.1168, 0.1237, 0.1332, 0.1642], [0.006, 0.0186, -0.0052, -0.0019]),
}
/** velocity, stuff, movement, control, command */
const PIT = {
  bb: r([0.0847, 0.1071, 0.0974, 0.102, 0.1057, 0.1106], [0.0011, 0, 0.0001, -0.0203, -0.0011]),
  hbp: r([0.0081, 0.0117, 0.0127, 0.0149, 0.0173, 0.0205], [0.0001, 0.0001, -0.0002, -0.0052, 0.0002]),
  k: r([0.2288, 0.1987, 0.2036, 0.194, 0.1885, 0.1684], [0.019, 0.0298, 0.0107, 0.0048, 0.0082]),
  hr: r([0.0301, 0.0354, 0.0249, 0.0233, 0.0216, 0.022], [-0.0015, -0.0017, -0.005, 0.0019, -0.0014]),
  hip: r([0.1908, 0.1973, 0.2007, 0.206, 0.2154, 0.2222], [-0.0118, -0.0119, -0.0013, 0.0051, -0.005]),
  r: r([0.1138, 0.1453, 0.1275, 0.1364, 0.1508, 0.1847], [-0.0104, -0.0109, -0.01, -0.0062, -0.0074]),
  ur: r([0.0113, 0.0201, 0.0191, 0.0218, 0.0287, 0.0508], [-0.0012, -0.0017, -0.0007, -0.001, -0.0011]),
  outs: r([0.7028, 0.6608, 0.6776, 0.6669, 0.6488, 0.624], [0.0107, 0.0119, 0.0076, 0.0165, 0.0076]),
  pitches: r([3.81, 3.83, 3.79, 3.79, 3.78, 3.8], [0.03, 0.02, -0.01, -0.06, 0.06]),
}
const BAT_KEYS = ['contact', 'power', 'eye', 'speed'] as const
const PIT_KEYS = ['velocity', 'stuff', 'movement', 'control', 'command'] as const

/** 시즌 출전량의 0·10·25·50·75·90·100% 분위. 타자는 타석, 투수는 상대 타자 수 */
const QUANTILE = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]
const USAGE = {
  H: [[0, 16, 66, 206, 412, 567, 727], [0, 19, 62, 183, 362, 512, 714], [5, 30, 124, 282, 428, 525, 636], [0, 60, 150, 310, 458, 545, 623], [1, 56, 141, 315, 479, 568, 639], [0, 6, 26, 76, 159, 269, 306]],
  SP: [[13, 104, 199, 425, 578, 704, 914], [6, 25, 70, 164, 311, 452, 669], [3, 23, 58, 146, 300, 452, 621], [2, 21, 51, 131, 272, 391, 580], [5, 21, 44, 110, 214, 382, 618], [5, 18, 22, 45, 77, 136, 308]],
  RP: [[1, 15, 47, 129, 251, 355, 641], [1, 26, 62, 148, 251, 364, 605], [3, 19, 60, 137, 268, 362, 586], [2, 22, 60, 133, 245, 352, 631], [1, 26, 75, 190, 335, 434, 645], [1, 12, 57, 84, 100, 130, 413]],
}
const PA_PER_G = [3.91, 4.27, 4.18, 4.21, 4.39, 4.75]
const GS_PER_G = [0.93, 0.96, 0.96, 0.96, 0.97, 0.98]
const SP_BF_PER_G = [22.2, 18.8, 19.5, 18.4, 17.3, 15.5]
const RP_BF_PER_G = [6.1, 6.3, 6.1, 6.2, 6.6, 7.1]
/** 등판당 승·패 */
const SP_WL = [[0.285, 0.309], [0.2, 0.286], [0.203, 0.282], [0.186, 0.269], [0.166, 0.249], [0.138, 0.173]]
const RP_WL = [[0.082, 0.075], [0.086, 0.069], [0.089, 0.071], [0.089, 0.07], [0.09, 0.076], [0.096, 0.08]]

/** 식으로 뽑은 실점을 실제 시즌 평균자책점에 맞추는 값 */
const RUN_FIX = [0.94, 0.96, 0.9, 0.93, 0.95, 0.91]
/** 레벨 평균. 지난 기록의 평가 점수와 지표의 기준이다(지금 남아 있는 선수만으로 잡으면 치우치므로 고정값) */
const LG: Record<Level, Baseline> = {
  MLB: { woba: 0.3175, era: 3.939, fipc: 3.032, err: 0.0311, oae: 0.0041 },
  AAA: { woba: 0.3529, era: 5.116, fipc: 3.211, err: 0.0528, oae: -0.0114 },
  AA: { woba: 0.3293, era: 4.32, fipc: 3.226, err: 0.0532, oae: -0.0172 },
  'A+': { woba: 0.3372, era: 4.637, fipc: 3.443, err: 0.0581, oae: -0.02 },
  A: { woba: 0.3469, era: 5.086, fipc: 3.822, err: 0.0695, oae: -0.0265 },
  ROK: { woba: 0.3909, era: 5.779, fipc: 4.145, err: 0.1022, oae: -0.0348 },
}

/** 포지션별: 경기당 수비 기회, 기대 아웃·실책·풋아웃·보살 비율, (아웃−기대 아웃)/기회의 절편과 수비 능력치 10당 값 */
const FIELD: Record<string, [opp: number, xo: number, e: number, po: number, a: number, c0: number, c1: number]> = {
  C: [0.353, 0.939, 0.044, 21.965, 0.862, 0.0055, 0.0117],
  '1B': [1.627, 0.689, 0.0345, 3.016, 0, 0.0039, 0.013],
  '2B': [3.1, 0.634, 0.033, 0.234, 0.588, 0.0063, 0.0149],
  '3B': [2.128, 0.673, 0.0358, 0.178, 0.531, 0.0064, 0.016],
  SS: [3.496, 0.626, 0.0317, 0.229, 0.654, 0.0076, 0.0166],
  LF: [1.79, 0.668, 0.0356, 0.652, 0.013, 0.0013, 0.0137],
  CF: [3.435, 0.692, 0.0358, 0.679, 0.017, 0.0022, 0.0154],
  RF: [1.918, 0.672, 0.0318, 0.662, 0.012, 0.0019, 0.0137],
}

/** 미국 밖 프로 리그를 거쳐 오는 나라: 건너오기 전 기록은 비워 둔다 */
const OWN_LEAGUE = new Set(['KOR', 'JPN', 'TPE'])
const LATIN = new Set(['DOM', 'VEN', 'CUB', 'MEX', 'PAN', 'COL', 'NCA'])

/** 프로에 들어온 나이: 중남미 국제 계약은 17세 안팎, 미국·캐나다·푸에르토리코는 고졸 4·대졸 6 */
function entryAge(rng: Rng, p: Player): number {
  if (OWN_LEAGUE.has(p.nationality)) return randInt(rng, 19, 27)
  if (LATIN.has(p.nationality)) return randInt(rng, 16, 18)
  return rng.next() < 0.4 ? randInt(rng, 18, 19) : randInt(rng, 21, 22)
}

/** 그해의 능력치 = 지금에서 성장분을 빼고(25세까지 크게), 30세 뒤의 하락분을 더한다 */
const grown = (age: number): number => Math.min(age, 23) * 2.5 + clamp(age - 23, 0, 4) * 1.2 - Math.max(0, age - 30)
const ratingShift = (now: number, then: number): number => grown(then) - grown(now)

function count(rng: Rng, n: number, p: number): number {
  let c = 0
  for (let i = 0; i < n; i++) if (rng.next() < p) c++
  return c
}

const rate = (x: Rate, level: Level, diff: number[]): number => Math.max(0.001, x.base[COL[level]] + x.per.reduce((s, k, i) => s + k * diff[i] / 10, 0))

function quantile(row: number[], q: number): number {
  const i = Math.max(1, QUANTILE.findIndex(x => x >= q))
  const t = (q - QUANTILE[i - 1]) / (QUANTILE[i] - QUANTILE[i - 1])
  return row[i - 1] + (row[i] - row[i - 1]) * t
}

function hitterSeason(rng: Rng, p: Player, level: Level, pa: number, diff: number[]): StatLine {
  const s = emptyStat(), b = s.bat, i = COL[level]
  const keys = ['bb', 'hbp', 'k', 'hr', 'd', 't', 's1', 'sf', 'sh'] as const
  const probs = keys.map(k => rate(BAT[k], level, diff))
  const n = keys.map(() => 0)
  for (let x = 0; x < pa; x++) {
    let u = rng.next()
    for (let k = 0; k < keys.length; k++) if ((u -= probs[k]) < 0) { n[k]++; break }
  }
  const [bb, hbp, k, hr, d, t, s1, sf, sh] = n
  Object.assign(b, { pa, bb, hbp, k, hr, d, t, sf, sh, h: s1 + d + t + hr, ab: pa - bb - hbp - sf - sh } satisfies Partial<BattingLine>)
  const tries = count(rng, pa, rate(BAT.sbTry, level, diff))
  b.sb = count(rng, tries, Math.min(0.95, rate(BAT.sbOk, level, diff))); b.cs = tries - b.sb
  b.gidp = Math.min(b.ab - b.h - k, count(rng, pa, rate(BAT.gidp, level, diff)))
  b.r = Math.max(hr, count(rng, pa, rate(BAT.r, level, diff)))
  b.rbi = Math.max(hr, count(rng, pa, rate(BAT.rbi, level, diff)))
  b.rab = Math.round(b.ab * 0.25); b.rh = Math.min(b.h, count(rng, b.rab, b.ab ? b.h / b.ab : 0))
  b.lab = Math.round(b.ab * 0.26); b.lh = Math.min(b.h - b.rh, count(rng, b.lab, b.ab ? b.h / b.ab : 0))
  const inPlay = Math.max(0, b.ab - k)
  b.gb = Math.round(inPlay * 0.455); b.ld = Math.round(inPlay * 0.238); b.fb = inPlay - b.gb - b.ld; b.hard = Math.round(inPlay * [0.29, 0.32, 0.35, 0.39, 0.42, 0.46][i])
  s.g = pa ? Math.max(1, Math.min(162, Math.round(pa / PA_PER_G[i]))) : 0
  s.gs = Math.round(s.g * GS_PER_G[i])
  const f = FIELD[p.position]
  if (f && s.g) {
    const line = emptyField()
    line.opp = count(rng, s.g * 8, f[0] / 8)
    const skill = f[5] + f[6] * (p.bat.fielding - 55) / 10
    line.xo = Math.round(line.opp * f[1] * 100) / 100
    line.out = clamp(Math.round(line.opp * (f[1] + skill + normal(rng, 0, 0.01))), 0, line.opp)
    line.e = Math.min(line.opp - line.out, count(rng, line.opp, Math.max(0.005, f[2] - (p.bat.fielding - 55) * 0.0006)))
    line.po = Math.round(line.opp * f[3]); line.a = Math.round(line.opp * f[4])
    if (line.opp) { s.fld = { [p.position]: line }; s.field = line.opp; b.e = line.e }
  }
  return s
}

type Role = { starter: boolean; leverage: number } // leverage: 불펜 안의 순위(0~1)

function pitcherSeason(rng: Rng, level: Level, bf: number, diff: number[], role: Role): StatLine {
  const s = emptyStat(), q = s.pitch, i = COL[level]
  const keys = ['bb', 'hbp', 'k', 'hr', 'hip'] as const
  const probs = keys.map(k => rate(PIT[k], level, diff))
  const n = keys.map(() => 0)
  for (let x = 0; x < bf; x++) {
    let u = rng.next()
    for (let k = 0; k < keys.length; k++) if ((u -= probs[k]) < 0) { n[k]++; break }
  }
  const [bb, hbp, k, hr, hip] = n, h = hip + hr, onBase = h + bb + hbp
  // 실점은 그 투수의 평균 출루·홈런에 견줘 이번 시즌에 더 내보낸 만큼 늘고 준다
  const expected = bf * (probs[0] + probs[1] + probs[4] + probs[3] * 4)
  const runs = clamp(Math.round(bf * rate(PIT.r, level, diff) * (expected ? (onBase + hr * 3) / expected : 1) * RUN_FIX[i] * Math.exp(normal(rng, 0, 0.08))), hr, onBase)
  // 병살·주루사로 잡는 아웃이 있어 아웃은 타석에서 출루를 뺀 것보다 많을 수 있다
  const most = bf - Math.round(onBase * 0.75)
  const outs = clamp(Math.round(bf * rate(PIT.outs, level, diff)), Math.min(k, most), most)
  Object.assign(q, { bf, bb, hbp, k, hr, h, outs, r: runs } satisfies Partial<PitchingLine>)
  q.ur = Math.min(runs - hr, count(rng, bf, rate(PIT.ur, level, diff)))
  q.pitches = Math.round(bf * rate(PIT.pitches, level, diff))
  q.rab = Math.round(bf * 0.22); q.rh = count(rng, q.rab, bf ? h / bf : 0)
  q.lab = Math.round(bf * 0.4); q.lh = count(rng, q.lab, bf ? h / bf : 0)
  const inPlay = Math.max(0, bf - onBase + h - k - hr)
  q.gb = Math.round(inPlay * 0.455); q.ld = Math.round(inPlay * 0.238); q.fb = inPlay - q.gb - q.ld; q.hard = Math.round(inPlay * [0.29, 0.32, 0.35, 0.39, 0.42, 0.46][i])
  s.g = bf ? Math.max(1, Math.round(bf / (role.starter ? SP_BF_PER_G : RP_BF_PER_G)[i])) : 0
  s.gs = role.starter ? s.g : 0
  // 좋은 투수일수록 승이 늘고 패가 준다
  const quality = clamp((LG[level].era - (outs ? (runs - q.ur) * 27 / outs : LG[level].era)) / 6, -0.5, 0.5)
  const [w, l] = (role.starter ? SP_WL : RP_WL)[i]
  q.w = count(rng, s.g, w * (1 + quality))
  q.l = Math.min(s.g - q.w, count(rng, s.g, l * (1 - quality)))
  if (role.starter) {
    q.qs = count(rng, s.g, clamp([0.376, 0.151, 0.163, 0.128, 0.084, 0.049][i] * (1 + quality * 1.5), 0, 0.8))
    q.cg = count(rng, s.g, [0.01, 0.002, 0.002, 0.001, 0.001, 0][i])
    q.sho = count(rng, q.cg, 0.3)
  } else {
    const [sv, hld, bs] = role.leverage > 0.88 ? [0.48, 0.03, 0.08] : role.leverage > 0.65 ? [0.03, 0.33, 0.08] : [0.01, 0.06, 0.03]
    q.sv = Math.min(s.g - q.w - q.l, count(rng, s.g, sv)); q.hld = Math.min(s.g - q.w - q.l - q.sv, count(rng, s.g, hld)); q.bs = count(rng, s.g, bs)
  }
  return s
}

type Year = { year: number; age: number; parts: { level: Level; share: number }[] }

/** 선수의 연도별 소속 레벨. 메이저 분량은 서비스 일수를 최근 해부터 나눠 담고, 마이너는 해마다 한 단계씩 올라온다 */
function career(rng: Rng, world: World, id: string, level: Level, last: number, aged: number): { years: Year[]; entry: number } {
  const p = world.players[id], st = world.status[id]
  const service = st.mlbDays / SERVICE_DAYS_PER_YEAR
  const age0 = p.age - (world.year - last) + aged // 마지막 해의 나이
  let entry = entryAge(rng, p)
  const n = Math.max(0, age0 - entry + 1, Math.ceil(service))
  entry = Math.min(entry, age0 - n + 1)
  // 메이저 비율(최근 해부터)
  const mlb: number[] = Array.from({ length: n }, () => 0)
  let left = service
  for (let k = 0; k < n && left > 0.01; k++) {
    const want = k === 0 && level !== 'MLB' ? 0.1 + rng.next() * 0.4 : 0.6 + rng.next() * 0.6
    mlb[k] = Math.min(1, left, want); left -= mlb[k]
  }
  for (let k = 0; k < n && left > 0.01; k++) { const add = Math.min(1 - mlb[k], left); mlb[k] += add; left -= add }
  const top = Math.min(4, LADDER.indexOf(level))
  const start = entry >= 21 ? 1 : 0 // 대졸·해외 프로 출신은 싱글A부터
  const years: Year[] = []
  for (let j = 0; j < n; j++) {
    const k = n - 1 - j, share = mlb[k]
    const parts: Year['parts'] = []
    if (share < 0.95) {
      // 메이저를 이미 밟은 해부터는 AAA, 그전에는 한 해 한 단계씩. 지금 레벨까지는 닿아 있어야 한다
      const debuted = mlb.slice(k).some(x => x > 0)
      const ladder = debuted ? 4 : Math.min(level === 'MLB' ? 4 : top, Math.max(start + j, top - k))
      const rest = 1 - share
      if (ladder > 0 && ladder < 4 && rng.next() < 0.3) parts.push({ level: LADDER[ladder - 1], share: rest * 0.4 }, { level: LADDER[ladder], share: rest * 0.6 })
      else parts.push({ level: LADDER[ladder], share: rest })
    }
    if (share > 0.01) parts.push({ level: 'MLB', share })
    years.push({ year: last - k, age: age0 - k, parts })
  }
  return { years, entry }
}

/** 한 해 성적을 막 끝난 시즌 자리(world.stats)에 넣는다. 비시즌이 끝날 때 다른 시즌처럼 보관된다 */
function asJustPlayed(world: World, id: string, lines: { level: Level; stat: StatLine }[]): void {
  const now = lines.at(-1)!, earlier = lines.slice(0, -1)
  world.stats[id] = earlier.length ? sumSeasons(lines.map(x => ({ ...x, year: world.year - 1, teamId: '' }))) : now.stat
  ;(world.played ??= {})[id] = now.level
  if (earlier.length) (world.left ??= {})[id] = Object.fromEntries(earlier.map(x => [x.level, x.stat]))
}

/**
 * world의 모든 AI 선수에게 world.year 전 해까지의 기록을 만든다. 내 선수는 건너뛴다.
 * winter면 작년 시즌 직후의 비시즌에서 시작하는 것이라 작년 성적은 막 끝난 시즌으로 두고, 선수는 그 겨울에 한 살을 더 먹는다
 */
export function seedPast(world: World, winter = false): void {
  const me = world.me.playerId, last = world.year - 1
  const levelOf: Record<string, Level> = {}, teamOf: Record<string, string> = {}
  for (const [key, ids] of Object.entries(world.clubs)) for (const id of ids) [teamOf[id], levelOf[id]] = key.split(':') as [string, Level]
  const ids = Object.keys(levelOf).filter(id => id !== me && world.players[id])

  // 레벨별 평균 능력치와, 같은 자리(타자·선발·불펜) 안에서의 순위
  const isP = (id: string) => world.players[id].position === 'P'
  const ratingsOf = (p: Player): number[] => p.position === 'P' ? PIT_KEYS.map(k => p.pitch![k]) : BAT_KEYS.map(k => p.bat[k])
  const mean = new Map<string, number[]>(), rank = new Map<string, number>()
  // 선발은 클럽마다 체력이 좋은 투수부터 로테이션 수만큼
  const starters = new Set(Object.values(world.clubs).flatMap(c => c.filter(id => world.players[id] && isP(id))
    .sort((a, b) => world.players[b].pitch!.stamina - world.players[a].pitch!.stamina).slice(0, ROTATION_SIZE)))
  const group = (id: string) => !isP(id) ? 'H' : starters.has(id) ? 'SP' : 'RP'
  for (const level of LEVELS) for (const g of ['H', 'SP', 'RP'] as const) {
    const list = ids.filter(id => levelOf[id] === level && group(id) === g).sort((a, b) => overall(world.players[a]) - overall(world.players[b]))
    list.forEach((id, i) => rank.set(id, (i + 0.5) / list.length))
  }
  // 평균은 출전량으로 가중한다: 식을 잰 시즌에서도 잘하는 선수가 많이 뛴다
  for (const level of LEVELS) for (const pit of [false, true]) {
    const sum: number[] = []
    let total = 0
    for (const id of ids) {
      if (levelOf[id] !== level || isP(id) !== pit) continue
      const weight = quantile(USAGE[group(id)][COL[level]], USE_FLOOR + (1 - USE_FLOOR) * rank.get(id)!)
      ratingsOf(world.players[id]).forEach((v, i) => { sum[i] = (sum[i] ?? 0) + v * weight })
      total += weight
    }
    mean.set(level + pit, sum.map(v => v / total))
  }

  const archives = new Map<number, Archive>()
  for (const id of ids) {
    const p = world.players[id], st = world.status[id], pit = isP(id), g = group(id) as 'H' | 'SP' | 'RP'
    const rng = createRng(hashSeed(world.seed, 'past', id))
    const aged = winter ? 1 : 0
    const { years, entry } = career(rng, world, id, levelOf[id], last, aged)
    const now = ratingsOf(p), place = rank.get(id)!
    let mlbSeasons = 0, minorYears = 0, team = teamOf[id]
    for (const y of [...years].reverse()) { // 최근 해부터: 소속을 거슬러 간다
      if (y.parts.some(x => x.level === 'MLB')) mlbSeasons++; else minorYears++
      if (OWN_LEAGUE.has(p.nationality) && !y.parts.some(x => x.level === 'MLB') && y.year < last - 2) continue
      const shift = ratingShift(p.age, y.age), form = normal(rng, 0, FORM_SD), hurt = rng.next() < 0.1 ? 0.3 + rng.next() * 0.4 : 1
      // 전성기가 지난 선수는 그때 더 많이 뛰었다
      // 지금 명단에 있는 선수는 한 시즌에 그 레벨을 거친 선수들 가운데 많이 뛰는 쪽이다
      const q = clamp(USE_FLOOR + (1 - USE_FLOOR) * place + Math.max(0, shift) * VETERAN_USE + normal(rng, 0, 0.12), 0.02, 0.98)
      const lines: { level: Level; stat: StatLine }[] = []
      for (const { level, share } of y.parts) {
        const m = mean.get(level + String(pit))!
        const diff = now.map((v, i) => clamp(v + shift + form - m[i], -22, 22))
        const amount = Math.round(quantile(USAGE[g][COL[level]], q) * Math.min(1, share * 1.5) * hurt) // 분위에는 시즌을 다 못 채운 선수가 이미 섞여 있다
        if (!amount) continue
        const stat = pit ? pitcherSeason(rng, level, amount, diff, { starter: g === 'SP', leverage: place }) : hitterSeason(rng, p, level, amount, diff)
        lines.push({ level, stat })
      }
      if (!lines.length) continue
      // 소속은 지금 팀을 두고, 지난 해일수록 가끔 다른 팀에서 뛰었다
      if (rng.next() < MOVE_RATE) team = TEAMS[randInt(rng, 0, TEAMS.length - 1)].id
      const big = lines.some(x => x.level === 'MLB')
      const note: YearNote = { team, ...(hurt < 1 && { hurt: Math.round((1 - hurt) * 180) }), ...(big && { salaryK: pastSalary(st.mlbDays, last - y.year, st.contract?.salaryK) }) }
      if (winter && y.year === last) { asJustPlayed(world, id, lines); (world.yearNotes ??= {})[id] = note; continue }
      let a = archives.get(y.year)
      if (!a) archives.set(y.year, a = { year: y.year, lg: LG, players: {}, lines: {} })
      a.players[id] = { name: p.name, position: p.position, bats: p.bats, throws: p.throws, age: y.age }
      a.lines[id] = lines
      ;(a.notes ??= {})[id] = note
    }
    st.proSeasons = years.length
    st.mlbSeasons = mlbSeasons
    st.minorContract = {
      ...st.minorContract, entryYear: world.year - years.length, entryAge: entry,
      seasons: MINOR_FA_SEASONS, seasonsLeft: Math.max(0, MINOR_FA_SEASONS - minorYears), bonusK: st.minorContract?.bonusK ?? 0,
    }
  }

  for (const a of archives.values()) pastAwards(a)

  const pending = world.pendingYears ??= {}, lgPast = world.lgPast ??= {}
  for (const year of [...archives.keys()].sort((a, b) => a - b)) {
    const a = archives.get(year)!
    pending[year] = a
    if (year < world.year - HISTORY) continue
    lgPast[year] = LG
    ;(world.recentYears ??= []).push(a)
    rememberSeason(world, a)
  }

  if (winter) world.lg = levelBaselines(world)

  // 초기 연봉은 성적이 없을 때 정한 값이라, 경력을 붙인 뒤 다시 정한다
  for (const list of Object.values(world.forty)) for (const id of list) {
    const c = world.status[id].contract
    if (id !== me && c) c.salaryK = MIN_SALARY_K
  }
  setInitialSalaries(world)
}

/** 해마다 잘 풀리고 안 풀리는 폭(능력치 점) */
const FORM_SD = 3
/** 한 해 거슬러 갈 때 다른 팀이었을 확률 */
const MOVE_RATE = 0.12

/** 그해 메이저 연봉(K$). 그때의 서비스 연차로 보아 최저 연봉, 연봉 조정, FA 시장가 순으로 오른다 */
function pastSalary(mlbDays: number, ago: number, now = MIN_SALARY_K): number {
  const service = Math.floor(mlbDays / SERVICE_DAYS_PER_YEAR) - ago - 1
  const share = service < ARB_MIN_SERVICE ? 0 : service < FA_SERVICE_YEARS ? ARB_FACTOR[service - ARB_MIN_SERVICE] : 1
  return Math.round(MIN_SALARY_K + Math.max(0, now - MIN_SALARY_K) * share)
}

/** 지난 해의 수상자. 은퇴한 선수가 없으니 그해 1위라도 기준에 못 미치면 비워 둔다 */
function pastAwards(a: Archive): void {
  const give = (id: string, name: string) => (((a.notes![id] ??= {}).awards ??= []).push(name))
  for (const league of ['AL', 'NL']) {
    const rows = Object.entries(a.lines).flatMap(([id, lines]) => {
      const stat = lines.find(x => x.level === 'MLB')?.stat
      return stat && teamById(a.notes![id].team!).league === league ? [{ id, stat }] : []
    })
    const hit = rows.filter(r => r.stat.bat.pa >= 300).map(r => ({ id: r.id, pa: r.stat.bat.pa, v: woba(r.stat.bat) })).sort((x, y) => y.v - x.v)
    const pit = rows.filter(r => r.stat.pitch.outs >= 180).map(r => ({ id: r.id, outs: r.stat.pitch.outs, starter: r.stat.gs > 0, v: era(r.stat.pitch) })).sort((x, y) => x.v - y.v)
    const mvp = hit.find(r => r.pa >= 500 && r.v >= 0.39), cy = pit.find(r => r.starter && r.outs >= 450 && r.v <= 3)
    const closer = rows.filter(r => r.stat.pitch.sv >= 30).sort((x, y) => era(x.stat.pitch) - era(y.stat.pitch))[0]
    if (mvp) give(mvp.id, AWARD_KO.mvp)
    if (cy) give(cy.id, AWARD_KO.cyYoung)
    if (closer) give(closer.id, AWARD_KO.reliever)
    for (const r of hit.filter(r => r.v >= 0.36).slice(0, 18)) give(r.id, ALL_STAR)
    for (const r of pit.filter(r => r.v <= 3.3).slice(0, 12)) give(r.id, ALL_STAR)
  }
}
const USE_FLOOR = 0.35
/** 지금보다 능력치가 1 높았던 해의 출전 순위 가산 */
const VETERAN_USE = 0.06
