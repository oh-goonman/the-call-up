/**
 * ABS 챌린지(물리 엔진 4단계. 아직 경기에는 쓰지 않는다). 단위 cm.
 * 팀마다 2번, 성공하면 유지한다. 다 쓴 팀은 연장 이닝마다 1번을 받는다. MLB(포스트시즌 포함)·AAA에만 있다.
 * 볼 판정은 포수나 투수가, 스트라이크 판정은 타자가 제 눈썰미로 보고 스스로 청한다(내 선수 포함).
 * 판정은 실제 도착점이 존에 걸쳤는지만 본다: 프레이밍·볼카운트·심판 성향은 들지 않는다.
 * 청할지는 제 눈이 본 위치와 '심판은 대개 맞다'는 것을 함께 따져, 판정이 틀렸을 확률이 문턱을 넘는지로 정한다.
 */
import type { Level } from '../../data/teams'
import { clamp } from '../../util'
import { normal, type Rng } from '../rng'
import { strikeChance, UMPIRE } from './strike-zone'

export const ABS = {
  perTeam: 2, levels: ['MLB', 'AAA'] as readonly Level[],
  // 눈썰미: 걸친 정도를 잘못 읽는 표준편차(cm). 타자는 선구, 포수는 수비력이 50 오를 때마다 절반. 투수는 크고 고정
  batter: 6, catcher: 3.4, pitcher: 6,
  // 청하는 문턱: 판정이 틀렸을 확률이 이보다 커야 청한다. 타자는 눈이 나쁘면서 더 자주 청한다(실제 성공률 타자 49%·포수 59%)
  need: 0.45, pitcherNeed: 0.22, batterNeed: -0.1, bigCount: 0.1, scoring: 0.05, lastOne: 0.1, early: 0.05, late: 0.1, blowout: 0.1,
}

export type TeamChallenges = { left: number }
export type Challenger = 'batter' | 'catcher' | 'pitcher'
/** distance는 공 테두리에서 존까지의 거리(0 이하면 걸친 공). 원래 판정은 success면 결과의 반대다 */
export type ChallengeRec = { by: Challenger; call: 'B' | 'C'; success: boolean; distance: number }
/** 타석 하나에 필요한 상황. diff는 공격 팀이 앞선 점수 */
export type AbsContext = {
  batting: TeamChallenges; fielding: TeamChallenges
  inning: number; diff: number; scoring: boolean
  used?: ChallengeRec[]
}

export const newChallenges = (level: Level): TeamChallenges | null => (ABS.levels.includes(level) ? { left: ABS.perTeam } : null)
/** 연장 이닝을 시작할 때마다 부른다 */
export function extraInning(team: TeamChallenges): void { if (team.left === 0) team.left = 1 }

export const eyeSd = (by: Challenger, rating: number): number => (by === 'pitcher' ? ABS.pitcher : ABS[by] * 2 ** ((50 - rating) / 50))

// 판정이 틀린 쪽을 +로 둔 실제 위치 d(cm)에서, 그래도 그렇게 판정했을 확률(보통 심판)
const STEP = 1, WRONG = Array.from({ length: 25 }, (_, i) => (i + 0.5) * STEP)
const MISCALL = WRONG.map(d => strikeChance(d, 0, UMPIRE.sd.mlb))
/**
 * 눈이 seen(판정이 틀렸다는 쪽이 +, cm)으로 보았을 때 판정이 틀렸을 확률. 눈의 오차 sd와, 심판이 틀리는 일은 경계에서
 * 멀수록 드물다는 것을 함께 따진다(공의 위치는 경계 근처에서 고르게 온다고 본다)
 */
export function wrongChance(seen: number, sd: number): number {
  const s = Math.min(seen, 20)
  let wrong = 0
  for (let i = 0; i < WRONG.length; i++) wrong += Math.exp(-(((s - WRONG[i]) / sd) ** 2) / 2) * MISCALL[i]
  const all = strikeChance(s, 0, Math.hypot(UMPIRE.sd.mlb, sd))   // 이 눈에 이 판정이 나올 전체 몫
  return Math.min(1, (wrong * STEP) / (sd * Math.sqrt(2 * Math.PI)) / Math.max(all, 1e-12))
}

export function threshold(a: AbsContext, team: TeamChallenges, by: Challenger, balls: number, strikes: number): number {
  let t = ABS.need
  if (balls === 3 || strikes === 2) t -= ABS.bigCount
  if (a.scoring) t -= ABS.scoring
  if (team.left === 1) t += ABS.lastOne
  if (a.inning <= 3) t += ABS.early
  if (a.inning >= 8) t -= ABS.late
  if (Math.abs(a.diff) >= 6) t += ABS.blowout
  if (by === 'pitcher') t += ABS.pitcherNeed
  if (by === 'batter') t += ABS.batterNeed
  return clamp(t, 0.2, 0.9)
}

/**
 * 판정 하나에 챌린지를 청할지 정하고, 청했으면 결과를 돌려주며 남은 횟수를 고친다. 아무도 청하지 않으면 null.
 * rating은 타자의 선구와 포수의 수비력
 */
export function challenge(a: AbsContext, call: 'B' | 'C', distance: number, balls: number, strikes: number, rating: { eye: number; catcher: number }, rng: Rng): ChallengeRec | null {
  const team = call === 'C' ? a.batting : a.fielding
  if (team.left <= 0) return null
  for (const by of call === 'C' ? (['batter'] as const) : (['catcher', 'pitcher'] as const)) {
    const sd = eyeSd(by, by === 'batter' ? rating.eye : rating.catcher), seen = normal(rng, distance, sd)
    // 타자는 존 밖으로 보일수록, 배터리는 걸친 것으로 보일수록 뒤집힐 것 같다
    if (wrongChance(call === 'C' ? seen : -seen, sd) <= threshold(a, team, by, balls, strikes)) continue
    const success = call === 'C' ? distance > 0 : distance <= 0
    if (!success) team.left--
    const rec = { by, call, success, distance }
    a.used?.push(rec)
    return rec
  }
  return null
}
