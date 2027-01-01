import { flagEmoji, NATIONALITY_KO, teamDisplayName } from '../data/teams'
import { refsOf, total } from './news'
import { overall } from './overall'
import { posKo } from './rules'
import { addNews, clubKey, type NewsItem, type World } from './world'

/**
 * 내 구단의 환영·작별 기사(소식함 구단 탭). 구단 공식 계정이 쓰는 짧은 선언문이다: 제목 한 줄(영어 라벨과 이모지)과 본문 두 줄.
 * 선수 기사는 내 구단 40인 기준이고(신인 영입·포스팅 영입·대표팀 차출은 40인 밖 선수도 쓴다) 내 선수 본인도 쓴다.
 * 방출·감독 경질·포스트시즌 탈락은 기사로 쓰지 않는다.
 * 문장에는 게임 안에 이미 있는 값(이름, 구단, 경로)만 넣는다.
 */
const batchim = (w: string): boolean => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c <= 11171 && c % 28 !== 0 }
const wa = (w: string): string => (batchim(w) ? '과' : '와')
const ro = (w: string): string => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c <= 11171 && c % 28 !== 0 && c % 28 !== 8 ? '으로' : '로' }
const ga = (w: string): string => (batchim(w) ? '이' : '가')
const eul = (w: string): string => (batchim(w) ? '을' : '를')
const team = (id: string): string => teamDisplayName(id, 'MLB')

function post(world: World, head: string, lines: string[], ids: string[] = [], extra: Partial<NewsItem> = {}): void {
  addNews(world, lines.join('\n'), 'club', false, { title: head, refs: refsOf(world, ids), ...extra })
}

/** 명단 기사의 본문: 투수·포수·내야수·외야수·지명타자로 나눠 한 줄씩 */
function rosterBlock(world: World, ids: string[]): string[] {
  const groups: [string, (pos: string) => boolean][] = [['투수', p => p === 'P'], ['포수', p => p === 'C'], ['내야수', p => ['1B', '2B', '3B', 'SS'].includes(p)],
    ['외야수', p => ['LF', 'CF', 'RF'].includes(p)], ['지명타자', p => p === 'DH']]
  return groups.map(([label, has]) => [label, ids.filter(id => has(world.players[id].position))] as const)
    .filter(([, list]) => list.length).map(([label, list]) => `${label} · ${list.map(id => world.players[id].name).join(', ')}`)
}

/** 그 선수가 지나간 구단을 기억한다(최대 4개). '다시 돌아온 선수'를 알아보는 데 쓴다 */
export function rememberTeam(world: World, id: string, teamId: string | undefined): void {
  const st = world.status[id]
  if (!st || !teamId) return
  st.past = [teamId, ...(st.past ?? []).filter(t => t !== teamId)].slice(0, 4)
}

export type Route = 'FA' | '트레이드' | '웨이버' | '룰5' | '포스팅'

const mine = (world: World, id: string): boolean => !!world.players[id]   // 내 선수 본인도 쓴다
const teamOfPlayer = (world: World, id: string): string | undefined => {
  for (const [k, ids] of Object.entries(world.clubs)) if (ids.includes(id)) return k.slice(0, k.indexOf(':'))
  return undefined
}

/** 내 구단 40인에 새로 들어온 선수. 내 구단에서 뛴 적이 있으면 복귀 기사로 쓴다. 포스팅 영입은 마이너 계약(40인 밖)이어도 쓴다 */
export function welcomePlayer(world: World, id: string, route: Route): void {
  const t = world.me.teamId
  if (!mine(world, id) || (route !== '포스팅' && !world.forty[t].includes(id))) return
  const name = world.players[id].name, back = (world.status[id].past ?? []).includes(t)
  if (back) post(world, `Welcome Back ↪️ ${name}`, [`${name} 선수가 다시 한번 ${team(t)}의 유니폼을 입습니다!`, `다시 돌아온 ${name} 선수를 환영해주세요!`], [id])
  else post(world, `Welcome ✨ ${name}`, [`${name} 선수가 ${route}${ro(route)} ${team(t)}에 합류합니다!`, `${name} 선수에게 뜨거운 환영 바랍니다!`], [id])
}

/** 내 구단 40인이던 선수가 다른 구단으로 이적한다(트레이드·FA·웨이버) */
export function thanksPlayer(world: World, id: string, route: Route, to: string): void {
  if (!mine(world, id)) return
  const name = world.players[id].name
  post(world, `Thank You, ${name}`, [`${name} 선수가 ${route}를 통해 ${team(to)}${ro(team(to))} 이적합니다.`, `${name} 선수의 앞날을 응원합니다.`], [id])
}

/** 내 구단 선수의 은퇴(삭제 전에 부른다) */
export function farewellPlayer(world: World, id: string): void {
  if (!mine(world, id)) return
  const name = world.players[id].name
  post(world, `Farewell 💐 ${name}`, [`${name} 선수가 선수 생활을 마무리하고 새로운 여정을 시작합니다.`, '함께했던 모든 순간을 기억하며, 새로운 시작을 진심으로 응원합니다.'], [id])
}

/** 내 구단 선수의 재계약(조건: 연수와 총액) */
export function resignPlayer(world: World, id: string): void {
  if (!mine(world, id)) return
  const name = world.players[id].name, t = team(world.me.teamId), c = world.status[id].contract
  const terms = c ? ` (${c.yearsLeft}년 ${total(c.salaryK * c.yearsLeft)})` : ''
  post(world, `Re-sign ✨ ${name}`, [`${name} 선수가 ${t}${wa(t)}의 동행을 이어갑니다!${terms}`, '우리의 이야기는 계속됩니다.'], [id])
}

/** 내 구단의 그해 드래프트 지명 전원(전체 순번 순). */
export function welcomeDraft(world: World, picks: { id: string; pick: number }[]): void {
  const list = picks.filter(p => mine(world, p.id)).sort((a, b) => a.pick - b.pick)
  if (!list.length) return
  const t = team(world.me.teamId)
  post(world, `Welcome ✨ ${world.year} 드래프트`, [`${t}${ga(t)} ${world.year} 드래프트에서 ${list.length}명을 지명했습니다!`,
    ...list.map(p => `전체 ${p.pick}순위 ${world.players[p.id].name} (${posKo(world.players[p.id].position)})`), '미래를 함께 만들어 갈 신인 선수들을 환영합니다!'], list.map(p => p.id))
}

/** 내 구단의 그해 국제 계약 전원(계약금 순) */
export function welcomeIntl(world: World, ids: string[]): void {
  const bonus = (id: string) => world.status[id].minorContract?.bonusK ?? 0
  const list = ids.filter(id => mine(world, id)).sort((a, b) => bonus(b) - bonus(a))
  if (!list.length) return
  const t = team(world.me.teamId), year = world.year + (world.phase === 'offseason' ? 1 : 0)
  post(world, `Welcome ✨ ${year} 국제 계약`, [`${t}${ga(t)} 국제 유망주 ${list.length}명과 계약했습니다!`,
    ...list.map(id => { const p = world.players[id]; return `${p.name} (${NATIONALITY_KO[p.nationality]}, ${p.age}세, ${posKo(p.position)}) — 계약금 ${total(bonus(id))}` }),
    '먼 곳에서 온 유망주들을 환영합니다!'], list)
}

/** 내 구단 선수의 올스타 선정(선수마다 한 글) */
export function allStarPlayer(world: World, id: string): void {
  if (!mine(world, id)) return
  const name = world.players[id].name
  post(world, `All-Star ⭐ ${name}`, [`${name} 선수가 ${world.year}시즌 올스타에 선정되었습니다!`, `별처럼 빛나는 ${name} 선수의 활약을 기대해주세요!`], [id])
}

/** 내 구단 선수의 수상(상마다 한 글). award는 'AL MVP'처럼 리그를 붙인 이름 */
export function awardPlayer(world: World, id: string, award: string, extra: Partial<NewsItem> = {}): void {
  if (!mine(world, id)) return
  const name = world.players[id].name
  post(world, `Award Winner 🏆 ${name}`, [`${name} 선수가 ${world.year}시즌 ${award}${eul(award)} 수상했습니다!`, `${name} 선수에게 많은 축하 바랍니다!`], [id], extra)
}

/** 내 구단 선수의 대표팀 발탁(선수마다 한 글). tournament는 'WBC'처럼 대회 이름 */
export function nationalPlayer(world: World, id: string, tournament: string): void {
  if (!mine(world, id)) return
  const p = world.players[id]
  post(world, `Run for your Nation 🌎 ${p.name}`, [`${p.name} 선수가 ${tournament} ${NATIONALITY_KO[p.nationality]} ${flagEmoji(p.nationality)} 대표팀에 발탁되었습니다!`, '더 큰 무대에서의 활약을 응원해주세요!'], [id])
}

/** 개막 26인 */
export function openingRoster(world: World, ids: string[]): void {
  const t = team(world.me.teamId)
  const year = world.year + (world.phase === 'offseason' ? 1 : 0)   // 비시즌 마지막 주에 발표한다
  post(world, 'Opening Day Roster 📋', [`${t}의 ${year}시즌 개막 로스터를 공개합니다!`, ...rosterBlock(world, ids), '새로운 시즌, 함께 달려갑니다.'], ids)
}

/** 내 구단이 보내는 애리조나 가을리그 선수 */
export function aflRoster(world: World, ids: string[]): void {
  if (!ids.length) return
  const t = team(world.me.teamId)
  post(world, 'AFL Roster 🌵', [`${t}의 애리조나 가을리그 참가 선수 명단을 공개합니다!`, ...rosterBlock(world, ids), '시즌이 끝나도 식지않는 선수들의 열정을 응원해주세요!'], ids)
}

/** 내 구단(메이저·AAA)에서 윈터리그에 가는 선수 */
export function winterRoster(world: World, ids: string[], league: string): void {
  const t = team(world.me.teamId)
  post(world, 'Winter League Roster 🌴', [`${t}의 ${league} 참가 선수 명단을 공개합니다!`, ...rosterBlock(world, ids), '겨울에도 그라운드를 지키는 선수들을 응원해주세요!'], ids)
}

/** 포스트시즌 라운드의 26인. series는 '디비전시리즈'처럼 라운드 이름 */
export function postseasonRoster(world: World, ids: string[], series: string): void {
  const t = team(world.me.teamId)
  post(world, 'Postseason Roster 📋', [`${t}의 ${series} 출전 로스터를 공개합니다!`, ...rosterBlock(world, ids), '포스트시즌에서의 선전을 위해 팬 여러분의 응원이 필요합니다!'], ids)
}

/** 내 구단이 포스트시즌 시리즈를 이겼다. next는 다음 라운드 이름, 없으면(월드시리즈) 우승 */
export function seriesWon(world: World, opponent: string, next: string | null): void {
  const t = team(world.me.teamId), o = team(opponent)
  if (next) post(world, 'Next Round 🔥', [`${t}${ga(t)} ${o}${eul(o)} 꺾고 ${next}에 진출했습니다!`, '더 높은 곳을 향해 나아갑니다!'])
  else post(world, 'World Series Champions 🏆', [`${t}${ga(t)} ${world.year}시즌 월드 시리즈 우승을 차지했습니다!`, '우리가 함께 이룬 역사입니다!'])
}

/** 팀 능력 상위 CORE_SIZE명인가 */
export function isCore(world: World, teamId: string, id: string, size = 3): boolean {
  const ids = world.clubs[clubKey(teamId, 'MLB')]
  return [...ids].sort((a, b) => ovr(world, b) - ovr(world, a) || (a < b ? -1 : 1)).slice(0, size).includes(id)
}
const ovr = (world: World, id: string): number => overall(world.players[id])

export function welcomeManager(world: World, name: string): void {
  post(world, `Welcome 🤝 ${name}`, [`${name} 감독이 ${team(world.me.teamId)}의 새로운 사령탑으로 부임합니다!`, '새로운 리더와 함께 더 높은 곳을 향해 나아갑니다.'])
}
export function welcomeCoach(world: World, name: string): void {
  post(world, `Welcome 🤝 ${name}`, [`${name} 코치가 ${team(world.me.teamId)}의 새로운 코치로 합류합니다!`, '함께 만들어갈 더 나은 내일을 기대해 주세요!'])
}
export function thanksCoach(world: World, name: string): void {
  const t = team(world.me.teamId)
  post(world, `Thank You, ${name}`, [`${name} 코치가 ${t}${wa(t)}의 동행을 마무리합니다.`, '함께했던 시간에 감사하며, 앞날을 응원합니다.'])
}

/**
 * 선수들이 팀을 옮기는 동작(fn)을 감싸, 내 구단으로 들어오면 환영, 40인에서 나가면 감사 기사를 쓴다.
 * 내 선수 본인이 옮겨 내 구단이 바뀌면 새 구단의 환영 기사만 쓴다.
 */
export function trackMoves<T>(world: World, ids: (string | null | undefined)[], route: Route, fn: () => T): T {
  const me = world.me.teamId
  const before = ids.filter((x): x is string => !!x).map(id => ({ id, team: teamOfPlayer(world, id), was40: world.forty[me].includes(id) }))
  const out = fn()
  if (world.me.teamId !== me) {
    if (ids.includes(world.me.playerId)) welcomePlayer(world, world.me.playerId, route)
    return out
  }
  for (const b of before) {
    const now = teamOfPlayer(world, b.id)
    if (b.team === me && now && now !== me && b.was40) thanksPlayer(world, b.id, route, now)
    else if (b.team !== me && now === me) welcomePlayer(world, b.id, route)
  }
  return out
}
