import { NATIONALITY_KO, type Nationality } from '../data/teams'
import { createRng, hashSeed, normal, pick, randInt, type Rng } from '../sim/rng'
import type { Player, Position } from '../sim/types'
import { backToLeague, ensureLeagues, leagueRookie } from './intl/leagues'
import { overall } from './overall'
import { preserve } from './archive'
import { generatePlayer } from './generate'
import { minorContractOf } from './minor-contract'
import { refsOf } from './news'
import { HOME_LEAGUES, posKo, POSTING_MEAN } from './rules'
import { addNews, freshStatus, type World } from './world'

/**
 * AI 선수의 포스팅: 해마다 비시즌 2주차에 일본·한국·대만·멕시코 프로 출신 선수를 몇 명 공시해 자유계약 풀에 넣는다.
 * AI 구단은 4주차부터 FA 영입 규칙 그대로 데려가고, 1월(겨울 주) 시장이 끝날 때까지 계약하지 못한 선수는 자국 리그로 돌아간다.
 * 메이저의 일본·한국 선수는 대부분 자국 프로를 거쳐 오므로, 이 나라 선수는 아마추어(국제 계약·아래 레벨 신인)로는 거의 나오지 않는다.
 * 공시 선수는 그 나라 자국 리그 선수(world.leagues) 가운데 나이가 맞고 실력이 목표에 가장 가까운 선수다. 리그 자리는 같은 포지션 신인이 채우고, 돌아오면 리그의 같은 포지션 최약체와 바뀐다.
 */
export const AI_POSTING = {
  perYear: { JPN: 2, KOR: 0.8, TPE: 0.3, MEX: 0.3 } as Partial<Record<Nationality, number>>,   // 국적별 한 해 평균 공시 인원
  age: [25, 31] as const,
  spread: 4,          // 국적별 프로 평균(POSTING_MEAN) 둘레의 실력 편차
  pitcher: 0.5,       // 투수 비율
}
const HITTER_POS: Position[] = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']

/** 이번 겨울의 포스팅 선수를 만들어 자유계약 풀에 넣는다. 월드 RNG를 쓰지 않는다 */
export function postAiPlayers(world: World): string[] {
  const rng = createRng(hashSeed(world.seed, 'aipost', world.year)), usedNames = new Set(Object.values(world.players).map(p => p.name))
  const out: string[] = []
  for (const [nat, mean] of Object.entries(AI_POSTING.perYear) as [Nationality, number][]) {
    const n = Math.floor(mean) + (rng.next() < mean % 1 ? 1 : 0)
    for (let k = 0; k < n; k++) {
      const position: Position = rng.next() < AI_POSTING.pitcher ? 'P' : pick(rng, HITTER_POS)
      const target = POSTING_MEAN[nat]! + normal(rng, 0, AI_POSTING.spread)
      const from = fromLeague(world, rng, nat, position, target)
      const p = from ?? generatePlayer(rng, { level: 'MLB', position, nationality: nat, usedNames, mean: target })
      let id = p.id, i = 1
      while (world.players[id]) id = `${p.id}-${i++}`
      world.players[id] = { ...p, id, age: from ? p.age : randInt(rng, ...AI_POSTING.age) }
      world.status[id] = { ...freshStatus(), posted: world.year }
      minorContractOf(world, id)   // 다른 경로로 만든 선수처럼 계약 기록을 미리 만든다(읽을 때 만들어지면 저장본과 어긋난다)
      world.freeAgents.push(id)
      out.push(id)
      addNews(world, `포스팅 공시: ${p.name} (${NATIONALITY_KO[nat]}, ${posKo(position)}, ${world.players[id].age}세)`, 'transfer', false, { tag: '포스팅', refs: refsOf(world, [id]) })
    }
  }
  return out
}

/** 자국 리그에서 포스팅할 선수를 꺼낸다: 나이가 맞는 같은 종류(투수·야수) 가운데 종합이 target에 가장 가까운 선수. 리그 자리는 같은 포지션 신인이 채운다 */
function fromLeague(world: World, rng: Rng, nat: Nationality, position: Position, target: number): Player | null {
  const home = HOME_LEAGUES[nat]?.find(l => l.home)
  if (!home) return null
  const leagues = ensureLeagues(world)
  const cands = leagues.filter(p => p.nationality === nat && p.league === home.league && (p.position === 'P') === (position === 'P') && p.age >= AI_POSTING.age[0] && p.age <= AI_POSTING.age[1])
  if (!cands.length) return null
  const chosen = cands.reduce((a, b) => (Math.abs(overall(b) - target) < Math.abs(overall(a) - target) ? b : a))
  world.leagues = leagues.filter(p => p !== chosen)
  world.leagues.push(leagueRookie(rng, world, chosen))
  const { league: _league, ...player } = chosen
  return player
}

/** 올겨울 공시됐는데 계약하지 못한 선수는 자국 리그로 돌아간다(리그의 같은 포지션 최약체와 바뀐다) */
export function returnUnsignedPosted(world: World): string[] {
  const gone = world.freeAgents.filter(id => world.status[id]?.posted === world.year)
  for (const id of gone) {
    addNews(world, `포스팅 계약 불발: ${world.players[id].name} — 자국 리그로 돌아갑니다`, 'transfer', false, { tag: '포스팅' })
    backToLeague(world, world.players[id])
    world.freeAgents.splice(world.freeAgents.indexOf(id), 1)
    preserve(world, id) // 공시 소식의 이름 링크가 남는다
    delete world.players[id]; delete world.status[id]
  }
  return gone
}
