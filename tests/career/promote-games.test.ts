import { ruleDecisions } from '../../src/career/decisions'
import { expect, test } from 'vitest'
import { npcOf } from '../../src/npc/state'
import { applyFront } from '../../src/career/offseason'
import { levelPerfBonus, trustBonus } from '../../src/career/perf'
import { clubKey, emptyStat, type World } from '../../src/career/world'
import { overall } from '../../src/career/overall'
import type { Level } from '../../src/data/teams'
import { FRONT_MOVE } from '../../src/career/front-move'
import { newWorld, pitcherInput, playedLog } from './fixtures'

// 이 시험은 최소 경기 수 자체를 확인하므로 프런트 성향 배수를 없앤다(성향별 차이는 front-move.test.ts에서 본다)
for (const p of Object.values(FRONT_MOVE)) Object.assign(p, { swap: 1, dfa: 1, games: 1, mlb: 1, idle: 1, promote: 0, patience: 0, protect: 0 })

const move = (w: World, m: 'promote' | 'demote') => { const before = w.me.level; applyFront(w, m, '', () => {}); return w.me.level !== before }
const setAll = (w: World, id: string, v: number) => { const p = w.players[id]; for (const r of [p.bat, p.pitch]) if (r) for (const k of Object.keys(r)) (r as unknown as Record<string, number>)[k] = v }
/** 윗 레벨에도 뛸 자리가 있는 선수 */
const strong = (w: World) => { setAll(w, w.me.playerId, 70); return w }
const split = (w: World, level: Level, patch: { g?: number; pa?: number; h?: number; year?: number } = {}) => {
  const stat = emptyStat()
  stat.g = patch.g ?? 0
  const pa = patch.pa ?? 0
  Object.assign(stat.bat, { pa, ab: pa, h: patch.h ?? 0 }) // 볼넷·장타가 없으면 OPS = 타율 × 2
  ;(w.me.splits ??= []).push({ year: patch.year ?? w.year, teamId: w.me.teamId, level, stat })
}

test('승격은 레벨별 최소 출전을 채워야 한다 (타자 AA 80경기)', () => {
  const w = strong(newWorld(1, { age: 23 }))
  playedLog(w, 79)
  expect(move(w, 'promote')).toBe(false)
  playedLog(w, 80)
  expect(move(w, 'promote')).toBe(true)
  expect(w.me.level).toBe('AAA')
})

test('투수 AA는 15경기', () => {
  const w = strong(newWorld(1, { ...pitcherInput, age: 23 }))
  playedLog(w, 14)
  expect(move(w, 'promote')).toBe(false)
  playedLog(w, 15)
  expect(move(w, 'promote')).toBe(true)
})

test('같은 레벨에서 지난 해에 뛴 경기도 센다', () => {
  const w = strong(newWorld(1, { age: 23 }))
  split(w, 'AA', { g: 60, year: w.year - 1 })
  split(w, 'A+', { g: 100, year: w.year - 1 })
  split(w, 'AA', { g: 19 })
  expect(move(w, 'promote')).toBe(false)
  w.me.splits!.at(-1)!.stat.g = 20
  expect(move(w, 'promote')).toBe(true)
})

test('강등은 그대로 20경기', () => {
  const w = newWorld(1, { age: 23 })
  playedLog(w, 19)
  expect(move(w, 'demote')).toBe(false)
  playedLog(w, 20)
  expect(move(w, 'demote')).toBe(true)
})

test('안 뛴 경기와 다른 클럽·지난 해 기록은 세지 않는다', () => {
  const w = strong(newWorld(1, { age: 23 }))
  playedLog(w, 90, { played: false, sat: true })
  expect(move(w, 'promote')).toBe(false)
  playedLog(w, 90, { club: clubKey(w.me.teamId, 'A') })
  expect(move(w, 'promote')).toBe(false)
  playedLog(w, 90, { y: w.year - 1 })
  expect(move(w, 'promote')).toBe(false)
})

test('메이저 승격은 내 포지션 메이저 선수보다 2 이상 나아야 한다', () => {
  const w = newWorld(1, { age: 23 })
  w.me.level = 'AA'
  strong(w)
  playedLog(w, 90)
  expect(move(w, 'promote')).toBe(true) // AAA
  playedLog(w, 60)
  const me = w.players[w.me.playerId]
  for (const id of w.clubs[clubKey(w.me.teamId, 'MLB')]) if (w.players[id].position === me.position) setAll(w, id, 55)
  setAll(w, me.id, 56)
  expect(overall(me)).toBeCloseTo(56, 6)
  expect(move(w, 'promote')).toBe(false)
  setAll(w, me.id, 57)
  expect(move(w, 'promote')).toBe(true)
  expect(w.me.level).toBe('MLB')
})

test('성적 보정: 아래 레벨의 좋은 성적은 한 단계마다 절반, 나쁜 성적은 그대로', () => {
  const at = (level: Level, h: number) => { const w = newWorld(1, { age: 23 }); split(w, level, { pa: 100, h }); return levelPerfBonus(w, w.me.playerId) }
  expect(at('AA', 46)).toBeCloseTo(4, 6)   // 지금 레벨, OPS .920
  expect(at('A+', 46)).toBeCloseTo(2, 6)
  expect(at('A', 46)).toBeCloseTo(1, 6)
  expect(at('A+', 26)).toBeCloseTo(-4, 6)  // OPS .520
  expect(at('AAA', 26)).toBeCloseTo(-2, 6) // 윗 레벨의 부진은 덜 깎는다
})

test('성적 보정: 시즌의 레벨별 기록을 타석 수로 섞고, 기록이 적으면 0', () => {
  const w = newWorld(1, { age: 23 })
  split(w, 'A+', { pa: 100, h: 46 }) // 4 → 2
  split(w, 'AA', { pa: 300, h: 108 }) // 타율 .360 단타만이면 약 0.115
  split(w, 'AA', { pa: 500, h: 46, year: w.year - 1 }) // 지난 해는 보지 않는다
  expect(levelPerfBonus(w, w.me.playerId)).toBeCloseTo(0.5864, 4)
  const few = newWorld(1, { age: 23 })
  split(few, 'AA', { pa: 59, h: 40 })
  expect(levelPerfBonus(few, few.me.playerId)).toBe(0)
})

test('윗 레벨에 뛸 자리가 없으면 승격하지 않는다', () => {
  for (const input of [{ age: 23 }, { ...pitcherInput, age: 23 }]) {
    const w = newWorld(1, input)
    playedLog(w, 90)
    for (const id of w.clubs[clubKey(w.me.teamId, 'AAA')]) setAll(w, id, 60)
    setAll(w, w.me.playerId, 50)
    expect(move(w, 'promote')).toBe(false)
    setAll(w, w.me.playerId, 70)
    expect(move(w, 'promote')).toBe(true)
  }
})

test('계속 못 뛰면 뛴 경기가 적어도 점수와 상관없이 내려보낸다', () => {
  const idle = (played: number) => {
    const w = newWorld(1, { age: 23 })
    playedLog(w, 10, { played: false, started: false })
    for (const e of w.me.log!.slice(0, played)) e.played = true
    applyFront(w, 'hold', '', () => {})
    return w.me.level
  }
  expect(idle(1)).toBe('A+')
  expect(idle(2)).toBe('AA')
})

test('내가 쉬겠다고 한 날은 못 뛴 경기로 세지 않는다', () => {
  const w = newWorld(1, { age: 23 })
  playedLog(w, 10, { played: false, started: false, sat: true })
  applyFront(w, 'hold', '', () => {})
  expect(w.me.level).toBe('AA')
})

test('감독·프런트 신뢰는 승강 점수를 ±3까지 바꾼다', () => {
  const w = newWorld(1, { age: 23 })
  const at = (t: number) => { npcOf(w, 'manager').trust = t; npcOf(w, 'front').trust = t; return trustBonus(w) }
  expect([at(0), at(50), at(100)]).toEqual([-3, 0, 3])
})

test('승격·강등 소식에는 근거 성적을 붙이지 않는다', () => {
  const w = strong(newWorld(1, { age: 23 })), texts: string[] = []
  playedLog(w, 80)
  applyFront(w, 'promote', '대사', (_k, t) => texts.push(t))
  expect(texts[0]).not.toContain('근거')
})

test('강등 기준은 나이에 따라 다르다: 23세 이하는 더 기다리고 33세 이상은 빨리 판단한다', async () => {
  const player = newWorld(1).players[newWorld(1).me.playerId]
  const move = async (age: number, score: number) => (await ruleDecisions.front({ player, level: 'MLB', perfBonus: score - overall(player), age, canTrade: false })).move
  // 메이저 평균 52
  for (const [age, limit] of [[23, 41], [24, 44], [32, 44], [33, 47]] as const) {
    expect(await move(age, limit), `${age}세 ${limit}`).toBe('hold')
    expect(await move(age, limit - 1), `${age}세 ${limit - 1}`).toBe('demote')
  }
})
