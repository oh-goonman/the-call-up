import { seasonDayStart, type CareerEvent } from './career'
import { playDay } from './day'
import { runGmCheck } from './gm-ai'
import { growWeek } from './growth'
import { noteInto, postIl } from './news'
import { fixNumbers } from './numbers'
import { overall } from './overall'
import { GM_INTERVAL_DAYS } from './rules'
import { processIL } from './roster'
import { tickForm } from './streak'
import { tickPressure } from './pressure'
import { runTrades, seasonTradeLimit } from './trade'
import { seedPast } from './past'
import { pruneEffects } from './training'
import { settleWaivers } from './waivers'
import type { MyPlayerInput } from './generate'
import { leagueWinter } from './offseason'
import { addToForty, removeFromForty } from './roster'
import { announceEntry, clubKey, createWorld, replacedBy, type World } from './world'

/**
 * 새 커리어. 드래프트는 7월(올스타전 뒤)에 지명되므로 그때까지 리그를 진행한 뒤 내 선수를 넣는다.
 * 국제 계약·포스팅·자유계약은 첫 시즌 앞의 비시즌 1월에 시작해 스프링캠프를 거친다
 */
export async function createCareer(input: { seed: number; me: MyPlayerInput; teamId?: string }): Promise<World> {
  const world = createWorld({ ...input, late: true })
  const id = world.me.playerId, me = structuredClone(world.players[id]), status = structuredClone(world.status[id]), mine = structuredClone(world.me)
  seedPast(world, mine.entry.kind !== 'draft') // 리그를 진행하기 전에 붙여 AI 구단의 첫 판단부터 지난 성적이 들어간다
  if (mine.entry.kind === 'draft') {
    const draftDay = world.schedule.findIndex(d => d.kind === 'allstar')
    while (world.dayIndex <= draftDay) {
      leagueDay(world)
      if (world.dayIndex % 7 === 0) await new Promise(r => setTimeout(r)) // 브라우저가 화면을 그릴 틈을 준다
    }
  } else {
    world.year--; world.phase = 'offseason'
    await leagueWinter(world)
  }
  // 진행하는 동안 내 선수는 없는 사람이다: 그사이 붙은 성장·피로·기록·제안을 버린다
  world.players[id] = me; world.status[id] = status; world.me = mine; delete world.stats[id]
  join(world)
  return world
}

/** 내 선수 없이 리그만 하루를 보낸다(stepDay에서 리그가 하는 일) */
function leagueDay(world: World): void {
  const events: CareerEvent[] = [], note = noteInto(world, events)
  seasonDayStart(world, note, events)
  tickForm(world); tickPressure(world)
  world.today = world.dayIndex
  playDay(world)
  if (world.dayIndex % 7 === 0) growWeek(world)
  postIl(world, processIL(world))
  settleWaivers(world, note)
  if (world.dayIndex % GM_INTERVAL_DAYS === 7) runGmCheck(world)
  { const n = seasonTradeLimit(world); if (n) runTrades(world, n) }
  pruneEffects(world)
  delete world.today
  fixNumbers(world)
}

/** 구단의 같은 레벨에서 가장 약한 선수를 내보내고 그 자리에 들어간다 */
function join(world: World): void {
  const { playerId: id, teamId, level } = world.me
  const ids = world.clubs[clubKey(teamId, level)]
  const healthy = ids.filter(x => world.status[x].il === null).map(x => world.players[x])
  const out = replacedBy(world.players[id], healthy).reduce((x, y) => (overall(y) < overall(x) ? y : x)).id
  ids[ids.indexOf(out)] = id
  removeFromForty(world, teamId, out)
  if (level === 'MLB') addToForty(world, teamId, id)
  world.waivers = world.waivers.filter(w => w.id !== out)
  Object.assign(world.status[out], { contract: null, faFrom: teamId })
  delete world.status[out].rule5; delete world.status[out].faTo
  world.freeAgents.push(out)
  world.me.freeAgent = false
  world.news = [] // 입단 전의 소식은 내 것이 아니다
  announceEntry(world)
  fixNumbers(world)
}
