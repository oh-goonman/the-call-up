import { expect, test } from 'vitest'
import { canPlay, openDay } from '../../src/career/agenda'
import { answerChat, TOPICS } from '../../src/career/chat'
import { judge, queueMeeting, reviewReason } from '../../src/career/debut'
import { ruleDecisions } from '../../src/career/decisions'
import { absDay } from '../../src/career/form'
import { LEVEL_MEAN } from '../../src/career/generate'
import { buildSide, rotationOf } from '../../src/career/lineup'
import { onInjury, onRecovery } from '../../src/career/medical'
import { activeRole, shownRole, type Plan, type Role } from '../../src/career/role'
import { clubKey, emptyStat } from '../../src/career/world'
import { newWorld, pitcherInput } from './fixtures'

type W = ReturnType<typeof newWorld>
/** 능력치를 레벨 평균 + diff로 맞춘다 */
function set(w: W, age: number, diff: number): W {
  const p = w.players[w.me.playerId], v = LEVEL_MEAN[w.me.level] + diff
  p.age = age
  for (const r of [p.bat, p.pitch]) if (r) for (const k of Object.keys(r)) (r as Record<string, number>)[k] = v
  return w
}
/** 같은 포지션 경쟁자를 약하게 해 '자리가 막힘'(진로 재설계) 판정을 뺀다. 월드 구성(시드)에 따라 강한 경쟁자가 있을 수 있다 */
const noRival = (w: W): W => { const id = w.me.playerId, pos = w.players[id].position
  for (const x of w.clubs[clubKey(w.me.teamId, w.me.level)]) if (x !== id && w.players[x].position === pos) for (const k of Object.keys(w.players[x].bat)) (w.players[x].bat as unknown as Record<string, number>)[k] = LEVEL_MEAN[w.me.level] - 15
  return w }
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
    const w0 = set(newWorld(1), age, diff), r = judge(give(reason === 'demoted' ? noRival(w0) : w0, prev), reason)   // 강등 검사는 자리 사정을 뺀다
    return `${r.role}/${r.plan}`
  }
  expect(at('season', 27, 30)).toBe('core/play')
  expect(at('season', 21, -8)).toBe('prospect/develop')
  expect(at('season', 26, -8)).toBe('specialist/convert')
  expect(at('season', 34, -8)).toBe('specialist/play')
  expect(at('injury', 27, 30, 'core')).toBe('core/rebuild')
  expect(at('demoted', 27, 0, 'core')).toBe('ready/play') // 성적 때문이 아니면(표본 없음) 새 레벨에서 평소대로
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
  expect(chat.ctx.me).toContain('종합'); expect(chat.ctx.rivals).toContain('종합') // 화면의 좌우 상자
  expect(chat.ctx.role).toBe(w.me.role!.role); expect(chat.ctx.plan).toBe(w.me.role!.plan)
  expect(w.me.role!.year).toBe(w.year)
})

test('대답은 확인뿐이고, 확인하면 육성 계획의 효과가 시작된다', () => {
  const w = set(newWorld(1), 20, -4) // 수비 도구가 모자라지 않아 제자리에서 키운다
  queueMeeting(w, 'season')
  const chat = w.me.chats!.at(-1)!
  expect(TOPICS['meet.team'].options(w, chat).map(o => o.label)).toEqual(['확인'])
  expect(shownRole(w)).toBeNull() // 면담을 확인하기 전에는 화면에 보이지 않는다
  answerChat(w, chat.id, 'follow')
  expect(shownRole(w)?.plan).toBe('develop')
  expect(w.me.role!.plan).toBe('develop')
  expect(w.me.boosts![0]).toMatchObject({ rating: 'all', until: absDay(w) + 56 })
})

test('전력 핵심 타자는 선발 보장, 백업 요원는 벤치에서 시작한다', () => {
  const starts = (role: Role | null) => {
    const w = set(newWorld(1), 27, -8)
    if (role) give(w, role)
    return buildSide(w, w.me.teamId, w.me.level, 0).lineup.some(s => s.player.id === w.me.playerId)
  }
  expect(starts('core')).toBe(true)
  const w = set(newWorld(1), 27, -5) // 벤치 유격수보다 조금 낫다
  // 시드의 팀 구성에 기대지 않고 다른 유격수는 모두 나보다 1 낮게 둔다
  for (const id of w.clubs[clubKey(w.me.teamId, w.me.level)]) {
    const x = w.players[id]
    if (id !== w.me.playerId && x.position === w.players[w.me.playerId].position) for (const k of Object.keys(x.bat)) (x.bat as unknown as Record<string, number>)[k] = LEVEL_MEAN[w.me.level] - 6
  }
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

test('전력 핵심 투수는 로테이션에 들고 백업 요원 투수는 빠진다', () => {
  const inRotation = (role: Role) => {
    const w = give(set(newWorld(1, pitcherInput), 27, -8), role)
    return rotationOf(w, w.clubs[clubKey(w.me.teamId, w.me.level)]).some(p => p.id === w.me.playerId)
  }
  expect(inRotation('core')).toBe(true); expect(inRotation('specialist')).toBe(false)
})

test('불펜을 지망한 투수의 첫 면담은 선발진이 아니라 불펜 투수를 경쟁자로 보여 준다', () => {
  const w = newWorld(1, pitcherInput)
  w.me.aim = 'reliever'
  const chat = queueMeeting(w, 'debut').at(-1)!
  expect(chat.ctx.head).toBe('불펜 투수진')
  expect(chat.facts).toContain('불펜 투수진: ')
  const rotation = rotationOf(w, w.clubs[clubKey(w.me.teamId, w.me.level)], w.me.playerId).map(p => p.name)
  const rivals = String(chat.ctx.rivals).split('\n').map(line => line.split(' · ')[0])
  expect(rivals.length).toBeGreaterThan(0)
  expect(rivals.filter(n => rotation.includes(n))).toEqual([])
})

test('강등: 위 레벨에서 충분히 뛰고 성적이 나빴을 때만 재정비, 잠깐 올라갔다 온 것(확장 엔트리)은 평소대로', () => {
  const demoted = (pa: number, h: number) => {
    const w = give(noRival(set(newWorld(1), 27, 0)), 'ready'), id = w.me.playerId
    w.me.role!.level = 'MLB' // 메이저에서 내려왔다
    const s = emptyStat(); s.g = 30; Object.assign(s.bat, { pa, ab: pa - 5, h, bb: 5, k: Math.round(pa * 0.3) })
    w.stats[id] = structuredClone(s); w.left = { ...w.left, [id]: { MLB: s } } // 시즌 합계에서 메이저 몫이 전부다
    const r = judge(w, 'demoted')
    return `${r.role}/${r.plan}`
  }
  expect(demoted(12, 1)).toBe('ready/play')      // 9월 확장 엔트리: 몇 타석뿐
  expect(demoted(80, 10)).toMatch(/\/rebuild$/)  // 80타석 1할대: 성적 때문에 내려왔다
  expect(demoted(80, 26)).toBe('ready/play')     // 성적은 괜찮았다(자리 정리)
})

test('새 시즌 면담: 더 넓힐 목표가 없는 불펜 투수라도 뛴 기록 없이 재정비를 받지 않는다', () => {
  const w = give(set(newWorld(1, pitcherInput), 26, -8), 'specialist', 'convert')
  w.me.goal = 'reliever'; w.me.role!.year = w.year - 1 // 지난해 면담 뒤 캠프를 마치고 개막했다
  expect(reviewReason(w)).toBe('season')
  queueMeeting(w, 'season')
  expect(w.me.role!.plan).toBe('play')
})

test('경쟁자들보다 나으면 리그 평균에 못 미쳐도 백업 요원이 아니다', () => {
  const w = set(newWorld(1), 27, -8), id = w.me.playerId, pos = w.players[id].position
  expect(judge(w, 'season').role).toBe('specialist')
  for (const x of w.clubs[clubKey(w.me.teamId, w.me.level)]) if (x !== id && w.players[x].position === pos)
    for (const k of Object.keys(w.players[x].bat)) (w.players[x].bat as unknown as Record<string, number>)[k] = LEVEL_MEAN[w.me.level] - 15
  expect(judge(w, 'season').role).toBe('ready')
})
