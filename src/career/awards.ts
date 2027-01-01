import { mean } from '../util'
import { withChecks } from './checks'
import { allStarReason } from './notice-reason'
import { TEAMS, teamDisplayName } from '../data/teams'
import { earnedRuns, simulateGame, type BattingLine, type PitchingLine } from '../sim/game'
import { INDOOR } from '../sim/weather'
import type { FieldPosition, Position } from '../sim/types'
import { recordBox } from './box'
import { mySpot, outcomeOf, type MyGameReport } from './day'
import { eligiblePositions, isUtility } from './generate'
import { buildSideFrom } from './lineup'
import { fromRole, ownerMap, playerLabel, postByClub, refsOf, type Entry } from './news'
import { allStarPlayer, awardPlayer } from './club-news'
import { addPopularity } from './style'
import { overall } from './overall'
import { INFIELD, posKo } from './rules'
import { levelStats, seasonScore } from './perf'
import { mlbPct } from './standings'
import { isRookie, isPitcher, addNews, emptyStat, worldRng, type NewsGroup, type StatLine, type World } from './world'
import { FIELD_POSITIONS as FIELD } from './generate'
import { leanEvent } from './leanings'

type LeagueId = 'AL' | 'NL'
export type AwardResult = {
  year: number; league: LeagueId
  mvp: string; cyYoung: string; roy: string; reliever: string
  goldGlove: Record<string, string>      // 키: 'P','C','1B',...,'RF','UT'
  silverSlugger: Record<string, string>  // 키: 'C',...,'RF','DH','UT'
  comeback?: string                      // 지난 시즌 점수가 없는 첫해에는 없다
}
const posName = (k: string) => (k === 'UT' ? '유틸리티' : posKo(k as Position))
export const AWARD_KO = { mvp: 'MVP', cyYoung: '사이영상', roy: '신인왕', reliever: '올해의 구원투수', goldGlove: '골드글러브', silverSlugger: '실버슬러거', comeback: '재기상' } as const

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

const statOf = (w: World, id: string): StatLine => levelStats(w, id).find(r => r.level === 'MLB')?.stat ?? emptyStat()
const value = (w: World, id: string) => (isPitcher(w, id) ? pitchValue(statOf(w, id).pitch) * 0.8 : batValue(statOf(w, id).bat))
/** MVP만 보는 값: 성적에 수비·주루·팀 성적을 조금 얹는다 */
function mvpScore(w: World, id: string, teamPct: number): number {
  const p = w.players[id], s = statOf(w, id)
  const defense = p.position === 'P' || p.position === 'DH' ? 0 : (p.bat.fielding - 50) * 0.1 * Math.min(1, s.g / 150)
  const running = p.position === 'P' ? 0 : s.bat.sb * 0.2 - s.bat.cs * 0.4
  return value(w, id) + defense + running + Math.max(0, teamPct - 0.5) * 20
}

const starStat = statOf
/** 올스타 출전 조건: 타자 150타석, 투수 8선발이나 20경기 */
function playedEnough(w: World, id: string): boolean {
  const s = starStat(w, id)
  return isPitcher(w, id) ? s.gs >= 8 || s.g >= 20 : s.bat.pa >= 150
}
/** 성적 + 능력치에서 나오는 인기. 내 선수는 팬 인기를 최대 8점 더한다 */
function starScore(w: World, id: string): number {
  const s = starStat(w, id), fame = id === w.me.playerId ? w.me.popularity * 0.08 : 0
  return (isPitcher(w, id) ? pitchValue(s.pitch) * 0.8 : batValue(s.bat)) + (overall(w.players[id]) - 50) * 0.5 + fame
}

function mlbIds(w: World, league: LeagueId): string[] {
  return TEAMS.filter(t => t.league === league).flatMap(t => Object.entries(w.clubs)
    .filter(([key]) => key.startsWith(t.id + ':')).flatMap(([key, ids]) => key.endsWith(':MLB') ? ids : ids.filter(id => w.played?.[id] === 'MLB' || w.left?.[id]?.MLB)))
}
const best = (ids: string[], f: (id: string) => number): string | undefined => ids.length ? ids.reduce((a, b) => (f(b) > f(a) ? b : a)) : undefined
const top = (ids: string[], f: (id: string) => number, n: number) => [...ids].sort((a, b) => f(b) - f(a)).slice(0, n)

/** 올스타 명단에 적는 자리 구분 */
const starGroup = (p: Position): string => p === 'P' ? '투수' : p === 'C' ? '포수' : p === 'DH' ? '지명타자' : INFIELD.includes(p) ? '내야수' : '외야수'

/** 리그별 올스타 */
function pickStars(world: World): { AL: string[]; NL: string[] } {
  const out = { AL: [] as string[], NL: [] as string[] }
  for (const lg of LEAGUES) {
    // 조건을 못 채운 선수는 자리가 빌 때만 뽑는다. 내 선수는 조건을 채워야 한다
    const ids = mlbIds(world, lg).filter(id => !world.status[id].il && (id !== world.me.playerId || playedEnough(world, id)))
    const score = (id: string) => starScore(world, id) + (playedEnough(world, id) ? 1000 : 0)
    const picked = new Set<string>()
    const take = (id: string | undefined) => { if (id && !picked.has(id)) picked.add(id) }
    const hit = ids.filter(id => !isPitcher(world, id))
    for (const pos of [...FIELD, 'DH'] as const) { const id = best(hit.filter(id => world.players[id].position === pos && !picked.has(id)), score); take(id) }
    for (const id of top(hit.filter(id => !picked.has(id)), score, 3)) take(id)
    const pit = ids.filter(id => isPitcher(world, id))
    for (const id of top(pit.filter(id => statOf(world, id).gs >= 5), score, 5)) take(id)
    for (const id of top(pit.filter(id => !picked.has(id)), score, 3)) take(id)
    out[lg] = [...picked]
  }
  return out
}

export const selectAllStars = (world: World): { AL: string[]; NL: string[] } => pickStars(world)

/** 올스타를 뽑아 world.allStars에 넣고 명단을 MLB 탭에 올린다. 내 구단 선수가 맨 위다. */
export function announceAllStars(world: World, include?: string): void {
  const s = pickStars(world), owner = ownerMap(world)
  if (include && !s.AL.includes(include) && !s.NL.includes(include)) { // 관리자 모드: 그 리그의 마지막 자리를 내준다
    const list = s[TEAMS.find(t => t.id === owner.get(include))?.league ?? 'AL']
    list[list.length - 1] = include
  }
  world.allStars = s
  const entries: Entry[] = (['AL', 'NL'] as const).flatMap(lg => s[lg].map(id => ({
    id, teamId: owner.get(id) ?? world.me.teamId,
    text: `${lg} ${starGroup(world.players[id].position)}: ${playerLabel(world, id)}`,
  })))
  postByClub(world, '올스타전 선정 명단', entries)
  for (const id of [...s.AL, ...s.NL]) if (owner.get(id) === world.me.teamId) allStarPlayer(world, id)
  if (s.AL.concat(s.NL).includes(world.me.playerId)) addNews(world, withChecks('올스타에 선정됐습니다.', allStarReason(world)), undefined, true, { ...fromRole(world, 'manager'), bio: '올스타 선정' })
}

/** 발표한 올스타(없으면 지금 뽑아)로 한 경기를 한다. 스탯·순위는 건드리지 않는다. mine은 내 선수가 뽑혀 뛸 수 있었을 때의 결과 */
export function playAllStarGame(world: World): { alRuns: number; nlRuns: number; mine: MyGameReport | null } {
  const stars = world.allStars ?? selectAllStars(world)
  world.allStars = stars
  const id = world.me.playerId
  // 투수는 모두 한 번씩 나오게 불펜에 넣고, 내 선수를 맨 앞에 둔다
  const side = (ids: string[], name: string) => {
    const built = buildSideFrom(world, ids, name, world.dayIndex)
    const bullpen = ids.filter(x => x !== built.startingPitcher.id && world.players[x].position === 'P' && !world.status[x].injury)
      .sort((a, b) => Number(b === id) - Number(a === id)).map(x => world.players[x])
    return { ...built, bullpen }
  }
  // 홈은 해마다 바뀐다(2027년은 내셔널리그)
  const [homeLg, awayLg]: [LeagueId, LeagueId] = world.year % 2 ? ['NL', 'AL'] : ['AL', 'NL']
  const home = side(stars[homeLg], homeLg), away = side(stars[awayLg], awayLg)
  const unavailable = world.status[id].injury !== null
  const at = stars[homeLg].includes(id) ? 'home' : stars[awayLg].includes(id) ? 'away' : null
  const g = simulateGame({ home, away, weather: INDOOR, postseason: false, exhibition: true, ...(at && !unavailable && { box: true }) }, worldRng(world))
  const runs = { [homeLg]: g.homeRuns, [awayLg]: g.awayRuns } as Record<LeagueId, number>
  // 경기 MVP: 이 경기 기록으로 가장 값진 선수
  const score = (id: string) => (g.batting[id] ? batValue(g.batting[id]) : 0) + (g.pitching[id] ? pitchValue(g.pitching[id]) * 0.8 : 0)
  const mvp = [...new Set([...Object.keys(g.batting), ...Object.keys(g.pitching)])].reduce((a, b) => (score(b) > score(a) ? b : a))
  const owner = ownerMap(world).get(mvp)
  addNews(world, `올스타전 결과: AL ${runs.AL} - NL ${runs.NL} · MVP ${playerLabel(world, mvp)}${owner ? ` — ${teamDisplayName(owner, 'MLB')}` : ''}`, 'office', false, { refs: refsOf(world, [mvp]) })
  if (mvp === world.me.playerId) { addPopularity(world, 3); addNews(world, '올스타전 MVP에 뽑혔습니다', 'mine', true, { ...fromRole(world, 'media'), bio: '올스타전 MVP' }); addNews(world,
    '올스타전 MVP에 뽑혔습니다', undefined, false, { ...fromRole(world, 'manager'), bio: '' }) } // 둘째는 일정 항목용
  if (at) recordBox(world, g, { day: world.dayIndex, level: 'MLB', home: homeLg, away: awayLg, side: at, allStar: true })
  const mine: MyGameReport | null = at && !unavailable ? {
    level: 'MLB', home: homeLg, away: awayLg, weather: INDOOR, scheduled: 9, allStar: at,
    ...outcomeOf(g, id),
    ...mySpot(world, at === 'home' ? home : away, g, false, false),
  } : null
  return { alRuns: runs.AL, nlRuns: runs.NL, mine }
}

export function computeAwards(world: World): AwardResult[] {
  const results: AwardResult[] = []
  const me = world.me
  const give = (lg: LeagueId, id: string, name: string) => { if (id === me.playerId) me.awards.push(`${world.year} ${lg} ${name}`) } // 소식은 시상식 날짜에 announceAwards가 낸다
  for (const league of LEAGUES) {
    const ids = mlbIds(world, league)
    const pit = ids.filter(id => isPitcher(world, id))
    const st = (id: string) => statOf(world, id)
    const val = (id: string) => value(world, id)
    const rookies = ids.filter(id => isRookie(world.status[id]))
    const pct = new Map(TEAMS.filter(t => t.league === league).flatMap(t => Object.entries(world.clubs).filter(([key]) => key.startsWith(t.id + ':')).flatMap(([, ids]) => ids.map(id => [id, mlbPct(world, t.id)] as const))))
    // 재기상: 뛴 적이 있는 선수 가운데 지난 시즌보다 가장 크게 오른 선수. 지난 점수가 없으면(부상·결장) -1로 본다
    const gain = (id: string) => seasonScore(world, id, 'MLB') - (world.history?.[id]?.find(([y, l]) => y === world.year - 1 && l === 'MLB')?.[3] ?? world.prev?.[id] ?? -1)
    const bounced = Object.keys(world.history ?? world.prev ?? {}).length
      ? ids.filter(id => world.status[id].mlbSeasons > 0 && (isPitcher(world, id) ? st(id).pitch.outs >= 150 : st(id).bat.pa >= 200) && seasonScore(world, id, 'MLB') > 0 && gain(id) >= 1)
      : []
    const sp = pit.filter(id => st(id).gs >= 10)
    const sp2 = sp.length ? sp : pit.filter(id => st(id).gs >= 1)
    const rp = pit.filter(id => st(id).gs <= 3 && st(id).pitch.outs >= 60)
    const rp2 = rp.length ? rp : pit.filter(id => st(id).gs <= 3)
    const relieverScore = (id: string) => pitchValue(st(id).pitch) * 2 + st(id).pitch.k * 0.05

    const gloveScore = (id: string, pos: FieldPosition | 'UT') => {
      const p = world.players[id]
      const skill = pos === 'UT' ? mean(eligiblePositions(p).map(x => p.posSkill![x])) : p.posSkill![pos]
      return (p.bat.fielding * skill) / 100 * 0.6 + st(id).field * 0.1 + st(id).g * 0.05
    }
    const glove: Record<string, string> = {}, slug: Record<string, string> = {}
    const hit = ids.filter(id => !isPitcher(world, id))
    const glovePit = best(pit.filter(id => st(id).pitch.outs >= 300), id => world.players[id].bat.fielding * 0.6 + st(id).pitch.outs * 0.03)
    if (glovePit) glove.P = glovePit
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
      mvp: best(ids, id => mvpScore(world, id, pct.get(id)!))!, cyYoung: best(sp2.length ? sp2 : pit, val)!,
      roy: best(rookies.length ? rookies : ids, val)!, reliever: best(rp2.length ? rp2 : pit, relieverScore)!,
      goldGlove: glove, silverSlugger: slug, comeback: best(bounced, gain),
    }
    results.push(r)
    give(league, r.mvp, AWARD_KO.mvp); give(league, r.cyYoung, AWARD_KO.cyYoung); give(league, r.roy, AWARD_KO.roy); give(league, r.reliever, AWARD_KO.reliever)
    if (r.comeback) give(league, r.comeback, AWARD_KO.comeback)
    for (const [k, id] of Object.entries(glove)) give(league, id, `${AWARD_KO.goldGlove}(${posName(k)})`)
    for (const [k, id] of Object.entries(slug)) give(league, id, `${AWARD_KO.silverSlugger}(${posName(k)})`)
  }
  world.lastAwards = results
  return results
}

/** 시상식 날짜. week는 비시즌 주(0 = 11월 1주), weekday는 0 = 일요일 */
const CEREMONY: { week: number; weekday: number; cats: ('goldGlove' | 'silverSlugger' | 'comeback' | 'roy' | 'reliever' | 'cyYoung' | 'mvp')[] }[] = [
  { week: 0, weekday: 0, cats: ['goldGlove', 'silverSlugger'] },
  { week: 1, weekday: 1, cats: ['comeback', 'roy'] },
  { week: 1, weekday: 3, cats: ['reliever', 'cyYoung'] },
  { week: 1, weekday: 4, cats: ['mvp'] },
]

/** 한 시상의 수상 줄. 줄과 ids는 같은 순서다 */
function winners(world: World, owner: Map<string, string>, r: AwardResult, cat: (typeof CEREMONY)[number]['cats'][number]): { id: string; pos: string; line: string }[] {
  const win = r[cat]
  const entries: [string, string][] = !win ? [] : typeof win === 'string' ? [['', win]] : Object.entries(win).map(([k, id]) => [posName(k), id])
  return entries.map(([pos, id]) => ({ id, pos, line: `${playerLabel(world, id)}${owner.get(id) ? ` — ${teamDisplayName(owner.get(id)!, 'MLB')}` : ''}` }))
}

/** 올해 그 비시즌 주에 열리는 시상식. 결과가 없으면 빈 목록 */
const ceremoniesOn = (world: World, week: number) => world.lastAwards?.[0]?.year !== world.year ? [] : CEREMONY.filter(c => c.week === week)
  .map(c => ({ ...c, cats: c.cats.filter(cat => world.lastAwards!.some(r => r[cat])) })) // 받은 사람이 없는 상(첫해의 재기상)은 뺀다

/** 그 비시즌 주에 열리는 시상식 소식을 낸다. 시상마다 한 글이고 내 수상 소식도 이때 나온다. */
export function announceAwards(world: World, week: number): void {
  const results = world.lastAwards, owner = ownerMap(world), me = world.me.playerId
  for (const { weekday, cats } of ceremoniesOn(world, week)) {
    for (const cat of cats) {
      const lines: string[] = [], ids: string[] = []
      for (const r of results!) for (const { id, pos, line } of winners(world, owner, r, cat)) {
        lines.push(`${r.league}${pos ? ` ${pos}` : ''}: ${line}`); ids.push(id)
        if (cat === 'mvp' || cat === 'cyYoung' || cat === 'roy' || cat === 'reliever') leanEvent(world, id, 'title')   // 개인 주요 타이틀
        if (owner.get(id) === world.me.teamId) awardPlayer(world, id, `${r.league} ${AWARD_KO[cat]}${pos ? `(${pos})` : ''}`, { weekday })
        if (id === me) addNews(world, `${world.year}년 ${r.league} ${AWARD_KO[cat]}${pos ? `(${pos})` : ''}을(를) 수상했습니다`, 'mine', true,
          { weekday, ...fromRole(world, 'front'), bio: `${r.league} ${AWARD_KO[cat]}${pos ? `(${pos})` : ''} 수상`, ceremony: true })
      }
      addNews(world, `${AWARD_KO[cat]} 수상자가 발표됐습니다`, 'office', false, { title: `${world.year}시즌 ${AWARD_KO[cat]} 시상 결과`, lines, refs: refsOf(world, ids), weekday })
    }
  }
}

/** 일정 목록의 시상식 항목: 날짜마다 하나, 내 리그를 먼저 둔다 */
export function ceremonyCards(world: World, week: number): { title: string; text: string; groups: NewsGroup[] }[] {
  const owner = ownerMap(world), me = world.me.playerId
  const mine = TEAMS.find(t => t.id === world.me.teamId)!.league
  return ceremoniesOn(world, week).map(({ cats }) => {
    const won: string[] = []
    const groups = [...world.lastAwards!].sort((a, b) => Number(b.league === mine) - Number(a.league === mine)).map(r => ({
      head: r.league === 'AL' ? '아메리칸리그' : '내셔널리그',
      lines: cats.flatMap(cat => winners(world, owner, r, cat).map(({ id, pos, line }) => {
        const label = pos ? `${AWARD_KO[cat]}(${pos})` : AWARD_KO[cat]
        if (id === me) won.push(`${r.league} ${label}`)
        return `${id === me ? '★ ' : ''}${label}: ${line}`
      })),
    }))
    const names = cats.map(c => AWARD_KO[c]).join('·')
    return { title: `시상식 · ${names}`, text: `${names} 수상자가 발표됐습니다.${won.length ? `\n★ 내 수상: ${won.join(', ')}` : ''}`, groups }
  })
}

