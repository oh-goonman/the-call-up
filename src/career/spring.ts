import { aflBonus } from './afl'
import { TEAMS, type Level } from '../data/teams'
import { simulateGame, type TeamGameSide } from '../sim/game'
import { defaultPlan } from '../sim/plan'
import type { Player } from '../sim/types'
import { INDOOR } from '../sim/weather'
import { replaceable } from './freeagents'
import { buildSide, buildSideFrom, rotationOf } from './lineup'
import { overall } from './overall'
import { springScore } from './perf'
import { OFFSEASON } from './rules'
import { addBatting, addPitching, clubKey, emptyStat, worldRng, type World } from './world'

const me = (w: World): Player => w.players[w.me.playerId]

/** 메이저에서 내가 밀어낼 자리: 같은 포지션(없으면 야수 전체)에서 가장 약한 선수 */
export function majorRival(world: World): Player | null {
  const id = world.me.playerId, team = world.me.teamId
  const rival = replaceable(world, team, me(world).position, 'MLB')
    ?? world.clubs[clubKey(team, 'MLB')].filter(x => x !== id && world.players[x].position !== 'P')
      .sort((a, b) => overall(world.players[a]) - overall(world.players[b]))[0]
  return rival ? world.players[rival] : null
}

/** 내가 뛰는 캠프. 40인과 실력이 비슷한 AA·AAA(초청선수)는 메이저 캠프. FA·부상이면 null */
export function campOf(world: World): Level | null {
  const id = world.me.playerId, st = world.status[id], level = world.me.level
  if (world.me.retired || world.me.freeAgent || st.il || st.injury) return null
  if (level === 'MLB' || world.forty[world.me.teamId].includes(id)) return 'MLB'
  if (level !== 'AAA' && level !== 'AA') return level
  const rival = majorRival(world)
  return !rival || overall(me(world)) + aflBonus(world) >= overall(rival) - OFFSEASON.inviteGap ? 'MLB' : level
}

/** 캠프 첫 주: 지난 시즌의 피로와 등판 간격, 지난 캠프 기록을 지운다 */
export function openCamp(world: World): void {
  for (const st of Object.values(world.status)) { st.fatigue = 0; st.availableFromDay = -99; st.lastStartDay = st.lastPitchDay = -99 }
  delete world.me.spring
}

/** 캠프 한 주의 시범경기. 순위·정규 기록·피로·부상은 건드리지 않고 내 기록만 모은다. 안 뛰면 null */
export function springWeek(world: World): string | null {
  const level = campOf(world)
  if (!level) return null
  const id = world.me.playerId, p = me(world), team = world.me.teamId, day = world.dayIndex
  const rng = worldRng(world)
  const ids = world.clubs[clubKey(team, level)].filter(x => x !== id)
  const isP = p.position === 'P', starter = isP && rotationOf(world, [...ids, id]).some(q => q.id === id)
  const others = TEAMS.map(t => t.id).filter(t => t !== team)
  const week = emptyStat()
  for (let g = 0; g < OFFSEASON.springGames; g++) {
    const side = buildSideFrom(world, ids, team, day)
    let mine: TeamGameSide = side
    if (!isP && g % 2 === 0) { // 타자는 5경기 중 3경기 선발
      const at = Math.max(0, side.lineup.findIndex(s => s.position === p.position) >= 0 ? side.lineup.findIndex(s => s.position === p.position) : side.lineup.findIndex(s => s.position === 'DH'))
      const lineup = side.lineup.map((s, i) => (i === at ? { player: p, position: s.position } : s))
      mine = withPlan({ ...side, lineup })
    } else if (starter && g === 0) mine = { ...side, startingPitcher: p }
    else if (isP && !starter) mine = withPlan({ ...side, bullpen: [p, ...side.bullpen.slice(0, -1)] })
    const opp = buildSide(world, others[Math.floor(rng.next() * others.length)], level, day)
    const result = simulateGame({ home: g % 2 ? opp : mine, away: g % 2 ? mine : opp, weather: { ...INDOOR }, postseason: false }, rng)
    const bat = result.batting[id], pitch = result.pitching[id]
    if (bat) addBatting(week.bat, bat)
    if (pitch) addPitching(week.pitch, pitch)
    if (bat || pitch) week.g++
  }
  const total = (world.me.spring ??= emptyStat())
  total.g += week.g; addBatting(total.bat, week.bat); addPitching(total.pitch, week.pitch)
  const outs = week.pitch.outs
  const line = !week.g ? '출전하지 않았습니다'
    : isP ? `${week.g}경기 ${Math.floor(outs / 3)}${outs % 3 ? ` ${outs % 3}/3` : ''}이닝 ${week.pitch.r}실점`
    : `${week.g}경기 ${week.bat.ab}타수 ${week.bat.h}안타 ${week.bat.hr}홈런`
  return `${level === 'MLB' ? '메이저' : level} 캠프 시범경기: ${line}`
}

function withPlan(side: TeamGameSide): TeamGameSide {
  const players = new Map([...side.lineup.map(s => s.player), ...side.bench, ...side.bullpen].map(p => [p.id, p]))
  return { ...side, plan: defaultPlan({ lineupIds: side.lineup.map(s => s.player.id), benchIds: side.bench.map(p => p.id), availableRelieverIds: side.bullpen.map(p => p.id) }, players) }
}

/** AAA 선수가 메이저 캠프에서 상위 성적을 냈고 실력이 메이저 최약 주전 이상이면 개막 로스터 */
export function openingRoster(world: World): boolean {
  if (world.me.level !== 'AAA' || campOf(world) !== 'MLB' || !world.me.spring) return false
  const rival = majorRival(world)
  return (!rival || overall(me(world)) >= overall(rival)) && springScore(me(world).position === 'P', world.me.spring) >= OFFSEASON.springTop
}
