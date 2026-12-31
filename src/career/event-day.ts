import { aflGameDay, aflOver, concludeAfl, respondAfl, todaysAflGame } from './afl'
import { fallTeamId, LEAGUES, leagueKey } from './fall-leagues'
import { concludeIntl, respondIntl } from './intl/offseason'
import { intlGameDay, intlSideIds, intlTeamId, myNation, poolDays, todaysIntlGame } from './intl/tournament'
import { NATIONALITY_KO } from '../data/teams'
import type { CareerEvent } from './events'
import type { World } from './world'

/* 대표팀 대회와 AFL: 비시즌에 하루 일정으로 치르는 것. 둘이 겹치는 주는 없다 */

export const invitePending = (w: World): boolean => w.intl?.stage === 'invite' || w.afl?.stage === 'invite'
export const inEvent = (w: World): boolean => w.intl?.stage === 'play' || w.afl?.stage === 'play'
export const eventDay = (w: World): number => (w.afl ? w.afl.day : w.intl!.day)
export const eventOver = (w: World): boolean => (w.afl ? aflOver(w) : !!w.intl!.champion || (w.intl!.day >= poolDays(w.intl!) && !todaysIntlGame(w))) // 조별 리그의 쉬는 날은 탈락이 아니다
export const concludeEvent = (w: World): CareerEvent[] => (w.afl ? concludeAfl(w) : concludeIntl(w))
export const joinEvent = (w: World, join: boolean): CareerEvent[] => (w.afl ? respondAfl(w, join) : respondIntl(w, join))

/** 감독이 라인업을 짜는 데 쓰는 내 팀. 대표팀·AFL 팀은 world.clubs에 없다 */
export const eventSide = (w: World): { ids: string[]; teamId: string; day: number } => w.afl
  ? { ids: w.afl.rosters[w.afl.mine], teamId: fallTeamId(leagueKey(w.afl), w.afl.mine), day: aflGameDay(w) }
  : { ids: intlSideIds(w), teamId: intlTeamId(myNation(w)), day: intlGameDay(w) }

/** 오늘 내 팀의 상대. 쉬는 날이면 null */
export function eventGame(w: World): { opponent: string; home: boolean } | null {
  if (w.afl) {
    const g = todaysAflGame(w)
    return g ? { opponent: LEAGUES[leagueKey(w.afl)].teams[g.home === w.afl.mine ? g.away : g.home], home: g.home === w.afl.mine } : null
  }
  const g = todaysIntlGame(w), nation = myNation(w)
  return g ? { opponent: NATIONALITY_KO[g.home === nation ? g.away : g.home], home: g.home === nation } : null
}
