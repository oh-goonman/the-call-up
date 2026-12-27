import { rebalanceOrg } from '../../../src/career/offseason'
import { LEVELS, TEAMS } from '../../../src/data/teams'
import { clubKey, createWorld, startLevel, worldRng, addNews, statOf, clubOf, addBatting, emptyBat } from '../../../src/career/world'
import type { BattingLine } from '../../../src/sim/game'
import { overall, BAT_W } from '../../../src/career/overall'
import { generatePlayer } from '../../../src/career/generate'
import { createRng } from '../../../src/sim/rng'
import { SAVE_VERSION } from '../../../src/career/world'
import { CONTRACT_MAX_YEARS, MIN_SALARY_K } from '../../../src/career/rules'
import { fromJson, toJson } from '../../../src/save'
import { hitterInput, pitcherInput, newWorld, clubPitchers, clubSize } from '../../support/career'

const input = { seed: 7, me: hitterInput }

test('180개 클럽의 정원은 레벨별로 다르다', () => {
  const w = newWorld(1)
  expect(Object.keys(w.clubs)).toHaveLength(TEAMS.length * LEVELS.length)
  const want = { MLB: [26, 13], AAA: [28, 14], AA: [28, 14], 'A+': [30, 15], A: [30, 15], ROK: [35, 18] }
  for (const t of TEAMS) for (const level of LEVELS) {
    const ids = w.clubs[clubKey(t.id, level)]
    expect([ids.length, ids.filter(id => w.players[id].position === 'P').length]).toEqual(want[level])
  }
})
test('메이저까지 팀마다 포지션 구성이 다르고, 포수 2명·내야 5~6·외야와 지명타자 5~6명이다', () => {
  const catcher = { ...hitterInput, position: 'C' as const }
  for (const w of [newWorld(1), newWorld(1, catcher)]) {
    const check = () => {
      for (const t of TEAMS) for (const level of LEVELS) {
        const pos = w.clubs[clubKey(t.id, level)].map(id => w.players[id].position)
        const n = (list: string[]) => pos.filter(x => list.includes(x)).length
        expect(n(['C'])).toBe(2)
        for (const need of ['1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']) expect(pos).toContain(need)
        if (t.id === w.me.teamId && level === w.me.level) expect(n([w.players[w.me.playerId].position])).toBeGreaterThanOrEqual(2)
        if (level !== 'MLB') continue
        expect(n(['P'])).toBe(13)
        for (const group of [['1B', '2B', '3B', 'SS'], ['LF', 'CF', 'RF', 'DH']]) { expect(n(group)).toBeGreaterThanOrEqual(5); expect(n(group)).toBeLessThanOrEqual(6) }
      }
      return new Set(TEAMS.map(t => w.clubs[clubKey(t.id, 'MLB')].map(id => w.players[id].position).sort().join())).size
    }
    expect(check()).toBeGreaterThan(10)
    for (const t of TEAMS) rebalanceOrg(w, t.id)
    expect(check()).toBeGreaterThan(5)
  }
})
test('늘어난 자리의 야수 포지션은 팀마다 다르다', () => {
  const w = newWorld(1)
  const shape = (team: string) => w.clubs[clubKey(team, 'ROK')].map(id => w.players[id].position).sort().join()
  expect(new Set(TEAMS.map(t => shape(t.id))).size).toBeGreaterThan(10)
})
test('정원이 모자란 예전 저장은 비시즌 재배치 때 채운다', () => {
  const w = newWorld(1), team = w.me.teamId
  for (const level of LEVELS) {
    const club = w.clubs[clubKey(team, level)]
    for (const pitcher of [true, false]) for (let n = pitcher ? clubPitchers(level) - 13 : clubSize(level) - clubPitchers(level) - 13; n > 0; n--) {
      const id = [...club].reverse().find(x => x !== w.me.playerId && (w.players[x].position === 'P') === pitcher)!
      club.splice(club.indexOf(id), 1); delete w.players[id]; delete w.status[id]
      w.forty[team] = w.forty[team].filter(x => x !== id)
    }
  }
  rebalanceOrg(w, team)
  expect(LEVELS.map(l => w.clubs[clubKey(team, l)].length).sort()).toEqual([26, 28, 28, 30, 30, 35])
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
  expect(ids.filter(id => w.players[id].position === 'P')).toHaveLength(clubPitchers(w.me.level))
})
test('초기 상태와 월드는 JSON으로 저장 가능', () => {
  const w = newWorld(1)
  expect(w.year).toBe(2027); expect(w.dayIndex).toBe(0); expect(w.phase).toBe('season')
  expect(w.me.popularity).toBe(20)
  expect(w.status[w.me.playerId]).toMatchObject({ fatigue: 0, injury: null, availableFromDay: -99, lastStartDay: -99 })
  expect(w.schedule.length).toBeGreaterThan(180)
  expect(JSON.parse(JSON.stringify(w))).toEqual(w)
})
test('statOf는 없으면 만들어 돌려주고 같은 객체를 쓴다, addNews는 1500개로 자른다', () => {
  const w = newWorld(1)
  const s = statOf(w, 'x'); s.g = 3
  expect(statOf(w, 'x').g).toBe(3)
  for (let i = 0; i < 1600; i++) addNews(w, `n${i}`)
  expect(w.news).toHaveLength(1500); expect(w.news.at(-1)!.text).toBe('n1599')
})
test('overall: 99/1 경계와 투수·타자 구분', () => {
  const r = createRng(1)
  const h = generatePlayer(r, { level: 'MLB', position: '1B' }), p = generatePlayer(r, { level: 'MLB', position: 'P' })
  expect(overall({ ...h, bat: { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 } })).toBeCloseTo(99, 6)
  expect(overall({ ...h, bat: { contact: 1, power: 1, eye: 1, speed: 1, fielding: 1, arm: 1 } })).toBeCloseTo(1, 6)
  expect(overall({ ...p, pitch: { velocity: 99, stuff: 99, movement: 99, control: 99, command: 99, stamina: 99 } })).toBeCloseTo(99, 6)
  const mixed = { ...h, bat: { contact: 80, power: 60, eye: 40, speed: 50, fielding: 70, arm: 30 } }
  expect(overall(mixed)).toBeCloseTo(80 * BAT_W.contact + 60 * BAT_W.power + 40 * BAT_W.eye + 50 * BAT_W.speed + 70 * BAT_W.fielding + 30 * BAT_W.arm, 6)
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
