import { LEVELS, TEAMS, type Level } from '../data/teams'
import type { Player } from '../sim/types'
import { LEVEL_MEAN } from './generate'
import { ageDrift } from './growth'
import { overall } from './overall'
import { clubKey, initialMlbDays, initialYearsLeft, replacedBy, type ClubKey, type World } from './world'

/**
 * 입단 제안 구단에서 내 주 포지션의 경쟁 강도. 배정 레벨부터 메이저까지 같은 주 포지션 선수를 본다(위 레벨일수록 가볍게).
 * 1. 같은 주 포지션 선수 수(리그 평균 대비) 2. 그 선수들의 현재 종합 3. 어린 경쟁자의 잠재력(나이로 추정한 3년 뒤 종합)
 * 4. 상위 레벨 선수층 5. 주전의 나이와 잔여 계약(메이저 주전만 계약이 있다)
 */
export type Competition = {
  tier: 'low' | 'mid' | 'high'
  score: number
  /** 배정 레벨과 그 위 레벨의 같은 포지션 선수 수(내가 밀어낼 선수는 뺀다) */
  rivals: number; upper: number
  /** 메이저 주전(투수는 선발 다섯째 자리). 메이저에 같은 포지션이 없으면 없다 */
  starter?: { age: number; overall: number; years: number }
}
export const COMPETITION_KO: Record<Competition['tier'], string> = { low: '경쟁 낮음', mid: '경쟁 보통', high: '경쟁 치열' }

type Players = Record<string, Player>
type Clubs = Record<ClubKey, string[]>
/** 레벨 거리에 따른 무게: 배정 레벨 1, 한 단계 위 0.6 … */
const LEVEL_WEIGHT = [1, 0.6, 0.4, 0.3, 0.2, 0.15]
/** 잠재력은 앞으로 3년의 나이 효과를 더한 종합이고, 현재와 6:4로 섞는다 */
const PROJECT_YEARS = 3, NOW_SHARE = 0.6
/** 종합 차이가 이만큼이면 위협이 약 73% */
const THREAT_SCALE = 4
/** 경계. 점수는 같은 나를 30개 구단에 넣었을 때의 표준 점수(평균 0, 표준편차 1)이고, 많은 시드·포지션·나이의 실제 제안으로 맞췄다 */
export const COMPETITION_CUT = { mid: -0.9, high: -0.2 }

const project = (p: Player): number => {
  let o = overall(p)
  for (let k = 0; k < PROJECT_YEARS; k++) o += ageDrift(p.age + k, p.pitch ? 'control' : 'contact')
  return o
}
const value = (p: Player) => NOW_SHARE * overall(p) + (1 - NOW_SHARE) * project(p)
const logistic = (x: number) => 1 / (1 + Math.exp(-x))

/** 구단별 경쟁 강도를 구하는 함수. 리그 30개 구단과 견주려고 레벨별 평균 인원과 기준 점수를 한 번만 계산한다 */
export function competitionFor(seed: number, me: Player, level: Level, players: Players, clubs: Clubs, yearsOf: YearsOf = initialYears(seed)): (teamId: string) => Competition {
  const avg = new Map<Level, number>()
  const raw = (teamId: string) => rawAt(me, teamId, level, players, clubs, avg, yearsOf)
  const all = TEAMS.map(t => raw(t.id).score), mean = all.reduce((a, b) => a + b, 0) / all.length
  const sd = Math.sqrt(all.reduce((a, b) => a + (b - mean) ** 2, 0) / all.length)
  return teamId => {
    const c = raw(teamId), score = sd > 0 ? (c.score - mean) / sd : 0
    return { ...c, score, tier: score >= COMPETITION_CUT.high ? 'high' : score >= COMPETITION_CUT.mid ? 'mid' : 'low' }
  }
}

/** 메이저 선수의 잔여 계약 연수. 입단 화면은 월드를 만들기 전이라 처음 계약과 같은 식으로 구하고, 경력 중(FA 협상)에는 실제 계약을 본다 */
export type YearsOf = (p: Player) => number
const initialYears = (seed: number): YearsOf => p => initialYearsLeft(seed, p.id, initialMlbDays(seed, p.id, p.age))

/** 경력 중 FA 제안 구단의 경쟁 강도. 마이너 계약이면 트리플A부터, 메이저 계약이면 지금 레벨부터 본다 */
export function worldCompetition(world: World, minor: boolean): (teamId: string) => Competition {
  const me = world.players[world.me.playerId]
  return competitionFor(world.seed, me, minor ? 'AAA' : world.me.level, world.players, world.clubs, p => world.status[p.id]?.contract?.yearsLeft ?? 1)
}

function rawAt(me: Player, teamId: string, level: Level, players: Players, clubs: Clubs, avg: Map<Level, number>, yearsOf: YearsOf): Omit<Competition, 'tier'> {
  const pos = me.position, slots = pos === 'P' ? 5 : 1
  const ladder = LEVELS.slice(LEVELS.indexOf(level))
  const club = (t: string, l: Level) => clubs[clubKey(t, l)].map(id => players[id]).filter(p => p && p.id !== me.id)
  // 배정 레벨에서는 내가 들어가며 밀어낼 선수를 뺀다(createWorld와 같은 규칙)
  const out = (() => { const c = club(teamId, level), r = replacedBy(me, c); return r.length ? r.reduce((x, y) => (overall(y) < overall(x) ? y : x)).id : null })()
  const mine = value(me)
  let sum = 0, weight = 0, rivals = 0, upper = 0
  let starter: Competition['starter']
  ladder.forEach((l, k) => {
    const same = club(teamId, l).filter(p => p.position === pos && p.id !== out).sort((a, b) => value(b) - value(a))
    if (!avg.has(l)) avg.set(l, TEAMS.reduce((s, t) => s + club(t.id, l).filter(p => p.position === pos).length, 0) / TEAMS.length)
    const average = avg.get(l)!
    // 위 레벨은 지금의 상대 위치(배정 레벨 평균과의 차)를 그 레벨에 옮겨 비교한다
    const bar = mine - LEVEL_MEAN[level] + LEVEL_MEAN[l]
    let s = 0
    same.forEach((p, i) => {
      let t = logistic((value(p) - bar) / THREAT_SCALE)
      if (i < slots) {   // 주전: 나이가 많거나 계약이 곧 끝나면 자리가 빨리 빈다
        if (p.age >= 33) t *= 0.75; else if (p.age >= 30) t *= 0.9
        if (l === 'MLB') {
          const years = yearsOf(p)
          t *= years <= 1 ? 0.75 : years === 2 ? 0.9 : 1.05
          if (i === slots - 1) starter = { age: p.age, overall: Math.round(overall(p)), years }
        }
      }
      s += t
    })
    sum += LEVEL_WEIGHT[k] * s / Math.max(average, 1)
    weight += LEVEL_WEIGHT[k]
    if (k === 0) rivals = same.length; else upper += same.length
  })
  return { score: sum / weight, rivals, upper, starter }
}
