import { noteSalaries } from './year-notes'
import { TEAMS } from '../data/teams'
import { salaryOf } from './market'
import { QO_BIG_CONTRACT_K, QO_TOP_N, REVENUE_PAYEE_BUDGET_K, TEAM_BUDGET_K } from './rules'
import { addNews, type World } from './world'
import { refsOf } from './news'

export const isPayee = (teamId: string): boolean => TEAM_BUDGET_K[teamId] <= REVENUE_PAYEE_BUDGET_K

/** 개막 때의 소속을 적는다 */
export const markOpening = (world: World): void => {
  noteSalaries(world)
  world.openingTeam = Object.fromEntries(Object.entries(world.clubs).flatMap(([key, ids]) => ids.map(id => [id, key.split(':')[0]])))
}
/** 시즌 내내 그 팀에 있었는지(퀄리파잉 오퍼 자격). 적어 둔 것이 없는 예전 저장은 통과 */
export const fullSeason = (world: World, id: string, teamId: string): boolean => !world.openingTeam || world.openingTeam[id] === teamId

/** 퀄리파잉 오퍼 금액: 40인 연봉 상위 QO_TOP_N명의 평균. */
export function qoAmount(world: World): number {
  const top = TEAMS.flatMap(t => world.forty[t.id]).map(id => salaryOf(world, id)).sort((a, b) => b - a).slice(0, QO_TOP_N)
  return Math.round(top.reduce((s, x) => s + x, 0) / top.length)
}

/** 오퍼를 거절한 선수가 계약할 때: 다른 팀이면 원소속이 보상 지명권을 받고 영입한 팀은 지명권을 잃는다.
 *  사치세 = 지난 시즌에 기준을 넘긴 팀. totalK는 계약 총액 */
export function settleQo(world: World, id: string, teamId: string, totalK: number): void {
  const st = world.status[id], from = st.qoFrom
  delete st.qoFrom
  if (!from || from === teamId) return
  const taxed = (t: string) => (world.cbtStreak?.[t] ?? 0) > 0
  const after = isPayee(from) && totalK >= QO_BIG_CONTRACT_K ? undefined : taxed(from) ? 4 : 2
  world.extraPicks.push({ teamId: from, kind: 'comp', ...(after && { after }) })
  const rounds = taxed(teamId) ? [2, 5] : isPayee(teamId) ? [3] : [2]
  ;(world.forfeits ??= []).push(...rounds.map((r): [string, number] => [teamId, r]))
  if (teamId === world.me.teamId) addNews(world, `${world.players[id].name} 선수를 영입해 ${rounds.join('·')}라운드 지명권을 잃었습니다`, 'transfer', false, { tag: '지명권 상실', refs: refsOf(world, [id]) })
  if (from === world.me.teamId) addNews(world, `${world.players[id].name} 선수의 이적 보상으로 드래프트 지명권을 받았습니다`, 'transfer', false, { tag: '이적 보상', refs: refsOf(world, [id]) })
}
