import { NATIONALITY_KO } from '../../data/teams'
import type { CareerEvent } from '../events'
import { INTL } from '../rules'
import { addPopularity } from '../style'
import { addNews, type World } from '../world'
import type { Tournament } from './roster'
import { endTournament, intlResult, intlSideIds, myNation, playIntlDay } from './tournament'

export const TOURNAMENT_KO: Record<Tournament, string> = { wbc: 'WBC', premier12: '프리미어12' }

const OUT_KO = { semi: '4강', quarter: '8강', group: '조별 리그' } as const

const tell = (world: World, text: string, turning?: boolean, kind?: 'mine' | 'office', bio?: string): CareerEvent => {
  // 내 선수의 대표팀 소식은 그 나라 야구 대표팀 계정이 쓴다. MLB 탭 소식은 사무국이 쓴다
  const by = kind === 'office' ? undefined : { name: '', team: `intl-${myNation(world)}` }
  addNews(world, text, kind, turning, { ...(bio !== undefined && { bio }), ...(by && { by }) })
  return { kind: 'news', text }
}

/** 발탁에 답한다. 거절하면 내 선수를 빼고 대회를 화면 뒤에서 끝낸다. */
export function respondIntl(world: World, join: boolean): CareerEvent[] {
  const s = world.intl
  if (!s || s.stage !== 'invite') return []
  if (join) {
    addPopularity(world, INTL.popJoin)
    s.stage = 'play'
    world.eventWeek = `${world.year}:${world.offseasonWeek}`
    return [tell(world, `${NATIONALITY_KO[myNation(world)]} 대표팀에 발탁됐습니다`, true, undefined, `${s.year} ${TOURNAMENT_KO[s.kind]} ${NATIONALITY_KO[myNation(world)]} 대표팀 발탁`)]
  }
  addPopularity(world, INTL.popDecline)
  const ids = intlSideIds(world)
  ids.splice(ids.indexOf(world.me.playerId), 1)
  return concludeIntl(world)
}

/** 남은 경기를 모두 치르고 효과·소식을 반영한 뒤 대회를 지운다. */
export function concludeIntl(world: World): CareerEvent[] {
  const s = world.intl
  if (!s) return []
  while (!playIntlDay(world).finished);
  const name = TOURNAMENT_KO[s.kind], nation = myNation(world)
  const joined = s.stage === 'play' && intlSideIds(world).includes(world.me.playerId)
  const result = intlResult(s, nation)
  let event: CareerEvent
  const winner = `${name} 우승: ${NATIONALITY_KO[s.champion!]}`
  if (joined) addNews(world, winner, 'office') // 참가했어도 대회 결과는 MLB 탭에 남긴다
  if (!joined) event = { ...tell(world, winner, false, 'office'), other: true }
  else if (result === 'champion') { addPopularity(world, INTL.popChampion); event = tell(world, `${name} 우승!`, true, undefined, `${s.year} ${name} 우승`) }
  else if (result === 'runnerUp') { addPopularity(world, INTL.popRunnerUp); event = tell(world, `${name} 준우승`, true, undefined, `${s.year} ${name} 준우승`) }
  else event = tell(world, `${name} ${OUT_KO[result]} 탈락`, false, 'mine', `${s.year} ${name} ${result === 'group' ? '조별 리그 탈락' : OUT_KO[result]}`)
  if (joined && s.kind === 'wbc') world.intlTired = true
  endTournament(world)
  return [event]
}
