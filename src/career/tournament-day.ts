import { simulateGame, type TeamGameSide } from '../sim/game'
import type { Rng } from '../sim/rng'
import { INDOOR } from '../sim/weather'
import { afterGame, appeared, endOfDay, inGameHurt, mySpot, type MyGameReport } from './day'
import { applyManagerCall, buildSideFrom, restoreSide, type ManagerCall, type SideSnapshot } from './lineup'
import { onRecovery } from './medical'
import { conditionDelta } from './status'
import { addBatting, addNews, addPitching, type StatLine, type World } from './world'

type Game<T> = { home: T; away: T; runs?: [home: number, away: number] }

/** AFL·국제전의 하루치 경기를 모두 치른다(실내, 시즌 기록·순위는 건드리지 않는다). 내 팀 경기의 보고서를 돌려준다.
 *  T는 팀을 가리키는 값(AFL은 번호, 국제전은 국적) */
export function playTournamentDay<T>(world: World, rng: Rng, o: {
  games: Game<T>[]; mine: T; day: number; stat: StatLine
  rosters: (t: T) => string[]; teamId: (t: T) => string; allIds: string[]
  call?: ManagerCall; mySide?: SideSnapshot
  boost?: number                                              // 큰경기형: 내 선수 능력치 가산
  rules?: { pitchMax: number; mercy: boolean }                // 대회 규칙(WBC)
  greatNews?: boolean                                         // 호수비를 소식으로 남기는가
  onMyGame?: (spot: ReturnType<typeof mySpot>, ran: boolean) => void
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
      condition[p.id] = conditionDelta(rng, st.fatigue, st.adaptDays)
    }
    const result = simulateGame({ home, away, weather: INDOOR, postseason: false, physics: true, condition, ...o.rules, boost: o.boost ? { id, amount: o.boost } : undefined,
      hurt: inGameHurt(world, o.day, rng.getState()) }, rng)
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
    const spot = mySpot(world, mine, result, unavailable)
    o.onMyGame?.(spot, ran)
    myGame = {
      level: 'MLB', home: o.teamId(g.home), away: o.teamId(g.away), homeRuns: result.homeRuns, awayRuns: result.awayRuns, innings: result.innings, weather: INDOOR,
      postponed: false, played: ran, bat: result.batting[id] ?? null, pitch: result.pitching[id] ?? null, ...spot,
    }
  }
  if (endOfDay(world, played, o.allIds).myRecovered) onRecovery(world)
  return myGame
}
