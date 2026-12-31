import { applyManagerCall, buildSide } from '../../src/career/lineup'
import { replaceCoach } from '../../src/career/coach-turnover'
import { coachOf, managerName, managerOf } from '../../src/career/staff'
import { CALL_PITCH_SPAN, DEV_OPS } from '../../src/career/rules'
import { npcOf } from '../../src/npc/state'
import { newWorld } from '../support/career'

test('키우는 선발은 낮은 레벨에서 투구 수가 짧고, 포스트시즌에는 육성 방침이 붙지 않는다', () => {
  const w = newWorld(1), team = w.me.teamId
  const side = buildSide(w, team, 'ROK', 0)
  expect(side.plan.devCap?.id).toBe(side.startingPitcher.id)
  expect(side.plan.starterPitchLimit).toBeLessThan(DEV_OPS.neutralPitches)
  expect(side.plan.noBunt!.length).toBeGreaterThan(0)
  w.phase = 'postseason'
  const post = buildSide(w, team, 'ROK', 0)
  expect(post.plan.devCap).toBeUndefined()
  expect(post.plan.noBunt).toBeUndefined()
})

test('레벨마다 감독이 다르고, 처음 만나는 감독에게는 신뢰가 절반 전해지며 돌아가면 그대로다', () => {
  const w = newWorld(1)
  w.me.level = 'AA'
  const aa = npcOf(w, 'manager')
  aa.trust = 80
  w.me.level = 'AAA'
  const aaa = npcOf(w, 'manager')
  expect(aaa.name).not.toBe(aa.name)
  expect(aaa.trust).toBe(65)
  aaa.trust = 20
  w.me.level = 'AA'
  expect(npcOf(w, 'manager')).toBe(aa)
  expect(aa.trust).toBe(80)
  expect(npcOf(w, 'manager', w.me.teamId, 'MLB').name).not.toBe(managerName(w, w.me.teamId))
})

test('마이너 감독의 성향은 저장하지 않고 늘 같게 정해진다', () => {
  const w = newWorld(1), team = w.me.teamId
  expect(managerOf(w, team, 'AA').style).toEqual(managerOf(w, team, 'AA').style)
  expect(Object.keys(w.managers!)).toEqual([team])
})

test('감독이 한 명이던 저장에서 마이너에 있으면 그 관계가 지금 레벨의 감독에게 남는다', () => {
  const w = newWorld(1), team = w.me.teamId
  w.me.level = 'AA'
  w.npcs[`${team}:manager`] = { name: '옛 감독', trust: 72, memory: ['면담: 확인'] }
  expect(npcOf(w, 'manager')).toEqual({ name: '옛 감독', trust: 72, memory: ['면담: 확인'] })
  expect(npcOf(w, 'manager', team, 'MLB')).toMatchObject({ trust: 50, memory: [] })
})

test('코치도 레벨마다 다르고 신뢰가 절반 전해지며, 메이저 코치가 바뀌어도 마이너의 내 코치는 그대로다', () => {
  const w = newWorld(1), team = w.me.teamId
  w.me.level = 'AA'
  const aa = npcOf(w, 'coach')
  aa.trust = 80
  w.me.level = 'AAA'
  const aaa = npcOf(w, 'coach')
  expect(aaa.name).not.toBe(aa.name)
  expect(aaa.trust).toBe(65)
  replaceCoach(w, team)
  expect(npcOf(w, 'coach')).toBe(aaa)
  w.me.level = 'AA'
  expect(npcOf(w, 'coach')).toBe(aa)
  expect(coachOf(w, team).style).toEqual(coachOf(w, team, 'AA').style)
  expect(coachOf(w, team, 'MLB')).toBe(w.coaches![team])
})

test('감독이 고른 선발 투구 수 한도는 규칙 값에서 정해진 폭까지만 벗어난다', () => {
  const w = newWorld(1)
  w.phase = 'postseason'   // 육성 투구 수 상한이 없는 조건
  const side = buildSide(w, w.me.teamId, 'MLB', 0), rule = side.plan.starterPitchLimit
  const limit = (starterPitchLimit: number) => applyManagerCall(w, side, 0, { swaps: [], order: null, starterId: null, plan: { ...side.plan, starterPitchLimit } }).plan.starterPitchLimit
  expect(limit(130)).toBe(rule + CALL_PITCH_SPAN)
  expect(limit(60)).toBe(rule - CALL_PITCH_SPAN)
  expect(limit(rule + 1)).toBe(rule + 1)
})
