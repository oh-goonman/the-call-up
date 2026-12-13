import { NATIONALITY_KO } from '../../data/teams'
import type { CareerEvent } from '../events'
import { INTL } from '../rules'
import { addNews, type World } from '../world'
import type { Tournament } from './roster'
import { endTournament, intlResult, intlSideIds, myNation, playIntlDay } from './tournament'

export const TOURNAMENT_KO: Record<Tournament, string> = { wbc: 'WBC', premier12: '프리미어12' }

const popular = (world: World, delta: number) => { world.me.popularity = Math.min(100, Math.max(0, world.me.popularity + delta)) }
const tell = (world: World, text: string, turning?: boolean): CareerEvent => { addNews(world, text, undefined, turning); return { kind: 'news', text } }

/** 발탁에 답한다. 거절하면 내 선수를 빼고 대회를 화면 뒤에서 끝낸다. */
export function respondIntl(world: World, join: boolean): CareerEvent[] {
  const s = world.intl
  if (!s || s.stage !== 'invite') return []
  if (join) {
    popular(world, INTL.popJoin)
    s.stage = 'play'
    return [tell(world, `${NATIONALITY_KO[myNation(world)]} 대표팀에 발탁됐습니다`, true)]
  }
  popular(world, INTL.popDecline)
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
  if (!joined) event = tell(world, `${name} 우승: ${NATIONALITY_KO[s.champion!]}`)
  else if (result === 'champion') { popular(world, INTL.popChampion); event = tell(world, `${name} 우승!`, true) }
  else if (result === 'runnerUp') { popular(world, INTL.popRunnerUp); event = tell(world, `${name} 준우승`, true) }
  else event = tell(world, `${name} ${result === 'semi' ? '4강' : '조별 리그'} 탈락`)
  if (joined && s.kind === 'wbc') world.intlTired = true
  endTournament(world)
  return [event]
}
