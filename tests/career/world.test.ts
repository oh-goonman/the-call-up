import { LEVELS, TEAMS } from '../../src/data/teams'
import { clubKey, createWorld, startLevel, worldRng, addNews, statOf, clubOf, addBatting, emptyBat } from '../../src/career/world'
import type { BattingLine } from '../../src/sim/game'
import { overall } from '../../src/career/overall'
import { generatePlayer } from '../../src/career/generate'
import { createRng } from '../../src/sim/rng'
import { SAVE_VERSION } from '../../src/career/world'
import { CONTRACT_MAX_YEARS, MIN_SALARY_K } from '../../src/career/rules'
import { fromJson, toJson } from '../../src/save'
import { hitterInput, pitcherInput, newWorld } from './fixtures'

const input = { seed: 7, me: hitterInput }

test('180개 클럽 모두 26명, 투수 13명', () => {
  const w = newWorld(1)
  expect(Object.keys(w.clubs)).toHaveLength(TEAMS.length * LEVELS.length)
  for (const ids of Object.values(w.clubs)) {
    expect(ids).toHaveLength(26)
    expect(ids.filter(id => w.players[id].position === 'P')).toHaveLength(13)
  }
})
test('선수 id가 모두 유일하고 players·status와 클럽이 일치한다', () => {
  const w = newWorld(1)
  const all = Object.values(w.clubs).flat()
  expect(new Set(all).size).toBe(all.length)
  expect(Object.keys(w.players).sort()).toEqual([...all].sort())
  expect(Object.keys(w.status).sort()).toEqual([...all].sort())
})
test('내 선수는 자기 클럽에 있고 레벨은 나이로 정해진다(19세 → A)', () => {
  const w = newWorld(1)
  expect(w.me.level).toBe('A')
  expect(w.clubs[clubKey(w.me.teamId, 'A')]).toContain(w.me.playerId)
  expect(clubOf(w, w.me.playerId)).toBe(clubKey(w.me.teamId, 'A'))
  expect(w.players[w.me.playerId].name).toBe('김테스트')
  expect(w.news[0].text).toContain('입단')
})
test('startLevel 경계', () => {
  expect([16, 18, 19, 20, 21, 22, 23, 40].map(startLevel)).toEqual(['ROK', 'ROK', 'A', 'A', 'A+', 'A+', 'AA', 'AA'])
})
test('같은 시드면 같은 월드', () => {
  expect(JSON.stringify(createWorld(input).players)).toBe(JSON.stringify(createWorld(input).players))
})
test('worldRng가 뽑을 때마다 world.rngState를 갱신한다', () => {
  const w = createWorld(input), r = worldRng(w)
  r.next(); expect(w.rngState).toBe(r.getState())
  r.next(); expect(w.rngState).toBe(r.getState())
})
test('내 선수가 투수면 gameDay 루틴은 pitching, 야수는 batting', () => {
  expect(newWorld(1, pitcherInput).me.routine.gameDay).toEqual({ kind: 'pitching' })
  expect(newWorld(1).me.routine.gameDay).toEqual({ kind: 'batting' })
})
test('내보낸 선수와 같은 종류가 대체된다(투수 입단 시 투수 13명 유지)', () => {
  const w = newWorld(2, pitcherInput)
  const ids = w.clubs[clubKey(w.me.teamId, w.me.level)]
  expect(ids.filter(id => w.players[id].position === 'P')).toHaveLength(13)
})
test('초기 상태와 월드는 JSON으로 저장 가능', () => {
  const w = newWorld(1)
  expect(w.year).toBe(2027); expect(w.dayIndex).toBe(0); expect(w.phase).toBe('season')
  expect(w.me.popularity).toBe(20)
  expect(w.status[w.me.playerId]).toMatchObject({ fatigue: 0, injury: null, availableFromDay: -99, lastStartDay: -99 })
  expect(w.schedule.length).toBeGreaterThan(180)
  expect(JSON.parse(JSON.stringify(w))).toEqual(w)
})
test('statOf는 없으면 만들어 돌려주고 같은 객체를 쓴다, addNews는 400개로 자른다', () => {
  const w = newWorld(1)
  const s = statOf(w, 'x'); s.g = 3
  expect(statOf(w, 'x').g).toBe(3)
  for (let i = 0; i < 450; i++) addNews(w, `n${i}`)
  expect(w.news).toHaveLength(400); expect(w.news.at(-1)!.text).toBe('n449')
})
test('overall: 99/1 경계와 투수·타자 구분', () => {
  const r = createRng(1)
  const h = generatePlayer(r, { level: 'MLB', position: '1B' }), p = generatePlayer(r, { level: 'MLB', position: 'P' })
  expect(overall({ ...h, bat: { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 } })).toBeCloseTo(99, 6)
  expect(overall({ ...h, bat: { contact: 1, power: 1, eye: 1, speed: 1, fielding: 1, arm: 1 } })).toBeCloseTo(1, 6)
  expect(overall({ ...p, pitch: { velocity: 99, stuff: 99, movement: 99, control: 99, stamina: 99 } })).toBeCloseTo(99, 6)
  const mixed = { ...h, bat: { contact: 80, power: 60, eye: 40, speed: 50, fielding: 70, arm: 30 } }
  expect(overall(mixed)).toBeCloseTo(80 * .25 + 60 * .25 + 40 * .15 + 50 * .10 + 70 * .15 + 30 * .10, 6)
})

test('월드 전체에서 선수 전체 이름이 모두 다르고, 내 이름과 같은 AI 선수가 없다', () => {
  const w = newWorld(1)
  const names = Object.values(w.players).map(p => p.name)
  expect(new Set(names).size).toBe(names.length)
  const ai = names.find(n => n !== w.players[w.me.playerId].name)!
  const mine = newWorld(1, { name: ai })
  const all = Object.values(mine.players).map(p => p.name)
  expect(new Set(all).size).toBe(all.length)
})

test('waivers·outrighted·SAVE_VERSION 10', () => {
  const w = newWorld(1)
  expect(w.waivers).toEqual([]); expect(SAVE_VERSION).toBe(10)
  for (const s of Object.values(w.status)) expect(s.outrighted).toBe(false)
  w.waivers.push({ id: w.forty[TEAMS[0].id][0], teamId: TEAMS[0].id, sinceDay: 3 })
  const r = fromJson(toJson(w))
  expect(r.ok && r.world.waivers).toEqual(w.waivers)
  const { waivers: _w, ...rest } = w; void _w
  expect(fromJson(JSON.stringify(rest))).toEqual({ ok: false, reason: 'invalid' })
})

test('freeAgents·계약: 초기값, 결정성, 저장 보존', () => {
  const w = newWorld(1)
  expect(w.freeAgents).toEqual([])
  const fortySet = new Set(TEAMS.flatMap(t => w.forty[t.id]))
  for (const id of Object.keys(w.players)) {
    const c = w.status[id].contract
    if (id === w.me.playerId || !fortySet.has(id)) { expect(c).toBeNull(); continue }
    expect(c!.salaryK).toBeGreaterThanOrEqual(MIN_SALARY_K)
    expect(c!.yearsLeft).toBeGreaterThanOrEqual(1); expect(c!.yearsLeft).toBeLessThanOrEqual(CONTRACT_MAX_YEARS)
  }
  expect(newWorld(1).status).toEqual(w.status)
  w.freeAgents.push('x')
  const r = fromJson(toJson(w))
  expect(r.ok && r.world.freeAgents).toEqual(['x'])
  const id = w.forty[TEAMS[0].id][0]; w.status[id].contract = { salaryK: 900, yearsLeft: 2 }
  const r2 = fromJson(toJson(w))
  expect(r2.ok && r2.world.status[id].contract).toEqual({ salaryK: 900, yearsLeft: 2 })
  const { freeAgents: _f, ...rest } = w; void _f
  expect(fromJson(JSON.stringify(rest))).toEqual({ ok: false, reason: 'invalid' })
})

test('ph가 없는 예전 기록에 더해도 숫자다', () => {
  const old: Partial<BattingLine> = emptyBat()
  delete old.ph
  addBatting(old as BattingLine, { ...emptyBat(), ph: 1 })
  expect(old.ph).toBe(1)
  const from: Partial<BattingLine> = emptyBat()
  delete from.ph
  const to = { ...emptyBat(), ph: 2 }
  addBatting(to, from as BattingLine)
  expect(to.ph).toBe(2)
})
