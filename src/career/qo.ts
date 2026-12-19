import { TEAMS } from '../data/teams'
import { salaryOf } from './market'
import { QO_TOP_N } from './rules'
import { addNews, type World } from './world'
import { refsOf } from './news'

/** 퀄리파잉 오퍼 금액: 40인 연봉 상위 QO_TOP_N명의 평균. */
export function qoAmount(world: World): number {
  const top = TEAMS.flatMap(t => world.forty[t.id]).map(id => salaryOf(world, id)).sort((a, b) => b - a).slice(0, QO_TOP_N)
  return Math.round(top.reduce((s, x) => s + x, 0) / top.length)
}

/** 오퍼를 거절한 선수가 계약할 때: 다른 팀이면 원소속이 보상 지명권을 받는다. */
export function settleQo(world: World, id: string, teamId: string): void {
  const st = world.status[id], from = st.qoFrom
  delete st.qoFrom
  if (!from || from === teamId) return
  world.extraPicks.push({ teamId: from, kind: 'comp' })
  ;(world.forfeits ??= []).push(teamId) // 영입한 팀은 지명권을 잃는다
  if (teamId === world.me.teamId) addNews(world, `${world.players[id].name} 선수를 영입해 2라운드 지명권을 잃었습니다`, 'transfer', false, { tag: '지명권 상실', refs: refsOf(world, [id]) })
  if (from === world.me.teamId) addNews(world, `${world.players[id].name} 선수의 이적 보상으로 드래프트 지명권을 받았습니다`, 'transfer', false, { tag: '이적 보상', refs: refsOf(world, [id]) })
}
