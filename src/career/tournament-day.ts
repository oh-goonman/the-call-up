import { simulateGame, type TeamGameSide } from '../sim/game'
import { createRng, hashSeed, type Rng } from '../sim/rng'
import { INDOOR, WIND_MAX, windOf, type Weather } from '../sim/weather'
import type { EventPark } from '../data/event-parks'
import { recordBox } from './box'
import { afterGame, appeared, endOfDay, inGameHurt, mySpot, outcomeOf, type MyGameReport } from './day'
import { applyManagerCall, buildSideFrom, restoreSide, type ManagerCall, type SideSnapshot } from './lineup'
import { onRecovery } from './medical'
import { conditionDelta } from './status'
import { addBatting, addNews, addPitching, type StatLine, type World } from './world'

type Game<T> = { home: T; away: T; runs?: [home: number, away: number] }

/** 대회 구장의 그날 날씨: 돔은 실내, 실외는 그 무렵 기온 범위와 약한 바람(비는 없다). 월드 난수를 쓰지 않는다 */
function venueWeather(world: World, v: EventPark, day: number, key: string): Weather {
  if (v.indoor) return INDOOR
  const rng = createRng(hashSeed(world.seed, 'event-weather', world.year, day, key))
  return { tempC: Math.round(v.temp[0] + rng.next() * (v.temp[1] - v.temp[0])), rain: false, indoor: false, ...windOf(rng.next() * WIND_MAX, rng.next() * 360) }
}

/** AFL·국제전의 하루치 경기를 모두 치른다(대회 구장, 시즌 기록·순위는 건드리지 않는다). 내 팀 경기의 보고서를 돌려준다.
 *  T는 팀을 가리키는 값(AFL은 번호, 국제전은 국적) */
export function playTournamentDay<T>(world: World, rng: Rng, o: {
  games: Game<T>[]; mine: T; day: number; stat: StatLine
  rosters: (t: T) => string[]; teamId: (t: T) => string; allIds: string[]
  date: string                                                // 기록지에 적는 대회 날짜
  call?: ManagerCall; mySide?: SideSnapshot
  boost?: number                                              // 큰경기형: 내 선수 능력치 가산
  rules?: { pitchMax: number; mercy: boolean }                // 대회 규칙(WBC)
  abs?: false                                                 // ABS 챌린지를 쓰지 않는 대회
  pitchCap?: Record<string, number>                           // 투수별 투구 수 상한(윈터리그의 구단 조건)
  greatNews?: boolean                                         // 호수비를 소식으로 남기는가
  onMyGame?: (spot: ReturnType<typeof mySpot>, ran: boolean) => void
  venue?: (g: Game<T>) => EventPark                           // 그 경기의 구장(없으면 중립 실내)
}): MyGameReport | null {
  const id = world.me.playerId
  const side = (t: T): TeamGameSide => {
    const ids = o.rosters(t), teamId = o.teamId(t)
    if (t !== o.mine) return buildSideFrom(world, ids, teamId, o.day)
    const saved = o.mySide?.teamId === teamId ? restoreSide(world, o.mySide, ids) : null
    const hurt = saved && [...saved.lineup.map(x => x.player), saved.startingPitcher, ...saved.bench, ...saved.bullpen].some(p => world.status[p.id].injury)
    if (saved && !hurt) return saved // 아침에 발표한 라인업(감독 결정 포함). 그 뒤 다친 선수가 있으면 다시 짠다
    const built = buildSideFrom(world, ids, teamId, o.day)
    return o.call ? applyManagerCall(world, built, o.day, o.call, ids) : built
  }
  const played = new Set<string>()
  let myGame: MyGameReport | null = null
  for (const g of o.games) {
    const home = side(g.home), away = side(g.away)
    const unavailable = world.status[id].injury !== null
    const condition: Record<string, number> = {}
    for (const t of [home, away]) for (const p of [...t.lineup.map(x => x.player), ...t.bench, t.startingPitcher, ...t.bullpen]) {
      const st = world.status[p.id]
      condition[p.id] = conditionDelta(st.fatigue, st.adaptDays)
    }
    const v = o.venue?.(g), weather = v ? venueWeather(world, v, o.day, String(g.home)) : INDOOR
    const result = simulateGame({ home, away, weather, ...(v && { park: v.geometry }), postseason: false, condition, ...o.rules, ...(o.abs === false && { abs: o.abs }), ...(o.pitchCap && { pitchCap: o.pitchCap }), boost: o.boost ? { id, amount: o.boost } : undefined,
      hurt: inGameHurt(world, o.day, rng.getState()), ...((g.home === o.mine || g.away === o.mine) && { box: true }) }, rng)
    g.runs = [result.homeRuns, result.awayRuns]
    afterGame(world, result, new Set([home.startingPitcher.id, away.startingPitcher.id]), o.day, rng)
    for (const x of appeared(result)) played.add(x)
    if (g.home !== o.mine && g.away !== o.mine) continue
    const mine = g.home === o.mine ? home : away, ran = appeared(result).has(id)
    if (o.greatNews && result.great.includes(id)) addNews(world, '호수비를 펼쳤습니다')
    if (ran) {
      o.stat.g++
      if (mine.lineup.some(x => x.player.id === id) || mine.startingPitcher.id === id) o.stat.gs++
      if (result.batting[id]) addBatting(o.stat.bat, result.batting[id])
      if (result.pitching[id]) addPitching(o.stat.pitch, result.pitching[id])
    }
    const won = g.home === o.mine ? result.homeRuns > result.awayRuns : result.awayRuns > result.homeRuns
    const spot = mySpot(world, mine, result, unavailable, won)
    o.onMyGame?.(spot, ran)
    recordBox(world, result, { day: o.day, date: o.date, level: 'MLB', home: o.teamId(g.home), away: o.teamId(g.away), side: g.home === o.mine ? 'home' : 'away' })
    myGame = {
      level: 'MLB', home: o.teamId(g.home), away: o.teamId(g.away), weather, ...(v && { venue: v.name }),
      ...outcomeOf(result, id), ...spot,
    }
  }
  if (endOfDay(world, played, o.allIds).myRecovered) onRecovery(world)
  return myGame
}
