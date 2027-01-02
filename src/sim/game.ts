import { pick, type Rng } from './rng'
import type { PitchType } from './repertoire'
import type { ParkGeometry } from '../data/parks-geometry'
import { ELIGIBLE_SKILL, type BatterStyles, type BattedBallType, type FieldPosition, type PitcherStyles, type Player, type Position, type Quality } from './types'
import { BATTER_STYLES, DEFENSE_RUN, PITCHER_STYLES } from './styles'
import type { GamePlan, PenRole } from './plan'
import { expectedContact, expectedOut, resolvePa, styleMods, type PaContext } from './pa'
import { batterLegs, bodyOf, runOf } from './body'
import { DEFAULT_PARK, expectedHr, withExpectedHr } from './physics/park'
import { groundAdvance, groundDoublePlay, pickoffMult, runnerAdvance, stealEager, stealSafe, tagUp, type Advance } from './physics/running'
import { alignFor, AVG_MAN, AVG_MEN, type Man } from './physics/field'
import { resolvePaPhysics, type ThrowMemo } from './physics/plate'
import { carried, expected } from './physics/play'
import { extraInning, newChallenges, type TeamChallenges } from './physics/challenge'
import { UMPIRE, type ZoneRule } from './physics/strike-zone'
import { normal } from './rng'
import type { Level } from '../data/teams'
import type { Men } from './physics/field'
import { fenceAt } from '../data/parks-geometry'
import type { Ball } from './physics/batted'
import { fielderAt, KIND_OF, type Zone } from './zones'
import { WOBA, WOBA_MILLI, xwoba } from './woba'
import { resolvePaPitches, type PitchHooks, type PitchRec } from './pitch'
import { BENCH, pinchScore } from './bench'
import type { Weather } from './weather'
import { NEUTRAL, type Env } from './env'
import { leagueMen } from './physics/league'
import { clamp } from '../util'
import { pressureDelta } from './pressure'
import { keysOf } from '../util'

/** 1루 주자가 타석마다 2루를 훔치려 들 확률. 주력이 double만큼 오를 때마다 두 배가 된다 */
const STEAL = { base: 0.0181, aggr: 0.0828, double: 16, max: 0.33, speed: 50, third: 0.55, scale: 0.85 } // third는 2루 도루에 견준 3루 도루 시도 비율
/** 고의4구를 주는 타자의 타격(교타·장타 평균)과 다음 타자와의 차이 */
const IBB = { bat: 58, gap: 8 }
/** 주자가 있는 타석마다 폭투·포일·보크가 나올 확률. 제구가 double만큼 낮을 때마다 두 배가 되고, pb는 포일(비자책) 몫 */
const WILD = { base: 0.024, double: 25, pb: 0.13 }
/** 새 투타 엔진: 공 하나가 빠질 확률. 높이 dirtZ(cm) 아래는 바닥에 박히는 공, 좌우 wideX 밖·highZ 위는 크게 빠진 공. catcher는 포수 수비력이 이만큼 오를 때마다 절반 */
const BLOCK = { dirtZ: 12, dirt: 0.26, wideX: 70, highZ: 190, wide: 0.26, catcher: 60 }
/** 투구 단위 엔진: 공이 바닥에 박히는 칸(격자 밖, 버리는 공, 존 바로 바깥)에서 주자가 있을 때 폭투·포일이 나올 확률, 견제, 보크 */
const PITCH_EVENTS = { wpOff: 0.068, wpWaste: 0.023, wpRing: 0.0055, pickoff: 0.0015, balk: 0.0004, paPitches: 3.4 }

export type LineupSpot = { player: Player; position: Exclude<Position, 'P'>; why?: string; keep?: true }   // keep: 육성·상위 준비 몫으로 선 자리(상성 조정·감독 교체에서 빼지 않는다). why: 내 선수가 보직과 다른 타순에 선 이유(화면용)
export type TeamGameSide = {
  teamId: string; lineup: LineupSpot[]; bench: Player[]; startingPitcher: Player; bullpen: Player[]; plan: GamePlan
}
export type GameInput = {
  home: TeamGameSide; away: TeamGameSide; weather: Weather; postseason: boolean; condition?: Record<string, number>; streak?: Record<string, number>; pressure?: Record<string, number>   // pressure: 부담감(−5~5). 승부처에서만 능력치에 반영
  fresh?: Record<string, number>   // 메이저 새 얼굴 정도(0~1, familiarity.ts). 없으면 0
  consec?: Record<string, number>            // 투수가 오늘 전까지 이어 던진 일수. 없으면 0
  unrested?: Record<string, true>            // 휴식이 덜 끝난 투수: 다른 투수를 다 쓴 뒤에만 낸다
  idle?: Record<string, number>              // 구원 투수가 마지막 등판 뒤 쉰 날 수(감각 유지 등판). 없으면 따지지 않는다
  starterScale?: number                      // 선발의 투구 수 상한 배수. 없으면 1(메이저)
  running?: { speed: number }   // 그 리그의 보통 능력치(도루·체력·어깨의 기준). 없으면 메이저
  env?: Env                     // 리그 환경(레벨·시즌·구장). 없으면 중립
  innings?: number    // 정규 이닝(기본 9, 마이너 더블헤더 7)
  stopAfter?: number  // 이 이닝을 마치고 비로 멈춘다
  pitchMax?: number   // 대회의 한 경기 투구 수 제한(타석 도중에는 바꾸지 않는다)
  pitchCap?: Record<string, number>   // 투수별 한 경기 투구 수 상한
  mercy?: boolean     // 콜드게임: 5회 이후 15점, 7회 이후 10점 차
  resume?: { inning: number; home: number; away: number; winner: string | null; loser: string | null } // 멈춘 곳부터 이어서
  boost?: { id: string; amount: number }   // 큰경기형: 이 선수의 능력치에 더한다
  exhibition?: boolean // 올스타 방식: 선발 2이닝·구원 1이닝씩 불펜 순서대로, 벤치 타자는 6회에 모두 교체
  starterOuts?: number // exhibition에서 선발이 잡는 아웃 수. 없으면 6
  /** 타석이 끝날 때 타자와 투수를 다쳤는지 묻는다(바꿀 선수가 있을 때만). true면 교체한다 */
  hurt?: (p: Player, pitching: boolean, pitches: number, inning: number, onBase: boolean, ev?: HurtEvent) => boolean
  zoneRule?: ZoneRule       // 규칙 통보로 옮겨 간 스트라이크존(새 투타 엔진)
  abs?: false               // ABS 챌린지를 쓰지 않는 대회(국제대회). 없으면 레벨의 규정대로
  level?: Level             // 이 경기의 레벨(새 투타 엔진의 심판·ABS 챌린지). 없으면 메이저
  engine?: 'pa' | 'pitch' | 'physics'   // 타석 계산 방식. 없으면 'physics'(투타 물리). 'pitch'·'pa'는 지우기 전의 옛 방식이다. 'pa'(타석 단위)는 보정 기준과 시험용으로만 남겨 둔 옛 방식이다
  park?: ParkGeometry       // 물리 엔진의 홈 구장 윤곽(없으면 표준형)
  pitchLogFor?: string      // 이 선수가 타석이나 마운드에 있는 동안의 투구 기록을 남긴다
  box?: boolean             // 양 팀 기록지(타순 자리·교체·타석 결과·등판 순서)를 남긴다. 난수를 쓰지 않아 경기는 같다
}
/** 타순에 선 선수. slot은 0~8, kind는 교체로 들어온 방식(PH 대타, PR 대주자, D 수비·부상 교체) */
export type BoxSpot = { id: string; slot: number; pos: Exclude<Position, 'P'>; kind?: 'PH' | 'PR' | 'D' }
/** 타석 하나의 결과. at은 타구를 맡은 야수, z는 타구 구역 */
export type BoxPa = { inning: number; id: string; o: PaOutcome; bt?: BattedBallType; z?: Zone; at?: FieldPosition | 'P'; fx?: 'SF' | 'DP' | 'SH' | 'BN' }
export type BoxLog = { pas: BoxPa[] } & Record<'away' | 'home', { bats: BoxSpot[]; pitchers: string[] }>
export type BattingLine = {
  pa: number; ab: number; h: number; d: number; t: number; hr: number; r: number; rbi: number
  bb: number; hbp: number; k: number; sb: number; cs: number; sh: number; sf: number; ph: number
  // 세부 지표용(예전 저장에는 없다): 득점권 타수·안타, 좌투 상대 타수·안타, 타구 종류, 강한 타구, 병살
  rab?: number; rh?: number; lab?: number; lh?: number; gb?: number; ld?: number; fb?: number; hard?: number; gidp?: number
  e?: number   // 내 수비 실책
  ibb?: number; sb3?: number // 고의4구(bb에도 든다), 3루 도루 성공(sb에도 든다)
  ast?: number; sbA?: number; csA?: number   // 외야수 보살, 포수의 도루 허용·저지
  po?: number   // 견제사(투구 단위 엔진에서만)
  xw?: number; ww?: number; xn?: number   // 인플레이 타구의 기대 wOBA 합, 실제 wOBA 합(둘 다 WOBA_MILLI배 정수), 타구 수(투수는 허용한 쪽). 운 변동성 평가용
  xbo?: number; xb?: number; oob?: number   // 추가 진루 기회(단타·2루타 때 앞 주자가 더 갈 수 있는 경우)·성공, 진루하다 송구에 잡힌 수
}
export type PitchingLine = { xw?: number; ww?: number; xn?: number; outs: number; h: number; r: number; bb: number; k: number; hr: number; hbp: number; pitches: number; bf: number; w: number; l: number; sv: number; hld: number; cg: number; sho: number
  bs?: number     // 블론 세이브(예전 저장에는 없다)
  // lab·lh는 좌타자 상대, ir·irs는 물려받은 주자와 그중 홈인
  rab?: number; rh?: number; lab?: number; lh?: number; gb?: number; ld?: number; fb?: number; hard?: number; qs?: number; ir?: number; irs?: number
  ur?: number     // 비자책 실점(자책점 = r − ur)
  lr?: number; lrs?: number   // 내가 마운드를 내려가며 남긴 주자와 그중 득점한 주자(불펜 지원 평가)
  rs?: number; dfs?: number   // 내가 경기에 있는 동안 우리 팀 득점, 상대한 타자마다 우리 수비력−50의 합(수비 지원 평가)
  wp?: number; bk?: number }   // 폭투·포일, 보크 횟수(보크는 투구 단위 엔진에서만)
/** 야수 한 명의 한 포지션 수비 기록: 기회(그 야수가 맡은 인플레이 타구), 아웃, 실책, 기대 아웃(평균 수비력 기준), 풋아웃, 보살 */
export type FieldLine = { opp: number; out: number; e: number; xo: number; po: number; a: number }
export const emptyField = (): FieldLine => ({ opp: 0, out: 0, e: 0, xo: 0, po: 0, a: 0 })
export type GameResult = {
  homeRuns: number; awayRuns: number; innings: number
  batting: Record<string, BattingLine>; pitching: Record<string, PitchingLine>; fieldingChances: Record<string, number>
  fielding?: Record<string, Record<string, FieldLine>>   // 선수 → 포지션 → 수비 기록
  walkOff: 'HR' | 'other' | null
  great: string[]   // 도박형의 호수비를 한 선수(한 번마다 하나)
  hurt?: string[]   // 경기 중 다쳐서 바뀐 선수(투수는 3타자 규칙 밖에서 내려간다)
  halted?: 'called' | 'suspended'  // 비: called는 그대로 끝, suspended는 나중에 이어서
  winnerId: string | null; loserId: string | null
  pitchLog?: PitchLogEntry[]   // 투구 단위 엔진에서 pitchLogFor 선수가 관련된 타석의 투구들
  paLog?: PaLogEntry[]         // 같은 선수가 관련된 타석의 결과와 기대 결과
  box?: BoxLog
}
/** 타석 기록 한 줄: 결과와, 인플레이면 그 타구의 기대 결과 [홈런, 1루타, 2루타, 3루타] 확률. risp는 득점권, on은 주자 수, rbi는 그 타석의 타점 */
/** bs: 주자 배치(1루 1, 2루 2, 3루 4), df: 타석 때 공격 팀 기준 점수 차, sl: 타순, en: 출전 방식(S 선발, PH 대타, R 교체로 들어온 뒤), ps: 타자의 수비 위치, sp: 투수가 선발인가 */
export type PaLogEntry = { bs: number; df: number; sl: number; en: 'S' | 'PH' | 'R'; ps: string; sp: boolean; batterId: string; pitcherId: string; o: string; bt?: string; q?: string; z?: string; dr?: string; x?: [number, number, number, number]; risp: boolean; on: number; rbi: number; fx?: 'E' | 'SF' | 'DP' | 'SH'; fp?: string; bl?: [ev: number, la: number, sa: number, dist: number, drift?: number] }
/** 투구 기록 한 줄: 몇 번째 타석, 이닝, 타자·투수, 그리고 투구 자체 */
/** 타석 하나에서 일어난 일(부상의 원인을 가리는 데 쓴다): 던진 구종별 수, 스윙·파울·사구 */
export type HurtEvent = { types: Partial<Record<PitchType, number>>; swings: number; fouls: number; hbp: boolean }
export type PitchLogEntry = PitchRec & { pa: number; inning: number; outs: number; batterId: string; pitcherId: string }

/** 2아웃 전 땅볼 아웃(병살 아님) 때 주자 이동. 밀리는 주자는 반드시 진루, 아니면 prob 확률로 진루. */
export function advanceOnGroundOut(bases: (Player | null)[], rng: Rng, prob: (runner: Player) => number) {
  const [r1, r2, r3] = bases
  const out: (Player | null)[] = [null, null, null]
  const scored: Player[] = []
  const go = (r: Player) => rng.next() < prob(r)
  if (r3) { if ((r1 && r2) || go(r3)) scored.push(r3); else out[2] = r3 }
  if (r2) { if (r1 || (!out[2] && go(r2))) out[2] = r2; else out[1] = r2 }
  if (r1) out[1] = r1
  return { bases: out, scored }
}

/** 주자를 내보낸 투수(없으면 현재 투수). 득점의 실점은 이 투수 몫이다. */
const bump = <T extends object>(line: T, key: keyof T, n = 1): void => { (line as Record<keyof T, number>)[key] = ((line as Record<keyof T, number>)[key] ?? 0) + n }

export function chargedPitcher(charged: Map<string, Player>, runner: Player, current: Player): Player {
  return charged.get(runner.id) ?? current
}

export function canPlayAt(p: Player, pos: Exclude<Position, 'P'>): boolean {
  return pos === 'DH' || (p.posSkill?.[pos] ?? 0) >= ELIGIBLE_SKILL
}

export function effectiveFielding(p: Player, pos: Exclude<Position, 'P'>): number {
  if (pos === 'DH') return 0
  return Math.round(p.posSkill ? (p.bat.fielding * p.posSkill[pos]) / 100 : p.bat.fielding * 0.3)
}


export const earnedRuns = (p: PitchingLine): number => p.r - (p.ur ?? 0)
/** 처리할 수 있던 타구를 놓칠 확률. fielding은 포지션 숙련도를 곱한 값 */
export const errorChance = (fielding: number): number => clamp(0.028 * (1 + (50 - fielding) / 30), 0.006, 0.1)
const avgBat = (p: Player) => (p.bat.contact + p.bat.power) / 2
/** 번트를 대는 타자: 컨택·파워 평균이 이 값 미만(메이저 야수의 약 14%) */
const BUNT_BELOW = 45

const CHANCE_WEIGHTS: Record<BattedBallType, Partial<Record<FieldPosition, number>>> = {
  GB: { '3B': 0.25, SS: 0.3, '2B': 0.25, '1B': 0.2 },
  FB: { LF: 0.3, CF: 0.4, RF: 0.3 },
  LD: { '1B': 1, '2B': 1, '3B': 1, SS: 1, LF: 1, CF: 1, RF: 1 },
  PU: { '1B': 1, '2B': 1, '3B': 1, SS: 1, C: 1 },
}

/** 하위 타선의 약한 타자는 이만큼 모자란 벤치 타자도 대신 친다(한 경기 한 번) */
const PINCH_MARGIN = 5
/** 이어 던진 일수별로 구속·구위·무브먼트·제구에서 빠지는 값: 이틀째 2, 3일째 5 */
const WORN = [0, 2, 5]
/** 롱릴리프·스윙맨은 구원이어도 이만큼 던진다(다른 구원은 30구) */
const BULK_PITCHES = 60
const ADV_FIX = 1.13 // 구역별 진루 배수의 평균 보정(시즌 측정으로 맞춘다)
const PITCH_EXTEND = 4, PITCH_THIRD = 13
/** 선발 한도의 체력 안전장치: 65 + 체력×0.9(체력 30이면 92구). 지치기 시작하는 때보다 한참 뒤라, 체력이 낮으면 지친 채 던지는 구간이 생긴다 */
const STAMINA_CAP = 65
/** 선발이 지치기 시작하는 투구 수: FRESH_BASE + 체력×0.9. 메이저 선발 체력 중앙값(약 58)이면 82구쯤 */
const FRESH_BASE = 30
/** 마지막 이닝에 선발이 이만큼 던졌으면 이닝 시작에 마무리로 바꾼다(구원 투수는 투구 수와 상관없이 바꾼다) */
const CLOSER_STARTER_PITCHES = 75
/** 보직별 한 번 등판의 기준 길이(아웃). 구원 투수가 이만큼 던지면 다음 이닝 시작에 바꾼다(투구 수 한도는 그대로 따로 본다).
 *  필승조·중간계투는 1이닝, 추격조는 조금 더, 스윙맨·롱릴리프·패전조는 2이닝. 이닝이 바뀔 때만 보므로 이닝 중간에 올라온 투수는 그 이닝을 마저 던진다 */
export const ROLE_OUTS: Record<PenRole, number> = { closer: 3, setup: 3, middle: 3, oneout: 3, chase: 4, swing: 6, long: 6, mopup: 6, opener: 3 }
/** 감각 유지: prefer일 넘게 쉰 구원 투수는 세이브·홀드가 아닌 자리에 먼저 나오고, force일 넘게 쉬었으면 경기 후반(정규 이닝 3회 전부터)
 *  이닝 시작에 점수 차와 상관없이 올린다(세이브 상황만 빼고: 마무리 몫이다) */
export const IDLE = { prefer: 5, force: 7 }
/** 3타자 규칙: 투수는 이만큼 상대하거나 그 이닝을 끝내야 바꿀 수 있다(부상은 예외) */
const MIN_BATTERS = 3
export const canChangePitcher = (o: { mustPull?: boolean; atStart: boolean; batters: number }): boolean => !!o.mustPull || o.atStart || o.batters >= MIN_BATTERS
/** 원포인트를 낼 만한 강타자: 컨택·파워 평균. 투수와 같은 쪽 타석에 서는 타자일 때 센다 */
const STAR_BAT = 55

type Side = {
  defense?: { order: Player[]; positions: Exclude<Position, 'P'>[]; fielders: Partial<Record<FieldPosition, number>>; fielderStats: Partial<Record<FieldPosition, { speed: number; arm: number }>>; defenseFielding: number }   // defenseOf의 메모
  challenges?: TeamChallenges | null // 남은 ABS 챌린지(새 투타 엔진)
  benchPh?: boolean
  pendDef?: string[] // 수비가 안 되는데 대타·대주자로 들어온 선수: 다음 수비 이닝에 수비 되는 선수로 바꾼다
  mustPull?: boolean // 다친 투수: 다음 타자 전에 바꾼다
  rotated?: boolean // 올스타: 벤치를 이미 내보냈다
  spots?: BoxSpot[] // 기록지를 남길 때만
  plan: GamePlan
  order: Player[]
  positions: Exclude<Position, 'P'>[]
  bench: Player[]
  bullpen: Player[]
  pitcher: Player
  isStarter: boolean
  pitcherPitches: number
  pitcherRuns: number
  runs: number
  /** 등판 순서. 승·세이브·홀드 판정용 */
  used: { p: Player; lead: number; runners: number; leftAhead: boolean }[]
}

const BAT_FORM = ['contact', 'power', 'eye'], PITCH_FORM = ['velocity', 'stuff', 'movement', 'control', 'command']

/** 그날 컨디션은 모든 능력치에, 타격감·투구감(streak)은 타자의 타격 또는 투수의 투구에만 더한다. */
export function withForm(p: Player, cond: Record<string, number> | undefined, streak?: Record<string, number>): Player {
  const d = cond?.[p.id] ?? 0, s = streak?.[p.id] ?? 0
  if (!d && !s) return p
  const adj = <K extends string>(r: Record<K, number>, keys: string[]) =>
    Object.fromEntries(Object.entries(r).map(([k, v]) => [k, clamp((v as number) + d + (keys.includes(k) ? s : 0), 1, 99)])) as Record<K, number>
  const pitcher = p.position === 'P'
  return { ...p, bat: adj(p.bat, pitcher ? [] : BAT_FORM), pitch: p.pitch && adj(p.pitch, pitcher ? PITCH_FORM : []) }
}

/**
 * 타석에서 타자의 컨택·파워·선구를 그 리그의 보통 능력치 쪽으로 이만큼 줄여 쓴다(1이면 그대로).
 * 같은 능력치 차이라도 타자 쪽이 투수보다 결과를 더 크게 흔들어(특히 평균 아래에서 약 1.3배) 맞춘 값이다.
 * 기준이 그 리그의 보통 능력치라 평균 타자와 레벨별 환경(LEVEL_ENV)은 그대로이고, 타자 사이의 격차만 줄어든다. 주루·수비는 건드리지 않는다
 */
export const BAT_SPREAD = { below: 0.7, above: 0.9 }
/** 기준(running이 없을 때 = 메이저의 보통 능력치) */
const BAT_CENTER_MLB = 52
const s2Mod = (p: Player, key: 'steal' | 'tactic' | 'advance' | 'dp') => BATTER_STYLES.s2[p.batStyles.s2].pa?.[key] ?? 1
const adv = (base: number, runner: Player, extra = 1) => clamp((base + (runner.bat.speed - 50) * 0.004) * s2Mod(runner, 'advance') * extra, 0, 0.98)
const defenseRun = (p: Player) => DEFENSE_RUN[p.batStyles.s5 ?? 'balanced']

export type PaOutcome = ReturnType<typeof resolvePa>['outcome'] | 'E'
/** 한 타석의 결과와 그 타석에서 쓰는 값들 */
type PaCtx = {
  batter: Player; line: BattingLine; pline: PitchingLine; res: ReturnType<typeof resolvePa>; hitAndRun: boolean
  b3: (typeof BATTER_STYLES.s3)[BatterStyles['s3']]['clutch'] | undefined
  p3: (typeof PITCHER_STYLES.s3)[PitcherStyles['s3']]['clutch'] | undefined
  fielder: Player | undefined; handler: Player | undefined; at: FieldPosition | undefined
}
/** 한 번의 공격(초 또는 말)의 상태 */
type Half = {
  b: Side; f: Side; isBottom: boolean; outs: number; bases: (Player | null)[]
  onMound: Player // 주자를 두고 올라온 투수를 가려낸다
  // 비자책 판정: 실책으로 나간 주자, 실책 때의 득점, 실책이 없었으면 끝났을 뒤의 득점
  onError: Set<string>; errs: number; errorPlay: boolean
}

class GameSim {
  batting: Record<string, BattingLine> = {}
  pitching: Record<string, PitchingLine> = {}
  fieldingChances: Record<string, number> = {}
  fielding: Record<string, Record<string, FieldLine>> = {}
  starterIds = new Set<string>()
  fld(p: Player, pos: string): FieldLine { return ((this.fielding[p.id] ??= {})[pos] ??= emptyField()) }
  /** 포지션을 지키는 야수(DH는 수비가 없다) */
  playerAt(pos: FieldPosition): Player | undefined { const f = this.h.f; return f.order[f.positions.indexOf(pos)] }
  /** 풋아웃·보살 기록. 땅볼은 처리한 야수가 보살하고 1루수가 풋아웃, 그 밖의 타구는 처리한 야수가 풋아웃 */
  creditOut(bb: BattedBallType | null, handler: Player | undefined, at: FieldPosition | undefined, dp = false): void {
    if (!handler || !at) return
    if (bb === 'GB') {
      const first = this.playerAt('1B')
      if (at !== '1B') { this.fld(handler, at).a++; if (first) this.fld(first, '1B').po++ } else this.fld(handler, at).po++
      if (dp) { // 병살: 중간에 한 번 더 돌린다(유격수가 처리했으면 2루수, 아니면 유격수)
        const pivotPos: FieldPosition = at === 'SS' ? '2B' : 'SS', pivot = this.playerAt(pivotPos)
        if (pivot && pivot !== handler) { const l = this.fld(pivot, pivotPos); l.po++; l.a++ }
      }
    } else this.fld(handler, at).po++
  }
  great: string[] = []
  hurtIds: string[] = []
  home: Side; away: Side
  batIdx: Map<Side, number>
  faced = new Map<string, number>()
  charged = new Map<string, Player>() // 주자 id → 그 주자를 내보낸 투수
  usedPitchers: Set<string>
  guess = new Map<string, PitcherStyles['s1']>()
  reg: number; early: number // 작전·투수 교체의 이닝 기준은 9이닝 경기에 맞춰져 있다
  inning = 1
  halted: GameResult['halted']
  gameOver = false
  walkOffKind: GameResult['walkOff'] = null
  homerPlay = false // 끝내기 홈런이면 나머지 주자 득점도 인정
  winner: string | null = null; loser: string | null = null // 마지막으로 앞선 시점의 투수 id
  shift: number
  starterScale: number
  h!: Half
  pitchLog: PitchLogEntry[] = []; paLog: PaLogEntry[] = []; paCount = 0
  boxPas: BoxPa[] = []
  get pitchMode(): boolean { return this.input.engine !== 'pa' }
  get physicsMode(): boolean { return (this.input.engine ?? 'physics') === 'physics' }
  umpDay = 0   // 그날 심판의 존 성향(cm)
  throwMemo: ThrowMemo = new Map()

  constructor(private input: GameInput, private rng: Rng) {
    this.home = this.makeSide(input.home); this.away = this.makeSide(input.away)
    this.batIdx = new Map<Side, number>([[this.home, 0], [this.away, 0]])
    this.usedPitchers = new Set<string>([this.home.pitcher.id, this.away.pitcher.id])
    const s1Keys = keysOf(PITCHER_STYLES.s1)
    for (const p of [...this.home.order, ...this.home.bench, ...this.away.order, ...this.away.bench])
      if (p.batStyles.s2 === 'guess') this.guess.set(p.id, pick(rng, s1Keys))
    if (this.physicsMode) this.umpDay = clamp(normal(rng, 0, UMPIRE.day), -1.2, 1.2)
    this.reg = input.innings ?? 9; this.early = 9 - this.reg
    for (const p of [...this.home.order, ...this.away.order]) this.starterIds.add(p.id) // 선발 라인업(출전 방식 기록용)
    if (input.resume) {
      const r = input.resume
      this.inning = r.inning + 1; this.home.runs = r.home; this.away.runs = r.away; this.winner = r.winner; this.loser = r.loser
    }
    this.shift = 50 - (input.running?.speed ?? 50) // 체력·어깨는 그 리그의 보통 능력치를 메이저의 50에 맞춰 본다
    this.starterScale = input.starterScale ?? 1
  }

  bl(p: Player): BattingLine { return (this.batting[p.id] ??= { pa: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, r: 0, rbi: 0, bb: 0, hbp: 0, k: 0, sb: 0, cs: 0, sh: 0, sf: 0, ph: 0 }) }
  pl(p: Player): PitchingLine { return (this.pitching[p.id] ??= { outs: 0, h: 0, r: 0, bb: 0, k: 0, hr: 0, hbp: 0, pitches: 0, bf: 0, w: 0, l: 0, sv: 0, hld: 0, cg: 0, sho: 0, bs: 0 }) }

  makeSide(s: TeamGameSide): Side {
    const c = (p: Player) => withForm(p, this.input.condition, this.input.streak)
    const starter = c(s.startingPitcher)
    this.pl(starter)
    return {
      ...(this.physicsMode && { challenges: this.input.abs === false ? null : newChallenges(this.input.level ?? 'MLB') }),
      plan: s.plan, order: s.lineup.map(x => c(x.player)), positions: s.lineup.map(x => x.position),
      bench: s.bench.map(c), bullpen: s.bullpen.map(c), pitcher: starter, isStarter: true,
      pitcherPitches: 0, pitcherRuns: 0, runs: 0, used: [{ p: starter, lead: 0, runners: 0, leftAhead: false }],
      ...(this.input.box && { spots: s.lineup.map((x, slot) => ({ id: x.player.id, slot, pos: x.position })) }),
    }
  }

  /** 타순 자리에 다른 선수를 세운다 */
  put(s: Side, slot: number, p: Player, kind: NonNullable<BoxSpot['kind']>): void {
    s.order[slot] = p
    s.spots?.push({ id: p.id, slot, pos: s.positions[slot], kind })
  }
  boxPa(batter: Player, pa: Omit<BoxPa, 'inning' | 'id'>): void {
    if (this.input.box) this.boxPas.push({ inning: this.inning, id: batter.id, ...pa })
  }

  // 이어하기의 승패투수는 이번에 안 나왔을 수 있다. 그때는 줄을 만들지 않고 winnerId·loserId로만 알린다(줄이 있으면 출전이다)
  credit(id: string, k: 'w' | 'l'): void { const line = this.pitching[id]; if (line) line[k] = 1 }

  level(rating: number): number { return clamp(rating + this.shift, 0, 100) }
  legs(rating: number): number { return clamp(rating + this.shift * 0.6, 0, 100) } // 체력은 덜 맞춘다: 마이너 선발 이닝이 늘지 않게
  pitchLimit(s: Side): number {
    // 선발은 감독의 기준 투구 수로 내린다. 체력은 지치기 시작하는 때(tired)를 정하고, 한도에는 아주 낮은 체력의 안전장치로만 걸린다
    const base = s.isStarter ? Math.min(s.plan.starterPitchLimit, 110, STAMINA_CAP + this.legs(s.pitcher.pitch!.stamina) * 0.9) * this.starterScale : this.bulk(s) ? BULK_PITCHES : 30
    // 전통형 감독은 잘 던지면(무실점) 더 끌고 가고, 분석형 감독은 세 번째 타순에서 점수를 내주기 시작하면 일찍 내린다
    const era = s.isStarter ? s.plan.era : undefined, bf = this.pl(s.pitcher).bf
    const limit = base + (era === 'classic' && s.pitcherRuns === 0 ? PITCH_EXTEND : 0) - (era === 'analytic' && bf >= 18 && s.pitcherRuns >= 2 ? PITCH_THIRD : 0)
    return Math.min(limit, this.input.pitchMax ?? limit, this.input.pitchCap?.[s.pitcher.id] ?? limit)
  }
  bulk(s: Side): boolean { const r = s.plan.roles?.[s.pitcher.id]; return r === 'long' || r === 'swing' }
  /** 쌩쌩한 투구 수를 넘긴 만큼 구속·구위·무브먼트·제구가 떨어진다 */
  private spreadCache = new Map<Player, Player>()
  /** 타석에 쓰는 타자(BAT_SPREAD만큼 리그 보통 능력치 쪽으로 줄인 컨택·파워·선구). 같은 선수 객체는 경기 동안 한 번만 만든다 */
  spread(p: Player): Player {
    let q = this.spreadCache.get(p)
    if (!q) {
      const c = this.input.running?.speed ?? BAT_CENTER_MLB, f = (r: number) => c + (r < c ? BAT_SPREAD.below : BAT_SPREAD.above) * (r - c)
      q = { ...p, bat: { ...p.bat, contact: f(p.bat.contact), power: f(p.bat.power), eye: f(p.bat.eye) } }
      this.spreadCache.set(p, q)
    }
    return q
  }
  tired(s: Side): number {
    const st = this.legs(s.pitcher.pitch!.stamina)
    const fresh = s.isStarter ? (FRESH_BASE + st * 0.9) * this.starterScale : this.bulk(s) ? 25 + st * 0.7 : 10 + st * 0.3 // 롱릴리프·스윙맨은 60구까지 던지므로 그 안에서는 지치지 않는다
    return Math.min(40, Math.max(0, s.pitcherPitches - fresh) * 0.4) // 끝없이 떨어지면 몇 천 타자까지 끝나지 않는 경기가 생긴다
  }
  consec(p: Player): number { return this.input.consec?.[p.id] ?? 0 }
  worn(p: Player): number { return WORN[Math.min(this.consec(p), 2)] }

  changePitcher(f: Side, lead: number, ahead: number, runners: number, atStart = false): void {
    const { input, usedPitchers, reg, early, inning } = this
    if (input.exhibition) {
      const next = this.pl(f.pitcher).outs >= (f.isStarter ? input.starterOuts ?? 6 : 3) || f.mustPull ? f.bullpen.find(p => !usedPitchers.has(p.id)) : undefined
      if (next) this.bringIn(f, next, ahead, runners)
      return
    }
    const roles = f.plan.roles, role = (p: Player): PenRole | undefined => roles?.[p.id]
    const done = this.pl(f.pitcher) // 오프너는 한 이닝, 원포인트는 타자 한 명만 던지고 내려간다
    const spent = (f.isStarter && f.plan.openerId === f.pitcher.id && done.outs >= 3) || (!f.isStarter && role(f.pitcher) === 'oneout' && done.bf >= 1)
    // 원포인트는 두 경우에만 낸다(3타자 규칙을 지키는 자리): 접전 후반 2아웃 득점권에서 강타자 한 명을 잡고 이닝을 끝낼 때,
    // 이닝 시작에 곧 나올 세 타자가 강타자 구간일 때
    const ready = (p: Player) => !usedPitchers.has(p.id) && !input.unrested?.[p.id]
    const bats = this.h.b.order, at = this.batIdx.get(this.h.b) ?? 0
    const side = (p: Player, x: Player) => (p.throws === 'L' ? x.bats === 'L' : x.bats === 'R') // 투수와 같은 쪽 타석(스위치는 반대쪽으로 친다)
    const star = (p: Player, x: Player) => avgBat(x) >= STAR_BAT && side(p, x)
    const close = roles && role(f.pitcher) !== 'oneout' && inning >= reg - 2
    const scoring = !!(this.h.bases[1] || this.h.bases[2])
    const oneout = close && !f.isStarter && Math.abs(lead) <= 1
      ? f.bullpen.find(p => role(p) === 'oneout' && ready(p) && this.consec(p) < 2
        && ((this.h.outs === 2 && scoring && star(p, bats[at])) || (atStart && [0, 1, 2].filter(k => star(p, bats[(at + k) % 9])).length >= 2))) : undefined
    // 세이브 상황의 마지막 이닝은 깨끗한 이닝 시작(아웃 없고 주자 없음)에 마무리를 올린다
    const closer = roles && this.h.outs === 0 && runners === 0 && inning >= reg && lead > 0 && lead <= 3 && role(f.pitcher) !== 'closer' && (!f.isStarter || f.pitcherPitches >= CLOSER_STARTER_PITCHES)
      ? f.bullpen.find(p => role(p) === 'closer' && ready(p) && this.consec(p) < 3) : undefined
    // 3타자 규칙: 3명을 상대했거나 이닝이 막 시작될 때(앞 이닝을 끝냈을 때)만 바꾼다. 부상은 예외다.
    // 이닝 시작에 막 올라온 투수(마무리 투입)는 앞 이닝을 끝낸 투수가 아니다: 아직 아무도 상대하지 않았으면 바꾸지 않는다
    const canChange = canChangePitcher({ mustPull: f.mustPull, atStart: atStart && (done.bf > 0 || done.outs > 0), batters: done.bf })
    // 감각 유지: 오래 쉰 구원 투수(지금 던지는 투수 말고, 연투 중이 아닌)
    const idleOf = (p: Player) => input.idle?.[p.id] ?? 0
    const rusty = (min: number) => input.idle ? f.bullpen.filter(p => p !== f.pitcher && ready(p) && (!roles || role(p)) && !this.consec(p) && idleOf(p) >= min).sort((a, b) => idleOf(b) - idleOf(a))[0] : undefined
    const saveNow = inning >= reg && lead > 0 && lead <= 3
    const keepSharp = roles && atStart && !f.isStarter && inning >= reg - 2 && !saveNow ? rusty(IDLE.force) : undefined
    // 보직의 기준 길이를 채운 구원 투수는 이닝이 바뀔 때 내린다
    const r0 = !f.isStarter && roles ? role(f.pitcher) ?? 'middle' : undefined
    const stint = r0 !== undefined && atStart && done.outs >= ROLE_OUTS[r0]
    const needsChange = f.mustPull || (canChange && (spent || stint || !!keepSharp || !!oneout || !!closer || f.pitcherPitches >= this.pitchLimit(f) || (f.isStarter && f.pitcherRuns >= f.plan.starterRunLimit)))
    if (!needsChange) return
    const avail = (id: string | null) => (id ? f.bullpen.find(p => p.id === id && ready(p)) : undefined)
    /** 3일째인 투수는 3점 차 이내의 필승조·마무리만 낸다. 필승조는 이틀째인 투수보다 쉰 투수가 먼저다 */
    const choose = (ids: string[], late = false) => {
      const c = ids.map(avail).filter((p): p is Player => !!p && (this.consec(p) < 2 || (late && Math.abs(lead) <= 3)))
      return (late ? c.find(p => !this.consec(p)) : undefined) ?? c[0]
    }
    /** 보직 순서대로 투수를 찾는다. 같은 보직에서는 쉰 투수가 먼저다 */
    const byRole = (order: PenRole[], late = false): Player | undefined => {
      for (const r of order) {
        const c = f.bullpen.filter(p => role(p) === r && ready(p) && (this.consec(p) < 2 || (late && Math.abs(lead) <= 3)))
        if (c.length) return late ? c.find(p => !this.consec(p)) ?? c[0] : c[0]
      }
      return undefined
    }
    const lateInn = inning >= reg - 3, save = inning >= reg && lead > 0 && lead <= 3, hold = (inning === reg - 2 || inning === reg - 1) && lead > 0
    let next: Player | undefined = oneout ?? closer ?? keepSharp
    if (!next && roles && !save && !hold) next = rusty(IDLE.prefer) // 세이브·홀드가 아닌 자리는 오래 쉰 투수부터
    if (!next && roles) {
      // 상황별 보직 순서. 마무리는 세이브 상황에만 나온다
      if (save) next = byRole(['closer', 'setup', 'middle', 'chase'], true)
      else if (hold) next = byRole(['setup', 'middle', 'chase', 'swing', 'long', 'mopup'], true)
      else if (f.isStarter && inning <= 5 - early) next = byRole(['long', 'swing', 'middle', 'chase', 'mopup'])
      else if (lateInn && Math.abs(lead) >= 4) next = byRole(['mopup', 'long', 'swing', 'chase', 'middle'])
      else if (lateInn && lead < 0) next = byRole(['chase', 'middle', 'swing', 'long', 'mopup'])
      else if (lateInn) next = byRole(['middle', 'setup', 'swing', 'chase', 'long', 'mopup'], true)
      else next = byRole(['middle', 'swing', 'long', 'chase', 'mopup', 'setup'])
    } else if (!next) {
      if (save) next = avail(f.plan.closerId)
      if (!next && hold) next = choose(f.plan.setupIds, true)
      if (!next && f.isStarter && inning <= 5 - early) next = choose(f.plan.longReliefIds)
      if (!next) next = choose(f.plan.bullpenOrder.filter(id => id !== f.plan.closerId))
    }
    if (!next) next = f.bullpen.find(p => !usedPitchers.has(p.id) && role(p) !== 'closer') ?? f.bullpen.find(p => !usedPitchers.has(p.id)) // 마무리는 세이브 상황을 위해 남겨 둔다
    if (!next) return // 남은 투수가 없으면 현재 투수가 계속 던진다
    this.bringIn(f, next, ahead, runners)
  }

  bringIn(f: Side, next: Player, ahead: number, runners: number): void {
    f.used.at(-1)!.leftAhead = ahead > 0
    f.used.push({ p: next, lead: ahead, runners, leftAhead: false })
    this.usedPitchers.add(next.id)
    this.pl(next)
    f.mustPull = false
    Object.assign(f, { pitcher: next, isStarter: false, pitcherPitches: 0, pitcherRuns: 0 })
  }

  // ---- 한 번의 공격 안에서 쓰는 조각들 ----
  diff(): number { return this.h.b.runs - this.h.f.runs }
  walkOff(): boolean { return this.h.isBottom && this.inning >= this.reg && this.home.runs > this.away.runs }
  recordOut(n = 1): void { this.h.outs += n; this.pl(this.h.f.pitcher).outs += n }

  score(runner: Player, batter: Player | null): void {
    const { b, f, onError } = this.h
    if (this.gameOver && !this.homerPlay) return // 끝내기 뒤 추가 득점 없음
    b.runs++
    bump(this.pl(b.pitcher), 'rs')
    const resp = chargedPitcher(this.charged, runner, f.pitcher)
    if (resp.id !== f.pitcher.id) bump(this.pl(resp), 'lrs')
    if (resp.id === f.pitcher.id) f.pitcherRuns++
    else bump(this.pl(f.pitcher), 'irs')
    this.bl(runner).r++
    if (batter) this.bl(batter).rbi++
    this.pl(resp).r++
    if (this.h.errorPlay || onError.has(runner.id) || this.h.outs + this.h.errs >= 3) bump(this.pl(resp), 'ur')
    // 남긴 주자가 동점·역전 득점이면 그 투수는 리드를 지키지 못한 것이다(홀드 없음)
    if ((this.diff() === 0 || this.diff() === 1) && resp.id !== f.pitcher.id) {
      const left = f.used.find(x => x.p.id === resp.id)
      if (left) left.leftAhead = false
    }
    if (this.diff() === 0) {
      this.winner = this.loser = null
      const x = f.used.at(-1)!
      if (f.used.length > 1 && saveSituation(x)) this.pl(x.p).bs = 1 // 세이브 상황에서 올라온 구원이 동점을 내줬다
    }
    else if (this.diff() === 1) { this.winner = b.pitcher.id; this.loser = resp.id } // 이 점수로 앞섰다
    if (this.walkOff() && !this.gameOver) { this.gameOver = true; this.walkOffKind = this.homerPlay ? 'HR' : 'other' }
  }

  /** 지금 수비 위치별 야수 능력(물리 엔진) */
  physMen(): Men {
    const f = this.h.f, men: Men = {}
    f.order.forEach((p, i) => { const pos = f.positions[i]; if (pos !== 'DH' && pos !== 'C') men[pos] = { speed: p.bat.speed, arm: p.bat.arm, fielding: effectiveFielding(p, pos), ...bodyOf(p) } })
    return men
  }
  /** 안타 때 앞 주자가 더 가는지(물리 엔진). 물리 타구가 없으면 undefined */
  advancePhys(res: { ball?: Ball; zone?: Zone }, runner: Player, from: 1 | 2, to: 'third' | 'home'): Advance | undefined {
    if (!res.ball || !res.zone || res.zone === 'C') return undefined
    return runnerAdvance(res.ball, res.zone, this.physMen(), runner.bat.speed, fenceAt(this.input.park ?? DEFAULT_PARK, res.ball.sa).dist, from, to, defenseRun(runner)?.extraBase ?? 0, (this.input.park ?? DEFAULT_PARK).wallBounce, this.input.park, runOf(runner))
  }
  armOf(p: Player | undefined): number { return p ? this.level(p.bat.arm) - 50 : 0 }
  outfielder(): Player { const f = this.h.f; return f.order[f.positions.indexOf(pick(this.rng, ['LF', 'CF', 'RF'] as const))] }
  /** 안타 때의 추가 진루. 도박형만 잡혀 죽을 수 있다 */
  extra(base: number, runner: Player, of0: Player | undefined, to: 'third' | 'home' = 'home', zf = 1, pm?: Pick<Advance, 'go' | 'out'> & { who: FieldPosition }): 'go' | 'stay' | 'out' {
    const style = defenseRun(runner), rng = this.rng, line = this.bl(runner)
    const of = pm ? this.playerAt(pm.who) ?? of0 : of0   // 물리 엔진: 공을 집어 던진 야수
    bump(line, 'xbo')
    const p = clamp(adv(base, runner) * zf + (style?.extraBase ?? 0) - this.armOf(of) * 0.004, 0, 0.98)
    const u = rng.next()
    // 송구에 잡힘: 던진 야수는 보살, 받은 야수(3루수 또는 포수)는 풋아웃
    const nailed = (): 'out' => {
      bump(line, 'oob')
      if (of) { bump(this.bl(of), 'ast'); this.fld(of, this.posOf(of)).a++ }
      const rec = this.playerAt(to === 'home' ? 'C' : '3B'); if (rec) this.fld(rec, to === 'home' ? 'C' : '3B').po++
      return 'out'
    }
    const go = (): 'go' => { bump(line, 'xb'); return 'go' }
    if (pm) { // 물리 엔진: 송구 대 주력으로 구한 진루·송구 아웃 확률
      const w = rng.next()
      if (w < pm.go) return go()
      if (w < pm.go + pm.out && !this.gameOver) return nailed()
      return 'stay'
    }
    // 뛰어도 외야수의 송구에 잡힐 수 있다
    if (u < p) return !this.gameOver && rng.next() < clamp(0.015 + this.armOf(of) * 0.001, 0, 0.06) ? nailed() : go()
    if (!style?.thrownOut || this.gameOver) return 'stay'
    const out = Math.max(style.minOut, style.thrownOut - (runner.bat.speed - 50) * style.outPerSpeed)
    return u >= 1 - Math.min(1 - p, out) ? nailed() : 'stay'
  }
  /** 추가 진루를 시도할 때 주자의 진루 폭에 곱하는 구역별 배수: 야수 정면 단타는 덜 가고, 갭·선상 타구는 더 간다. 평균은 시즌 측정으로 맞춘다 */
  advZone(zone: Zone | undefined, hit: 'single' | 'double'): number {
    if (!zone) return 1
    const k = KIND_OF[zone], t = hit === 'single'
      ? { in: 0.55, ifgap: 0.75, ifline: 0.8, of: 1, ofgap: 1.25, ofline: 1.2 } : { in: 1, ifgap: 1, ifline: 1, of: 0.9, ofgap: 1.15, ofline: 1.1 }
    return t[k] * ADV_FIX
  }
  posOf(p: Player): FieldPosition { const f = this.h.f; return f.positions[f.order.indexOf(p)] as FieldPosition }
  /** 도루 저지: 포수가 보살, 베이스를 지킨 야수가 풋아웃(2루는 유격수·2루수가 번갈아, 3루는 3루수) */
  creditCaughtStealing(from: number, runner: Player): void {
    const catcher = this.playerAt('C'); if (catcher) this.fld(catcher, 'C').a++
    const pos: FieldPosition = from ? '3B' : (runner.id.length % 2 ? 'SS' : '2B'), cover = this.playerAt(pos)
    if (cover) this.fld(cover, pos).po++
  }
  /** 포수와 투수: 물리 엔진의 도루·견제 계산에 쓴다 */
  battery(): { catcher: Man; velocity: number } {
    const f = this.h.f, c: Player | undefined = f.order[f.positions.indexOf('C')]
    return { catcher: c ? { speed: c.bat.speed, arm: c.bat.arm, fielding: effectiveFielding(c, 'C') } : AVG_MAN, velocity: f.pitcher.pitch!.velocity }
  }
  stealSuccess(runner: Player, from: 0 | 1 = 0): boolean {
    const f = this.h.f
    const catcher: Player | undefined = f.order[f.positions.indexOf('C')]
    const bt = this.battery()   // 주자 시간 대 배터리 시간
    const safe = this.rng.next() < stealSafe(from, runner.bat.speed, bt.catcher, bt.velocity, runOf(runner))
    if (catcher) bump(this.bl(catcher), safe ? 'sbA' : 'csA')
    return safe
  }
  /** 루상의 주자를 바꾼다. 실점 책임과 비자책 표시를 넘겨받는다 */
  takeBase(bi: number, next: Player): void {
    const { bases, onError, f } = this.h
    const runner = bases[bi]!
    bases[bi] = next
    this.charged.set(next.id, chargedPitcher(this.charged, runner, f.pitcher))
    if (onError.has(runner.id)) onError.add(next.id); else onError.delete(next.id)
  }
  injuries(batter: Player, idx: number, pitches: number, ev?: HurtEvent): void {
    const { input, usedPitchers, inning } = this, { b, f, bases } = this.h
    if (!input.hurt || this.gameOver) return
    if (!f.mustPull && f.bullpen.some(p => !usedPitchers.has(p.id)) && input.hurt(f.pitcher, true, pitches, inning, false, ev)) { f.mustPull = true; this.hurtIds.push(f.pitcher.id) }
    const sub = b.bench.find(p => canPlayAt(p, b.positions[idx]))
    if (!sub) return
    const bi = bases.findIndex(r => r?.id === batter.id)
    if (!input.hurt(batter, false, 0, inning, bi >= 0, ev)) return
    this.hurtIds.push(batter.id)
    this.put(b, idx, sub, bi >= 0 ? 'PR' : 'D'); b.bench = b.bench.filter(p => p !== sub)
    this.bl(sub) // 타석이 없어도 출전 기록에 잡히게
    if (bi >= 0) this.takeBase(bi, sub)
  }

  /** 타구가 간 구역을 맡는 야수(구역이 없으면 종류별 가중 추첨) */
  /** 인플레이 타구의 기대 결과 [홈런, 1루타, 2루타, 3루타]. 물리 엔진 타구는 홈런을 30개 구장 평균 날씨의 기대 홈런으로 바꾼다 */
  expected(ctx: Parameters<typeof expectedContact>[0], res: { bbType: BattedBallType | null; quality: Quality | null; zone?: Zone; ball?: Ball }, ms = styleMods(ctx)): [number, number, number, number] {
    // 새 투타 엔진은 타구 판정과 같은 계산으로 낸다
    if (this.physicsMode && res.ball) return expected(res.ball, this.physMenAll(ctx), ctx.batter.bat.speed, ctx.park ?? DEFAULT_PARK, batterLegs(ctx.batter, ctx.pitcher), expectedHr(carried(res.ball), res.zone!))
    const x = expectedContact(ctx, ms, res.bbType!, res.quality!, res.ball, res.zone)
    return res.ball && res.zone ? withExpectedHr(x, res.ball, res.zone) : x
  }
  /** 새 투타 엔진의 기대 아웃: 같은 타구를 보통 수비가 잡을 확률(수비 기록의 기준) */
  physicsOut(batter: Player, res: { ball?: Ball }): number {
    const [hr, ...hits] = expected(res.ball!, leagueMen(AVG_MEN, this.input.env ?? NEUTRAL), batter.bat.speed, this.input.park ?? DEFAULT_PARK, batterLegs(batter, this.h.f.pitcher))
    return hr ? 0 : 1 - hits.reduce((a, x) => a + x, 0)
  }
  /** 기대 결과를 낼 때의 수비: 지금 야수 그대로(포수 앞 땅볼 포함) */
  physMenAll(ctx: Parameters<typeof expectedContact>[0]): Men {
    const men = this.physMen(), c = this.playerAt('C')
    if (c) men.C = { speed: c.bat.speed, arm: c.bat.arm, fielding: ctx.fielders?.C ?? ctx.defenseFielding, ...bodyOf(c) }
    return leagueMen(men, ctx.env ?? NEUTRAL)
  }
  fielderFor(res: { bbType: BattedBallType | null; zone?: Zone }): FieldPosition { return res.zone ? fielderAt(res.zone, this.rng) : this.pickWeighted(res.bbType!) }
  pickWeighted(t: BattedBallType): FieldPosition {
    const entries = Object.entries(CHANCE_WEIGHTS[t]) as [FieldPosition, number][]
    let x = this.rng.next() * entries.reduce((a, [, v]) => a + v, 0)
    for (const [k, v] of entries) if ((x -= v) < 0) return k
    return entries[entries.length - 1][0]
  }

  /** 공격 시작 전: 마무리 투입, 올스타 벤치 교체, 연장 자동 주자 */
  startHalf(): void {
    const { b, f, bases } = this.h, { input, reg, inning } = this
    if (inning > reg) for (const t of [b.challenges, f.challenges]) if (t) extraInning(t)
    // 세이브 상황 9회 이후: 지치지 않았어도 마무리 투입
    const lead0 = f.runs - b.runs
    const closer = !input.exhibition && inning >= reg && lead0 >= 1 && lead0 <= 3 && f.plan.closerId
      ? f.bullpen.find(p => p.id === f.plan.closerId && !this.usedPitchers.has(p.id) && !input.unrested?.[p.id]) : undefined
    if (closer) this.bringIn(f, closer, lead0, inning > reg ? 1 : 0)

    // 올스타: 6회에 벤치가 모두 주전과 바뀐다. 같은 포지션, 그 자리를 볼 수 있는 곳, 아무 자리 순
    if (input.exhibition && !b.rotated && inning >= 6) {
      b.rotated = true
      const starters = new Set(b.order)
      for (const p of b.bench) {
        const open = b.order.map((x, i) => (starters.has(x) ? i : -1)).filter(i => i >= 0)
        const at = open.find(i => b.positions[i] === p.position) ?? open.find(i => canPlayAt(p, b.positions[i])) ?? open[0]
        if (at === undefined) break
        this.put(b, at, p, 'D')
        this.bl(p)
      }
      b.bench = []
    }

    if (inning > reg && !input.postseason) {
      const prev = (this.batIdx.get(b)! + 8) % 9
      bases[1] = b.order[prev] // 연장 자동 주자: 직전 타순 타자
      this.charged.set(bases[1].id, f.pitcher)
      this.h.onError.add(bases[1].id) // 자동 주자의 득점은 실점이지만 자책점이 아니다
    }
  }

  /** 타석 앞의 대타·대주자·대수비 */
  substitutions(idx: number, lead: number): void {
    const era = this.h.b.plan.benchEra
    if (era) { this.benchMoves(idx, lead, BENCH[era]); return }
    this.legacySubstitutions(idx, lead)
  }

  /** 감독의 벤치 성향에 따른 교체. 이득이 문턱을 넘고 점수·이닝이 맞을 때만 낸다. 벤치가 없거나 수비 자리가 안 메워지면 성향을 포기한다 */
  benchMoves(idx: number, lead: number, k: (typeof BENCH)[keyof typeof BENCH]): void {
    const { b, f, bases } = this.h, { inning, early } = this
    const inn = inning + early, close = Math.abs(this.diff()) <= k.diff
    // 앞서 수비 못 하는 채 들어온 선수를 이번 수비 이닝에 바꾼다
    if (f.pendDef?.length) {
      for (const id of f.pendDef) {
        const slot = f.order.findIndex(p => p.id === id)
        if (slot < 0) continue
        const pos = f.positions[slot], inP = f.bench.filter(p => canPlayAt(p, pos)).sort((x, y) => effectiveFielding(y, pos) - effectiveFielding(x, pos))[0]
        if (inP) { this.put(f, slot, inP, 'D'); f.bench = f.bench.filter(p => p !== inP); this.bl(inP) }
      }
      f.pendDef = []
    }
    if (inn >= k.from && close) {
      const cur = b.order[idx], pos = b.positions[idx], pitcher = f.pitcher
      const risp = !!(bases[1] || bases[2]), tight = inn >= 8 && Math.abs(this.diff()) <= 1
      const need = k.gain - (risp || tight ? k.clutch : 0)
      const mayNoGlove = k.noDefense > 0 && inn >= k.noDefense && Math.abs(this.diff()) <= k.noDefenseDiff
      const covered = (p: Player) => b.bench.some(x => x !== p && canPlayAt(x, pos)) // 이 선수가 못 서는 자리를 메울 벤치가 남아 있는가
      const hitters = b.bench.filter(p => canPlayAt(p, pos) || (mayNoGlove && covered(p) && (pos !== 'C' || b.bench.some(x => x !== p && canPlayAt(x, 'C')))))
      const at = (p: Player) => pinchScore(this.eraOf(b), p, pitcher)
      const best = hitters.reduce<Player | undefined>((a, p) => (!a || at(p) > at(a) ? p : a), undefined)
      const held = b.plan.hold?.includes(cur.id)
      let ph = !held && best && at(best) - at(cur) >= need ? best : undefined
      if (!ph && !held && k.rotate && inn >= 8 && !b.benchPh && idx >= 5 && avgBat(cur) <= Math.min(...b.order.slice(5).map(avgBat))) {
        const near = hitters.filter(p => canPlayAt(p, pos) && avgBat(p) >= avgBat(cur) - PINCH_MARGIN)
        if (near.length) { ph = pick(this.rng, near); b.benchPh = true }
      }
      if (ph) {
        this.put(b, idx, ph, 'PH'); this.bl(ph).ph++; b.bench = b.bench.filter(p => p !== ph)
        if (!canPlayAt(ph, pos)) (b.pendDef ??= []).push(ph.id)
      }
      for (const bi of [1, 2]) {
        const runner = bases[bi]
        if (!runner || b.plan.hold?.includes(runner.id)) continue
        const pr = b.bench.filter(p => p.bat.speed >= runner.bat.speed + k.runner).sort((x, y) => y.bat.speed - x.bat.speed)[0]
        if (!pr) continue
        const slot = b.order.indexOf(runner)
        if (slot >= 0 && !canPlayAt(pr, b.positions[slot]) && !(mayNoGlove && b.bench.some(x => x !== pr && canPlayAt(x, b.positions[slot])))) continue
        this.takeBase(bi, pr)
        if (slot >= 0) { this.put(b, slot, pr, 'PR'); if (!canPlayAt(pr, b.positions[slot])) (b.pendDef ??= []).push(pr.id) }
        b.bench = b.bench.filter(p => p !== pr)
        this.bl(pr)
      }
    }
    // 리드 중 대수비: 계획의 교체표
    if (inn >= k.defFrom && lead > 0 && lead <= 3) {
      for (const sub of f.plan.pinch.defenseSubs) {
        if (f.plan.hold?.includes(sub.outId)) continue
        const slot = f.order.findIndex(p => p.id === sub.outId), inP = f.bench.find(p => p.id === sub.inId)
        if (slot >= 0 && inP && canPlayAt(inP, f.positions[slot])) { this.put(f, slot, inP, 'D'); f.bench = f.bench.filter(p => p !== inP); this.bl(inP) }
      }
    }
  }

  eraOf(s: Side): (typeof BENCH extends Record<infer E, unknown> ? E : never) { return s.plan.benchEra! }

  legacySubstitutions(idx: number, lead: number): void {
    const { b, f, bases } = this.h, { inning, early } = this
    const pinchOk = inning + early >= b.plan.pinch.fromInning && Math.abs(this.diff()) <= b.plan.pinch.maxRunDiff
    // 대타
    if (pinchOk) {
      const cur = b.order[idx]
      const hitters = b.plan.pinch.hitterIds.map(id => b.bench.find(p => p.id === id)).filter((p): p is Player => !!p && canPlayAt(p, b.positions[idx]))
      const held = b.plan.hold?.includes(cur.id)
      let ph = held ? undefined : hitters.find(p => avgBat(p) >= avgBat(cur) + 8)
      // 벤치에도 타석이 돌아가게, 6~9번 가운데 가장 약한 타자 때는 비슷한 선수 중 하나를 돌아가며 낸다
      if (!ph && !held && !b.benchPh && idx >= 5 && avgBat(cur) <= Math.min(...b.order.slice(5).map(avgBat))) {
        const near = hitters.filter(p => avgBat(p) >= avgBat(cur) - PINCH_MARGIN)
        if (near.length) { ph = pick(this.rng, near); b.benchPh = true }
      }
      if (ph) { this.put(b, idx, ph, 'PH'); this.bl(ph).ph++; b.bench = b.bench.filter(p => p !== ph) }
      // 대주자
      for (const bi of [1, 2]) {
        const runner = bases[bi]
        if (!runner || b.plan.hold?.includes(runner.id)) continue
        const pr = b.plan.pinch.runnerIds.map(id => b.bench.find(p => p.id === id)).find(p => p && p.bat.speed >= runner.bat.speed + 15)
        if (!pr) continue
        this.takeBase(bi, pr)
        const slot = b.order.indexOf(runner)
        if (slot >= 0) this.put(b, slot, pr, 'PR')
        b.bench = b.bench.filter(p => p !== pr)
        this.bl(pr) // 타석이 없어도 출전 기록(경기 수·피로)에 잡히게
      }
    }
    // 대수비
    if (inning + early >= f.plan.pinch.fromInning && lead > 0 && lead <= f.plan.pinch.maxRunDiff) {
      for (const sub of f.plan.pinch.defenseSubs) {
        if (f.plan.hold?.includes(sub.outId)) continue
        const slot = f.order.findIndex(p => p.id === sub.outId)
        const inP = f.bench.find(p => p.id === sub.inId)
        if (slot >= 0 && inP && canPlayAt(inP, f.positions[slot])) { this.put(f, slot, inP, 'D'); f.bench = f.bench.filter(p => p !== inP); this.bl(inP) }
      }
    }
  }

  /** 도루 시도 계획: 달릴 수 있는 주자와 그 타석에 시도할 확률. 없으면 null */
  stealPlan(): { from: number; runner: Player; p: number } | null {
    const { b, bases } = this.h, { input } = this
    const from = bases[0] && !bases[1] ? 0 : !bases[0] && bases[1] && !bases[2] && this.h.outs < 2 ? 1 : null
    if (from === null) return null
    const runner = bases[from]!
    const eager = 2 ** ((runner.bat.speed - (input.running?.speed ?? STEAL.speed)) / STEAL.double) * s2Mod(runner, 'steal') * (BATTER_STYLES.s5[runner.batStyles.s5 ?? 'balanced'].pa?.steal ?? 1)
    const sb = input.env?.sb ?? 1
    const bt = this.battery(), battery = stealEager(from as 0 | 1, runner.bat.speed, bt.catcher, bt.velocity)   // 느린 배터리일수록 더 달린다
    const attempt = Math.min(STEAL.max, (STEAL.base + ((b.plan.runnerSteal?.[runner.id] ?? b.plan.stealAggression) / 100) * STEAL.aggr) * eager * sb * STEAL.scale * battery)
    return { from, runner, p: attempt * (from ? STEAL.third : 1) }
  }
  doSteal(from: number, runner: Player): void {
    const { bases } = this.h
    bases[from] = null
    if (this.stealSuccess(runner, from as 0 | 1)) { bases[from + 1] = runner; this.bl(runner).sb++; if (from) bump(this.bl(runner), 'sb3') } else { this.bl(runner).cs++; this.recordOut(); this.creditCaughtStealing(from, runner) }
  }
  /** 도루 시도(2루, 또는 1루가 비었을 때 3루). 시도했고 그 때문에 3아웃이 되면 true */
  trySteal(): boolean {
    const plan = this.stealPlan()
    if (!plan || !(this.rng.next() < plan.p)) return false
    this.doSteal(plan.from, plan.runner)
    return this.h.outs >= 3
  }

  /** 고의4구: 1루가 비고 득점권에 주자가 있는 접전 후반, 다음 타자보다 훨씬 센 타자를 거른다. 걸렀으면 true */
  tryIntentionalWalk(batter: Player, idx: number): boolean {
    const { b, f, bases } = this.h
    if (this.input.exhibition || bases[0] || !(bases[1] || bases[2]) || this.inning < this.reg - 2 || Math.abs(this.diff()) > 2) return false
    if (avgBat(batter) < IBB.bat || avgBat(batter) - avgBat(b.order[(idx + 1) % 9]) < IBB.gap) return false
    const line = this.bl(batter), pline = this.pl(f.pitcher)
    // 내 선수가 관련된 고의4구도 타석 기록에 남긴다(투구 기록은 없다)
    if (this.loggingPa(batter)) { this.paCount++; this.paLog.push({ ...this.paState(batter, idx), o: 'BB', rbi: 0 }) }
    this.boxPa(batter, { o: 'BB' })
    line.pa++; line.bb++; bump(line, 'ibb'); pline.bf++; pline.bb++
    if (this.pitchMode) { pline.pitches += 4; f.pitcherPitches += 4 } // 볼 네 개
    bases[0] = batter
    this.charged.set(batter.id, f.pitcher)
    this.batIdx.set(b, (idx + 1) % 9)
    return true
  }

  /** 폭투·포일·보크: 주자가 한 베이스씩 나간다. 포일로 나간 주자의 득점은 비자책이다. 끝내기가 나오면 true */
  tryWildPitch(): boolean {
    const { f, bases } = this.h, { input, rng } = this
    if (!(bases.some(Boolean) && rng.next() < WILD.base * 2 ** ((50 - f.pitcher.pitch!.control) / WILD.double) * (input.env?.wp ?? 1))) return false
    return this.advanceRunners(rng.next() < WILD.pb, 'wp')
  }
  advanceRunners(passed: boolean, stat: 'wp' | 'bk'): boolean {
    const { f, bases, onError } = this.h
    bump(this.pl(f.pitcher), stat)
    if (bases[2]) { const r = bases[2]; bases[2] = null; if (passed) onError.add(r.id); this.score(r, null) }
    if (bases[1]) { if (passed) onError.add(bases[1].id); bases[2] = bases[1]; bases[1] = null }
    if (bases[0]) { if (passed) onError.add(bases[0].id); bases[1] = bases[0]; bases[0] = null }
    return this.gameOver
  }

  /** 번트를 댈 상황과 타자인가 */
  wantsBunt(batter: Player, lateClose: boolean): boolean {
    const { b, bases } = this.h
    const buntPolicyOn = b.plan.buntPolicy === 'aggressive' || (b.plan.buntPolicy === 'lateClose' && lateClose)
    return buntPolicyOn && !b.plan.noBunt?.includes(batter.id) && this.h.outs < 2 && !!bases[0] && !bases[2] && (b.plan.buntBatterIds.includes(batter.id) || avgBat(batter) < BUNT_BELOW)
  }
  /** 투구 단위 엔진: 공이 닿은 칸에서 일어나는 폭투·포일. 끝내기면 'stop' */
  pitchWild(cell: number): 'stop' | void {
    const { f, bases } = this.h, E = PITCH_EVENTS, cls = cell === 25 ? E.wpOff : [0, 4, 20, 24].includes(cell) ? E.wpWaste : [1, 2, 3, 5, 9, 10, 14, 15, 19, 21, 22, 23].includes(cell) ? E.wpRing : 0
    if (!cls || !bases.some(Boolean)) return
    if (this.rng.next() < cls * (this.input.env?.wp ?? 1) * 2 ** ((50 - f.pitcher.pitch!.command) / 60)) { if (this.advanceRunners(this.rng.next() < WILD.pb, 'wp')) return 'stop' }
  }
  /** 투구 단위 엔진: 투구 전의 도루 시도, 견제(견제사), 보크. 3아웃이나 끝내기면 'stop' */
  beforePitch(): 'stop' | void {
    const { bases, f } = this.h, rng = this.rng, E = PITCH_EVENTS
    const plan = this.stealPlan()
    if (plan && rng.next() < 1 - (1 - Math.min(0.9, plan.p)) ** (1 / E.paPitches)) { this.doSteal(plan.from, plan.runner); if (this.h.outs >= 3) return 'stop'; return }
    if (!bases.some(Boolean)) return
    const pm = bases[0] ? pickoffMult(bases[0].bat.speed, f.pitcher.pitch!.velocity, effectiveFielding(this.playerAt('1B') ?? bases[0], '1B')) : 1   // 물리 엔진: 주자 리드·투수 구속·1루수 수비력
    if (bases[0] && rng.next() < E.pickoff * pm) {
      const r = bases[0]; bases[0] = null; bump(this.bl(r), 'po'); this.recordOut()
      this.fld(f.pitcher, 'P').a++; { const first = this.playerAt('1B'); if (first) this.fld(first, '1B').po++ } // 견제사: 투수 보살, 1루수 풋아웃
      if (this.h.outs >= 3) return 'stop'
    }
    if (rng.next() < E.balk) { if (this.advanceRunners(false, 'bk')) return 'stop'; void f }
  }

  /** 새 투타 엔진: 바닥에 박히거나 크게 빠진 공에서 폭투·포일. 포수가 잘 막을수록 드물다. 끝내기면 'stop' */
  physWild(at: { x: number; z: number }): 'stop' | void {
    const { bases } = this.h, E = BLOCK
    const p = at.z < E.dirtZ ? E.dirt : Math.abs(at.x) > E.wideX || at.z > E.highZ ? E.wide : 0
    if (!p || !bases.some(Boolean)) return
    const c = this.playerAt('C'), block = 2 ** ((50 - (c ? effectiveFielding(c, 'C') : 50)) / E.catcher)
    if (this.rng.next() < p * block * (this.input.env?.wp ?? 1)) { if (this.advanceRunners(this.rng.next() < WILD.pb, 'wp')) return 'stop' }
  }

  /** 번트를 댄 타석의 결과(공이 페어 지역에 떨어졌을 때). pitches는 그 타석에 던진 공 수 */
  resolveBunt(batter: Player, idx: number, pitches: number): 'sac' | 'out' | 'dp' {
    const { b, f, bases } = this.h
    const succ = Math.min(0.9, 0.7 * s2Mod(batter, 'tactic'))
    const u = this.rng.next()
    const line = this.bl(batter)
    line.pa++; this.pl(f.pitcher).bf++; this.pl(f.pitcher).pitches += pitches; f.pitcherPitches += pitches
    // 수비 기록: 투수가 번트를 잡아 던지고(보살) 1루수가 받는다(풋아웃). 병살이면 유격수가 2루에서 한 번 더 잡는다
    const first = this.playerAt('1B'), ss = this.playerAt('SS')
    const toFirst = () => { this.fld(f.pitcher, 'P').a++; if (first) this.fld(first, '1B').po++ }
    let kind: 'sac' | 'out' | 'dp'
    // 번트는 타석 처음에 정한다. 그 사이 견제사·도루자로 2아웃이 되거나 주자가 사라졌으면, 또는 도루로 2·3루가 다 찼으면 희생·병살이 될 수 없다
    const canSac = this.h.outs < 2 && !!(bases[0] || bases[1]) && !(bases[1] && bases[2]), canDp = this.h.outs < 2 && !!bases[0]
    if (!canSac) {
      line.ab++; this.recordOut(); toFirst(); kind = 'out'
    } else if (u < succ) {
      line.sh++; this.recordOut(); toFirst(); kind = 'sac'
      if (bases[1]) { bases[2] = bases[1] }
      bases[1] = bases[0]; bases[0] = null
    } else if (u < succ + (1 - succ) * 0.833) {
      line.ab++; this.recordOut(); toFirst(); kind = 'out'
    } else if (!canDp) {
      line.ab++; this.recordOut(); toFirst(); kind = 'out'
    } else {
      line.ab++; bases[0] = null; this.recordOut(2); kind = 'dp'
      this.fld(f.pitcher, 'P').a++; if (ss) { const l = this.fld(ss, 'SS'); l.po++; l.a++ } if (first) this.fld(first, '1B').po++
    }
    this.boxPa(batter, { o: 'OUT', at: 'P', fx: kind === 'sac' ? 'SH' : kind === 'dp' ? 'DP' : 'BN' })
    this.injuries(batter, idx, pitches)
    this.batIdx.set(b, (idx + 1) % 9)
    return kind
  }
  /** 타석 기록(paLog) 한 줄을 남길 때 쓰는 타석 전 상황 */
  paState(batter: Player, idx: number) {
    const { b, f, bases } = this.h
    return { bs: (bases[0] ? 1 : 0) | (bases[1] ? 2 : 0) | (bases[2] ? 4 : 0), df: this.diff(), sl: idx + 1, ps: b.positions[idx], sp: f.used[0]?.p.id === f.pitcher.id, batterId: batter.id, pitcherId: f.pitcher.id,
      en: (this.starterIds.has(batter.id) ? 'S' : this.bl(batter).pa === 0 && (this.bl(batter).ph ?? 0) > 0 ? 'PH' : 'R') as 'S' | 'PH' | 'R', risp: !!(bases[1] || bases[2]), on: bases.filter(Boolean).length }
  }
  loggingPa(batter: Player): boolean { return !!(this.pitchMode && this.input.pitchLogFor && (this.input.pitchLogFor === batter.id || this.input.pitchLogFor === this.h.f.pitcher.id)) }

  /** 번트. 시도했으면 true(그 타석은 끝난다) */
  tryBunt(batter: Player, idx: number, lateClose: boolean): boolean {
    if (!this.wantsBunt(batter, lateClose)) return false
    this.resolveBunt(batter, idx, 2)
    return true
  }

  /** 도박형·안정형 야수에게 간 타구는 결과가 바뀔 수 있다. 그런 야수가 없으면 난수를 더 뽑지 않는다. 처리 못 한 타구의 수비수·실책도 여기서 정한다 */
  fieldBall(res: ReturnType<typeof resolvePa>, xo = 0): { outcome: PaOutcome; fielder: Player | undefined; handler: Player | undefined; at: FieldPosition | undefined } {
    const { f } = this.h, rng = this.rng, input = this.input
    let outcome: PaOutcome = res.outcome, robbed = false
    // 구역을 맡은 야수(홈런은 담장을 넘어가 수비가 없다). 이 야수의 기회로 센다
    const ballAt: FieldPosition | undefined = res.bbType && outcome !== 'HR' ? this.fielderFor(res) : undefined
    if (ballAt && outcome !== 'HR' && f.order.some((p, i) => f.positions[i] !== 'DH' && defenseRun(p))) {
      const i = f.positions.indexOf(ballAt), man = f.order[i], style = man && defenseRun(man)
      if (style && outcome !== 'OUT') {
        const reach = style.catch && Math.max(0, style.catch + (effectiveFielding(man, ballAt) - 50) * style.catchPerFielding)
        if (reach && rng.next() < reach) { outcome = 'OUT'; robbed = true; this.great.push(man.id) }
        else if (style.stretch && outcome !== '3B' && rng.next() < style.stretch) outcome = outcome === '1B' ? '2B' : '3B'
        else if (style.cut && outcome !== '1B' && rng.next() < style.cut) outcome = outcome === '3B' ? '2B' : '1B'
      } else if (style?.drop && rng.next() < style.drop) outcome = 'E'
    }
    const handler = ballAt ? f.order[f.positions.indexOf(ballAt)] : undefined
    let fielder: Player | undefined
    if (ballAt && handler && (outcome === 'OUT' || outcome === 'E')) {
      fielder = handler
      this.fieldingChances[fielder.id] = (this.fieldingChances[fielder.id] ?? 0) + 1
      // 내야 땅볼 송구는 1루수의 체형이 받아 낸다
      const first = res.bbType === 'GB' && ballAt !== '1B' ? this.playerAt('1B') : undefined, scoop = first ? 1 - bodyOf(first).scoop : 1
      if (outcome === 'OUT' && !robbed && rng.next() < errorChance(effectiveFielding(fielder, ballAt as Exclude<Position, 'P'>)) * (input.env?.err ?? 1) * scoop) outcome = 'E'
    }
    if (ballAt && handler) { // 수비 기록: 기회, 기대 아웃, 실책(아웃은 주자 처리 뒤 풋아웃·보살과 함께 센다)
      const l = this.fld(handler, ballAt)
      l.opp++; l.xo += xo
      if (outcome === 'E') l.e++
      else if (outcome === 'OUT') l.out++
    }
    return { outcome, fielder, handler, at: ballAt }
  }

  /** 타석 결과를 주자·기록에 반영한다 */
  applyOutcome(outcome: PaOutcome, pa: PaCtx): void {
    const { f, bases } = this.h, { batter, line, pline, res, hitAndRun, b3, p3, fielder, handler, at } = pa
    const { rng, charged } = this, score = (r: Player, bt: Player | null) => this.score(r, bt)
    switch (outcome) {
      case 'K': {
        line.ab++; line.k++; pline.k++; this.recordOut()
        { const c = this.playerAt('C'); if (c) this.fld(c, 'C').po++ } // 삼진은 포수의 풋아웃
        if (hitAndRun && this.h.outs < 3 && bases[0]) {
          const runner = bases[0]; bases[0] = null
          if (this.stealSuccess(runner)) { bases[1] = runner; this.bl(runner).sb++ } else { this.bl(runner).cs++; this.recordOut(); this.creditCaughtStealing(0, runner) }
        }
        break
      }
      case 'BB': case 'HBP': {
        if (res.outcome === 'BB') { line.bb++; pline.bb++ } else { line.hbp++; pline.hbp++ }
        if (bases[0]) {
          if (bases[1]) { if (bases[2]) score(bases[2], batter); bases[2] = bases[1] }
          bases[1] = bases[0]
        }
        bases[0] = batter
        charged.set(batter.id, f.pitcher)
        break
      }
      case 'HR': {
        line.ab++; line.h++; line.hr++; pline.h++; pline.hr++
        this.homerPlay = true
        for (const r of bases) if (r) score(r, batter)
        bases.fill(null)
        charged.set(batter.id, f.pitcher) // 앞 타석의 출루 기록이 남아 있으면 이전 투수에게 실점이 간다
        score(batter, batter)
        this.homerPlay = false
        break
      }
      case '3B': {
        line.ab++; line.h++; line.t++; pline.h++
        for (const r of bases) if (r) score(r, batter)
        bases.fill(null); bases[2] = batter
        charged.set(batter.id, f.pitcher)
        break
      }
      case '2B': {
        line.ab++; line.h++; line.d++; pline.h++
        const [r1, r2, r3] = bases
        bases.fill(null)
        if (r3) score(r3, batter)
        if (r2) score(r2, batter)
        if (r1) {
          const go = hitAndRun ? 'go' : this.extra(0.45, r1, handler, 'home', this.advZone(res.zone, 'double'), this.advancePhys(res, r1, 1, 'home'))
          if (go === 'go') score(r1, batter); else if (go === 'stay') bases[2] = r1; else this.recordOut()
        }
        bases[1] = batter
        charged.set(batter.id, f.pitcher)
        break
      }
      case '1B': {
        line.ab++; line.h++; pline.h++
        const [r1, r2, r3] = bases
        bases.fill(null)
        const zf = this.advZone(res.zone, 'single') // 공을 잡아 던지는 야수는 그 구역을 맡은 야수
        if (r3) score(r3, batter)
        if (r2) {
          const go = this.extra(0.62, r2, handler, 'home', zf, this.advancePhys(res, r2, 2, 'home'))
          if (go === 'go') score(r2, batter); else if (go === 'stay') bases[2] = r2; else this.recordOut()
        }
        if (r1 && this.h.outs < 3) { // 앞 주자가 세 번째 아웃이면 끝
          const go = bases[2] ? 'stay' : hitAndRun ? 'go' : this.extra(0.3, r1, handler, 'third', zf, this.advancePhys(res, r1, 1, 'third'))
          if (go === 'go') bases[2] = r1; else if (go === 'stay') bases[1] = r1; else this.recordOut()
        }
        bases[0] = batter
        charged.set(batter.id, f.pitcher)
        break
      }
      case 'E': { // 타자는 1루, 주자는 한 베이스씩. 안타도 타점도 아니다
        line.ab++; this.h.errs++; this.h.errorPlay = true
        if (fielder) bump(this.bl(fielder), 'e')
        const [r1, r2, r3] = bases
        if (r3) score(r3, null)
        bases.splice(0, 3, batter, r1, r2)
        charged.set(batter.id, f.pitcher); this.h.onError.add(batter.id)
        this.h.errorPlay = false
        break
      }
      case 'OUT': {
        const before = this.h.outs
        const catcher = at && res.ball && res.ball.la >= 8 ? this.physMen()[at as Exclude<FieldPosition, 'C'>] : undefined   // 물리 엔진: 잡은 야수의 송구 대 주자(태그업)
        const from = catcher ? alignFor(this.input.park)[at as Exclude<FieldPosition, 'C'>] : undefined
        if (res.bbType === 'FB' && bases[2] && before < 2) {
          const tag = catcher ? tagUp(res.ball!, catcher, bases[2].bat.speed, 'home', 0, runOf(bases[2]), from) : null, fly = b3?.sacFly ?? 1
          const goP = tag ? clamp(tag.go * fly, 0, 0.99) : clamp((0.7 + (bases[2].bat.speed - 50) * 0.004 - this.armOf(handler) * 0.005) * fly, 0, 0.98)
          const outP = tag ? clamp(tag.out * fly, 0, 1 - goP) : 0, u = rng.next()
          if (u < goP) {
            line.sf++; this.recordOut(); this.creditOut(res.bbType, handler, at)
            const r3 = bases[2]; bases[2] = null
            score(r3, batter)
            break
          }
          if (u < goP + outP) { // 홈 송구에 잡힘: 타자의 뜬공과 주자, 아웃 둘(잡은 외야수가 보살, 포수가 풋아웃)
            line.ab++; this.recordOut(2); this.creditOut(res.bbType, handler, at)
            const r3 = bases[2]; bases[2] = null; bump(this.bl(r3), 'oob')
            const thrower = this.playerAt(at as FieldPosition); if (thrower) { bump(this.bl(thrower), 'ast'); this.fld(thrower, at as FieldPosition).a++ }
            const rec = this.playerAt('C'); if (rec) this.fld(rec, 'C').po++
            break
          }
        }
        line.ab++
        if (res.bbType === 'GB' && bases[0] && before < 2 && !hitAndRun) {
          const keystone = f.order.filter((_, i) => f.positions[i] === '2B' || f.positions[i] === 'SS')
          const turn = 1 + keystone.reduce((a, p) => a + this.armOf(p), 0) / (keystone.length || 1) * 0.006
          // 물리 엔진: 잡은 지점·시각에서 2루 송구, 피벗 전환, 1루 송구를 타자·주자 주력과 겨룬다
          const dpPhys = res.ball && res.zone && at ? groundDoublePlay(res.ball, this.physMen(), at, batter.bat.speed, bases[0].bat.speed, batterLegs(batter, this.h.f.pitcher), runOf(bases[0])) : null
          const dpP = (dpPhys ?? 0.6 * turn * (1 - (batter.bat.speed - 50) * 0.006)) * s2Mod(batter, 'dp') * (b3?.dp ?? 1) * (p3?.dp ?? 1)
          if (rng.next() < dpP) {
            bases[0] = null; this.recordOut(2); bump(line, 'gidp'); this.creditOut(res.bbType, handler, at, true)
            if (this.h.outs < 3) {
              if (bases[2]) { const r3 = bases[2]; bases[2] = null; score(r3, null) }
              if (bases[1]) { bases[2] = bases[1]; bases[1] = null }
            }
            break
          }
        }
        this.recordOut(); this.creditOut(res.bbType, handler, at)
        if (this.h.outs < 3 && res.bbType === 'GB') {
          // 물리 엔진: 땅볼을 잡은 지점에서 홈·3루까지 송구 대 주자(스타일 보정은 그대로 곱한다)
          const men = res.ball && res.zone && at ? this.physMen() : undefined, r3 = bases[2]
          const moved = advanceOnGroundOut(bases, rng, r => {
            const p = men && at ? groundAdvance(res.ball!, men, at, r.bat.speed, r === r3 ? 3 : 2, runOf(r)) : null
            return p === null ? adv(0.5, r, b3?.advance ?? 1) : clamp(p * s2Mod(r, 'advance') * (b3?.advance ?? 1), 0, 0.98)
          })
          bases.splice(0, 3, ...moved.bases)
          for (const r of moved.scored) score(r, batter)
        }
        // 뜬공 태그업: 2루 주자 3루 진루
        if (this.h.outs < 3 && res.bbType === 'FB' && bases[1] && !bases[2]) {
          const go = this.extra(0.3, bases[1], handler, 'third', 1, catcher ? { ...tagUp(res.ball!, catcher, bases[1].bat.speed, 'third', 0, runOf(bases[1]), from), who: at as FieldPosition } : undefined)
          if (go === 'go') bases[2] = bases[1]
          if (go !== 'stay') bases[1] = null
          if (go === 'out') this.recordOut()
        }
        break
      }
    }
  }

  /** 한 타석: 히트앤드런·결과 계산·기록·주자 처리 */
  /** 수비 위치별 수비력·주력·어깨와 팀 평균. 타순 선수와 위치가 그대로면 지난 타석의 것을 다시 쓴다(물리 계산의 야수 메모도 함께 산다) */
  defenseOf(f: Side): NonNullable<Side['defense']> {
    const c = f.defense
    if (c && c.order.every((p, i) => p === f.order[i]) && c.positions.every((p, i) => p === f.positions[i]) && c.order.length === f.order.length) return c
    const fielders: Partial<Record<FieldPosition, number>> = {}
    f.order.forEach((p, i) => { const pos = f.positions[i]; if (pos !== 'DH') fielders[pos as FieldPosition] = effectiveFielding(p, pos) })
    const defense = Object.values(fielders) as number[], fielderStats: Partial<Record<FieldPosition, { speed: number; arm: number }>> = {}
    f.order.forEach((p, i) => { const pos = f.positions[i]; if (pos !== 'DH') fielderStats[pos as FieldPosition] = { speed: p.bat.speed, arm: p.bat.arm, ...bodyOf(p) } })
    return (f.defense = { order: [...f.order], positions: [...f.positions], fielders, fielderStats, defenseFielding: defense.reduce((a, x) => a + x, 0) / defense.length })
  }

  /** 새 투타 엔진이 더 받는 상황: 심판(레벨·그날), 주자·아웃·다음 타자, ABS 챌린지 */
  physicsContext(idx: number): Pick<PaContext, 'level' | 'umpDay' | 'sit' | 'abs' | 'throwMemo' | 'zoneRule'> {
    const { b, f } = this.h
    return {
      level: this.input.level, umpDay: this.umpDay, throwMemo: this.throwMemo, zoneRule: this.input.zoneRule,
      sit: () => { const x = this.h.bases; return { on1: !!x[0], on2: !!x[1], on3: !!x[2], outs: this.h.outs, next: b.order[(idx + 1) % 9] } },
      ...(b.challenges && f.challenges && { abs: { batting: b.challenges, fielding: f.challenges, inning: this.inning, diff: this.diff(), scoring: !!(this.h.bases[1] || this.h.bases[2]) } }),
    }
  }

  plateAppearance(batter: Player, idx: number, lateClose: boolean): void {
    const { b, f, bases } = this.h, { input, rng } = this
    // 히트앤드런
    const hitAndRun = !!bases[0] && !bases[1] && !bases[2] && this.h.outs < 2 && batter.bat.contact >= 55 &&
      rng.next() < (b.plan.hitAndRunAggression / 100) * 0.15

    const clutch = !!(bases[1] || bases[2]) || lateClose
    const onBase = bases.filter(Boolean).length, rbi0 = this.bl(batter).rbi
    const bs = (bases[0] ? 1 : 0) | (bases[1] ? 2 : 0) | (bases[2] ? 4 : 0), df = this.diff()
    const entry: 'S' | 'PH' | 'R' = this.starterIds.has(batter.id) ? 'S' : this.bl(batter).pa === 0 && (this.bl(batter).ph ?? 0) > 0 ? 'PH' : 'R'
    const key = `${f.pitcher.id}|${batter.id}`
    const timesFaced = (this.faced.get(key) ?? 0) + 1
    this.faced.set(key, timesFaced)
    const { fielders, fielderStats, defenseFielding } = this.defenseOf(f)
    const paCtx = {
      batter: this.spread(batter), pitcher: f.pitcher, defenseFielding, fielders, fielderStats,
      weather: input.weather, clutch, timesFaced, freshP: input.fresh?.[f.pitcher.id], freshB: input.fresh?.[batter.id], guessTarget: this.guess.get(batter.id) ?? null, postseason: input.postseason, env: input.env, park: input.park,
      batterBoost: (input.boost?.id === batter.id ? input.boost.amount : 0) + (clutch ? pressureDelta(input.pressure?.[batter.id]) : 0),
      pitcherBoost: (input.boost?.id === f.pitcher.id ? input.boost.amount : 0) - this.tired(f) - this.worn(f.pitcher) + (clutch ? pressureDelta(input.pressure?.[f.pitcher.id]) : 0),
    }
    const logging = this.pitchMode && input.pitchLogFor && (input.pitchLogFor === batter.id || input.pitchLogFor === f.pitcher.id)
    const rec: PitchRec[] | undefined = logging || (this.pitchMode && input.hurt) ? [] : undefined   // 부상 원인을 가리려면 구종을 알아야 한다(기록은 난수를 쓰지 않는다)
    let res: ReturnType<typeof resolvePa>
    if (this.pitchMode) {
      const physics = this.physicsMode
      const hooks: PitchHooks = { bunt: this.wantsBunt(batter, lateClose), hitAndRun, before: () => this.beforePitch(), after: (cell, _, at) => (physics ? this.physWild(at!) : this.pitchWild(cell)) }
      if (physics) Object.assign(paCtx, this.physicsContext(idx))
      const r = physics ? resolvePaPhysics(paCtx, rng, rec, hooks) : resolvePaPitches(paCtx, rng, rec, hooks)
      if ('stopped' in r) { this.pl(f.pitcher).pitches += r.pitches; f.pitcherPitches += r.pitches; return } // 3아웃이나 끝내기: 타석은 이어지지 않는다
      if (r.bunt) { // 번트도 타석 기록에 남긴다(투구와 함께)
        const st = logging ? this.paState(batter, idx) : null, rbi0b = this.bl(batter).rbi
        if (rec && logging) { this.paCount++; for (const x of rec) this.pitchLog.push({ ...x, pa: this.paCount, inning: this.inning, outs: this.h.outs, batterId: batter.id, pitcherId: f.pitcher.id }) }
        const kind = this.resolveBunt(batter, idx, r.pitches)
        if (st) this.paLog.push({ ...st, o: 'OUT', rbi: this.bl(batter).rbi - rbi0b, fx: kind === 'sac' ? 'SH' : kind === 'dp' ? 'DP' : undefined, fp: 'P' })
        return
      }
      res = r
    } else res = resolvePa(paCtx, rng)
    if (rec && logging) { this.paCount++; for (const x of rec) this.pitchLog.push({ ...x, pa: this.paCount, inning: this.inning, outs: this.h.outs, batterId: batter.id, pitcherId: f.pitcher.id }) }

    const line = this.bl(batter), pline = this.pl(f.pitcher)
    const risp = !!(bases[1] || bases[2]), ab0 = line.ab, h0 = line.h
    const leftArm = f.pitcher.throws === 'L', leftBat = batter.bats === 'L' || (batter.bats === 'S' && !leftArm)
    // 자주 쌓는 기록은 타자·투수 줄에 바로 더한다(공용 함수로 키를 바꿔 가며 쓰면 느리다)
    if (res.bbType === 'GB') { line.gb = (line.gb ?? 0) + 1; pline.gb = (pline.gb ?? 0) + 1 }
    else if (res.bbType === 'LD') { line.ld = (line.ld ?? 0) + 1; pline.ld = (pline.ld ?? 0) + 1 }
    else if (res.bbType === 'FB') { line.fb = (line.fb ?? 0) + 1; pline.fb = (pline.fb ?? 0) + 1 }
    if (res.quality === 'hard' || res.quality === 'barrel') { line.hard = (line.hard ?? 0) + 1; pline.hard = (pline.hard ?? 0) + 1 }
    line.pa++; pline.bf++; pline.pitches += res.pitches; f.pitcherPitches += res.pitches
    const b3 = clutch ? BATTER_STYLES.s3[batter.batStyles.s3].clutch : undefined
    const p3 = clutch ? PITCHER_STYLES.s3[f.pitcher.pitchStyles!.s3].clutch : undefined

    const ms = res.bbType ? styleMods(paCtx) : undefined   // 기대 아웃·기대 결과가 함께 쓴다
    const xo = res.zone && res.bbType && res.quality ? (this.physicsMode ? this.physicsOut(paCtx.batter, res) : expectedOut(paCtx, ms!, res.bbType, res.quality, res.zone, res.ball)) * (1 - errorChance(50) * (input.env?.err ?? 1)) : 0
    const { outcome, fielder, handler, at } = this.fieldBall(res, xo)
    const sf0 = line.sf, gdp0 = line.gidp ?? 0
    this.applyOutcome(outcome, { batter, line, pline, res, hitAndRun, b3, p3, fielder, handler, at })
    {
      const ab = line.ab - ab0, h = line.h - h0
      if (risp) { line.rab = (line.rab ?? 0) + ab; line.rh = (line.rh ?? 0) + h; pline.rab = (pline.rab ?? 0) + ab; pline.rh = (pline.rh ?? 0) + h }
      if (leftArm) { line.lab = (line.lab ?? 0) + ab; line.lh = (line.lh ?? 0) + h }
      if (leftBat) { pline.lab = (pline.lab ?? 0) + ab; pline.lh = (pline.lh ?? 0) + h }
    }
    const xe = res.bbType && res.quality ? this.expected(paCtx, res, ms) : undefined   // 인플레이 타구의 기대 결과(기록과 기대 wOBA가 함께 쓴다)
    if (logging) {
      const x = xe
      this.paLog.push({ bs, df, sl: idx + 1, en: entry, ps: b.positions[idx], sp: f.used[0]?.p.id === f.pitcher.id, batterId: batter.id, pitcherId: f.pitcher.id, o: outcome === 'E' ? 'OUT' : outcome, ...(res.bbType && { bt: res.bbType }), ...(res.quality && { q: res.quality }), ...(res.zone && { z: res.zone, dr: res.dir }), ...(x && { x }), risp, on: onBase, rbi: line.rbi - rbi0,
        ...(outcome === 'E' ? { fx: 'E' as const } : line.sf > sf0 ? { fx: 'SF' as const } : (line.gidp ?? 0) > gdp0 ? { fx: 'DP' as const } : {}), ...(at && res.bbType && outcome !== 'HR' && { fp: at }), ...(res.ball && { bl: (res.ball.drift ? [res.ball.ev, res.ball.la, res.ball.sa, res.ball.dist ?? 0, res.ball.drift] : [res.ball.ev, res.ball.la, res.ball.sa, res.ball.dist ?? 0]) as [number, number, number, number, number?] }) })
    }
    const fx = line.sf > sf0 ? 'SF' as const : (line.gidp ?? 0) > gdp0 ? 'DP' as const : undefined
    this.boxPa(batter, { o: outcome, ...(res.bbType && { bt: res.bbType }), ...(res.zone && { z: res.zone }), ...(at && { at }), ...(fx && { fx }) })
    pline.dfs = (pline.dfs ?? 0) + paCtx.defenseFielding - 50
    if (res.bbType && res.quality) { // 맞은 타구(물리)로 본 기대 wOBA와 실제 wOBA(실책은 아웃과 같다). 선수 평가에서 운을 가려낼 때 쓴다
      const xv = xwoba(xe!), av = WOBA[outcome] ?? 0
      const xw = Math.round(xv * WOBA_MILLI), ww = Math.round(av * WOBA_MILLI)
      line.xw = (line.xw ?? 0) + xw; line.ww = (line.ww ?? 0) + ww; line.xn = (line.xn ?? 0) + 1
      pline.xw = (pline.xw ?? 0) + xw; pline.ww = (pline.ww ?? 0) + ww; pline.xn = (pline.xn ?? 0) + 1
    }
    this.injuries(batter, idx, res.pitches, rec && { types: rec.reduce<HurtEvent['types']>((a, x) => { a[x.type] = (a[x.type] ?? 0) + 1; return a }, {}), swings: rec.filter(x => x.kind === 'S' || x.kind === 'F' || x.kind === 'X').length, fouls: rec.filter(x => x.kind === 'F').length, hbp: res.outcome === 'HBP' })
    this.batIdx.set(b, (idx + 1) % 9)
  }

  playHalf(b: Side, f: Side, isBottom: boolean): void {
    this.h = { b, f, isBottom, outs: 0, bases: [null, null, null], onMound: f.pitcher, onError: new Set<string>(), errs: 0, errorPlay: false }
    const h = this.h
    this.startHalf()
    let first = true
    while (h.outs < 3 && !this.gameOver) {
      const idx = this.batIdx.get(b)!
      const lead = f.runs - b.runs
      this.changePitcher(f, lead, -this.diff(), h.bases.filter(Boolean).length, first)
      // 이닝을 시작하는 투수: 연장 자동 주자는 이 투수가 지고, 물려받은 주자로 세지 않는다
      if (first) { h.onMound = f.pitcher; for (const r of h.bases) if (r) this.charged.set(r.id, f.pitcher) }
      first = false
      this.substitutions(idx, lead)
      const batter = b.order[idx]
      h.onError.delete(batter.id)
      if (f.pitcher !== h.onMound) { bump(this.pl(f.pitcher), 'ir', h.bases.filter(Boolean).length); bump(this.pl(h.onMound), 'lr', h.bases.filter(Boolean).length); h.onMound = f.pitcher }
      const lateClose = this.inning >= this.reg - 2 && Math.abs(this.diff()) <= 2
      const byPitch = this.pitchMode // 투구 단위 엔진은 도루·폭투·번트를 타석 안의 투구마다 처리한다
      if (!byPitch && this.trySteal()) break
      if (!byPitch && this.tryWildPitch()) break
      if (this.tryIntentionalWalk(batter, idx)) continue
      if (!byPitch && this.tryBunt(batter, idx, lateClose)) continue
      this.plateAppearance(batter, idx, lateClose)
    }
  }

  /** MLB 기록 규칙의 승·패·세이브·홀드·완투·완봉. 블론 세이브는 score()가 적는다 */
  decide(s: Side, other: Side): void {
    const pl = (p: Player) => this.pl(p), reg = this.reg
    const starter = s.used[0].p, last = s.used.at(-1)!
    if (pl(starter).outs >= 18 && earnedRuns(pl(starter)) <= 3) pl(starter).qs = 1
    if (s.used.length === 1 && !this.input.resume) { pl(starter).cg = 1; if (other.runs === 0) pl(starter).sho = 1 }
    // 홀드는 팀이 져도 남는다. 패전을 안은 투수는 리드를 지키지 못한 것이다
    for (const x of s.used.slice(1, -1)) if (saveSituation(x) && x.leftAhead && pl(x.p).outs > 0 && x.p.id !== this.loser && !pl(x.p).bs) pl(x.p).hld = 1
    if (s.runs < other.runs) { this.credit(this.loser!, 'l'); return }
    // 선발은 5이닝(7이닝 경기는 4이닝)을 채워야 승리. 못 채우면 가장 오래 던진 구원 투수
    const won = this.winner === starter.id && pl(starter).outs < (reg === 9 ? 15 : 12) && s.used.length > 1
      ? s.used.slice(1).reduce((a, x) => (pl(x.p).outs > pl(a.p).outs ? x : a)).p.id : this.winner!
    this.winner = won
    this.credit(won, 'w')
    for (const x of s.used) if (x.p.id === won) pl(x.p).hld = 0 // 구원승에는 홀드가 없다
    const l = pl(last.p), x = last
    if (s.used.length > 1 && last.p.id !== won && l.outs > 0 && x.lead > 0 && ((x.lead <= 3 && l.outs >= 3) || x.lead <= x.runners + 2 || l.outs >= 9)) l.sv = 1
  }

  box(): BoxLog {
    const of = (s: Side) => ({ bats: s.spots!, pitchers: s.used.map(x => x.p.id).filter(id => id in this.pitching) })
    return { pas: this.boxPas, away: of(this.away), home: of(this.home) }
  }

  run(): GameResult {
    const { home, away, reg, input } = this
    while (!this.gameOver) {
      this.playHalf(away, home, false)
      // shortcut: 말 공격 도중에 점수 차가 벌어져도 그 회는 끝까지 한다
      const mercy = () => !!input.mercy && Math.abs(home.runs - away.runs) >= (this.inning >= 7 ? 10 : this.inning >= 5 ? 15 : Infinity)
      if (!(home.runs > away.runs && (this.inning >= reg || mercy()))) this.playHalf(home, away, true)
      if ((this.inning >= reg && home.runs !== away.runs) || mercy()) break
      if (this.inning === input.stopAfter) { this.halted = this.inning >= 5 && home.runs !== away.runs ? 'called' : 'suspended'; break }
      this.inning++
    }
    if (this.halted !== 'suspended') { this.decide(home, away); this.decide(away, home) }
    // 공 하나 던지지 않고 바뀐 투수는 나오지 않은 것이다(이어 치른 경기에서 이닝 시작에 마무리로 바뀐 그날 선발)
    for (const s of [home, away]) for (const x of s.used.slice(0, -1)) {
      const l = this.pitching[x.p.id]
      if (l && !l.bf && !l.outs && !l.pitches && !l.w && !l.l) delete this.pitching[x.p.id]
    }
    const halted = this.halted
    return { homeRuns: home.runs, awayRuns: away.runs, innings: this.inning, batting: this.batting, pitching: this.pitching, fieldingChances: this.fieldingChances, fielding: this.fielding,
      great: this.great, walkOff: this.walkOffKind, ...(halted && { halted }), ...(this.hurtIds.length && { hurt: this.hurtIds }), ...(this.pitchLog.length && { pitchLog: this.pitchLog }), ...(this.paLog.length && { paLog: this.paLog }), ...(input.box && { box: this.box() }), winnerId: this.winner, loserId: this.loser }
  }
}

/** 앞선 채 3점 차 이내이거나 동점 주자가 타석까지 와 있을 때 올라왔는가 */
const saveSituation = (x: { lead: number; runners: number }) => x.lead > 0 && (x.lead <= 3 || x.lead <= x.runners + 2)

export function simulateGame(input: GameInput, rng: Rng): GameResult {
  return new GameSim(input, rng).run()
}
