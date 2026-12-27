import { expect, test } from 'vitest'
import { AI_POSTING, postAiPlayers, returnUnsignedPosted } from '../../src/career/ai-posting'
import { signFreeAgent } from '../../src/career/freeagents'
import { generatePlayer } from '../../src/career/generate'
import { createRng } from '../../src/sim/rng'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from './fixtures'

test('AI 포스팅: 해외 프로 선수를 공시해 FA 풀에 넣고, 계약하면 포스팅 계약 소식, 못 하면 자국으로 돌아간다', () => {
  const w = newWorld(1)
  let ids: string[] = []
  for (let y = 0; y < 5 && ids.length < 3; y++) { w.year++; ids = postAiPlayers(w) }   // 해마다 인원이 달라 셋 이상 나오는 해를 찾는다
  expect(ids.length).toBeGreaterThanOrEqual(3)
  for (const id of ids) {
    const p = w.players[id]
    expect(Object.keys(AI_POSTING.perYear)).toContain(p.nationality)
    expect(p.age).toBeGreaterThanOrEqual(AI_POSTING.age[0]); expect(p.age).toBeLessThanOrEqual(AI_POSTING.age[1])
    expect(w.freeAgents).toContain(id); expect(w.status[id].posted).toBe(w.year)
  }
  for (const id of ids) expect(w.news.some(n => n.text.startsWith('포스팅 공시') && n.text.includes(w.players[id].name))).toBe(true)

  const [signed, ...rest] = ids
  signFreeAgent(w, TEAMS[0].id, signed, { salaryK: 5_000, yearsLeft: 2 }, 'MLB')
  expect(w.news.at(-1)!.text).toMatch(/^포스팅 계약: /)

  const gone = returnUnsignedPosted(w)
  expect(gone.sort()).toEqual(rest.sort())
  for (const id of rest) { expect(w.players[id]).toBeUndefined(); expect(w.freeAgents).not.toContain(id); expect(w.departed?.[id]).toBeDefined() }
  expect(w.players[signed]).toBeDefined()
})

test('일본·한국·대만 선수는 AA 이하 신인으로 만들지 않는다(포스팅으로 온다)', () => {
  const rng = createRng(3), seen = new Set<string>()
  for (let i = 0; i < 3000; i++) seen.add(generatePlayer(rng, { level: 'ROK', position: 'P' }).nationality)
  for (const n of ['JPN', 'KOR', 'TPE']) expect(seen.has(n)).toBe(false)
  expect(seen.has('DOM')).toBe(true)
})
