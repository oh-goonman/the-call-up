import { expect, test } from 'vitest'
import { newWorld } from './fixtures'
import { clubKey, type World } from '../../src/career/world'
import { accrueDay, addToForty, clearIL, processIL, rosterProblems, settleSeason } from '../../src/career/roster'
import { fastForward, stepDay } from '../../src/career/career'
import { buildSide } from '../../src/career/lineup'
import { moveMe, rebalanceOrg } from '../../src/career/offseason'
import { positionCandidates } from '../../src/career/positions'
import { growWorld } from '../../src/career/growth'
import { overall } from '../../src/career/overall'
import { TEAMS } from '../../src/data/teams'
import { ruleDecisions } from '../../src/career/decisions'
import { OPTION_MINOR_DAYS, OPTION_YEARS, SERVICE_DAYS_PER_YEAR } from '../../src/career/rules'

const T = 'NYY'
const setup = () => {
  const w = newWorld(1)
  const mlb = w.clubs[clubKey(T, 'MLB')]
  const f = new Set(w.forty[T])
  const aaa = w.clubs[clubKey(T, 'AAA')]
  return { w, m: mlb[0], inForty: aaa.find(id => f.has(id))!, outForty: aaa.find(id => !f.has(id))! }
}

test('하루가 지나면 MLB 선수 mlbDays +1, AAA 40인 선수 minorDays +1, 40인 밖은 그대로', () => {
  const { w, m, inForty, outForty } = setup()
  accrueDay(w)
  expect([w.status[m].mlbDays, w.status[m].seasonMlbDays, w.status[m].minorDays]).toEqual([1, 1, 0])
  expect([w.status[inForty].minorDays, w.status[inForty].mlbDays]).toEqual([1, 0])
  expect(w.status[outForty]).toMatchObject({ minorDays: 0, mlbDays: 0, seasonMlbDays: 0 })
})

test('seasonMlbDays는 172에서 멈춘다', () => {
  const { w, m } = setup()
  w.status[m].seasonMlbDays = SERVICE_DAYS_PER_YEAR; w.status[m].mlbDays = 400
  accrueDay(w)
  expect([w.status[m].seasonMlbDays, w.status[m].mlbDays]).toEqual([SERVICE_DAYS_PER_YEAR, 400])
})

test('IL 중인 MLB 선수도 서비스 일수가 쌓인다', () => {
  const { w, m } = setup()
  w.status[m].il = { sinceDay: 0, minDays: 15, long: false }
  accrueDay(w)
  expect(w.status[m].mlbDays).toBe(1)
})

test('settleSeason: 20일은 옵션 소진, 19일·40인 밖은 소진 안 함, 3에서 멈춤, 누적값 초기화', () => {
  const { w, outForty } = setup()
  const aaa = w.clubs[clubKey(T, 'AAA')].filter(id => w.forty[T].includes(id))
  const [a, b, c] = aaa
  w.status[a].minorDays = OPTION_MINOR_DAYS
  w.status[b].minorDays = OPTION_MINOR_DAYS - 1
  w.status[outForty].minorDays = 50
  w.status[c].minorDays = 99; w.status[c].optionsUsed = OPTION_YEARS
  w.status[w.clubs[clubKey(T, 'MLB')][0]].seasonMlbDays = 100
  settleSeason(w)
  expect(w.status[a].optionsUsed).toBe(1)
  expect(w.status[b].optionsUsed).toBe(0)
  expect(w.status[outForty].optionsUsed).toBe(0)
  expect(w.status[c].optionsUsed).toBe(OPTION_YEARS)
  for (const s of Object.values(w.status)) expect([s.seasonMlbDays, s.minorDays]).toEqual([0, 0])
})

test('시즌 끝 처리: 정규시즌엔 쌓이고 포스트시즌 중에는 mlbDays가 늘지 않는다', async () => {
  const w = newWorld(1)
  for (let i = 0; i < 60 && w.phase === 'season'; i++) await fastForward(w, 'seasonEnd', ruleDecisions)
  expect(w.phase).toBe('postseason')
  const sum = () => Object.values(w.status).reduce((n, s) => n + s.mlbDays, 0)
  const before = sum()
  expect(before).toBeGreaterThan(0)
  for (let i = 0; i < 60 && w.phase !== 'offseason'; i++) await fastForward(w, 'seasonEnd', ruleDecisions)
  expect(w.phase).toBe('offseason')
  expect(sum()).toBe(before)
  expect(Object.values(w.status).every(s => s.seasonMlbDays === 0)).toBe(true)
}, 30000)

// ---- 부상자 명단(IL)

const hurt = (w: World, id: string, daysLeft: number) => {
  w.status[id].injury = { name: '테스트', daysLeft, spec: { name: '테스트', severity: 'major', minDays: 1, maxDays: 300 } }
}
const kind = (w: World, isP: boolean, lv: 'MLB' | 'AAA', t = T) => w.clubs[clubKey(t, lv)].filter(id => (w.players[id].position === 'P') === isP)
const star = (w: World, id: string) => {
  const p = w.players[id]
  for (const k of Object.keys(p.bat) as (keyof typeof p.bat)[]) p.bat[k] = 100
  if (p.pitch) for (const k of Object.keys(p.pitch) as (keyof typeof p.pitch)[]) p.pitch[k] = 100
}

test('등재: 야수 daysLeft 10·투수 14는 경계 — 야수 10은 IL, 야수 9는 아님, 투수 15는 IL, 투수 14는 아님', () => {
  const w = newWorld(1)
  const [h10, h9] = kind(w, false, 'MLB'), [p15, p14] = kind(w, true, 'MLB')
  hurt(w, h10, 10); hurt(w, h9, 9); hurt(w, p15, 15); hurt(w, p14, 14)
  const r = processIL(w)
  expect(r.placed.sort()).toEqual([h10, p15].sort())
  expect(w.status[h10].il).toEqual({ sinceDay: w.dayIndex, minDays: 10, long: false })
  expect(w.status[p15].il).toEqual({ sinceDay: w.dayIndex, minDays: 15, long: false })
  expect([w.status[h9].il, w.status[p14].il]).toEqual([null, null])
  expect(rosterProblems(w)).toEqual([])
})

test('60일 IL은 40인에서 빠지고 MLB 클럽 크기는 26+IL 수, 비IL 현역은 26', () => {
  const w = newWorld(1)
  const [h] = kind(w, false, 'MLB'), [p] = kind(w, true, 'MLB')
  hurt(w, h, 60); hurt(w, p, 20)
  processIL(w)
  expect(w.status[h].il!.long).toBe(true)
  expect(w.status[p].il!.long).toBe(false)
  expect(w.forty[T]).not.toContain(h)
  expect(w.forty[T]).toContain(p)
  const mlb = w.clubs[clubKey(T, 'MLB')]
  expect(mlb).toHaveLength(28)
  expect(mlb.filter(id => w.status[id].il === null)).toHaveLength(26)
  expect(rosterProblems(w)).toEqual([])
})

test('대체 콜업: 같은 종류의 AAA 최고 선수가 올라오고 40인에 들어간다. 내 선수는 후보가 아니다', () => {
  const w = newWorld(1)
  const t = w.me.teamId, myId = w.me.playerId
  if (w.me.level !== 'AAA') moveMe(w, 'AAA')
  star(w, myId)
  const [h] = kind(w, false, 'MLB', t)
  const best = kind(w, false, 'AAA', t).filter(id => id !== myId && !w.status[id].injury)
    .reduce((a, b) => (overall(w.players[b]) > overall(w.players[a]) ? b : a))
  hurt(w, h, 30)
  processIL(w)
  expect(w.clubs[clubKey(t, 'MLB')]).toContain(best)
  expect(w.clubs[clubKey(t, 'AAA')]).not.toContain(best)
  expect(w.clubs[clubKey(t, 'AAA')]).toContain(myId)
  expect(w.forty[t]).toContain(best)
  expect(rosterProblems(w)).toEqual([])
})

test('복귀: injury가 없어지고 minDays가 지나야 복귀하고, 가장 낮은 같은 종류 선수가 AAA로 간다. 복귀 전에는 il이 유지된다', () => {
  const w = newWorld(1)
  const [h] = kind(w, false, 'MLB')
  hurt(w, h, 12)
  processIL(w)
  const since = w.dayIndex
  w.dayIndex = since + 12
  expect(processIL(w).activated).toEqual([])                 // 아직 부상
  w.status[h].injury = null
  w.dayIndex = since + 9
  expect(processIL(w).activated).toEqual([])                 // minDays 전
  expect(w.status[h].il).not.toBeNull()
  w.dayIndex = since + 10
  const low = kind(w, false, 'MLB').filter(id => id !== h && w.status[id].il === null)
    .reduce((a, b) => (overall(w.players[b]) < overall(w.players[a]) ? b : a))
  expect(processIL(w).activated).toEqual([h])
  expect(w.status[h].il).toBeNull()
  expect(w.clubs[clubKey(T, 'AAA')]).toContain(low)
  expect(w.forty[T]).toContain(low)
  expect(w.clubs[clubKey(T, 'MLB')]).toHaveLength(26)
  expect(rosterProblems(w)).toEqual([])
})

test('IL 선수는 buildSide의 라인업·선발·불펜에 없다', () => {
  const w = newWorld(1)
  const [h] = kind(w, false, 'MLB'), [p] = kind(w, true, 'MLB')
  star(w, h); star(w, p)
  hurt(w, h, 30); hurt(w, p, 30)
  processIL(w)
  w.status[h].injury = null; w.status[p].injury = null     // 다 나았어도 IL이면 안 나온다
  const side = buildSide(w, T, 'MLB', w.dayIndex)
  const ids = [...side.lineup.map(s => s.player.id), ...side.bench.map(x => x.id), side.startingPitcher.id, ...side.bullpen.map(x => x.id)]
  expect(ids).not.toContain(h)
  expect(ids).not.toContain(p)
})

test('clearIL: 끝나면 모든 팀 MLB 클럽이 26명이고 rosterProblems가 비어 있고 rebalanceOrg가 예외 없이 돈다', () => {
  const w = newWorld(1)
  for (const t of TEAMS) {
    const [h1, h2] = kind(w, false, 'MLB', t.id), [p1] = kind(w, true, 'MLB', t.id)
    hurt(w, h1, 70); hurt(w, h2, 12); hurt(w, p1, 20)
  }
  processIL(w)
  expect(w.clubs[clubKey(T, 'MLB')]).toHaveLength(29)
  clearIL(w)
  for (const t of TEAMS) expect(w.clubs[clubKey(t.id, 'MLB')]).toHaveLength(26)
  expect(Object.values(w.status).every(s => s.il === null)).toBe(true)
  expect(rosterProblems(w)).toEqual([])
  for (const t of TEAMS) rebalanceOrg(w, t.id)
})

test('내 선수가 IL: positionCandidates [], moveMe는 Error, stepDay(rest)가 예외 없이 돌고 서비스 일수가 쌓인다', async () => {
  const w = newWorld(1)
  const myId = w.me.playerId
  moveMe(w, 'MLB'); addToForty(w, w.me.teamId, myId)
  hurt(w, myId, 30)
  expect(processIL(w).placed).toContain(myId)
  expect(positionCandidates(w, myId)).toEqual([])
  expect(() => moveMe(w, 'AAA')).toThrow('부상자 명단 중에는 이동할 수 없습니다')
  await stepDay(w, { kind: 'rest' }, ruleDecisions)
  expect(w.status[myId].mlbDays).toBe(1)
})

test('내 선수의 IL 등재·복귀는 소식과 이벤트로 남는다', async () => {
  const w = newWorld(1)
  const myId = w.me.playerId
  moveMe(w, 'MLB'); addToForty(w, w.me.teamId, myId)
  hurt(w, myId, 30)
  const a = await stepDay(w, { kind: 'rest' }, ruleDecisions)
  expect(a.events).toContainEqual({ kind: 'injury', text: '부상자 명단에 올랐습니다' })
  w.status[myId].injury = null; w.dayIndex += 10
  const b = await stepDay(w, { kind: 'rest' }, ruleDecisions)
  expect(b.events).toContainEqual({ kind: 'recovered', text: '부상자 명단에서 돌아왔습니다' })
  expect(w.news.some(n => n.text === '부상자 명단에 올랐습니다')).toBe(true)
})

test('AI 은퇴(growWorld) 뒤 forty에 존재하지 않는 id가 없다', () => {
  const w = newWorld(1)
  growWorld(w)
  for (const t of TEAMS) for (const id of w.forty[t.id]) expect(w.players[id]).toBeDefined()
})

test('하루 루프 30일 동안 매일 rosterProblems가 비어 있다', async () => {
  const w = newWorld(1)
  let sawIL = false
  for (let i = 0; i < 30; i++) {
    await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
    expect(rosterProblems(w)).toEqual([])
    sawIL ||= Object.values(w.status).some(s => s.il !== null)
  }
  expect(sawIL).toBe(true)
}, 20000)
