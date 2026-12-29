import { ensureOrder } from '../../../src/career/batting-order'
import { slotDown, slotKey } from '../../../src/career/chat'
import { headOf } from '../../../src/career/checks'
import { decide, judge } from '../../../src/career/debut'
import { frontReason } from '../../../src/career/front-reason'
import { LEVEL_MEAN } from '../../../src/career/generate'
import { managerOf } from '../../../src/career/staff'
import { morningUsageTalk } from '../../../src/career/talks'
import { clubKey, type GameEntry } from '../../../src/career/world'
import type { TeamGameSide } from '../../../src/sim/game'
import { newWorld, pitcherInput } from '../../support/career'

test('근거 표식은 결정 방향이 아니라 나에게 유리한지를 따른다', () => {
  const out = frontReason([{ key: 'season', text: '타율이 낮습니다.', side: 'down' }, { key: 'spot', text: '자리가 있습니다.', side: 'up' }], 'demote')
  expect(out).toBe('✕ 타율이 낮습니다\n✓ 자리가 있습니다')
  expect(headOf(`마이너로 내려갑니다.\n${out}`)).toBe('마이너로 내려갑니다.')
})

test('첫 면담: 종합은 높아도 성적을 더한 평가가 낮으면 둘 다 알린다', () => {
  const w = newWorld(1), me = w.players[w.me.playerId], mean = LEVEL_MEAN[w.me.level]
  const rival = w.clubs[clubKey(w.me.teamId, w.me.level)].map(id => w.players[id])
    .find(x => x.id !== me.id && x.position === me.position)!
  w.clubs[clubKey(w.me.teamId, w.me.level)] = [me.id, rival.id]
  w.status[rival.id].il = null
  const rate = (x: typeof me, v: number) => { for (const k of Object.keys(x.bat) as (keyof typeof x.bat)[]) x.bat[k] = v }
  me.age = 33
  w.me.entry = { ...w.me.entry, kind: 'overseas' } as typeof w.me.entry
  rate(me, mean - 2)
  rate(rival, mean - 4)
  delete w.stats[rival.id]; delete w.history?.[rival.id]
  ;(w.prev ??= {})[rival.id] = 4
  expect(decide(w, 'debut')[1].split('\n').map(line => line[0])).toEqual(['✕', '✕', '✓'])
})

test('성적으로 승격한 어린 선수는 나이가 아니라 성적이 근거다', () => {
  const w = newWorld(1), me = w.players[w.me.playerId]
  me.age = 21
  for (const k of Object.keys(me.bat) as (keyof typeof me.bat)[]) me.bat[k] = 20
  delete w.history?.[me.id]
  ;(w.prev ??= {})[me.id] = 3
  expect(judge(w, 'promoted')).toEqual({ role: 'ready', plan: 'play' })
  expect(decide(w, 'promoted')[1]).toContain('✓ 성적이 뛰어남')
})

test('불펜을 지망한 투수의 첫 면담은 불펜 투수진과 견준다', () => {
  const w = newWorld(2, pitcherInput)
  delete w.me.goal
  w.me.aim = 'reliever'
  expect(decide(w, 'debut')[1]).toContain('불펜 경쟁자 평균')
})

test('타순 이동의 방향은 감독이 하는 말을 따른다', () => {
  expect(slotDown(slotKey(2, 5, 'classic'))).toBe(false)
  expect(slotDown(slotKey(2, 5, 'analytic'))).toBe(true)
  expect(slotDown(slotKey(6, 3, 'analytic'))).toBe(false)
  expect(slotDown(slotKey(3, 7, 'specialist'))).toBe(true)
})

test('타순 근거는 결정 방향의 사실이 없으면 붙이지 않는다', () => {
  const bad = [{ key: 'form', text: '타율이 낮습니다.', side: 'down' as const }]
  expect(frontReason(bad, 'promote', undefined, true)).toBe('')
  expect(frontReason(bad, 'demote', undefined, true)).toBe('✕ 타율이 낮습니다')
})

test('부진한 타자가 2번에서 5번으로 가면 분석형 감독은 내렸다고, 전통형 감독은 중심을 맡긴다고 말한다', () => {
  const w = newWorld(1), id = w.me.playerId, club = clubKey(w.me.teamId, w.me.level)
  w.me.log = Array.from({ length: 10 }, (_, i) => ({ y: w.year, d: i, club, played: true, started: true, slot: 2, role: null, pitch: null,
    bat: { pa: 4, ab: 4, h: 0, d: 0, t: 0, hr: 0, k: 1 } }) as unknown as GameEntry)
  const other = w.clubs[club].find(x => x !== id)!
  w.status[id].fatigue = 40 // 낮은 피로는 좋은 근거로 잡힌다
  const side = { lineup: [other, other, other, other, id].map(x => ({ player: w.players[x] })) } as unknown as TeamGameSide
  const talk = (order: 'classic' | 'analytic') => {
    managerOf(w, w.me.teamId).style = { ...managerOf(w, w.me.teamId).style, order }
    return morningUsageTalk(w, side, 10)!
  }
  expect(talk('classic').ctx!.key).toBe('slot.core')
  expect(talk('classic').facts).not.toContain('✕ 최근') // 올렸다는 말 아래에 나쁜 근거만 붙지 않는다
  expect(talk('analytic').ctx!.key).toBe('slot.back')
  expect(talk('analytic').facts).toContain('✕ 최근 10경기 타율')
})

test('최근 성적이 나쁜 2번 타자는 힘이 좋아도 중심 타선에 새로 오르지 않는다', () => {
  const slotAfter = (hits: number) => {
    const w = newWorld(1), id = w.me.playerId, club = clubKey(w.me.teamId, w.me.level)
    managerOf(w, w.me.teamId).style = { ...managerOf(w, w.me.teamId).style, order: 'classic' }
    for (const k of Object.keys(w.players[id].bat) as (keyof typeof w.players[string]['bat'])[]) w.players[id].bat[k] = 95
    w.me.log = Array.from({ length: 30 }, (_, i) => ({ y: w.year, d: i, club, played: true, started: true, slot: 2, role: null, pitch: null,
      bat: { pa: 4, ab: 4, h: hits, d: 0, t: 0, hr: 0, k: 1, bb: 0, hbp: 0, sf: 0, sh: 0, r: 0, rbi: 0, sb: 0, cs: 0 } }) as unknown as GameEntry)
    w.dayIndex = 0
    ensureOrder(w)
    const ids = w.order![club].ids.filter(x => x !== id)
    w.order![club].ids = [ids[0], id, ...ids.slice(1, 8)]
    w.dayIndex = 7
    ensureOrder(w)
    return w.order![club].ids.indexOf(id) + 1
  }
  expect([3, 4, 5]).toContain(slotAfter(2))
  expect([3, 4, 5]).not.toContain(slotAfter(0))
})
