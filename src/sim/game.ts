import { pick, type Rng } from './rng'
import { ELIGIBLE_SKILL, type BattedBallType, type FieldPosition, type PitcherStyles, type Player, type Position } from './types'
import { BATTER_STYLES, DEFENSE_RUN, PITCHER_STYLES } from './styles'
import type { GamePlan } from './plan'
import { resolvePa } from './pa'
import type { Weather } from './weather'
import type { Env } from './env'
import { clamp } from '../util'
import { keysOf } from '../util'

/** 1루 주자가 타석마다 2루를 훔치려 들 확률. 주력이 double만큼 오를 때마다 두 배가 된다 */
const STEAL = { base: 0.022, aggr: 0.1, double: 12, max: 0.33, speed: 50 }
/** 주자가 있는 타석마다 폭투·포일·보크가 나올 확률. 제구가 double만큼 낮을 때마다 두 배가 되고, pb는 포일(비자책) 몫 */
const WILD = { base: 0.024, double: 25, pb: 0.13 }

export type LineupSpot = { player: Player; position: Exclude<Position, 'P'> }
export type TeamGameSide = {
  teamId: string; lineup: LineupSpot[]; bench: Player[]; startingPitcher: Player; bullpen: Player[]; plan: GamePlan
}
export type GameInput = {
  home: TeamGameSide; away: TeamGameSide; weather: Weather; postseason: boolean; condition?: Record<string, number>; streak?: Record<string, number>
  consec?: Record<string, number>            // 투수가 오늘 전까지 이어 던진 일수. 없으면 0
  starterScale?: number                      // 선발의 투구 수 상한 배수. 없으면 1(메이저)
  running?: { speed: number }   // 그 리그의 보통 능력치(도루·체력·어깨의 기준). 없으면 메이저
  env?: Env                     // 리그 환경(레벨·시즌·구장). 없으면 중립
  innings?: number    // 정규 이닝(기본 9, 마이너 더블헤더 7)
  stopAfter?: number  // 이 이닝을 마치고 비로 멈춘다
  resume?: { inning: number; home: number; away: number; winner: string | null; loser: string | null } // 멈춘 곳부터 이어서
  boost?: { id: string; amount: number }   // 큰경기형: 이 선수의 능력치에 더한다
  exhibition?: boolean // 올스타 방식: 선발 2이닝·구원 1이닝씩 불펜 순서대로, 벤치 타자는 6회에 모두 교체
  /** 타석이 끝날 때 타자와 투수를 다쳤는지 묻는다(바꿀 선수가 있을 때만). true면 교체한다 */
  hurt?: (p: Player, pitching: boolean, pitches: number, inning: number, onBase: boolean) => boolean
}
export type BattingLine = {
  pa: number; ab: number; h: number; d: number; t: number; hr: number; r: number; rbi: number
  bb: number; hbp: number; k: number; sb: number; cs: number; sh: number; sf: number; ph: number
  // 세부 지표용(예전 저장에는 없다): 득점권 타수·안타, 좌투 상대 타수·안타, 타구 종류, 강한 타구, 병살
  rab?: number; rh?: number; lab?: number; lh?: number; gb?: number; ld?: number; fb?: number; hard?: number; gidp?: number
  e?: number   // 내 수비 실책
  ast?: number; sbA?: number; csA?: number   // 외야수 보살, 포수의 도루 허용·저지
}
export type PitchingLine = { outs: number; h: number; r: number; bb: number; k: number; hr: number; hbp: number; pitches: number; bf: number; w: number; l: number; sv: number; hld: number; cg: number; sho: number
  // lab·lh는 좌타자 상대, ir·irs는 물려받은 주자와 그중 홈인
  rab?: number; rh?: number; lab?: number; lh?: number; gb?: number; ld?: number; fb?: number; hard?: number; qs?: number; ir?: number; irs?: number
  ur?: number     // 비자책 실점(자책점 = r − ur)
  wp?: number }   // 폭투·포일·보크 횟수
export type GameResult = {
  homeRuns: number; awayRuns: number; innings: number
  batting: Record<string, BattingLine>; pitching: Record<string, PitchingLine>; fieldingChances: Record<string, number>
  walkOff: 'HR' | 'other' | null
  great: string[]   // 도박형의 호수비를 한 선수(한 번마다 하나)
  halted?: 'called' | 'suspended'  // 비: called는 그대로 끝, suspended는 나중에 이어서
  winnerId: string | null; loserId: string | null
}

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

type Side = {
  benchPh?: boolean
  mustPull?: boolean // 다친 투수: 다음 타자 전에 바꾼다
  rotated?: boolean // 올스타: 벤치를 이미 내보냈다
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

const BAT_FORM = ['contact', 'power', 'eye'], PITCH_FORM = ['velocity', 'stuff', 'movement', 'control']

/** 그날 컨디션은 모든 능력치에, 타격감·투구감(streak)은 타자의 타격 또는 투수의 투구에만 더한다. */
export function withForm(p: Player, cond: Record<string, number> | undefined, streak?: Record<string, number>): Player {
  const d = cond?.[p.id] ?? 0, s = streak?.[p.id] ?? 0
  if (!d && !s) return p
  const adj = <K extends string>(r: Record<K, number>, keys: string[]) =>
    Object.fromEntries(Object.entries(r).map(([k, v]) => [k, clamp((v as number) + d + (keys.includes(k) ? s : 0), 1, 99)])) as Record<K, number>
  const pitcher = p.position === 'P'
  return { ...p, bat: adj(p.bat, pitcher ? [] : BAT_FORM), pitch: p.pitch && adj(p.pitch, pitcher ? PITCH_FORM : []) }
}

export function simulateGame(input: GameInput, rng: Rng): GameResult {
  const batting: Record<string, BattingLine> = {}
  const pitching: Record<string, PitchingLine> = {}
  const fieldingChances: Record<string, number> = {}
  const great: string[] = []
  const bl = (p: Player) => (batting[p.id] ??= { pa: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, r: 0, rbi: 0, bb: 0, hbp: 0, k: 0, sb: 0, cs: 0, sh: 0, sf: 0, ph: 0 })
  const pl = (p: Player) => (pitching[p.id] ??= { outs: 0, h: 0, r: 0, bb: 0, k: 0, hr: 0, hbp: 0, pitches: 0, bf: 0, w: 0, l: 0, sv: 0, hld: 0, cg: 0, sho: 0 })

  const makeSide = (s: TeamGameSide): Side => {
    const c = (p: Player) => withForm(p, input.condition, input.streak)
    const starter = c(s.startingPitcher)
    pl(starter)
    return {
      plan: s.plan, order: s.lineup.map(x => c(x.player)), positions: s.lineup.map(x => x.position),
      bench: s.bench.map(c), bullpen: s.bullpen.map(c), pitcher: starter, isStarter: true,
      pitcherPitches: 0, pitcherRuns: 0, runs: 0, used: [{ p: starter, lead: 0, runners: 0, leftAhead: false }],
    }
  }
  const home = makeSide(input.home), away = makeSide(input.away)
  const batIdx = new Map<Side, number>([[home, 0], [away, 0]])
  const faced = new Map<string, number>()
  const charged = new Map<string, Player>() // 주자 id → 그 주자를 내보낸 투수
  const usedPitchers = new Set<string>([home.pitcher.id, away.pitcher.id])
  const s1Keys = keysOf(PITCHER_STYLES.s1)
  const guess = new Map<string, PitcherStyles['s1']>()
  for (const p of [...home.order, ...home.bench, ...away.order, ...away.bench])
    if (p.batStyles.s2 === 'guess') guess.set(p.id, pick(rng, s1Keys))

  const reg = input.innings ?? 9, early = 9 - reg // 작전·투수 교체의 이닝 기준은 9이닝 경기에 맞춰져 있다
  let inning = 1
  let halted: GameResult['halted']
  let gameOver = false
  let walkOffKind: GameResult['walkOff'] = null
  let homerPlay = false // 끝내기 홈런이면 나머지 주자 득점도 인정
  let winner: string | null = null, loser: string | null = null // 마지막으로 앞선 시점의 투수 id
  if (input.resume) {
    const r = input.resume
    inning = r.inning + 1; home.runs = r.home; away.runs = r.away; winner = r.winner; loser = r.loser
  }
  // 이어하기의 승패투수는 이번에 안 나왔을 수 있다. 그때는 줄을 만들지 않고 winnerId·loserId로만 알린다(줄이 있으면 출전이다)
  const credit = (id: string, k: 'w' | 'l') => { const line = pitching[id]; if (line) line[k] = 1 }

  // 체력·어깨는 그 리그의 보통 능력치를 메이저의 50에 맞춰 본다
  const shift = 50 - (input.running?.speed ?? 50)
  const level = (rating: number) => clamp(rating + shift, 0, 100)
  const legs = (rating: number) => clamp(rating + shift * 0.6, 0, 100) // 체력은 덜 맞춘다: 마이너 선발 이닝이 늘지 않게
  const starterScale = input.starterScale ?? 1
  const pitchLimit = (s: Side) =>
    s.isStarter ? Math.min(s.plan.starterPitchLimit, 110, 50 + legs(s.pitcher.pitch!.stamina) * 0.9) * starterScale : 30
  /** 쌩쌩한 투구 수를 넘긴 만큼 구속·구위·무브먼트·제구가 떨어진다 */
  const tired = (s: Side) => {
    const st = legs(s.pitcher.pitch!.stamina)
    const fresh = s.isStarter ? (40 + st * 0.9) * starterScale : 10 + st * 0.3
    return Math.max(0, s.pitcherPitches - fresh) * 0.4
  }

  const consec = (p: Player) => input.consec?.[p.id] ?? 0
  const worn = (p: Player) => WORN[Math.min(consec(p), 2)]

  function changePitcher(f: Side, lead: number, ahead: number, runners: number) {
    if (input.exhibition) {
      const next = pl(f.pitcher).outs >= (f.isStarter ? 6 : 3) || f.mustPull ? f.bullpen.find(p => !usedPitchers.has(p.id)) : undefined
      if (next) bringIn(f, next, ahead, runners)
      return
    }
    const needsChange = f.mustPull || f.pitcherPitches >= pitchLimit(f) || (f.isStarter && f.pitcherRuns >= f.plan.starterRunLimit)
    if (!needsChange) return
    const avail = (id: string | null) => (id ? f.bullpen.find(p => p.id === id && !usedPitchers.has(p.id)) : undefined)
    /** 3일째인 투수는 3점 차 이내의 필승조·마무리만 낸다. 필승조는 이틀째인 투수보다 쉰 투수가 먼저다 */
    const choose = (ids: string[], late = false) => {
      const c = ids.map(avail).filter((p): p is Player => !!p && (consec(p) < 2 || (late && Math.abs(lead) <= 3)))
      return (late ? c.find(p => !consec(p)) : undefined) ?? c[0]
    }
    let next: Player | undefined
    if (inning >= reg && lead > 0 && lead <= 3) next = avail(f.plan.closerId)
    if (!next && (inning === reg - 2 || inning === reg - 1) && lead > 0) next = choose(f.plan.setupIds, true)
    if (!next && f.isStarter && inning <= 5 - early) next = choose(f.plan.longReliefIds)
    if (!next) next = choose(f.plan.bullpenOrder.filter(id => id !== f.plan.closerId))
    if (!next) next = f.bullpen.find(p => !usedPitchers.has(p.id))
    if (!next) return // 남은 투수가 없으면 현재 투수가 계속 던진다
    bringIn(f, next, ahead, runners)
  }

  function bringIn(f: Side, next: Player, ahead: number, runners: number) {
    f.used.at(-1)!.leftAhead = ahead > 0
    f.used.push({ p: next, lead: ahead, runners, leftAhead: false })
    usedPitchers.add(next.id)
    pl(next)
    f.mustPull = false
    Object.assign(f, { pitcher: next, isStarter: false, pitcherPitches: 0, pitcherRuns: 0 })
  }

  function playHalf(b: Side, f: Side, isBottom: boolean) {
    let outs = 0
    const bases: (Player | null)[] = [null, null, null]
    let onMound = f.pitcher // 주자를 두고 올라온 투수를 가려낸다
    // 비자책 판정: 실책으로 나간 주자, 실책 때의 득점, 실책이 없었으면 끝났을 뒤의 득점
    const onError = new Set<string>()
    let errs = 0, errorPlay = false
    const diff = () => b.runs - f.runs
    const walkOff = () => isBottom && inning >= reg && home.runs > away.runs

    // 세이브 상황 9회 이후: 지치지 않았어도 마무리 투입
    const lead0 = f.runs - b.runs
    const closer = !input.exhibition && inning >= reg && lead0 >= 1 && lead0 <= 3 && f.plan.closerId
      ? f.bullpen.find(p => p.id === f.plan.closerId && !usedPitchers.has(p.id)) : undefined
    if (closer) bringIn(f, closer, lead0, inning > reg ? 1 : 0)

    // 올스타: 6회에 벤치가 모두 주전과 바뀐다. 같은 포지션, 그 자리를 볼 수 있는 곳, 아무 자리 순
    if (input.exhibition && !b.rotated && inning >= 6) {
      b.rotated = true
      const starters = new Set(b.order)
      for (const p of b.bench) {
        const open = b.order.map((x, i) => (starters.has(x) ? i : -1)).filter(i => i >= 0)
        const at = open.find(i => b.positions[i] === p.position) ?? open.find(i => canPlayAt(p, b.positions[i])) ?? open[0]
        if (at === undefined) break
        b.order[at] = p
        bl(p)
      }
      b.bench = []
    }

    if (inning > reg && !input.postseason) {
      const prev = (batIdx.get(b)! + 8) % 9
      bases[1] = b.order[prev] // 연장 자동 주자: 직전 타순 타자
      charged.set(bases[1].id, f.pitcher)
      onError.add(bases[1].id) // 자동 주자의 득점은 실점이지만 자책점이 아니다
    }

    const score = (runner: Player, batter: Player | null) => {
      if (gameOver && !homerPlay) return // 끝내기 뒤 추가 득점 없음
      b.runs++
      const resp = chargedPitcher(charged, runner, f.pitcher)
      if (resp.id === f.pitcher.id) f.pitcherRuns++
      else bump(pl(f.pitcher), 'irs')
      bl(runner).r++
      if (batter) bl(batter).rbi++
      pl(resp).r++
      if (errorPlay || onError.has(runner.id) || outs + errs >= 3) bump(pl(resp), 'ur')
      if (diff() === 0) winner = loser = null
      else if (diff() === 1) { winner = b.pitcher.id; loser = resp.id } // 이 점수로 앞섰다
      if (walkOff() && !gameOver) { gameOver = true; walkOffKind = homerPlay ? 'HR' : 'other' }
    }
    const s2Mod = (p: Player, key: 'steal' | 'tactic' | 'advance' | 'dp') => BATTER_STYLES.s2[p.batStyles.s2].pa?.[key] ?? 1
    const adv = (base: number, runner: Player, extra = 1) => clamp((base + (runner.bat.speed - 50) * 0.004) * s2Mod(runner, 'advance') * extra, 0, 0.98)
    const defenseRun = (p: Player) => DEFENSE_RUN[p.batStyles.s5 ?? 'balanced']
    /** 안타 때의 추가 진루. 도박형만 잡혀 죽을 수 있다 */
    const outfielder = () => f.order[f.positions.indexOf(pick(rng, ['LF', 'CF', 'RF'] as const))]
    const armOf = (p: Player | undefined) => (p ? level(p.bat.arm) - 50 : 0)
    const extra = (base: number, runner: Player, of: Player | undefined): 'go' | 'stay' | 'out' => {
      const style = defenseRun(runner)
      const p = clamp(adv(base, runner) + (style?.extraBase ?? 0) - armOf(of) * 0.004, 0, 0.98)
      const u = rng.next()
      const nailed = (): 'out' => { if (of) bump(bl(of), 'ast'); return 'out' }
      // 뛰어도 외야수의 송구에 잡힐 수 있다
      if (u < p) return !gameOver && rng.next() < clamp(0.015 + armOf(of) * 0.001, 0, 0.06) ? nailed() : 'go'
      if (!style?.thrownOut || gameOver) return 'stay'
      const out = Math.max(style.minOut, style.thrownOut - (runner.bat.speed - 50) * style.outPerSpeed)
      return u >= 1 - Math.min(1 - p, out) ? nailed() : 'stay'
    }
    const stealSuccess = (runner: Player) => {
      const catcher: Player | undefined = f.order[f.positions.indexOf('C')]
      const safe = rng.next() < clamp(0.78 + (runner.bat.speed - (catcher?.bat.arm ?? 50)) * 0.006, 0.5, 0.95)
      if (catcher) bump(bl(catcher), safe ? 'sbA' : 'csA')
      return safe
    }
    const recordOut = (n = 1) => { outs += n; pl(f.pitcher).outs += n }
    /** 루상의 주자를 바꾼다. 실점 책임과 비자책 표시를 넘겨받는다 */
    const takeBase = (bi: number, next: Player) => {
      const runner = bases[bi]!
      bases[bi] = next
      charged.set(next.id, chargedPitcher(charged, runner, f.pitcher))
      if (onError.has(runner.id)) onError.add(next.id); else onError.delete(next.id)
    }
    const injuries = (batter: Player, idx: number, pitches: number) => {
      if (!input.hurt || gameOver) return
      if (!f.mustPull && f.bullpen.some(p => !usedPitchers.has(p.id)) && input.hurt(f.pitcher, true, pitches, inning, false)) f.mustPull = true
      const sub = b.bench.find(p => canPlayAt(p, b.positions[idx]))
      if (!sub) return
      const bi = bases.findIndex(r => r?.id === batter.id)
      if (!input.hurt(batter, false, 0, inning, bi >= 0)) return
      b.order[idx] = sub; b.bench = b.bench.filter(p => p !== sub)
      bl(sub) // 타석이 없어도 출전 기록에 잡히게
      if (bi >= 0) takeBase(bi, sub)
    }

    while (outs < 3 && !gameOver) {
      const idx = batIdx.get(b)!
      const lead = f.runs - b.runs
      changePitcher(f, lead, -diff(), bases.filter(Boolean).length)

      const pinchOk = inning + early >= b.plan.pinch.fromInning && Math.abs(diff()) <= b.plan.pinch.maxRunDiff
      // 대타
      if (pinchOk) {
        const cur = b.order[idx]
        const hitters = b.plan.pinch.hitterIds.map(id => b.bench.find(p => p.id === id)).filter((p): p is Player => !!p && canPlayAt(p, b.positions[idx]))
        let ph = hitters.find(p => avgBat(p) >= avgBat(cur) + 8)
        // 벤치에도 타석이 돌아가게, 6~9번 가운데 가장 약한 타자 때는 비슷한 선수 중 하나를 돌아가며 낸다
        if (!ph && !b.benchPh && idx >= 5 && avgBat(cur) <= Math.min(...b.order.slice(5).map(avgBat))) {
          const near = hitters.filter(p => avgBat(p) >= avgBat(cur) - PINCH_MARGIN)
          if (near.length) { ph = pick(rng, near); b.benchPh = true }
        }
        if (ph) { b.order[idx] = ph; bl(ph).ph++; b.bench = b.bench.filter(p => p !== ph) }
        // 대주자
        for (const bi of [1, 2]) {
          const runner = bases[bi]
          if (!runner) continue
          const pr = b.plan.pinch.runnerIds.map(id => b.bench.find(p => p.id === id)).find(p => p && p.bat.speed >= runner.bat.speed + 15)
          if (!pr) continue
          takeBase(bi, pr)
          const slot = b.order.indexOf(runner)
          if (slot >= 0) b.order[slot] = pr
          b.bench = b.bench.filter(p => p !== pr)
          bl(pr) // 타석이 없어도 출전 기록(경기 수·피로)에 잡히게
        }
      }
      // 대수비
      if (inning + early >= f.plan.pinch.fromInning && lead > 0 && lead <= f.plan.pinch.maxRunDiff) {
        for (const sub of f.plan.pinch.defenseSubs) {
          const slot = f.order.findIndex(p => p.id === sub.outId)
          const inP = f.bench.find(p => p.id === sub.inId)
          if (slot >= 0 && inP && canPlayAt(inP, f.positions[slot])) { f.order[slot] = inP; f.bench = f.bench.filter(p => p !== inP); bl(inP) }
        }
      }

      const batter = b.order[idx]
      onError.delete(batter.id)
      if (f.pitcher !== onMound) { bump(pl(f.pitcher), 'ir', bases.filter(Boolean).length); onMound = f.pitcher }
      const lateClose = inning >= reg - 2 && Math.abs(diff()) <= 2

      // 도루
      if (bases[0] && !bases[1]) {
        const runner = bases[0]
        const eager = 2 ** ((runner.bat.speed - (input.running?.speed ?? STEAL.speed)) / STEAL.double) * s2Mod(runner, 'steal') * (BATTER_STYLES.s5[runner.batStyles.s5 ?? 'balanced'].pa?.steal ?? 1)
        const sb = input.env?.sb ?? 1
        const attempt = Math.min(STEAL.max, (STEAL.base + (b.plan.stealAggression / 100) * STEAL.aggr) * eager * sb)
        if (rng.next() < attempt) {
          bases[0] = null
          if (stealSuccess(runner)) { bases[1] = runner; bl(runner).sb++ } else { bl(runner).cs++; recordOut() }
          if (outs >= 3) break
        }
      }

      // 폭투·포일·보크: 주자가 한 베이스씩 나간다. 포일로 나간 주자의 득점은 비자책이다
      if (bases.some(Boolean) && rng.next() < WILD.base * 2 ** ((50 - f.pitcher.pitch!.control) / WILD.double) * (input.env?.wp ?? 1)) {
        const passed = rng.next() < WILD.pb
        bump(pl(f.pitcher), 'wp')
        if (bases[2]) { const r = bases[2]; bases[2] = null; if (passed) onError.add(r.id); score(r, null) }
        if (bases[1]) { if (passed) onError.add(bases[1].id); bases[2] = bases[1]; bases[1] = null }
        if (bases[0]) { if (passed) onError.add(bases[0].id); bases[1] = bases[0]; bases[0] = null }
        if (gameOver) break
      }

      // 번트
      const buntPolicyOn = b.plan.buntPolicy === 'aggressive' || (b.plan.buntPolicy === 'lateClose' && lateClose)
      if (buntPolicyOn && outs < 2 && bases[0] && !bases[2] &&
        (b.plan.buntBatterIds.includes(batter.id) || avgBat(batter) < 40)) {
        const succ = Math.min(0.9, 0.7 * s2Mod(batter, 'tactic'))
        const u = rng.next()
        const line = bl(batter)
        line.pa++; pl(f.pitcher).bf++; pl(f.pitcher).pitches += 2; f.pitcherPitches += 2
        if (u < succ) {
          line.sh++; recordOut()
          if (bases[1]) { bases[2] = bases[1] }
          bases[1] = bases[0]; bases[0] = null
        } else if (u < succ + (1 - succ) * 0.833) {
          line.ab++; recordOut()
        } else {
          line.ab++; bases[0] = null; recordOut(2)
        }
        injuries(batter, idx, 2)
        batIdx.set(b, (idx + 1) % 9)
        continue
      }

      // 히트앤드런
      const hitAndRun = !!bases[0] && !bases[1] && !bases[2] && outs < 2 && batter.bat.contact >= 55 &&
        rng.next() < (b.plan.hitAndRunAggression / 100) * 0.15

      // 타석
      const clutch = !!(bases[1] || bases[2]) || lateClose
      const key = `${f.pitcher.id}|${batter.id}`
      const timesFaced = (faced.get(key) ?? 0) + 1
      faced.set(key, timesFaced)
      const defense = f.order.map((p, i) => effectiveFielding(p, f.positions[i])).filter((_, i) => f.positions[i] !== 'DH')
      const res = resolvePa({
        batter, pitcher: f.pitcher, defenseFielding: defense.reduce((a, x) => a + x, 0) / defense.length,
        weather: input.weather, clutch, timesFaced, guessTarget: guess.get(batter.id) ?? null, postseason: input.postseason, env: input.env,
        batterBoost: input.boost?.id === batter.id ? input.boost.amount : 0, pitcherBoost: (input.boost?.id === f.pitcher.id ? input.boost.amount : 0) - tired(f) - worn(f.pitcher),
      }, rng)

      const line = bl(batter), pline = pl(f.pitcher)
      const risp = !!(bases[1] || bases[2]), ab0 = line.ab, h0 = line.h
      const leftArm = f.pitcher.throws === 'L', leftBat = batter.bats === 'L' || (batter.bats === 'S' && !leftArm)
      if (res.bbType && res.bbType !== 'PU') for (const l of [line, pline]) bump(l, res.bbType === 'GB' ? 'gb' : res.bbType === 'LD' ? 'ld' : 'fb')
      if (res.quality === 'hard' || res.quality === 'barrel') for (const l of [line, pline]) bump(l, 'hard')
      line.pa++; pline.bf++; pline.pitches += res.pitches; f.pitcherPitches += res.pitches
      const b3 = clutch ? BATTER_STYLES.s3[batter.batStyles.s3].clutch : undefined
      const p3 = clutch ? PITCHER_STYLES.s3[f.pitcher.pitchStyles!.s3].clutch : undefined

      // 도박형·안정형 야수에게 간 타구는 결과가 바뀔 수 있다. 그런 야수가 없으면 난수를 더 뽑지 않는다
      let outcome: typeof res.outcome | 'E' = res.outcome, ballAt: FieldPosition | undefined, robbed = false
      if (res.bbType && outcome !== 'HR' && f.order.some((p, i) => f.positions[i] !== 'DH' && defenseRun(p))) {
        ballAt = pickWeighted(res.bbType)
        const i = f.positions.indexOf(ballAt), man = f.order[i], style = man && defenseRun(man)
        if (style && outcome !== 'OUT') {
          const reach = style.catch && Math.max(0, style.catch + (effectiveFielding(man, ballAt) - 50) * style.catchPerFielding)
          if (reach && rng.next() < reach) { outcome = 'OUT'; robbed = true; great.push(man.id) }
          else if (style.stretch && outcome !== '3B' && rng.next() < style.stretch) outcome = outcome === '1B' ? '2B' : '3B'
          else if (style.cut && outcome !== '1B' && rng.next() < style.cut) outcome = outcome === '3B' ? '2B' : '1B'
        } else if (style?.drop && rng.next() < style.drop) outcome = 'E'
      }

      let fielder: Player | undefined
      if (outcome === 'OUT' || outcome === 'E') {
        ballAt ??= pickWeighted(res.bbType!)
        fielder = f.order[f.positions.indexOf(ballAt)]
        if (fielder) {
          fieldingChances[fielder.id] = (fieldingChances[fielder.id] ?? 0) + 1
          if (outcome === 'OUT' && !robbed && rng.next() < errorChance(effectiveFielding(fielder, ballAt as Exclude<Position, 'P'>)) * (input.env?.err ?? 1)) outcome = 'E'
        }
      }

      switch (outcome) {
        case 'K': {
          line.ab++; line.k++; pline.k++; recordOut()
          if (hitAndRun && outs < 3 && bases[0]) {
            const runner = bases[0]; bases[0] = null
            if (stealSuccess(runner)) { bases[1] = runner; bl(runner).sb++ } else { bl(runner).cs++; recordOut() }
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
          homerPlay = true
          for (const r of bases) if (r) score(r, batter)
          bases.fill(null)
          charged.set(batter.id, f.pitcher) // 앞 타석의 출루 기록이 남아 있으면 이전 투수에게 실점이 간다
          score(batter, batter)
          homerPlay = false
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
            const go = hitAndRun ? 'go' : extra(0.45, r1, outfielder())
            if (go === 'go') score(r1, batter); else if (go === 'stay') bases[2] = r1; else recordOut()
          }
          bases[1] = batter
          charged.set(batter.id, f.pitcher)
          break
        }
        case '1B': {
          line.ab++; line.h++; pline.h++
          const [r1, r2, r3] = bases
          bases.fill(null)
          const of = outfielder()
          if (r3) score(r3, batter)
          if (r2) {
            const go = extra(0.62, r2, of)
            if (go === 'go') score(r2, batter); else if (go === 'stay') bases[2] = r2; else recordOut()
          }
          if (r1 && outs < 3) { // 앞 주자가 세 번째 아웃이면 끝
            const go = bases[2] ? 'stay' : hitAndRun ? 'go' : extra(0.3, r1, of)
            if (go === 'go') bases[2] = r1; else if (go === 'stay') bases[1] = r1; else recordOut()
          }
          bases[0] = batter
          charged.set(batter.id, f.pitcher)
          break
        }
        case 'E': { // 타자는 1루, 주자는 한 베이스씩. 안타도 타점도 아니다
          line.ab++; errs++; errorPlay = true
          if (fielder) bump(bl(fielder), 'e')
          const [r1, r2, r3] = bases
          if (r3) score(r3, null)
          bases.splice(0, 3, batter, r1, r2)
          charged.set(batter.id, f.pitcher); onError.add(batter.id)
          errorPlay = false
          break
        }
        case 'OUT': {
          const before = outs
          if (res.bbType === 'FB' && bases[2] && before < 2 &&
            rng.next() < clamp((0.7 + (bases[2].bat.speed - 50) * 0.004 - armOf(outfielder()) * 0.005) * (b3?.sacFly ?? 1), 0, 0.98)) {
            line.sf++; recordOut()
            const r3 = bases[2]; bases[2] = null
            score(r3, batter)
            break
          }
          line.ab++
          if (res.bbType === 'GB' && bases[0] && before < 2 && !hitAndRun) {
            const keystone = f.order.filter((_, i) => f.positions[i] === '2B' || f.positions[i] === 'SS')
            const turn = 1 + keystone.reduce((a, p) => a + armOf(p), 0) / (keystone.length || 1) * 0.006
            const dpP = 0.35 * turn * s2Mod(batter, 'dp') * (b3?.dp ?? 1) * (p3?.dp ?? 1) * (1 - (batter.bat.speed - 50) * 0.006)
            if (rng.next() < dpP) {
              bases[0] = null; recordOut(2); bump(line, 'gidp')
              if (outs < 3) {
                if (bases[2]) { const r3 = bases[2]; bases[2] = null; score(r3, null) }
                if (bases[1]) { bases[2] = bases[1]; bases[1] = null }
              }
              break
            }
          }
          recordOut()
          if (outs < 3 && res.bbType === 'GB') {
            const moved = advanceOnGroundOut(bases, rng, r => adv(0.5, r, b3?.advance ?? 1))
            bases.splice(0, 3, ...moved.bases)
            for (const r of moved.scored) score(r, batter)
          }
          // 뜬공 태그업: 2루 주자 3루 진루
          if (outs < 3 && res.bbType === 'FB' && bases[1] && !bases[2]) {
            const go = extra(0.3, bases[1], outfielder())
            if (go === 'go') bases[2] = bases[1]
            if (go !== 'stay') bases[1] = null
            if (go === 'out') recordOut()
          }
          break
        }
      }
      for (const [l, lefty] of [[line, leftArm], [pline, leftBat]] as const) {
        const ab = line.ab - ab0, h = line.h - h0
        if (risp) { bump(l, 'rab', ab); bump(l, 'rh', h) }
        if (lefty) { bump(l, 'lab', ab); bump(l, 'lh', h) }
      }
      injuries(batter, idx, res.pitches)
      batIdx.set(b, (idx + 1) % 9)
    }
  }

  /** MLB 기록 규칙의 승·패·세이브·홀드·완투·완봉. 블론세이브는 적지 않는다 */
  function decide(s: Side, other: Side) {
    const starter = s.used[0].p, last = s.used.at(-1)!
    if (pl(starter).outs >= 18 && earnedRuns(pl(starter)) <= 3) pl(starter).qs = 1
    if (s.used.length === 1 && !input.resume) { pl(starter).cg = 1; if (other.runs === 0) pl(starter).sho = 1 }
    if (s.runs < other.runs) { credit(loser!, 'l'); return }
    // 선발은 5이닝(7이닝 경기는 4이닝)을 채워야 승리. 못 채우면 가장 오래 던진 구원 투수
    const won = winner === starter.id && pl(starter).outs < (reg === 9 ? 15 : 12) && s.used.length > 1
      ? s.used.slice(1).reduce((a, x) => (pl(x.p).outs > pl(a.p).outs ? x : a)).p.id : winner!
    winner = won
    credit(won, 'w')
    const close = (x: Side['used'][number]) => x.lead > 0 && (x.lead <= 3 || x.lead <= x.runners + 2)
    for (const x of s.used.slice(1)) {
      const l = pl(x.p)
      if (x.p.id === won || l.outs === 0) continue
      if (x === last) { if (x.lead > 0 && ((x.lead <= 3 && l.outs >= 3) || x.lead <= x.runners + 2 || l.outs >= 9)) l.sv = 1 }
      else if (close(x) && x.leftAhead) l.hld = 1
    }
  }

  function pickWeighted(t: BattedBallType): FieldPosition {
    const w = CHANCE_WEIGHTS[t]
    const entries = Object.entries(w) as [FieldPosition, number][]
    let x = rng.next() * entries.reduce((a, [, v]) => a + v, 0)
    for (const [k, v] of entries) if ((x -= v) < 0) return k
    return entries[entries.length - 1][0]
  }

  while (!gameOver) {
    playHalf(away, home, false)
    if (!(inning >= reg && home.runs > away.runs)) playHalf(home, away, true)
    if (inning >= reg && home.runs !== away.runs) break
    if (inning === input.stopAfter) { halted = inning >= 5 && home.runs !== away.runs ? 'called' : 'suspended'; break }
    inning++
  }

  if (halted !== 'suspended') { decide(home, away); decide(away, home) }
  return { homeRuns: home.runs, awayRuns: away.runs, innings: inning, batting, pitching, fieldingChances, great, walkOff: walkOffKind, ...(halted && { halted }), winnerId: winner, loserId: loser }
}
