import { teamDisplayName } from '../data/teams'
import { refsOf } from './news'
import { overall } from './overall'
import { addNews, clubKey, type World } from './world'

/**
 * 내 구단의 환영·작별 기사(소식함 구단 탭). 구단 공식 계정이 쓰는 짧은 선언문이다: 제목 한 줄(영어 라벨과 이모지)과 본문 두 줄.
 * 선수는 내 구단 40인 기준이고 내 선수 본인은 쓰지 않는다. 방출·감독 경질은 기사로 쓰지 않는다.
 * 문장에는 게임 안에 이미 있는 값(이름, 구단, 경로)만 넣는다.
 */
const batchim = (w: string): boolean => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c <= 11171 && c % 28 !== 0 }
const wa = (w: string): string => (batchim(w) ? '과' : '와')
const ro = (w: string): string => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c <= 11171 && c % 28 !== 0 && c % 28 !== 8 ? '으로' : '로' }
const team = (id: string): string => teamDisplayName(id, 'MLB')

function post(world: World, head: string, lines: string[], ids: string[] = []): void {
  addNews(world, lines.join('\n'), 'club', false, { title: head, refs: refsOf(world, ids) })
}

/** 그 선수가 지나간 구단을 기억한다(최대 4개). '다시 돌아온 선수'를 알아보는 데 쓴다 */
export function rememberTeam(world: World, id: string, teamId: string | undefined): void {
  const st = world.status[id]
  if (!st || !teamId) return
  st.past = [teamId, ...(st.past ?? []).filter(t => t !== teamId)].slice(0, 4)
}

export type Route = 'FA' | '트레이드' | '웨이버' | '룰5'

const mine = (world: World, id: string): boolean => id !== world.me.playerId && !!world.players[id]
const teamOfPlayer = (world: World, id: string): string | undefined => {
  for (const [k, ids] of Object.entries(world.clubs)) if (ids.includes(id)) return k.slice(0, k.indexOf(':'))
  return undefined
}

/** 내 구단 40인에 새로 들어온 선수. 내 구단에서 뛴 적이 있으면 복귀 기사로 쓴다 */
export function welcomePlayer(world: World, id: string, route: Route): void {
  const t = world.me.teamId
  if (!mine(world, id) || !world.forty[t].includes(id)) return
  const name = world.players[id].name, back = (world.status[id].past ?? []).includes(t)
  if (back) post(world, `Welcome Back ↪️ ${name}`, [`${name} 선수가 다시 한번 ${team(t)}의 유니폼을 입습니다!`, `다시 돌아온 ${name} 선수를 환영해주세요!`], [id])
  else post(world, `Welcome 🤝 ${name}`, [`${name} 선수가 ${route}로 ${team(t)}에 합류합니다!`, `${name} 선수에게 뜨거운 환영 바랍니다!`], [id])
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

/** 내 구단 선수의 재계약 */
export function resignPlayer(world: World, id: string): void {
  if (!mine(world, id)) return
  const name = world.players[id].name, t = team(world.me.teamId)
  post(world, `Re-sign ✨ ${name}`, [`${name} 선수가 ${t}${wa(t)}의 동행을 이어갑니다!`, '우리의 이야기는 계속됩니다.'], [id])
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
 * 내 선수 본인이 걸린 이동으로 내 구단이 바뀌면 쓰지 않는다.
 */
export function trackMoves<T>(world: World, ids: (string | null | undefined)[], route: Route, fn: () => T): T {
  const me = world.me.teamId
  const before = ids.filter((x): x is string => !!x).map(id => ({ id, team: teamOfPlayer(world, id), was40: world.forty[me].includes(id) }))
  const out = fn()
  if (world.me.teamId !== me) return out
  for (const b of before) {
    const now = teamOfPlayer(world, b.id)
    if (b.team === me && now && now !== me && b.was40) thanksPlayer(world, b.id, route, now)
    else if (b.team !== me && now === me) welcomePlayer(world, b.id, route)
  }
  return out
}
