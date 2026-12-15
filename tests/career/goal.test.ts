import { expect, test } from 'vitest'
import { answerChat } from '../../src/career/chat'
import { queueMeeting } from '../../src/career/debut'
import { LEVEL_MEAN } from '../../src/career/generate'
import { chooseGoal, GOAL_NAME, GOAL_POS, nextGoal, type Goal } from '../../src/career/goal'
import { buildSide, rotationOf } from '../../src/career/lineup'
import { acceptCandidate, positionCandidates, requestPosition, setGoal } from '../../src/career/positions'
import { shownRole, type Role } from '../../src/career/role'
import { gainPosSkill } from '../../src/career/training'
import { clubKey } from '../../src/career/world'
import type { Position } from '../../src/sim/types'
import { roleChips } from '../../src/ui/format'
import { newWorld, pitcherInput } from './fixtures'

type W = ReturnType<typeof newWorld>
function set(w: W, age: number, diff: number, position?: Position): W {
  const p = w.players[w.me.playerId], v = LEVEL_MEAN[w.me.level] + diff
  p.age = age
  if (position && position !== 'P' && position !== 'DH') { p.position = position; p.posSkill![position] = 100 }
  for (const r of [p.bat, p.pitch]) if (r) for (const k of Object.keys(r)) (r as unknown as Record<string, number>)[k] = v
  return w
}
const mine = (w: W) => w.players[w.me.playerId]

test('육성 목표는 포지션·나이·실력으로 정해진다', () => {
  const at = (position: Position, age: number, diff: number) => chooseGoal(set(newWorld(1), age, diff, position))
  expect(at('SS', 20, 5)).toBe('SS')
  expect(at('SS', 20, -5)).toBe('keystone')
  expect(at('3B', 20, -5)).toBe('corner')
  expect(at('2B', 31, -5)).toBe('infield')
  expect(at('C', 20, -5)).toBe('C')
  expect(at('CF', 20, 5)).toBe('CF')
  expect(at('LF', 20, 5)).toBe('cornerOF')
  expect(at('LF', 20, -5)).toBe('outfield')
  expect(at('RF', 31, -5)).toBe('utility')
  expect(chooseGoal(set(newWorld(1, pitcherInput), 20, 5))).toBe('starter')
  expect(chooseGoal(set(newWorld(1, pitcherInput), 28, -8))).toBe('reliever')
})

test('목표를 바꾸면 한 단계 넓어지고, 투수는 선발과 불펜을 오간다', () => {
  expect(['SS', 'keystone', 'infield', 'utility'].map(g => nextGoal(g as Goal))).toEqual(['keystone', 'infield', 'utility', null])
  expect([nextGoal('starter'), nextGoal('reliever'), nextGoal('C')]).toEqual(['reliever', 'starter', '1B'])
  expect(GOAL_NAME.keystone).toBe('센터라인 내야수')
})

test('첫 면담에서 목표를 받아 칩에 나오고, 다음 면담에도 유지된다', () => {
  const w = set(newWorld(1), 20, 5)
  const [chat] = queueMeeting(w, 'season')
  expect(w.me.goal).toBe('SS')
  expect(chat.ctx.goal).toBe('SS')
  expect(roleChips(chat.ctx).map(c => c.title)).toEqual(['기용 방침', '육성 계획', '육성 목표'])
  answerChat(w, chat.id, 'follow')
  expect(shownRole(w)?.goal).toBe('SS')
  set(w, 20, -5); w.year++
  queueMeeting(w, 'season')
  expect(w.me.goal).toBe('SS')
})

test('목표에 필요한 포지션을 두 곳까지 연습하고, 하나를 익히면 다음을 채운다', () => {
  const w = set(newWorld(1), 20, -5, 'LF')
  const st = w.status[w.me.playerId]
  setGoal(w, 'utility')
  expect(st.practice.length).toBe(2)
  const first = st.practice[0]
  gainPosSkill(w, first, 100)
  expect(st.practice).not.toContain(first)
  expect(st.practice.length).toBe(2)
})

test('막히지 않았으면 포지션 권유는 목표에 필요한 포지션만 나온다', () => {
  const w = set(newWorld(1), 20, 30) // 나보다 나은 경쟁자가 없다
  w.me.goal = 'SS'
  expect(positionCandidates(w, w.me.playerId)).toEqual([])
  w.me.goal = 'keystone'
  expect(positionCandidates(w, w.me.playerId).every(c => c.position === '2B' || c.position === 'SS')).toBe(true)
})

test('주전 경쟁에 막혔으면 목표 밖 포지션도 권하고, 받아들이면 목표를 새 자리에 맞춘다', () => {
  const w = set(newWorld(1), 20, 20)
  for (const id of w.clubs[clubKey(w.me.teamId, w.me.level)]) if (id !== w.me.playerId && w.players[id].position === 'SS')
    for (const k of Object.keys(w.players[id].bat)) (w.players[id].bat as unknown as Record<string, number>)[k] = 95
  setGoal(w, 'SS')
  const offer = positionCandidates(w, w.me.playerId).find(c => c.reason === 'blocked')!
  expect(offer.position).not.toBe('SS')
  acceptCandidate(w, w.me.playerId, offer)
  expect(GOAL_POS[w.me.goal!]).toContain(offer.position)
})

test('익힌 목표 포지션으로도 다섯 경기에 한 번은 선발로 나간다', () => {
  const w = set(newWorld(1), 20, -5)
  setGoal(w, 'keystone')
  w.me.log = Array.from({ length: 4 }, (_, d) => ({ y: w.year, d, club: clubKey(w.me.teamId, w.me.level), played: true, started: true, slot: 1, role: null, pos: 'SS' as const, bat: null, pitch: null }))
  const spot = buildSide(w, w.me.teamId, w.me.level, 1).lineup.find(s => s.player.id === w.me.playerId)
  expect(spot?.position).toBe('2B')
})

test('진로 재설계를 받아들이면 목표가 바뀌고, 거절하면 그대로다', () => {
  const meet = () => {
    const w = set(newWorld(1), 27, -8)
    w.me.goal = 'keystone'
    w.me.role = { role: 'ready', plan: 'play', teamId: w.me.teamId, level: w.me.level, year: w.year }
    const [chat] = queueMeeting(w, 'season')
    expect(chat.ctx).toMatchObject({ plan: 'convert', goal: 'infield', change: '육성 목표: 센터라인 내야수 → 내야 유틸리티' })
    expect(w.me.goal).toBe('keystone') // 대답하기 전에는 그대로
    return { w, chat }
  }
  const yes = meet(); answerChat(yes.w, yes.chat.id, 'accept'); expect(yes.w.me.goal).toBe('infield')
  const no = meet(); answerChat(no.w, no.chat.id, 'stay'); expect(no.w.me.goal).toBe('keystone')
})

test('투수는 목표에 따라 선발진에 들거나 빠진다', () => {
  const inRotation = (goal: Goal, role: Role) => {
    const w = set(newWorld(1, pitcherInput), 20, -20)
    w.me.goal = goal
    w.me.role = { role, plan: 'develop', teamId: w.me.teamId, level: w.me.level, year: w.year }
    return rotationOf(w, w.clubs[clubKey(w.me.teamId, w.me.level)]).some(p => p.id === mine(w).id)
  }
  expect(inRotation('starter', 'prospect')).toBe(true)
  expect(inRotation('starter', 'specialist')).toBe(false)
  expect(inRotation('reliever', 'core')).toBe(false)
  set(newWorld(1, pitcherInput), 20, 30)
  const strong = set(newWorld(1, pitcherInput), 20, 30)
  strong.me.goal = 'reliever'
  strong.me.role = { role: 'ready', plan: 'play', teamId: strong.me.teamId, level: strong.me.level, year: strong.year }
  expect(rotationOf(strong, strong.clubs[clubKey(strong.me.teamId, strong.me.level)]).some(p => p.id === strong.me.playerId)).toBe(false)
})

test('목표 밖 포지션으로 직접 바꾸면 목표를 새 자리에 맞춘다', () => {
  const w = set(newWorld(1), 20, -5)
  w.me.goal = 'keystone'; w.phase = 'offseason'
  expect(requestPosition(w, w.me.playerId, 'change', '3B').ok).toBe(true)
  expect(GOAL_POS[w.me.goal!]).toContain('3B')
})

test('목표 밖 자리를 연습하면 그 자리까지 담는 가장 좁은 목표로 넓힌다', () => {
  const expand = (goal: Goal, to: '2B' | '3B' | 'LF' | '1B', position?: Position) => {
    const w = set(newWorld(1), 20, -5, position)
    w.me.goal = goal; w.phase = 'offseason'
    mine(w).posSkill![to] = 50
    expect(requestPosition(w, w.me.playerId, 'expand', to).ok).toBe(true)
    expect(w.status[w.me.playerId].practice).toContain(to)
    return w.me.goal
  }
  expect(expand('SS', '3B')).toBe('infield')
  expect(expand('SS', '2B')).toBe('keystone')
  expect(expand('SS', 'LF')).toBe('utility')
  expect(expand('C', '1B', 'C')).toBe('C') // 포수를 함께 담는 목표는 없다
})

test('감독이 권한 확대나 먼저 하던 연습도 목표에 담는다', () => {
  const offered = set(newWorld(1), 20, -5)
  offered.me.goal = 'SS'
  acceptCandidate(offered, offered.me.playerId, { kind: 'expand', position: '3B', reason: 'opportunity' })
  expect(offered.me.goal).toBe('infield')
  const before = set(newWorld(1), 20, 5)
  before.status[before.me.playerId].practice = ['3B'] // 목표를 받기 전부터 하던 연습
  queueMeeting(before, 'season')
  expect(before.me.goal).toBe('infield')
  expect(before.status[before.me.playerId].practice).toContain('3B')
})
