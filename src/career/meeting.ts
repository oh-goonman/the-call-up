import { clamp } from '../util'
import { TEAMS } from '../data/teams'
import type { Position } from '../sim/types'
import { postMinutes } from './minutes'
import { metricsOf } from './front-shift'
import { expectedPcts } from './manager-review'
import { payrollRoom } from './market'
import { perfBonus } from './perf'
import { overall } from './overall'
import { coachOf, frontOf, type CoachStyle, type FrontStyle } from './staff'
import { clubKey, type World } from './world'

/**
 * 월간 5자 회의(감독·코치·메디컬·프런트·분석팀). 매달 13개 안건을 모두 다룬다. 안건마다 팀 상태로 판정(상태)하고, 결정권자가 방침을 정한다.
 * 30개 구단이 같은 함수로 계산한다. 인물별 의견 문장과 회의록은 내 구단만 만든다(D-4b).
 */
export const AGENDAS = ['goal', 'slump', 'hot', 'balance', 'boost', 'generation', 'winNow', 'rebuild', 'tactics', 'develop', 'fatigue', 'injury', 'finance'] as const
export type AgendaId = typeof AGENDAS[number]
export const AGENDA_KO: Record<AgendaId, string> = { goal: '시즌 목표', slump: '팀 전체 부진', hot: '팀 전체 호조', balance: '투타 불균형', boost: '전력 보강', generation: '세대교체',
  winNow: '윈나우', rebuild: '리빌딩', tactics: '팀 전술 변경', develop: '육성 방향', fatigue: '체력 관리', injury: '부상 관리', finance: '재정 조정' }
export type Decider = 'front' | 'manager' | 'coach' | 'medical' | 'manager+coach' | 'coach+front' | 'manager+coach+medical' | 'medical+manager'
/** state가 'none'이면 이 안건은 해당 없음이고 방침은 현 상태 유지다. note는 해당 없는 까닭(회의록에 남는 구간) */
export type Ruling = { state: string; by: Decider; policy: string; arg?: string; note?: string }
export type Rulings = Record<AgendaId, Ruling>
type Snap = { w: number; l: number; rs: number; ra: number }
/** 구단 방침. 다음 회의까지 유효하다. snap은 그 회의 때의 순위표(다음 회의의 '최근 한 달'을 재는 기준) */
export type Policy = { year: number; day: number; snap: Snap; rulings: Rulings; winter?: true }

/** 판정에 쓰는 팀 상태 */
export type TeamState = {
  expect: number; pct: number; pyth: number          // 전력 기대 승률, 올 시즌 승률, 득실로 본 승률
  recent: number | null                              // 지난 회의 이후 승률(10경기 미만이면 null)
  runRank: number; raRank: number                    // 득점 순위, 실점 순위(1이 최고, 30개 구단)
  batZ: number; armZ: number                         // 타선·투수진 전력의 리그 표준 점수
  weakPos: { pos: Position; gap: number } | null     // 가장 약한 야수 자리와 리그 평균 대비 차이
  coreAge: number; young: number; farm: number
  fatigue: number; hurt: number                      // 메이저 평균 피로, 부상자 비율
  payRatio: number; room: number
  style: FrontStyle; games: number
  coach?: CoachStyle                                 // 그 구단 코치의 성향(체력·육성 안건에 쓴다)
}
const none = (by: Decider, note: string): Ruling => ({ state: 'none', by, policy: 'keep', note })
const LEAN: Partial<Record<FrontStyle, number>> = { winNow: 1, bigMarket: 0.5, rebuild: -1, develop: -0.5, smallMarket: -0.3 }

/** 팀 상태 → 13개 안건(시즌 목표와 12개) 판정. 같은 입력이면 같은 결과 */
export function rule(s: TeamState): Rulings {
  const flow = s.recent === null ? 0 : s.recent - s.expect
  const luck = s.pct - s.pyth                      // 양수 = 득실에 비해 승수가 많다(운이 좋음)
  const shift = s.coach?.intensity === 'hard' ? 1 : s.coach?.intensity === 'soft' ? -1 : 0   // 강훈련형 코치는 피로를 더 참고 유연형은 일찍 걱정한다
  const worn = s.fatigue >= 8 + shift, hurtOn = s.hurt >= 0.08
  const tired = worn || hurtOn   // 부진의 원인을 볼 때는 둘을 함께 본다   // 메이저 평균 피로 8 이상(상위 15%쯤)이거나 부상자 8% 이상
  const weakSide = s.batZ <= s.armZ ? 'bats' : 'arms', weakZ = Math.min(s.batZ, s.armZ)

  const goal = s.expect >= 0.56 ? 'title' : s.expect >= 0.5 ? 'playoff' : s.expect >= 0.44 ? 'mid' : 'rebuild'
  // 부진·호조는 같은 지표(기대 대비 최근 승률) 하나로 판정해 동시에 켜지지 않는다
  const slumpOn = flow <= -0.1, hotOn = flow >= 0.1
  const slumpCause = s.expect < 0.47 ? 'roster' : tired ? 'condition' : luck <= -0.04 ? 'luck' : s.young >= 11 ? 'skill' : 'tactics'
  const calm = s.recent === null ? 'early' : 'even' // 해당 없을 때: 판단할 경기가 적거나, 기대만큼 흘러간다
  const slump: Ruling = !slumpOn ? none('manager', hotOn ? 'hot' : calm) : {
    state: flow <= -0.15 ? 'severe' : 'on', arg: slumpCause,
    by: slumpCause === 'roster' ? 'front' : slumpCause === 'condition' ? 'manager+coach+medical' : slumpCause === 'skill' ? 'coach' : 'manager',
    policy: { roster: 'reinforce', condition: 'rest', skill: 'coaching', tactics: 'lineup', luck: 'hold' }[slumpCause] ?? 'keep' }
  const hot: Ruling = !hotOn ? none('manager', slumpOn ? 'slump' : calm) : luck >= 0.04 ? { state: 'on', arg: 'luck', by: 'front', policy: 'reviewGoal' } : { state: 'on', arg: 'skill', by: 'manager', policy: 'keepWay' }

  const rankGap = s.runRank - s.raRank                // 양수 = 득점이 실점보다 순위가 나쁘다(타선이 약함)
  const balance: Ruling = Math.abs(rankGap) < 12 ? none('manager', 'even') : {
    state: rankGap > 0 ? 'batsWeak' : 'armsWeak', arg: rankGap > 0 ? 'bats' : 'arms',
    by: weakZ <= -0.5 ? 'front' : 'manager', policy: weakZ <= -0.5 ? 'reinforce' : 'method' }

  const boost: Ruling = s.weakPos && s.weakPos.gap <= -6 && s.room > 0 ? { state: 'need', by: 'front', policy: 'target', arg: s.weakPos.pos } : none('front', s.weakPos && s.weakPos.gap <= -6 ? 'noRoom' : 'covered')

  const generation: Ruling = s.coreAge >= 29.5 && s.farm >= 28 ? { state: 'on', by: 'front', policy: 'younger' }
    : s.coreAge <= 26 ? { state: 'young', by: 'front', policy: 'keep' } : none('front', s.coreAge >= 29.5 ? 'thinFarm' : 'mid')

  // 윈나우·리빌딩은 전략 기울기 하나로 판정한다. 한쪽이 켜지면 다른 쪽은 해당 없음
  const lean = (LEAN[s.style] ?? 0) + clamp((s.expect - 0.5) * 10, -1, 1) + clamp((s.pct - 0.5) * 5, -0.5, 0.5)
  const winNow: Ruling = lean >= 1 ? { state: 'on', by: 'front', policy: 'invest' } : none('front', lean <= -1 ? 'rebuild' : 'balanced')
  const rebuild: Ruling = lean <= -1 ? { state: 'on', by: 'front', policy: 'longTerm' } : none('front', lean >= 1 ? 'winNow' : 'balanced')

  const tactics: Ruling = s.recent !== null && s.recent <= 0.4 ? { state: 'on', by: 'manager', policy: 'adjust', arg: weakSide } : none('manager', s.recent === null ? 'early' : 'fine')
  const develop: Ruling = s.farm >= 33 || s.young >= 11 ? { state: 'on', by: 'coach+front', policy: 'push', ...(s.coach && { arg: s.coach.focus }) } : none('coach+front', 'thin')
  const fatigue: Ruling = worn ? { state: 'on', by: 'manager+coach+medical', policy: 'rest', ...(s.coach && { arg: s.coach.intensity }) } : none('manager+coach+medical', 'normal')
  const injury: Ruling = hurtOn ? { state: s.hurt >= 0.14 ? 'severe' : 'on', by: 'medical+manager', policy: 'rehabFirst' } : none('medical+manager', 'low')   // 부상 관리: 메디컬이 정하고 감독이 따른다
  const finance: Ruling = s.payRatio >= 1 ? { state: 'tight', by: 'front', policy: 'tighten' } : s.payRatio <= 0.8 ? { state: 'loose', by: 'front', policy: 'expand' } : none('front', 'mid')

  return { goal: { state: goal, by: 'front', policy: goal }, slump, hot, balance, boost, generation, winNow, rebuild, tactics, develop, fatigue, injury, finance }
}

const BAT_POS: Position[] = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']
const snapOf = (world: World, teamId: string): Snap => { const s = world.standings[clubKey(teamId, 'MLB')]; return { w: s.w, l: s.l, rs: s.rs, ra: s.ra } }
const rankOf = (vals: Record<string, number>, id: string, high: boolean): number => 1 + Object.values(vals).filter(v => (high ? v > vals[id] : v < vals[id])).length
const zOf = (vals: Record<string, number>): Record<string, number> => {
  const xs = Object.values(vals), mean = xs.reduce((a, b) => a + b, 0) / xs.length, sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length) || 1
  return Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, (v - mean) / sd]))
}

/** 30개 구단의 팀 상태를 한꺼번에 만든다(순위·표준 점수는 리그 전체가 필요하다) */
function teamStates(world: World, winter = false): Record<string, TeamState> {
  const expect = expectedPcts(world), ids = TEAMS.map(t => t.id)
  const per = (f: (id: string) => number) => Object.fromEntries(ids.map(id => [id, f(id)]))
  const gm = (id: string) => Math.max(1, snapOf(world, id).w + snapOf(world, id).l)
  const rs = per(id => snapOf(world, id).rs / gm(id)), ra = per(id => snapOf(world, id).ra / gm(id))
  const strength = (team: string, pitcher: boolean) => {
    const club = world.clubs[clubKey(team, 'MLB')].filter(id => (world.players[id].position === 'P') === pitcher)
    return club.reduce((s, id) => s + overall(world.players[id]) + perfBonus(world, id, 'MLB'), 0) / Math.max(1, club.length)
  }
  const bat = zOf(per(id => strength(id, false))), arm = zOf(per(id => strength(id, true)))
  const best = (id: string, pos: Position) => Math.max(0, ...world.clubs[clubKey(id, 'MLB')].map(p => world.players[p]).filter(p => p.position === pos).map(p => overall(p) + perfBonus(world, p.id, 'MLB')))
  const posMean = Object.fromEntries(BAT_POS.map(pos => [pos, ids.reduce((a, id) => a + best(id, pos), 0) / ids.length]))
  const out: Record<string, TeamState> = {}
  for (const id of ids) {
    const m = metricsOf(world, id, expect[id], false), mlb = world.clubs[clubKey(id, 'MLB')], now = snapOf(world, id), prev = world.policy?.[id]?.snap ?? { w: 0, l: 0, rs: 0, ra: 0 }
    const n = now.w + now.l - prev.w - prev.l, rsT = now.rs ** 1.83, pyth = now.rs + now.ra ? rsT / (rsT + now.ra ** 1.83) : 0.5
    const gaps = BAT_POS.map(pos => ({ pos, gap: best(id, pos) - posMean[pos] })).sort((a, b) => a.gap - b.gap)
    out[id] = {
      expect: expect[id], pct: m.pct, pyth, recent: winter ? (now.w + now.l >= 40 ? m.pct : null) : n >= 10 ? (now.w - prev.w) / n : null,   // 겨울에는 지난 시즌 전체 승률로 부진·호조를 본다
     
      runRank: rankOf(rs, id, true), raRank: rankOf(ra, id, false), batZ: bat[id], armZ: arm[id], weakPos: gaps[0] ?? null,
      coreAge: m.coreAge, young: m.young, farm: m.farm,
      fatigue: mlb.reduce((a, p) => a + world.status[p].fatigue, 0) / Math.max(1, mlb.length), hurt: mlb.filter(p => world.status[p].injury || world.status[p].il).length / Math.max(1, mlb.length),
      payRatio: m.payRatio, room: payrollRoom(world, id), style: frontOf(world, id).style, games: now.w + now.l, coach: coachOf(world, id, 'MLB').style,   // 회의에는 메이저 감독·코치가 들어간다
    }
  }
  return out
}

/** 시즌 중 한 달에 한 번, 비시즌 3주차(winter)에 한 번: 30개 구단이 회의해 새 방침을 낸다. 시즌 첫 경기 전(경기 수 0)에는 열지 않는다 */
export function holdMeetings(world: World, kind: 'month' | 'winter' = 'month'): void {
  const winter = kind === 'winter', states = teamStates(world, winter), policy = (world.policy ??= {})
  for (const t of TEAMS) {
    const s = states[t.id]
    if (!s.games) continue
    policy[t.id] = { year: world.year, day: world.dayIndex, snap: snapOf(world, t.id), rulings: rule(s), ...(winter && { winter: true as const }) }
    if (t.id === world.me.teamId) postMinutes(world, policy[t.id].rulings, winter)
  }
}
