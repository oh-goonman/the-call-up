import { NATIONALITY_KO, type Nationality } from '../data/teams'
import { createRng, hashSeed, normal, pick, randInt } from '../sim/rng'
import type { Position } from '../sim/types'
import { preserve } from './archive'
import { generatePlayer } from './generate'
import { minorContractOf } from './minor-contract'
import { refsOf } from './news'
import { posKo, POSTING_MEAN } from './rules'
import { addNews, freshStatus, type World } from './world'

/**
 * AI 선수의 포스팅: 해마다 비시즌 2주차에 일본·한국·대만·멕시코 프로 출신 선수를 몇 명 공시해 자유계약 풀에 넣는다.
 * AI 구단은 4주차부터 FA 영입 규칙 그대로 데려가고, 1월(겨울 주) 시장이 끝날 때까지 계약하지 못한 선수는 자국 리그로 돌아간다.
 * 메이저의 일본·한국 선수는 대부분 자국 프로를 거쳐 오므로, 이 나라 선수는 아마추어(국제 계약·아래 레벨 신인)로는 거의 나오지 않는다.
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
      const p = generatePlayer(rng, { level: 'MLB', position, nationality: nat, usedNames, mean: POSTING_MEAN[nat]! + normal(rng, 0, AI_POSTING.spread) })
      let id = p.id, i = 1
      while (world.players[id]) id = `${p.id}-${i++}`
      world.players[id] = { ...p, id, age: randInt(rng, ...AI_POSTING.age) }
      world.status[id] = { ...freshStatus(), posted: world.year }
      minorContractOf(world, id)   // 다른 경로로 만든 선수처럼 계약 기록을 미리 만든다(읽을 때 만들어지면 저장본과 어긋난다)
      world.freeAgents.push(id)
      out.push(id)
      addNews(world, `포스팅 공시: ${p.name} (${NATIONALITY_KO[nat]}, ${posKo(position)}, ${world.players[id].age}세)`, 'transfer', false, { tag: '포스팅', refs: refsOf(world, [id]) })
    }
  }
  return out
}

/** 올겨울 공시됐는데 계약하지 못한 선수는 자국 리그로 돌아간다(리그에서 빠진다) */
export function returnUnsignedPosted(world: World): string[] {
  const gone = world.freeAgents.filter(id => world.status[id]?.posted === world.year)
  for (const id of gone) {
    addNews(world, `포스팅 계약 불발: ${world.players[id].name} — 자국 리그로 돌아갑니다`, 'transfer', false, { tag: '포스팅' })
    world.freeAgents.splice(world.freeAgents.indexOf(id), 1)
    preserve(world, id) // 공시 소식의 이름 링크가 남는다
    delete world.players[id]; delete world.status[id]
  }
  return gone
}
