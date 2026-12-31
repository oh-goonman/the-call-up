/** 대회(AFL·윈터리그·국가대표) 팀의 감독과 코치. 소속 구단 사람이 아니라서 신뢰·평가·요청이 없고, 말은 미리 정해 둔 문장이다 */
import { peekStaff, type Seat } from '../npc/state'
import { LEAGUES, leagueKey } from './fall-leagues'
import { eventDay, eventOver, eventSide } from './event-day'
import { poolDays, twoStage } from './intl/tournament'
import { AFL, INTL } from './rules'
import { termsText } from './winter'
import type { World } from './world'

type News = { key: 'done' | 'near' | 'round2' | 'final' | 'hello'; text: string }

/** 감독이 먼저 알려야 하는 말. 일정에 한 번씩 올린다 */
function managerNews(world: World): News | null {
  const s = world.afl, day = eventDay(world)
  const terms = s?.terms, stat = (s ?? world.intl!).stat
  if (terms && 'role' in terms) {
    const left = terms.outs - stat.pitch.outs
    if (left <= 0) return { key: 'done', text: '구단과 약속한 이닝을 채웠습니다. 남은 경기는 벤치에서 지켜보세요.' }
    if (left <= 9) return { key: 'near', text: '구단이 정한 이닝이 얼마 남지 않았습니다. 남은 등판은 아껴 쓰겠습니다.' }
  }
  if (!eventOver(world)) {
    const x = world.intl, pool = x ? poolDays(x) : 0
    // 16개국 프리미어12는 2라운드·슈퍼라운드가 풀리그라 결승만 지면 끝이다
    if (x && twoStage(x) && day >= pool && day < pool * 3) return { key: 'round2', text: '조별 리그를 통과했습니다. 여기서부터는 한 경기가 더 무겁습니다.' }
    if (day >= (s ? AFL.games : twoStage(x!) ? pool * 3 : pool)) return { key: 'final', text: '여기서부터는 지면 끝입니다. 한 경기에 모든 걸 겁시다.' }
  }
  if (day !== 0) return null
  const hello = !s ? '대표팀에 온 것을 환영합니다. 짧은 대회이니 하루하루 집중합시다.'
    : s.league ? `${LEAGUES[leagueKey(s)].teams[s.mine]}에 온 것을 환영합니다.` : '가을 리그에 온 것을 환영합니다. 경기에서 많이 부딪혀 보세요.'
  return { key: 'hello', text: `${hello}${promise(world)}${wbcNotice(world)}` }
}

const promise = (world: World): string => (world.afl?.terms ? ` 구단에서 받은 조건은 지키겠습니다. ${termsText(world.afl.terms)}.` : '')

/** WBC에 나가는 투수에게 알리는 투구 수 제한 */
const wbcNotice = (world: World): string => (world.intl?.kind === 'wbc' && world.players[world.me.playerId].position === 'P'
  ? ` 이번 대회는 한 경기 투구 수 제한이 있습니다. 조별 리그 ${INTL.wbcPitchMax.pool}구, 8강 ${INTL.wbcPitchMax.quarter}구, 4강부터 ${INTL.wbcPitchMax.final}구입니다.` : '')

/** 주변 사람에서 감독을 눌렀을 때의 말. 알릴 것이 없으면 null(조언은 하지 않는다) */
function managerLine(world: World): string | null {
  const news = managerNews(world)
  if (news) return news.text
  if (!world.intl?.stat.g && wbcNotice(world)) return wbcNotice(world).trim()
  return promise(world).trim() || null
}

/** 오늘 일정에 올릴 감독의 알림. 같은 알림은 대회마다 한 번뿐이다 */
export function eventNotice(world: World): { title: string; text: string } | null {
  const news = managerNews(world), event = (world.afl ?? world.intl)!
  if (!news || event.told?.includes(news.key)) return null
  ;(event.told ??= []).push(news.key)
  return { title: `감독 ${peekStaff(world, eventSide(world).teamId, 'manager').name}`, text: news.text }
}

/** 대회 중 '주변 사람'에 보이는 두 사람. 코치는 이름만 보인다 */
export function eventStaff(world: World): { key: Seat; name: string; line: string | null }[] {
  const { teamId } = eventSide(world)
  return (['manager', 'coach'] as const).map(key => ({ key, name: peekStaff(world, teamId, key).name, line: key === 'manager' ? managerLine(world) : null }))
}
