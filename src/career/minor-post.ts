import { TEAMS, type Level } from '../data/teams'
import { seriesGame, type Series } from './postseason'
import type { ScheduledGame, ScheduleDay } from './schedule'
import { clubKey, type Standing, type World } from './world'

/** 마이너 레벨의 포스트시즌. 내 레벨만, 내 팀이 올랐을 때만 치른다. 리그는 AL·NL로 나눈다(루키는 통합). */
export type MinorSeries = Omit<Series, 'round' | 'league' | 'low'> & { round: 'SF' | 'F'; league: 'AL' | 'NL' | 'MiLB'; low: string }
export type MinorPost = { level: Level; team: string; series: MinorSeries[]; champion: string | null; told?: true }

const MINORS: Level[] = ['ROK', 'A', 'A+', 'AA', 'AAA']
const levelDays = (schedule: ScheduleDay[], level: Level): number[] => schedule.flatMap((d, i) => (d.games.some(g => g.level === level) ? [i] : []))
/** 마지막 정규 경기 다음다음 날 */
export const minorStart = (world: World, level: Level): number => levelDays(world.schedule, level).at(-1)! + 2

/** 전반기가 끝나는 날, 그날 경기 전의 순위를 남긴다. 루키는 반기를 나누지 않는다 */
export function snapshotHalf(world: World, day: number): void {
  for (const level of MINORS.slice(1)) {
    const days = levelDays(world.schedule, level)
    if (days[Math.floor(days.length / 2)] !== day) continue
    for (const t of TEAMS) (world.half ??= {})[clubKey(t.id, level)] = { ...world.standings[clubKey(t.id, level)] }
  }
}

/** 승률 → 득실차 → 팀 id 순 */
const ranked = (ids: string[], of: (id: string) => Standing): string[] => [...ids].sort((a, b) => {
  const x = of(a), y = of(b)
  return y.w / (y.w + y.l || 1) - x.w / (x.w + x.l || 1) || y.rs - y.ra - (x.rs - x.ra) || (a < b ? -1 : a > b ? 1 : 0)
})

const mk = (round: MinorSeries['round'], league: MinorSeries['league'], high: string, low: string, need: number): MinorSeries =>
  ({ round, league, high, low, wins: { high: 0, low: 0 }, need, games: 0, winner: null })

/** 오늘이 내 레벨의 시작일이고 내 팀이 올랐으면 대진을 만든다. 팀이나 레벨이 바뀐 대진은 지운다. 새로 만들었으면 true */
export function seedMinorPost(world: World): boolean {
  const { me } = world
  if (world.minorPost && (world.minorPost.level !== me.level || world.minorPost.team !== me.teamId || me.freeAgent)) delete world.minorPost
  const level = me.level
  if (level === 'MLB' || me.freeAgent || world.minorPost || world.dayIndex !== minorStart(world, level)) return false
  const full = (id: string) => world.standings[clubKey(id, level)]
  const series: MinorSeries[] = []
  if (level === 'ROK') {
    const [a, b, c, d] = ranked(TEAMS.map(t => t.id), full)
    series.push(mk('SF', 'MiLB', a, d, 1), mk('SF', 'MiLB', b, c, 1))
  } else for (const lg of ['AL', 'NL'] as const) {
    const ids = TEAMS.filter(t => t.league === lg).map(t => t.id)
    const half = (id: string) => world.half?.[clubKey(id, level)]
    // shortcut: 반기 순위를 남기기 전의 저장은 시즌 전체 1·2위가 붙는다. 다음 해부터는 반기 우승팀
    const known = ids.every(half)
    const first = ranked(ids, known ? id => half(id)! : full)[0]
    const later = known ? (id: string) => { const h = half(id)!, f = full(id); return { w: f.w - h.w, l: f.l - h.l, rs: f.rs - h.rs, ra: f.ra - h.ra } } : full
    series.push(mk('SF', lg, first, ranked(ids, later).find(id => id !== first)!, 2))
  }
  if (!series.some(s => s.high === me.teamId || s.low === me.teamId)) return false
  world.minorPost = { level, team: me.teamId, series, champion: null }
  return true
}

/** 지금 라운드에서 끝나지 않은 시리즈의 오늘 경기 */
export function minorGames(world: World): { s: MinorSeries; g: ScheduledGame }[] {
  const post = world.minorPost
  if (!post || post.champion || world.phase !== 'season') return []
  return post.series.filter(s => !s.winner).map(s => ({ s, g: { level: post.level, ...seriesGame(s) } }))
}

/** 내가 뛰는 대진인가(팀·레벨이 그대로이고 아직 탈락·우승 전) */
export const inMinorPost = (world: World): boolean =>
  !!world.minorPost && !world.minorPost.told && !world.me.freeAgent && world.minorPost.level === world.me.level && world.minorPost.team === world.me.teamId

/** 한 경기 결과를 적는다. 준결승이 모두 끝나면 결승을 만들고, 결승이 끝나면 우승팀을 정한다 */
export function recordMinor(world: World, s: MinorSeries, homeWon: boolean): void {
  const post = world.minorPost!
  const highWon = homeWon === (seriesGame(s).home === s.high)
  s.games++
  if (highWon) s.wins.high++; else s.wins.low++
  if (s.wins.high < s.need && s.wins.low < s.need) return
  s.winner = highWon ? s.high : s.low
  if (s.round === 'F') { post.champion = s.winner; return }
  const semis = post.series.filter(x => x.round === 'SF')
  if (semis.some(x => !x.winner)) return
  const [high, low] = ranked(semis.map(x => x.winner!), id => world.standings[clubKey(id, post.level)])
  post.series.push(mk('F', 'MiLB', high, low, post.level === 'AAA' ? 1 : 2)) // 트리플A 결승은 단판
}

/** 내 팀의 우승·탈락을 한 번만 알려 준다 */
export function minorOutcome(world: World): 'champion' | 'out' | null {
  const post = world.minorPost
  if (!post || post.told) return null
  const champion = post.champion === post.team
  const out = post.series.some(s => s.winner && s.winner !== post.team && (s.high === post.team || s.low === post.team))
  if (!champion && !out) return null
  post.told = true
  return champion ? 'champion' : 'out'
}
