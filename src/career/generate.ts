import type { CareerStyle } from './world'
import type { Goal } from './goal'
import { createRng, hashSeed, normal, pick, pickWeighted, randInt, type Rng } from '../sim/rng'
import { NATIONALITY_WEIGHTS, type Level, type Nationality } from '../data/teams'
import { NAMES } from '../data/names'
import { BASE_DIST, BATTER_STYLES, choices, PITCHER_STYLES } from '../sim/styles'
import type {
  BatRating, BattedBallDist, BatterStyles, FieldPosition, PitchRating, PitcherStyles, Player, Position,
} from '../sim/types'
import { ELIGIBLE_SKILL } from '../sim/types'
import { DEFAULT_PITCHES, randomRepertoire, repertoireProblem, type PitchType } from '../sim/repertoire'
import { clamp } from '../util'
import { pitchPlan, pitchProblem, pitchProf, posPlan, posProblem, posSkillOf } from './allocation'
import { slotFromId, type ArmSlot } from '../sim/arm-slot'
import { keysOf } from '../util'
import { overseasMean, POSTING_MEAN, POSTING_MIN_AGE } from './rules'
import { OVERSEAS_LEAGUES, OVERSEAS_NATIONS, type LeagueId } from '../data/leagues'

export const LEVEL_MEAN: Record<Level, number> = { ROK: 30, A: 35, 'A+': 39, AA: 43, AAA: 47, MLB: 52 }
// 능력치 하나의 전체 편차는 약 7로 두고, 그중 TALENT_SD만큼은 그 선수의 모든 능력치에 같이 얹히는 재능이다(종합 능력치의 폭이 넓어진다)
const TALENT_SD = 4.5
const RATING_SD = Math.sqrt(49 - TALENT_SD ** 2)
// 내 선수는 다시 뽑아도 나이대 평균 ±MY_RATING_SPREAD 안에서만 바뀐다(스타일·체격 보정은 따로)
const MY_RATING_SD = 3
const MY_RATING_SPREAD = 5

export const FIELD_POSITIONS: readonly FieldPosition[] = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']
const INFIELD: readonly FieldPosition[] = ['1B', '2B', '3B', 'SS']
const OUTFIELD: readonly FieldPosition[] = ['LF', 'CF', 'RF']

export const ADJACENT_SKILL: Record<FieldPosition, Partial<Record<FieldPosition, number>>> = {
  C: { '1B': 50 },
  '1B': { '3B': 40, LF: 40, RF: 40 },
  '2B': { SS: 60, '3B': 60, '1B': 60 },
  '3B': { '1B': 70, SS: 50, '2B': 50 },
  SS: { '2B': 80, '3B': 70 },
  LF: { RF: 75, CF: 50, '1B': 40 },
  CF: { LF: 85, RF: 85 },
  RF: { LF: 75, CF: 50, '1B': 40 },
}

const AGE_RANGE: Record<Level, [number, number]> = {
  ROK: [18, 21], A: [19, 23], 'A+': [20, 24], AA: [21, 26], AAA: [22, 29], MLB: [23, 35],
}

/** 처음 만드는 메이저 선수의 나이 분포(실제 2024·2025 시즌 150타석 또는 20이닝 이상 선수의 비율 %, Lahman). 23~35세에서 고르게 뽑으면 30대 중반이 너무 많아,
 *  서비스 6년 이상이 몰리고 첫 몇 년에 한꺼번에 빠진다 */
const MLB_AGE: Record<string, number> = { 22: 1.4, 23: 3.3, 24: 4.9, 25: 8.3, 26: 10.3, 27: 10.3, 28: 10.3, 29: 9.4, 30: 8.5, 31: 7.5, 32: 6.5, 33: 5, 34: 5.2, 35: 3.5, 36: 1.9, 37: 1.5, 38: 0.7 }

export type MyPlayerInput = {
  name: string; position: Position; nationality: Nationality; age: number; heightCm: number; weightKg: number
  bats: 'L' | 'R' | 'S'; throws: 'L' | 'R'; batStyles: BatterStyles; pitchStyles: PitcherStyles | null
  pitches?: PitchType[]   // 투수의 구종(없으면 5축 기본 구성)
  extraPositions?: FieldPosition[]   // 야수의 추가 포지션(최대 MY_EXTRA_MAX). 고를수록 숙련도를 나눈다
  posPoints?: Partial<Record<FieldPosition, number>>   // 포지션 등급 포인트 배분(없으면 기본 배분)
  pitchPoints?: Partial<Record<PitchType, number>>     // 구종 등급 포인트 배분(주무기·포심 제외)
  bonusOn?: string        // 스타일 추가 1포인트를 준 자리·구종
  armSlot?: ArmSlot       // 투수의 투구폼(없으면 스리쿼터)
  careerStyle?: CareerStyle
  aim?: Goal // 새 게임에서 고른 육성 지망
  route?: 'posting' | 'overseas' // 자국 프로를 거쳐 포스팅, 또는 해외 리그를 거쳐 자유계약(포스팅이 없는 나라). 없으면 아마추어
  league?: LeagueId // 해외 리그 출신의 출신 리그
}

/** 스카우팅 20-80 척도: 50이 메이저 평균, 80이 최상급 */
export const RATING_MIN = 20, RATING_MAX = 80
export const clampRating = (x: number): number => Math.min(RATING_MAX, Math.max(RATING_MIN, Math.round(x)))

export function eligiblePositions(p: Player): FieldPosition[] {
  return p.posSkill ? FIELD_POSITIONS.filter(pos => p.posSkill![pos] >= ELIGIBLE_SKILL) : []
}

export function isUtility(p: Player): boolean {
  const e = eligiblePositions(p)
  return e.length >= 3 && e.some(x => INFIELD.includes(x)) && e.some(x => OUTFIELD.includes(x))
}

const randomId = (rng: Rng) => Math.floor(rng.next() * 36 ** 8).toString(36).padStart(8, '0')

function randomBatStyles(rng: Rng): BatterStyles {
  return {
    s1: pick(rng, choices(BATTER_STYLES.s1)),
    s2: pick(rng, keysOf(BATTER_STYLES.s2)),
    s3: pick(rng, keysOf(BATTER_STYLES.s3)),
  }
}

function randomPitchStyles(rng: Rng): PitcherStyles {
  return {
    s1: pick(rng, keysOf(PITCHER_STYLES.s1)),
    s2: pick(rng, keysOf(PITCHER_STYLES.s2)),
    s3: pick(rng, keysOf(PITCHER_STYLES.s3)),
  }
}

export function jitterDist(rng: Rng, base: BattedBallDist): BattedBallDist {
  const j = () => clamp(normal(rng, 0, 0.02), -0.04, 0.04)
  const MIN = 0.02, raw = (['GB', 'LD', 'FB', 'PU'] as const).map(k => Math.max(MIN, base[k] + j()))
  // 하한을 넘는 몫만 늘이거나 줄여 합을 1로 맞춘다(전체를 나누면 하한 아래로 내려갈 수 있다)
  const free = raw.reduce((a, b) => a + b - MIN, 0), scale = (1 - MIN * raw.length) / free
  const [GB, LD, FB, PU] = raw.map(x => MIN + (x - MIN) * scale)
  return { GB, LD, FB, PU, pull: clamp(base.pull + j(), 0.2, 0.6) }
}

function posSkillFor(position: Position): Record<FieldPosition, number> | null {
  if (position === 'P') return null
  const primary: FieldPosition = position === 'DH' ? '1B' : position
  const skill = Object.fromEntries(FIELD_POSITIONS.map(p => [p, 30])) as Record<FieldPosition, number>
  Object.assign(skill, ADJACENT_SKILL[primary])
  skill[primary] = 100
  return skill
}

/** 커맨드를 뽑을 때 제구의 편차(재능 몫을 뺀 것)를 이어받는 정도. 재능이 이미 모든 능력치에 공유되어 있어서(상관 약 0.41) 이 값으로 제구와 커맨드의 상관이 약 0.5가 된다 */
const COMMAND_LINK = 0.15
/** 1축 스타일 보정의 능력치별 평균(스타일이 고르게 나온다고 보고). 이만큼 빼서 리그 전체의 능력치 평균이 스타일 때문에 움직이지 않게 한다 */
const PITCH_ALLOC_MEAN: Partial<Record<PitchRating, number>> = (() => {
  const styles = Object.values(PITCHER_STYLES.s1), out: Partial<Record<PitchRating, number>> = {}
  for (const e of styles) for (const [k, v] of Object.entries(e.ratings ?? {})) out[k as PitchRating] = (out[k as PitchRating] ?? 0) + (v as number) / styles.length
  return out
})()

/** 타자 1축 스타일 보정의 능력치별 평균(고를 수 있는 스타일이 고르게 나온다고 보고). 투수처럼 빼서 리그 평균이 스타일 때문에 움직이지 않게 한다 */
const BAT_ALLOC_MEAN: Partial<Record<BatRating, number>> = (() => {
  const styles = choices(BATTER_STYLES.s1).map(k => BATTER_STYLES.s1[k]), out: Partial<Record<BatRating, number>> = {}
  for (const e of styles) for (const [k, v] of Object.entries(e.ratings ?? {})) out[k as BatRating] = (out[k as BatRating] ?? 0) + (v as number) / styles.length
  return out
})()

type Body = { heightCm: number; weightKg: number }
/** 체형이 능력치를 기울이던 때의 타자 평균(파워 +, 주력 −). 리그 평균을 지키려고 모든 타자에게 똑같이 둔다 */
const BAT_MEAN_TILT = 1.1
/** AI 선수의 체형: 몸무게는 키를 따라간다(평균 88kg, 표준편차 약 9kg). 난수는 키·몸무게 순서로 하나씩 */
function randomBody(rng: Rng, isP: boolean): Body {
  const mean = isP ? 188 : 185, heightCm = clamp(normal(rng, mean, 6), 165, 210)
  return { heightCm, weightKg: clamp(88 + 0.7 * (heightCm - mean) + 0.88 * (normal(rng, 88, 9) - 88), 65, 130) }
}

function build(rng: Rng, o: {
  mean: number; mine?: true; position: Position; nationality: Nationality; name: string; age: number; body: Body
  bats: Player['bats']; throws: Player['throws']; batStyles: BatterStyles; pitchStyles: PitcherStyles | null
}): Player {
  const isP = o.position === 'P'
  const talent = o.mine ? 0 : normal(rng, 0, TALENT_SD)
  const r = (m: number) => o.mine ? clamp(normal(rng, m, MY_RATING_SD), m - MY_RATING_SPREAD, m + MY_RATING_SPREAD) : normal(rng, m + talent, RATING_SD)

  const batKeys: BatRating[] = ['contact', 'power', 'eye', 'speed', 'fielding', 'arm']
  // 1축(타격)과 5축(운동 능력)은 서로 다른 능력치를 만진다
  const batAlloc: Partial<Record<BatRating, number>> = isP ? {} : { ...BATTER_STYLES.s1[o.batStyles.s1].ratings, ...BATTER_STYLES.s5[o.batStyles.s5 ?? 'balanced'].ratings }
  const bat = Object.fromEntries(batKeys.map(k => {
    const tilt = isP ? 0 : k === 'power' ? BAT_MEAN_TILT : k === 'speed' ? -BAT_MEAN_TILT : 0
    return [k, clampRating(r(isP ? 25 : o.mean) + (batAlloc[k] ?? 0) - (isP ? 0 : BAT_ALLOC_MEAN[k] ?? 0) + tilt)]
  })) as Record<BatRating, number>

  let pitch: Record<PitchRating, number> | null = null
  if (isP) {
    const pitchKeys: PitchRating[] = ['velocity', 'stuff', 'movement', 'control', 'command', 'stamina']
    const alloc = PITCHER_STYLES.s1[o.pitchStyles!.s1].ratings ?? {}
    // 커맨드는 제구와 약하게 이어진다(상관 약 0.5)
    let controlDev = 0
    pitch = Object.fromEntries(pitchKeys.map(k => {
      let raw = r(o.mean)
      if (k === 'control') controlDev = raw - (o.mean + talent)
      else if (k === 'command') raw += COMMAND_LINK * controlDev
      if (o.mine) raw = clamp(raw, o.mean - MY_RATING_SPREAD, o.mean + MY_RATING_SPREAD) // 내 선수는 평균 근처에서만 바뀐다
      return [k, clampRating(raw + (alloc[k] ?? 0) - (PITCH_ALLOC_MEAN[k] ?? 0))]
    })) as Record<PitchRating, number>
  }

  const styleDist = isP ? PITCHER_STYLES.s1[o.pitchStyles!.s1].dist : BATTER_STYLES.s1[o.batStyles.s1].dist
  return {
    id: randomId(rng), name: o.name, nationality: o.nationality, age: o.age,
    heightCm: Math.round(o.body.heightCm), weightKg: Math.round(o.body.weightKg),
    bats: o.bats, throws: o.throws, position: o.position, bat, pitch,
    batStyles: o.batStyles, pitchStyles: o.pitchStyles,
    dist: jitterDist(rng, { ...BASE_DIST, ...styleDist }),
    posSkill: posSkillFor(o.position),
  }
}

// 전체 이름은 항상 "이름 성". used가 있으면 겹치지 않게 다시 뽑고, 그래도 겹치면 중간 이니셜을 넣는다.
function randomName(rng: Rng, nat: Nationality, used?: Set<string>): string {
  let first = pick(rng, NAMES[nat].first), last = pick(rng, NAMES[nat].last)
  let name = `${first} ${last}`
  if (used) {
    for (let i = 0; i < 20 && used.has(name); i++) { first = pick(rng, NAMES[nat].first); last = pick(rng, NAMES[nat].last); name = `${first} ${last}` }
    const initials = new Set<string>()
    while (used.has(name)) {
      if (initials.size >= 26) throw new Error('이름을 만들 수 없습니다')
      const c = String.fromCharCode(65 + randInt(rng, 0, 25)); initials.add(c)
      name = `${first} ${c}. ${last}`
    }
    used.add(name)
  }
  return name
}

/** 정원의 늘어난 자리를 채울 선수. 야수 포지션은 무작위 */
export function extraPlayers(rng: Rng, level: Level, need: { hit: number; pit: number }, usedNames?: Set<string>): Player[] {
  // 내야와 외야를 번갈아 채운다. 포수는 클럽에 2명이면 된다
  const start = Math.floor(rng.next() * 2), groups = [INFIELD, OUTFIELD]
  const positions = [...Array.from({ length: need.hit }, (_, i) => pick(rng, groups[(start + i) % 2])), ...Array.from({ length: need.pit }, () => 'P' as const)]
  return positions.map(position => generatePlayer(rng, { level, position, usedNames }))
}

/** AA 이하 생성 비율: 일본·한국·대만의 몫을 도미니카·베네수엘라(국제 계약의 두 나라)로 옮긴다. 모든 나라에 비례로 나누면 미국 비율이 올라가 메이저가 마이너에서 채워지며 미국 비율이 따라 오른다 */
const ASIA = NATIONALITY_WEIGHTS.JPN + NATIONALITY_WEIGHTS.KOR + NATIONALITY_WEIGHTS.TPE
const AMATEUR_WEIGHTS = { ...NATIONALITY_WEIGHTS, JPN: 0, KOR: 0, TPE: 0, DOM: NATIONALITY_WEIGHTS.DOM + ASIA * 0.55, VEN: NATIONALITY_WEIGHTS.VEN + ASIA * 0.45 }

export function generatePlayer(rng: Rng, opts: { level: Level; position: Position; mean?: number; usedNames?: Set<string>; nationality?: Nationality }): Player {
  const isP = opts.position === 'P'
  // 일본·한국·대만 선수는 자국 프로를 거쳐 포스팅으로 온다(ai-posting.ts): AA 이하 기본 생성(신인 보충)으로는 만들지 않는다
  const nationality = opts.nationality ?? pickWeighted(rng, opts.level === 'MLB' || opts.level === 'AAA' ? NATIONALITY_WEIGHTS : AMATEUR_WEIGHTS)
  const rightOnly = ['C', '2B', '3B', 'SS'].includes(opts.position)
  const p = build(rng, {
    mean: opts.mean ?? LEVEL_MEAN[opts.level],
    position: opts.position,
    nationality,
    name: randomName(rng, nationality, opts.usedNames),
    age: opts.level === 'MLB' ? Number(pickWeighted(rng, MLB_AGE)) : randInt(rng, ...AGE_RANGE[opts.level]),
    body: randomBody(rng, isP),
    bats: pickWeighted(rng, { R: 60, L: 32, S: 8 }),
    throws: rightOnly ? 'R' : pickWeighted(rng, { R: isP ? 72 : 75, L: isP ? 28 : 25 }),
    batStyles: randomBatStyles(rng),
    pitchStyles: isP ? randomPitchStyles(rng) : null,
  })
  // 5축은 선수 id에서 정해 생성 난수 흐름(이름·능력치·일정)을 건드리지 않는다
  const own = createRng(hashSeed(0, 's5', p.id))
  const s5 = pick(own, choices(BATTER_STYLES.s5))
  p.batStyles = { ...p.batStyles, s5 }
  if (!isP) for (const [k, v] of Object.entries(BATTER_STYLES.s5[s5].ratings ?? {})) p.bat[k as BatRating] = clampRating(p.bat[k as BatRating] + v)
  if (p.pitchStyles) {
    const s5 = pick(own, keysOf(PITCHER_STYLES.s5))
    p.pitchStyles = { ...p.pitchStyles, s5 }
    p.repertoire = randomRepertoire(own, s5, slotFromId(p.id))
  }
  // 생성 야수의 10%는 다른 포지션 1~2개를 익힌 유틸리티 후보
  if (p.posSkill && rng.next() < 0.1) {
    const primary = p.position === 'DH' ? '1B' : (p.position as FieldPosition)
    const others = FIELD_POSITIONS.filter(x => x !== primary && x !== 'C')
    for (let i = randInt(rng, 1, 2); i > 0; i--) {
      const pos = pick(rng, others)
      p.posSkill[pos] = Math.max(p.posSkill[pos], randInt(rng, 70, 85))
    }
  }
  return p
}

/** 내 선수는 고른 포지션만 익힌 채 시작한다. 지명타자는 수비 위치가 없다. */
export const MY_EXTRA_MAX = 2
/** 고른 포지션(주 포지션이 처음) */
export const myPositions = (position: Position, extras: FieldPosition[] = []): Position[] => [position, ...[...new Set(extras)].filter(p => p !== position).slice(0, MY_EXTRA_MAX)]
/** 내 선수의 포지션 숙련도: 등급 포인트를 주 포지션과 추가 포지션에 나눠 준다(allocation.ts). 고르지 않은 자리는 0 */
export function mySkillFor(position: Position, extras: FieldPosition[] = [], s5?: BatterStyles['s5'], points?: Partial<Record<FieldPosition, number>>, bonusOn?: string): Record<FieldPosition, number> | null {
  if (position === 'P') return null
  const positions = myPositions(position, extras), plan = posPlan(positions, s5, points, bonusOn)
  if (points) { const bad = posProblem(positions, plan); if (bad) throw new Error(bad) }
  return Object.fromEntries(FIELD_POSITIONS.map(p => [p, plan.keys.includes(p) ? posSkillOf(position, plan, p) : 0])) as Record<FieldPosition, number>
}

export function createMyPlayer(rng: Rng, input: MyPlayerInput, level: Level): Player {
  const name = input.name.trim()
  if (name.length < 1 || name.length > 30) throw new Error('이름은 1~30자여야 합니다')
  if (!Number.isInteger(input.age) || input.age < 16 || input.age > 40) throw new Error('나이는 16~40의 정수여야 합니다')
  if (!Number.isFinite(input.heightCm) || input.heightCm < 150 || input.heightCm > 220) throw new Error('키는 150~220cm여야 합니다')
  if (!Number.isFinite(input.weightKg) || input.weightKg < 45 || input.weightKg > 170) throw new Error('몸무게는 45~170kg여야 합니다')
  if (input.position === 'P' && !input.pitchStyles) throw new Error('투수는 투구 스타일 3축이 필요합니다')
  let mean = LEVEL_MEAN[level]
  if (input.route === 'overseas') {
    if (!OVERSEAS_NATIONS.includes(input.nationality)) throw new Error('이 국적은 해외 리그 출신을 고를 수 없습니다')
    if (!input.league || !OVERSEAS_LEAGUES.includes(input.league)) throw new Error('출신 리그를 고르세요')
    if (input.age < POSTING_MIN_AGE) throw new Error(`해외 리그 출신은 ${POSTING_MIN_AGE}세부터입니다`)
    mean = overseasMean(input.league)
  } else if (input.route) {
    const pro = POSTING_MEAN[input.nationality]
    if (pro === undefined) throw new Error('이 국적은 포스팅을 고를 수 없습니다')
    if (input.age < POSTING_MIN_AGE) throw new Error(`포스팅은 ${POSTING_MIN_AGE}세부터입니다`)
    mean = pro
  }
  const me = build(rng, {
    mean, mine: true, position: input.position, nationality: input.nationality, name, age: input.age,
    body: { heightCm: input.heightCm, weightKg: input.weightKg }, bats: input.bats, throws: input.throws,
    batStyles: input.batStyles, pitchStyles: input.position === 'P' ? input.pitchStyles : null,
  })
  if (input.position !== 'P') return { ...me, posSkill: mySkillFor(input.position, input.extraPositions, input.batStyles.s5, input.posPoints, input.bonusOn) }
  const s5 = input.pitchStyles!.s5 ?? 'fastball', pitches = input.pitches ?? DEFAULT_PITCHES[s5]
  const bad = repertoireProblem(pitches, s5)
  if (bad) throw new Error(bad)
  const plan = pitchPlan(pitches, s5, input.pitchPoints, input.bonusOn), wrong = input.pitchPoints ? pitchProblem(plan) : null
  if (wrong) throw new Error(wrong)
  return { ...me, posSkill: null, repertoire: pitchProf(plan, pitches), armSlot: input.armSlot ?? 'three' }
}
