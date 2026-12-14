import { TEAMS } from '../data/teams'
import { earnedRuns, simulateGame, type BattingLine, type PitchingLine } from '../sim/game'
import { INDOOR } from '../sim/weather'
import type { FieldPosition } from '../sim/types'
import { eligiblePositions, isUtility } from './generate'
import { buildSideFrom } from './lineup'
import { overall } from './overall'
import { POSITION_KO, ROOKIE_MAX_DAYS } from './rules'
import { addNews, clubKey, emptyStat, worldRng, type StatLine, type World } from './world'

export type LeagueId = 'AL' | 'NL'
export type AwardResult = {
  year: number; league: LeagueId
  mvp: string; cyYoung: string; roy: string; reliever: string
  goldGlove: Record<string, string>      // 키: 'C','1B',...,'RF','UT'
  silverSlugger: Record<string, string>  // 키: 'C',...,'RF','DH','UT'
}
export const AWARD_KO = { mvp: 'MVP', cyYoung: '사이영상', roy: '신인왕', reliever: '올해의 구원투수', goldGlove: '골드글러브', silverSlugger: '실버슬러거' } as const

const FIELD: FieldPosition[] = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']
const LEAGUES: LeagueId[] = ['AL', 'NL']

/** (OPS − 0.65) × 타석 / 10. 타석이 없으면 0. */
export function batValue(l: BattingLine): number {
  if (l.pa === 0) return 0
  const obpDen = l.ab + l.bb + l.hbp + l.sf
  const obp = obpDen ? (l.h + l.bb + l.hbp) / obpDen : 0
  const slg = l.ab ? (l.h - l.d - l.t - l.hr + 2 * l.d + 3 * l.t + 4 * l.hr) / l.ab : 0
  return ((obp + slg - 0.65) * l.pa) / 10
}

/** (4.6 − 평균자책) × 이닝 / 9. 아웃이 없으면 0. */
export function pitchValue(l: PitchingLine): number {
  if (l.outs === 0) return 0
  return ((4.6 - (earnedRuns(l) * 27) / l.outs) * (l.outs / 3)) / 9
}

const statOf = (w: World, id: string): StatLine => w.stats[id] ?? emptyStat()
const isPitcher = (w: World, id: string) => w.players[id].position === 'P'
const value = (w: World, id: string) => (isPitcher(w, id) ? pitchValue(statOf(w, id).pitch) * 0.8 : batValue(statOf(w, id).bat))
const popularity = (w: World, id: string) => (id === w.me.playerId ? w.me.popularity : (overall(w.players[id]) - 50) * 0.5)
const starScore = (w: World, id: string) => value(w, id) + popularity(w, id)

function mlbIds(w: World, league: LeagueId): string[] {
  return TEAMS.filter(t => t.league === league).flatMap(t => w.clubs[clubKey(t.id, 'MLB')])
}
const best = (ids: string[], f: (id: string) => number): string | undefined => ids.length ? ids.reduce((a, b) => (f(b) > f(a) ? b : a)) : undefined
const top = (ids: string[], f: (id: string) => number, n: number) => [...ids].sort((a, b) => f(b) - f(a)).slice(0, n)

export function selectAllStars(world: World): { AL: string[]; NL: string[] } {
  const out = { AL: [] as string[], NL: [] as string[] }
  for (const lg of LEAGUES) {
    const ids = mlbIds(world, lg).filter(id => !world.status[id].il)
    const score = (id: string) => starScore(world, id)
    const picked = new Set<string>()
    const take = (id: string | undefined) => { if (id && !picked.has(id)) picked.add(id) }
    const hit = ids.filter(id => !isPitcher(world, id))
    for (const pos of [...FIELD, 'DH'] as const) take(best(hit.filter(id => world.players[id].position === pos && !picked.has(id)), score))
    for (const id of top(hit.filter(id => !picked.has(id)), score, 3)) take(id)
    const pit = ids.filter(id => isPitcher(world, id))
    for (const id of top(pit.filter(id => statOf(world, id).gs >= 5), score, 5)) take(id)
    for (const id of top(pit.filter(id => !picked.has(id)), score, 3)) take(id)
    out[lg] = [...picked]
  }
  return out
}

/** 올스타를 뽑아 `world.allStars`에 넣고 한 경기를 한다. 스탯·순위는 건드리지 않는다. */
export function playAllStarGame(world: World): { alRuns: number; nlRuns: number } {
  const stars = selectAllStars(world)
  world.allStars = stars
  if (stars.AL.concat(stars.NL).includes(world.me.playerId)) addNews(world, '올스타에 선정됐습니다', undefined, true)
  const g = simulateGame({
    home: buildSideFrom(world, stars.NL, 'NL', world.dayIndex), away: buildSideFrom(world, stars.AL, 'AL', world.dayIndex),
    weather: INDOOR, postseason: false,
  }, worldRng(world))
  addNews(world, `올스타전: AL ${g.awayRuns} - NL ${g.homeRuns}`)
  return { alRuns: g.awayRuns, nlRuns: g.homeRuns }
}

export function computeAwards(world: World): AwardResult[] {
  const results: AwardResult[] = []
  const me = world.me
  const give = (lg: LeagueId, id: string, name: string) => {
    if (id !== me.playerId) return
    me.awards.push(`${world.year} ${lg} ${name}`)
    addNews(world, `${world.year}년 ${lg} ${name}을(를) 수상했습니다`, undefined, true)
  }
  for (const league of LEAGUES) {
    const ids = mlbIds(world, league)
    const pit = ids.filter(id => isPitcher(world, id))
    const st = (id: string) => statOf(world, id)
    const val = (id: string) => value(world, id)
    const rookies = ids.filter(id => world.status[id].mlbSeasons === 0 && world.status[id].mlbDays - world.status[id].seasonMlbDays <= ROOKIE_MAX_DAYS)
    const sp = pit.filter(id => st(id).gs >= 10)
    const sp2 = sp.length ? sp : pit.filter(id => st(id).gs >= 1)
    const rp = pit.filter(id => st(id).gs <= 3 && st(id).pitch.outs >= 60)
    const rp2 = rp.length ? rp : pit.filter(id => st(id).gs <= 3)
    const relieverScore = (id: string) => pitchValue(st(id).pitch) * 2 + st(id).pitch.k * 0.05

    const gloveScore = (id: string, pos: FieldPosition | 'UT') => {
      const p = world.players[id]
      const skill = pos === 'UT' ? avg(eligiblePositions(p).map(x => p.posSkill![x])) : p.posSkill![pos]
      return (p.bat.fielding * skill) / 100 * 0.6 + st(id).field * 0.1 + st(id).g * 0.05
    }
    const glove: Record<string, string> = {}, slug: Record<string, string> = {}
    const hit = ids.filter(id => !isPitcher(world, id))
    for (const pos of [...FIELD, 'UT'] as const) {
      const pool = hit.filter(id => (pos === 'UT' ? isUtility(world.players[id]) : world.players[id].position === pos) && st(id).g >= 60)
      const w = best(pool, id => gloveScore(id, pos))
      if (w) glove[pos] = w
    }
    for (const pos of [...FIELD, 'DH', 'UT'] as const) {
      const all = hit.filter(id => (pos === 'UT' ? isUtility(world.players[id]) : world.players[id].position === pos))
      const enough = all.filter(id => st(id).bat.pa >= 200)
      const w = best(enough.length ? enough : all, id => batValue(st(id).bat))
      if (w) slug[pos] = w
    }

    const r: AwardResult = {
      year: world.year, league,
      mvp: best(ids, val)!, cyYoung: best(sp2.length ? sp2 : pit, val)!,
      roy: best(rookies.length ? rookies : ids, val)!, reliever: best(rp2.length ? rp2 : pit, relieverScore)!,
      goldGlove: glove, silverSlugger: slug,
    }
    results.push(r)
    give(league, r.mvp, AWARD_KO.mvp); give(league, r.cyYoung, AWARD_KO.cyYoung); give(league, r.roy, AWARD_KO.roy); give(league, r.reliever, AWARD_KO.reliever)
    const posName = (k: string) => (k === 'UT' ? '유틸리티' : POSITION_KO[k as FieldPosition | 'DH'])
    for (const [k, id] of Object.entries(glove)) give(league, id, `${AWARD_KO.goldGlove}(${posName(k)})`)
    for (const [k, id] of Object.entries(slug)) give(league, id, `${AWARD_KO.silverSlugger}(${posName(k)})`)
  }
  world.lastAwards = results
  return results
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
