import { expect, test } from 'vitest'
import { queueMeeting } from '../../src/career/debut'
import { LEVEL_MEAN } from '../../src/career/generate'
import { aimsFor, type Goal } from '../../src/career/goal'
import { rotationOf } from '../../src/career/lineup'
import { requestPosition, requestRole } from '../../src/career/positions'
import { coachProposal, styleOpinion } from '../../src/career/style-advice'
import { clubKey, type World, myPlayer } from '../../src/career/world'
import type { Position } from '../../src/sim/types'
import { newWorld, pitcherInput } from './fixtures'

const myClub = (w: World) => w.clubs[clubKey(w.me.teamId, w.me.level)]
const offseason = (w: World) => { w.phase = 'offseason'; w.offseasonWeek = 0 }

test('보직 요청: 불펜은 항상, 선발은 체력이 레벨 평균 이상일 때. 비시즌에 한 번', () => {
  const w = newWorld(1, pitcherInput)
  queueMeeting(w, 'debut')
  w.me.goal = 'starter'
  expect(requestRole(w, 'reliever').reason).toContain('비시즌')
  offseason(w)
  expect(requestRole(w, 'starter').ok).toBe(false) // 이미 선발
  expect(requestRole(w, 'reliever')).toEqual({ ok: true })
  expect(w.me.goal).toBe('reliever')
  myPlayer(w).pitch!.stamina = 80
  expect(rotationOf(w, myClub(w)).map(p => p.id)).not.toContain(w.me.playerId)
  expect(requestRole(w, 'starter').reason).toContain('이번 비시즌')
  delete w.me.roleAsked
  myPlayer(w).pitch!.stamina = 20
  expect(requestRole(w, 'starter').reason).toContain('체력')
  myPlayer(w).pitch!.stamina = 80
  expect(requestRole(w, 'starter')).toEqual({ ok: true })
  const h = newWorld(1); offseason(h)
  expect(requestRole(h, 'reliever').reason).toContain('투수')
})

/** 지망을 내고 첫 면담까지. 능력치는 레벨 평균 + diff, 같은 자리 동료는 rival */
function meet(aim: Goal, o: { position?: Position; age?: number; diff?: number; rival?: number; low?: Partial<Record<'fielding' | 'stamina', number>>; posting?: boolean } = {}) {
  const position = o.position ?? 'SS', pitcher = position === 'P'
  const w = newWorld(1, pitcher ? { ...pitcherInput, aim } : { position, aim })
  const p = myPlayer(w), mean = LEVEL_MEAN[w.me.level], fill = (r: object, v: number) => { for (const k of Object.keys(r)) (r as Record<string, number>)[k] = v }
  p.age = o.age ?? 19
  fill(pitcher ? p.pitch! : p.bat, mean + (o.diff ?? 0))
  if (o.low?.fielding !== undefined) p.bat.fielding = mean + o.low.fielding
  if (o.low?.stamina !== undefined) p.pitch!.stamina = mean + o.low.stamina
  for (const q of myClub(w).map(id => w.players[id])) if (q.id !== p.id && q.position === position && !pitcher) fill(q.bat, mean + (o.rival ?? -10))
  if (o.posting) w.me.entry = { ...w.me.entry, kind: 'posting' }
  const [chat] = queueMeeting(w, 'debut')
  return { w, chat }
}

test('지망이 통하면 그대로 육성 목표가 되고 감독이 바꾸자고 하지 않는다', () => {
  for (const [aim, position] of [['SS', 'SS'], ['utility', 'SS'], ['reliever', 'P'], ['starter', 'P'], ['1B', 'DH'], ['C', 'C']] as const) {
    const { w, chat } = meet(aim, { position })
    expect(w.me.goal).toBe(aim)
    expect(chat.line).toContain('지망대로')
    expect(chat.ctx.plan).not.toBe('convert')
    expect(chat.ctx.change).toBeUndefined()
  }
  // 넓은 목표는 실력과 팀 사정을 따지지 않는다
  expect(meet('outfield', { position: 'LF', age: 33, diff: -10, rival: 20 }).w.me.goal).toBe('outfield')
})

test('프로에서 온 포스팅 선수에게는 지망·육성이라는 말을 쓰지 않는다', () => {
  for (const low of [{}, { fielding: -6 }]) {
    const { chat } = meet('SS', { posting: true, age: 25, low })
    expect(chat.line).toContain('기용하겠습니다')
    expect(chat.line).not.toMatch(/지망|키[우워]/)
  }
})

test('선발 지망은 체력이 모자라면 불펜. 어린 투수는 5까지 봐준다', () => {
  expect(meet('starter', { position: 'P', low: { stamina: -5 } }).w.me.goal).toBe('starter')
  const no = meet('starter', { position: 'P', low: { stamina: -6 } })
  expect(no.w.me.goal).toBe('reliever')
  expect(no.chat.line).toContain('체력')
  expect(meet('starter', { position: 'P', age: 28, low: { stamina: -1 } }).w.me.goal).toBe('reliever')
})

test('전문 지망은 수비 도구, 실력, 팀 사정이 걸리면 감독이 더 넓은 목표를 정한다', () => {
  const tool = meet('SS', { low: { fielding: -6 } })
  expect(tool.w.me.goal).toBe('keystone')
  expect(tool.chat.line).toContain('수비가 아쉬워')
  const weak = meet('SS', { age: 25, diff: -2 })
  expect(weak.w.me.goal).toBe('keystone')
  expect(weak.chat.line).toContain('실력')
  expect(meet('SS', { age: 23, diff: -2 }).w.me.goal).toBe('SS') // 어리면 지켜본다
  const blocked = meet('SS', { diff: 0, rival: 8 })
  expect(blocked.w.me.goal).toBe('keystone')
  expect(blocked.chat.line).toContain('선수가 있습니다')
  expect(meet('SS', { diff: 0, rival: 2 }).w.me.goal).toBe('SS')
  expect(meet('1B', { position: 'DH', low: { fielding: -6 } }).w.me.goal).toBe('DH')
})

test('포지션마다 고를 수 있는 지망에는 그 자리가 들어 있다', () => {
  expect(aimsFor('P')).toEqual(['starter', 'reliever'])
  expect(aimsFor('SS')).toEqual(['SS', 'keystone', 'infield', 'utility'])
  expect(aimsFor('LF')).toEqual(['cornerOF', 'outfield', 'utility'])
  expect(aimsFor('DH')).toEqual(['DH', '1B'])
  expect(aimsFor('C')).toEqual(['C'])
})

test('포지션 요청은 팀 사정을 본다: 그 자리에 나보다 나은 선수가 있으면 변경 거절, 연습은 두 곳까지', () => {
  const w = newWorld(1); offseason(w)
  const st = w.status[w.me.playerId]
  const other = myClub(w).map(id => w.players[id]).find(p => p.id !== w.me.playerId && p.position === '3B')!
  Object.assign(other.bat, { contact: 80, power: 80, eye: 80, speed: 80, fielding: 80, arm: 80 })
  const r = requestPosition(w, w.me.playerId, 'change', '3B')
  expect(r.ok).toBe(false); expect(r.reason).toContain(other.name)
  st.practice = ['2B', '3B']
  myPlayer(w).posSkill!.LF = 45
  expect(requestPosition(w, w.me.playerId, 'expand', 'LF').reason).toContain('2곳')
})

test('포지션 요청은 비시즌에 한 번. 거절된 요청은 세지 않는다', () => {
  const w = newWorld(1); offseason(w)
  myPlayer(w).posSkill!.LF = 10; myPlayer(w).posSkill!.RF = 45
  expect(requestPosition(w, w.me.playerId, 'expand', 'LF').reason).toContain('기본기')
  expect(requestPosition(w, w.me.playerId, 'expand', 'RF')).toEqual({ ok: true })
  myPlayer(w).posSkill!['2B'] = 45
  expect(requestPosition(w, w.me.playerId, 'expand', '2B').reason).toContain('이번 비시즌')
})

test('코치 의견: 핵심 능력이 내 평균보다 3 이상 높으면 잘 맞음, 낮으면 우려', () => {
  const w = newWorld(1)
  Object.assign(myPlayer(w).bat, { contact: 40, power: 60, eye: 50, speed: 50, fielding: 50, arm: 50 })
  expect(styleOpinion(w, 's1', 'power')).toMatchObject({ tone: 'good' })
  expect(styleOpinion(w, 's1', 'contact')).toMatchObject({ tone: 'bad' })
  expect(styleOpinion(w, 's1', 'eye')).toMatchObject({ tone: 'ok' })
  expect(styleOpinion(w, 's5', 'balanced').tone).toBe('ok')
  // 능력치 보정이 없는 1축은 핵심 능력으로 따진다: 갭히터는 컨택·파워, OPS형은 파워·선구안, 올라운더는 따지지 않는다
  Object.assign(myPlayer(w).bat, { contact: 62, power: 62, eye: 50, speed: 44, fielding: 44, arm: 44 })
  expect(styleOpinion(w, 's1', 'gap')).toMatchObject({ tone: 'good' })
  Object.assign(myPlayer(w).bat, { contact: 38, power: 38, eye: 56, speed: 56, fielding: 56, arm: 56 })
  expect(styleOpinion(w, 's1', 'gap')).toMatchObject({ tone: 'bad' })
  expect(styleOpinion(w, 's1', 'allround').tone).toBe('ok')
})

test('1축이 우려이고 잘 맞는 것이 있으면 코치가 권한다', () => {
  const w = newWorld(1)
  Object.assign(myPlayer(w).bat, { contact: 30, power: 70, eye: 50, speed: 50, fielding: 50, arm: 50 })
  myPlayer(w).batStyles = { ...myPlayer(w).batStyles, s1: 'contact' }
  expect(coachProposal(w)).toBe('power')
})
