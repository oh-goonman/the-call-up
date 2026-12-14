import { expect, test } from 'vitest'
import { canPlay, openDay } from '../../src/career/agenda'
import { answerChat, TOPICS } from '../../src/career/chat'
import { judge, queueMeeting, reviewReason } from '../../src/career/debut'
import { ruleDecisions } from '../../src/career/decisions'
import { absDay } from '../../src/career/form'
import { LEVEL_MEAN } from '../../src/career/generate'
import { buildSide, rotationOf } from '../../src/career/lineup'
import { onInjury, onRecovery } from '../../src/career/medical'
import { activeRole, type Plan, type Role } from '../../src/career/role'
import { clubKey } from '../../src/career/world'
import { npcOf } from '../../src/npc/state'
import { newWorld, pitcherInput } from './fixtures'

type W = ReturnType<typeof newWorld>
/** 능력치를 레벨 평균 + diff로 맞춘다 */
function set(w: W, age: number, diff: number): W {
  const p = w.players[w.me.playerId], v = LEVEL_MEAN[w.me.level] + diff
  p.age = age
  for (const r of [p.bat, p.pitch]) if (r) for (const k of Object.keys(r)) (r as Record<string, number>)[k] = v
  return w
}
const give = (w: W, role: Role, plan: Plan = 'play') => { w.me.role = { role, plan, teamId: w.me.teamId, level: w.me.level, year: w.year }; return w }

test('첫 입단: 지명 순위·계약금·나이·실력으로 정해지고 전력 핵심은 없다', () => {
  const at = (kind: 'draft' | 'intl' | 'free', age: number, diff: number, round = 0, bonusK = 0) => {
    const w = set(newWorld(1), age, diff)
    w.me.entry = { kind, round, pick: round * 30, bonusK }
    const r = judge(w, 'debut')
    return `${r.role}/${r.plan}`
  }
  expect(at('draft', 18, -5, 1)).toBe('prospect/develop')
  expect(at('draft', 18, -5, 15)).toBe('specialist/develop')
  expect(at('draft', 22, 3, 15)).toBe('ready/play')
  expect(at('draft', 22, -5, 15)).toBe('specialist/convert')
  expect(at('intl', 17, -5, 0, 3000)).toBe('prospect/develop')
  expect(at('intl', 17, 3, 0, 50)).toBe('prospect/play')
  expect(at('free', 31, -5)).toBe('specialist/play')
  expect(at('free', 26, 30)).toBe('ready/play')
})

test('입단 뒤: 겪은 일이 먼저고, 그다음 실력과 나이', () => {
  const at = (reason: Parameters<typeof judge>[1], age: number, diff: number, prev: Role = 'ready') => {
    const r = judge(give(set(newWorld(1), age, diff), prev), reason)
    return `${r.role}/${r.plan}`
  }
  expect(at('season', 27, 30)).toBe('core/play')
  expect(at('season', 21, -8)).toBe('prospect/develop')
  expect(at('season', 26, -8)).toBe('specialist/convert')
  expect(at('season', 34, -8)).toBe('specialist/play')
  expect(at('injury', 27, 30, 'core')).toBe('core/rebuild')
  expect(at('demoted', 27, 0, 'core')).toBe('ready/rebuild')
  expect(at('slump', 27, 0, 'specialist')).toBe('specialist/convert')
})

test('다시 면담하는 때: 새 시즌·승강·큰 부상 복귀, 그 밖에는 없다', () => {
  const w = give(newWorld(1), 'ready')
  expect(reviewReason(w)).toBeNull()
  w.year++; expect(reviewReason(w)).toBe('season'); w.year--
  w.me.role!.level = 'MLB'; expect(reviewReason(w)).toBe('demoted'); w.me.role!.level = w.me.level
  w.status[w.me.playerId].injury = { name: '햄스트링', daysLeft: 60, spec: {} as never }
  onInjury(w); w.status[w.me.playerId].injury = null; onRecovery(w)
  expect(reviewReason(w)).toBe('injury')
  expect(reviewReason(newWorld(1))).toBeNull() // 방침이 없는 저장은 표시가 있을 때만
})

test('면담은 하나이고, 대답 전에는 그날 일정이 없다. 새 시즌에 다시 한다', async () => {
  const w = give(newWorld(1), 'ready')
  w.me.role!.year--
  await openDay(w, ruleDecisions)
  expect(w.agenda!.items.map(i => i.ref!.split(':')[1])).toEqual(['meet.team'])
  expect(canPlay(w)).toBe(false)
  const chat = w.me.chats!.at(-1)!
  expect(chat.facts).toMatch(/경쟁자|선발 투수진/); expect(chat.facts).toContain('종합'); expect(chat.facts).toContain('강점은')
  expect(chat.ctx.role).toBe(w.me.role!.role); expect(chat.ctx.plan).toBe(w.me.role!.plan)
  expect(w.me.role!.year).toBe(w.year)
})

test('다른 계획은 신뢰가 높으면 받아 주고 낮으면 거절된다', () => {
  const ask = (trust: number) => {
    const w = set(newWorld(1), 20, -8)
    npcOf(w, 'manager').trust = trust
    queueMeeting(w, 'season')
    const chat = w.me.chats!.at(-1)!
    expect(TOPICS['meet.team'].options(w, chat).map(o => o.id)).toEqual(['follow', 'play', 'convert', 'rebuild'])
    answerChat(w, chat.id, 'convert')
    return { w, moved: npcOf(w, 'manager').trust - trust }
  }
  const yes = ask(90), no = ask(10)
  expect(yes.w.me.role!.plan).toBe('convert'); expect(yes.w.status[yes.w.me.playerId].practice).toHaveLength(1)
  expect(no.w.me.role!.plan).toBe('develop'); expect(no.moved).toBeLessThan(0)
  expect(no.w.me.boosts![0]).toMatchObject({ rating: 'all', until: absDay(no.w) + 56 })
})

test('전력 핵심 타자는 선발 보장, 스페셜리스트는 벤치에서 시작한다', () => {
  const starts = (role: Role | null) => {
    const w = set(newWorld(1), 27, -8)
    if (role) give(w, role)
    return buildSide(w, w.me.teamId, w.me.level, 0).lineup.some(s => s.player.id === w.me.playerId)
  }
  expect(starts('core')).toBe(true)
  const w = set(newWorld(1), 27, -5) // 벤치 유격수보다 조금 낫다
  const starting = () => buildSide(w, w.me.teamId, w.me.level, 1).lineup.some(s => s.player.id === w.me.playerId)
  w.me.log = Array.from({ length: 4 }, (_, d) => ({ y: w.year, d, club: clubKey(w.me.teamId, w.me.level), played: true, started: true, slot: 1, role: null, pos: w.players[w.me.playerId].position as 'SS', bat: null, pitch: null }))
  expect(starting()).toBe(true)
  give(w, 'specialist')
  expect(starting()).toBe(false)
  expect(activeRole(w)).not.toBeNull()
  w.me.role!.teamId = 'other'; expect(activeRole(w)).toBeNull()
})

test('유망주 투수는 약해도 불펜 정원에서 밀리지 않는다', () => {
  const w = give(set(newWorld(1, pitcherInput), 19, -25), 'prospect', 'develop')
  expect(buildSide(w, w.me.teamId, w.me.level, 0).bullpen.map(p => p.id)).toContain(w.me.playerId)
  give(w, 'specialist', 'convert')
  expect(buildSide(w, w.me.teamId, w.me.level, 0).bullpen.map(p => p.id)).not.toContain(w.me.playerId)
})

test('전력 핵심 투수는 로테이션에 들고 스페셜리스트 투수는 빠진다', () => {
  const inRotation = (role: Role) => {
    const w = give(set(newWorld(1, pitcherInput), 27, -8), role)
    return rotationOf(w, w.clubs[clubKey(w.me.teamId, w.me.level)]).some(p => p.id === w.me.playerId)
  }
  expect(inRotation('core')).toBe(true); expect(inRotation('specialist')).toBe(false)
})
