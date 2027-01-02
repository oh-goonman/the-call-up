import { platoonDelta } from './platoon'
import { familiarityDelta } from './familiarity'
import type { Rng } from './rng'
import type { BattedBallType, BatRating, FieldPosition, PitchRating, PitcherStyles, Player, Quality } from './types'
import { BATTER_STYLES, PITCHER_STYLES, type PaMods } from './styles'
import { pickDir, pickZone, zoneMods, ZONE_FIELDERS, type Dir, type Zone } from './zones'
import { HIT_TABLE, LEAGUE, PITCHES_BY_OUTCOME, RATING_BETA } from './league'
import { hrMultiplier, type Weather } from './weather'
import { NEUTRAL, type Env } from './env'
import { rngFromState } from './rng'
import { drawBall, type Ball } from './physics/batted'
import { extraOdds } from './physics/running'
import { AVG_MAN, ALIGN, fieldHit, type Men } from './physics/field'
import { batterLegs } from './body'
import { fenceAt } from '../data/parks-geometry'
import { canHomer, carryShift, DEFAULT_PARK, driftOf, flightIn, homerOf, landingDist } from './physics/park'
import type { ParkGeometry } from '../data/parks-geometry'
import type { AbsContext } from './physics/challenge'
import type { Situation } from './physics/intent'
import type { ThrowMemo } from './physics/plate'
import type { ZoneRule } from './physics/strike-zone'
import type { Level } from '../data/teams'

export type { Quality }
export type PaOutcome = 'K' | 'BB' | 'HBP' | '1B' | '2B' | '3B' | 'HR' | 'OUT'
export type PaContext = {
  batter: Player; pitcher: Player; defenseFielding: number; weather: Weather
  clutch: boolean; timesFaced: number; guessTarget: PitcherStyles['s1'] | null; postseason: boolean
  env?: Env   // 리그 환경(레벨·시즌·구장). 없으면 중립
  batterBoost?: number; pitcherBoost?: number   // 큰경기형: 그 선수의 능력치 가산
  fielders?: Partial<Record<FieldPosition, number>>   // 지금 수비 위치별 야수의 수비력. 없으면 defenseFielding(팀 평균)을 쓴다
  fielderStats?: Partial<Record<FieldPosition, { speed: number; arm: number; reach?: number; up?: number; lag?: number }>>   // 야수의 주력·어깨와 체형(물리 엔진의 수비 판정). 없으면 50·평균
  park?: ParkGeometry // 물리 엔진의 홈 구장 윤곽. 없으면 표준형
  abs?: AbsContext   // ABS 챌린지가 있는 경기의 상황(새 투타 엔진만 쓴다). 없으면 챌린지 없음
  sit?: () => Situation   // 지금 주자·아웃·다음 타자(새 투타 엔진의 투구 의도). 없으면 상황 없음
  level?: Level   // 이 경기의 레벨(새 투타 엔진의 심판 흔들림). 없으면 메이저
  throwMemo?: ThrowMemo // 한 경기 동안 투수의 구종 궤적을 담아 두는 곳(새 투타 엔진). 없으면 매번 계산한다
  zoneRule?: ZoneRule // 규칙 통보로 옮겨 간 스트라이크존(새 투타 엔진). 없으면 처음 존
  umpDay?: number // 그날 심판의 존 성향(cm, 새 투타 엔진). 없으면 0
  freshP?: number; freshB?: number   // 메이저 새 얼굴 정도(0~1): 투수·타자. 없으면 0
}
export type PaResult = { outcome: PaOutcome; bbType: BattedBallType | null; quality: Quality | null; pitches: number; zone?: Zone; dir?: Dir; ball?: Ball; foul?: true }   // foul: 옆바람에 밀려 파울 라인 밖에 떨어진 타구(투구 단위 엔진은 파울로 처리하고 타석을 잇는다)

const toOdds = (p: number) => p / (1 - p)

const ratingToOdds = (rating: number, leagueRate: number): number =>
  toOdds(leagueRate) * Math.exp((RATING_BETA * (rating - 50)) / 50)

function log5(batterOdds: number, pitcherOdds: number, leagueRate: number): number {
  const o = (batterOdds * pitcherOdds) / toOdds(leagueRate)
  return o / (1 + o)
}

export function draw<T extends string>(rng: Rng, probs: Record<T, number>): T {
  // 타구마다 부르는 함수라 배열을 만들지 않고 키 순서대로 두 번 훑는다(더하는 순서는 같다)
  let total = 0, last = '' as T
  for (const k in probs) { total += probs[k]; last = k }
  let x = rng.next() * total
  for (const k in probs) if ((x -= probs[k]) < 0) return k
  return last
}

/** 양쪽 스타일의 배수 목록과 능력치 가감을 모은다 */
export function styleMods(ctx: PaContext) {
  const b = ctx.batter.batStyles, p = ctx.pitcher.pitchStyles!
  const list: PaMods[] = [
    BATTER_STYLES.s1[b.s1].pa, BATTER_STYLES.s2[b.s2].pa,
    PITCHER_STYLES.s1[p.s1].pa, PITCHER_STYLES.s2[p.s2].pa,
    p.s5 && PITCHER_STYLES.s5[p.s5].pa,
  ].filter((m): m is PaMods => !!m)
  const bClutch = ctx.clutch ? BATTER_STYLES.s3[b.s3]?.clutch : undefined
  const pClutch = ctx.clutch ? PITCHER_STYLES.s3[p.s3]?.clutch : undefined
  if (bClutch) list.push(bClutch)
  if (pClutch) list.push(pClutch)
  const finisher = ctx.clutch && p.s5 ? PITCHER_STYLES.s5[p.s5].clutch : undefined
  if (finisher) list.push(finisher)

  // 같은 타석에서 같은 배수를 여러 번 묻는다: 한 번 계산한 값은 담아 둔다
  const cache: Partial<Record<Exclude<keyof PaMods, 'ratingDelta'>, number>> = {}
  const mult = (key: Exclude<keyof PaMods, 'ratingDelta'>) => (cache[key] ??= list.reduce((m, x) => m * (x[key] ?? 1), 1))
  const batterDelta = (ctx.batterBoost ?? 0) + platoonDelta(ctx.batter, ctx.pitcher) + familiarityDelta({ timesFaced: ctx.timesFaced, pitcher: ctx.pitcher, freshPitcher: ctx.freshP, freshBatter: ctx.freshB }) + (BATTER_STYLES.s2[b.s2].pa?.ratingDelta ?? 0) + (bClutch?.ratingDelta ?? 0) + (pClutch?.ratingDelta ?? 0) // 심리전은 타자에게
  const pitcherDelta = (ctx.pitcherBoost ?? 0) + (PITCHER_STYLES.s2[p.s2].pa?.ratingDelta ?? 0) + (ctx.postseason && p.s2 === 'maxEffort' ? 3 : 0)
  return { mult, batterDelta, pitcherDelta }
}

export function resolvePa(ctx: PaContext, rng: Rng): PaResult {
  const ms = styleMods(ctx), { mult, batterDelta, pitcherDelta } = ms
  const env = ctx.env ?? NEUTRAL
  const bat = (k: BatRating) => ctx.batter.bat[k] + batterDelta
  const pit = (k: PitchRating) => ctx.pitcher.pitch![k] + pitcherDelta
  const pitches = (base: number) => Math.max(1, Math.round(base * mult('pitches')))

  // 1단계: 승부 결과
  let k = log5(ratingToOdds(100 - bat('contact'), LEAGUE.k), ratingToOdds((pit('stuff') + pit('velocity')) / 2, LEAGUE.k), LEAGUE.k) * mult('k') * env.k
  let bb = log5(ratingToOdds(bat('eye'), LEAGUE.bb), ratingToOdds(100 - pit('control'), LEAGUE.bb), LEAGUE.bb) * mult('bb') * env.bb
  const hbp = LEAGUE.hbp
  const inPlay = Math.min(0.95, (1 - k - bb - hbp) * mult('inPlay'))
  const scale = (1 - hbp - inPlay) / (k + bb)
  k *= scale; bb *= scale
  // 구속은 구위와 묶인 몫에 더해 삼진에 한 번 더 작게 얹는다. 늘어난 만큼은 인플레이에서 뺀다
  const heat = Math.min(k * Math.exp((pit('velocity') - 50) / 400), 1 - hbp - bb)
  const bip = inPlay + k - heat
  k = heat

  const first = draw(rng, { K: k, BB: bb, HBP: hbp, BIP: bip })
  if (first !== 'BIP') return { outcome: first, bbType: null, quality: null, pitches: pitches(PITCHES_BY_OUTCOME[first]) }

  // 타석 단위 계산: 옆바람 파울은 다시 친 것으로 본다(세 번째부터는 파울 없이)
  for (let i = 0; ; i++) { const r = resolveContact(ctx, ms, rng, pitches(PITCHES_BY_OUTCOME.BIP), undefined, i < 2); if (!r.foul) return r }
}


/** 인플레이가 된 뒤: 타구 종류 → 타구 질 → 결과. 투구 단위 엔진은 공이 지나간 칸(loc)으로 타구 종류와 질을 기울인다 */
/** 타구가 간 구역을 맡는 야수(들)의 수비력. 갭은 두 야수의 평균. 위치별 수비력이 없으면 팀 평균 */
function zoneDefense(ctx: PaContext, zone: Zone): number {
  if (!ctx.fielders) return ctx.defenseFielding
  const r = ZONE_FIELDERS[zone].flatMap(p => ctx.fielders![p] ?? [])
  return r.length ? r.reduce((a, x) => a + x, 0) / r.length : ctx.defenseFielding
}

export type ContactLoc = { typeMult: Record<BattedBallType, number>; qualityMult: Record<Quality, number>; lat?: number; lefty?: boolean }   // lat: 공이 지나간 칸의 몸쪽(+1)·바깥쪽(−1) 정도, lefty: 왼쪽 타석에 섰는가
/** 타구(종류·질)가 정해진 뒤의 결과 확률: 홈런, 안타(홈런 제외), 안타 가운데 장타, 장타 가운데 3루타. 구장·날씨·수비·컨택·주력이 들어 있다 */
const AVG_MEN: Men = Object.fromEntries(Object.keys(ALIGN).map(p => [p, AVG_MAN]))
/** 지금 수비 위치의 야수 능력(수비력은 위치별 값, 없으면 팀 평균) */
// 타석 안에서는 수비가 바뀌지 않는다: 수비 위치 객체(없으면 문맥)를 열쇠로 한 번만 만든다
const MEN_MEMO = new WeakMap<object, Men>()
function menOf(ctx: PaContext): Men {
  const key = ctx.fielders ?? ctx
  let m = MEN_MEMO.get(key)
  if (!m) MEN_MEMO.set(key, m = build(ctx))
  return m
}
const FIELD_POS = Object.keys(ALIGN) as Exclude<FieldPosition, 'C'>[]
function build(ctx: PaContext): Men {
  const men: Men = {}, st = ctx.fielderStats, fl = ctx.fielders
  for (const pos of FIELD_POS) { const s = st?.[pos]; men[pos] = { speed: s?.speed ?? 50, arm: s?.arm ?? 50, fielding: fl?.[pos] ?? ctx.defenseFielding, reach: s?.reach, up: s?.up, lag: s?.lag } }
  return men
}
/** 같은 타구의 물리 계산(수비·주루)은 한 번만: 경기 결과, 기대 아웃, 기대 결과가 같은 값을 쓴다. 실제 야수와 평균 야수를 따로 담는다 */
type Ext = { xbh: number; triple: number } | null
const PHYS_MEMO = new WeakMap<Ball, { realP?: number | null; realE?: Ext; avgP?: number | null; avgE?: Ext }>()
function contactOdds(ctx: PaContext, ms: ReturnType<typeof styleMods>, bbType: BattedBallType, quality: Quality, zm?: { hit: number; xbh: number; tri?: number }, defense = ctx.defenseFielding, surf?: { ball: Ball; zone: Zone }, avg = false, needExt = true): { hr: number; hit: number; xbh: number; triple: number } {
  const { mult, batterDelta } = ms
  const env = ctx.env ?? NEUTRAL
  const bat = (k: BatRating) => ctx.batter.bat[k] + batterDelta
  const longBall = Math.exp((bat('power') - 50) / 45)
  const cell = HIT_TABLE[bbType][quality]
  // 물리 엔진: 안타 여부는 야수가 그 타구에 닿는지로 정한다(포수 앞 구역은 옛 방식). 구역 안타 배수·수비력 배수·내야 안타 보정은 이 안에 들어 있다
  const wall = surf ? fenceAt(ctx.park ?? DEFAULT_PARK, surf.ball.sa).dist : 0
  let memo = surf ? PHYS_MEMO.get(surf.ball) : undefined
  if (surf && !memo) PHYS_MEMO.set(surf.ball, memo = {})
  const men = () => (avg ? AVG_MEN : menOf(ctx))
  const legs = batterLegs(ctx.batter, ctx.pitcher)
  const phys = !surf ? null : avg ? (memo!.avgP !== undefined ? memo!.avgP : (memo!.avgP = fieldHit(bbType, quality, surf.ball, surf.zone, men(), bat('speed'), wall, ctx.park, legs)))
    : (memo!.realP !== undefined ? memo!.realP : (memo!.realP = fieldHit(bbType, quality, surf.ball, surf.zone, men(), bat('speed'), wall, ctx.park, legs)))
  let hit = phys !== null ? phys * (1 + 0.0032 * (bat('contact') - 50)) * mult('hit') * env.hit
    : cell.hit * (zm?.hit ?? 1) * (1 - 0.003 * (defense - 50)) * (1 + 0.0032 * (bat('contact') - 50)) * mult('hit') * env.hit
  if (phys === null && bbType === 'GB' && (quality === 'weak' || quality === 'medium')) hit += (bat('speed') - 50) * 0.002 // 내야 안타
  // 물리 엔진: 장타(2루타·3루타)는 타자가 2루·3루까지 가는지(송구 대 주력)로 정한다. 포수 앞 구역은 옛 방식
  // 장타 계산은 필요할 때만(기대 아웃은 안타 확률만 쓴다)
  const ext = !surf || !needExt ? null : avg ? (memo!.avgE !== undefined ? memo!.avgE : (memo!.avgE = extraOdds(bbType, quality, surf.ball, surf.zone, men(), bat('speed'), wall, (ctx.park ?? DEFAULT_PARK).wallBounce, ctx.park, legs)))
    : (memo!.realE !== undefined ? memo!.realE : (memo!.realE = extraOdds(bbType, quality, surf.ball, surf.zone, men(), bat('speed'), wall, (ctx.park ?? DEFAULT_PARK).wallBounce, ctx.park, legs)))
  return { hr: cell.hr * longBall * hrMultiplier(ctx.weather) * mult('hr') * env.hr, hit, xbh: Math.min(1, (ext ? ext.xbh : cell.xbh * (zm?.xbh ?? 1)) * env.xbh * mult('xbh')), triple: Math.min(0.5, ext ? ext.triple : cell.triple * (zm?.tri ?? 1)) }
}

/** 평균 수비력(50)의 야수가 그 구역에서 처리했을 때 아웃이 될 확률(홈런 제외, 실책 전). 야수의 처리 성적을 기대 아웃과 견줄 때 쓴다 */
export function expectedOut(ctx: PaContext, ms: ReturnType<typeof styleMods>, bbType: BattedBallType, quality: Quality, zone: Zone, ball?: Ball): number {
  return 1 - Math.min(1, Math.max(0, contactOdds(ctx, ms, bbType, quality, zoneMods(bbType, zone), 50, ball && { ball, zone }, true, false).hit))
}

/** 타구 하나의 기대 결과: [홈런, 1루타, 2루타, 3루타] 확률. 나머지는 아웃 */
export function expectedContact(ctx: PaContext, ms: ReturnType<typeof styleMods>, bbType: BattedBallType, quality: Quality, ball?: Ball, zone?: Zone): [number, number, number, number] {
  const o = contactOdds(ctx, ms, bbType, quality, undefined, undefined, ball && zone ? { ball, zone } : undefined), hit = (1 - o.hr) * Math.min(1, Math.max(0, o.hit)), xbh = hit * o.xbh
  return [o.hr, hit - xbh, xbh * (1 - o.triple), xbh * o.triple]
}

/** 빠른 공은 강한 타구도 줄인다: 타구 질에서 구속의 몫(구위·무브먼트 평균의 몫이 1일 때). 능력치별 실점 효과를 종합 비중에 맞춘 값(npm run lab -- ratings) */
const VELO_QUALITY = 0.4

export function resolveContact(ctx: PaContext, ms: ReturnType<typeof styleMods>, rng: Rng, pitchCount: number, loc?: ContactLoc, allowFoul = true): PaResult {
  const { mult, batterDelta, pitcherDelta } = ms
  const env = ctx.env ?? NEUTRAL
  const bat = (k: BatRating) => ctx.batter.bat[k] + batterDelta
  const pit = (k: PitchRating) => ctx.pitcher.pitch![k] + pitcherDelta
  // 2단계: 타구 종류
  const bd = ctx.batter.dist, pd = ctx.pitcher.dist, ld = LEAGUE.dist, tm = loc?.typeMult
  const bbType = draw<BattedBallType>(rng, {
    GB: (bd.GB * pd.GB) / ld.GB * (tm?.GB ?? 1), LD: (bd.LD * pd.LD) / ld.LD * (tm?.LD ?? 1), FB: (bd.FB * pd.FB) / ld.FB * (tm?.FB ?? 1), PU: (bd.PU * pd.PU) / ld.PU * (tm?.PU ?? 1),
  })

  // 3단계: 타구 질
  // 파워는 강한 타구(안타)보다 홈런 쪽에 크게 건다
  const edge = Math.exp((bat('power') - 50) / 100 - ((pit('stuff') + pit('movement')) / 2 - 50) / 50 - VELO_QUALITY * (pit('velocity') - 50) / 50)
  const weakMult = mult('weak')
  let hardMult = mult('hard')
  if (ctx.batter.batStyles.s2 === 'guess' && ctx.guessTarget) hardMult *= ctx.guessTarget === ctx.pitcher.pitchStyles!.s1 ? 1.25 : 0.92
  const q = LEAGUE.quality
  const quality = draw(rng, {
    weak: (q.weak / edge) * weakMult * (loc?.qualityMult.weak ?? 1), medium: q.medium * (loc?.qualityMult.medium ?? 1), hard: q.hard * edge * hardMult * (loc?.qualityMult.hard ?? 1), barrel: q.barrel * edge * hardMult * (loc?.qualityMult.barrel ?? 1),
  })

  // 결과: 확률은 contactOdds에서 나오고, 여기서는 그 확률대로 굴린다(굴리는 순서는 늘 같다)
  const lefty = loc?.lefty ?? (ctx.batter.bats === 'L' || (ctx.batter.bats === 'S' && ctx.pitcher.throws !== 'L'))
  const dir = pickDir(ctx.batter.dist.pull, loc?.lat ?? 0, rng), zone = pickZone(bbType, dir, lefty, bat('contact'), rng)
  // 타구값(속도·발사각·좌우각)은 범주 안에서 뽑는다(난수는 경기 흐름에서 갈라 낸 것). 안타·장타 판정에는 환경 가감 전의 값(ev0)과 그 비행을 쓴다
  const park = ctx.park ?? DEFAULT_PARK, ball = drawBall(rngFromState(rng.getState() ^ 0x9e3779b9), bbType, quality, zone, bat('power'))
  ball.ev0 = ball.ev
  if (ball.la >= 8) {
    let f0 = flightIn(ball, ctx.weather, park)
    // 옆바람에 밀려 낙하 지점의 좌우각이 바뀐다. 파울 라인 밖으로 나가면 파울이다(투구 단위 엔진이 타석을 잇는다)
    const d = driftOf(ctx.weather, ball.sa, f0)
    if (Math.abs(d.ft) >= 0.5) {
      if ((d.sa < 0 || d.sa > 90) && allowFoul) return { outcome: 'OUT', bbType, quality, pitches: pitchCount, zone, dir, foul: true }
      ball.sa = Math.round(Math.max(0, Math.min(90, d.sa)) * 10) / 10; ball.drift = Math.round(d.ft)
      f0 = flightIn(ball, ctx.weather, park)
    }
    Object.defineProperty(ball, 'flight0', { value: f0, enumerable: false, writable: true }); ball.range0 = f0.range
  }
  const o = contactOdds(ctx, ms, bbType, quality, zoneMods(bbType, zone), zoneDefense(ctx, zone), { ball, zone })
  // 리그 환경·스타일의 홈런 배수(공인구, 레벨, 장타 성향)는 타구 속도 가감으로 옮긴다. 구장·날씨는 비행이 맡는다. 홈런은 비행이 담장을 넘는지로 정한다
  ball.ev = Math.round((ball.ev + carryShift(env.hr * mult('hr'))) * 10) / 10
  const fl = ball.la >= 8 ? flightIn(ball, ctx.weather, park) : null   // 비거리와 담장 판정이 같은 비행을 쓴다
  if (fl) ball.dist = landingDist(fl.range, zone)
  const res = (outcome: PaOutcome): PaResult => ({ outcome, bbType, quality, pitches: pitchCount, zone, dir, ball })
  if (fl && canHomer(zone) && homerOf(ball, fl, park)) return res('HR')
  if (rng.next() >= o.hit) return res('OUT')
  if (rng.next() >= o.xbh) return res('1B')
  return res(rng.next() < o.triple ? '3B' : '2B')
}
