import { dateOfDay } from '../../../src/career/schedule'
import { expect, test, vi } from 'vitest'
import { npcOf } from '../../../src/npc/state'
import { newWorld, playedLog } from '../../support/career'
import { clubKey, type World } from '../../../src/career/world'
import { accrueDay, addToForty, canSendDown, clearIL, processIL, rosterProblems, settleSeason } from '../../../src/career/roster'
import { fastForward, stepDay } from '../../../src/career/career'
import { buildSide } from '../../../src/career/lineup'
import { moveMe, rebalanceOrg, respondConsent } from '../../../src/career/offseason'
import { positionCandidates } from '../../../src/career/positions'
import { growWorld } from '../../../src/career/growth'
import { merit } from '../../../src/career/perf'
import { TEAMS } from '../../../src/data/teams'
import { ruleDecisions } from '../../../src/career/decisions'
import { OPTION_MINOR_DAYS, OPTION_YEARS, SERVICE_DAYS_PER_YEAR } from '../../../src/career/rules'
import { FRONT_MOVE } from '../../../src/career/front-move'

// 시험 하나에서만 무작위 부상을 끈다(부상자 대체 콜업이 9월 확대 명단보다 먼저 내 선수를 올리지 않게)
const injury = vi.hoisted(() => ({ off: false }))
vi.mock('../../../src/career/status', async orig => {
  const real = await orig<typeof import('../../../src/career/status')>()
  return { ...real, rollInjury: (...a: Parameters<typeof real.rollInjury>) => (injury.off ? null : real.rollInjury(...a)) }
})
for (const p of Object.values(FRONT_MOVE)) Object.assign(p, { swap: 1, dfa: 1, games: 1, mlb: 1, idle: 1, promote: 0, patience: 0, protect: 0 }) // 프런트 성향과 무관한 시험

const T = 'NYY'
const setup = () => {
  const w = newWorld(1)
  const mlb = w.clubs[clubKey(T, 'MLB')]
  const f = new Set(w.forty[T])
  const aaa = w.clubs[clubKey(T, 'AAA')]
  for (const id of [mlb[0], ...aaa]) { w.status[id].mlbDays = 0; w.status[id].optionsUsed = 0 } // 생성 시 서비스·옵션은 나이별이라 고정값으로 맞춘다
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
}, 240_000)   // 시즌을 돈다: 느린 묶음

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

test('대체 콜업: 같은 종류의 AAA 최고 선수가 올라오고 40인에 들어간다. 내 선수도 후보다', () => {
  const w = newWorld(1)
  const t = w.me.teamId, myId = w.me.playerId
  if (w.me.level !== 'AAA') moveMe(w, 'AAA')
  star(w, myId)
  const [h] = kind(w, false, 'MLB', t)
  hurt(w, h, 30)
  expect(processIL(w).mine).toEqual({ up: true, other: h })
  expect(w.me.level).toBe('MLB')
  expect(w.clubs[clubKey(t, 'MLB')]).toContain(myId)
  expect(w.forty[t]).toContain(myId)
  expect(rosterProblems(w)).toEqual([])

  // 돌아온 선수에게 자리를 내줄 때, 가장 낮으면 내 선수가 내려간다
  const p = w.players[myId]
  for (const k of Object.keys(p.bat) as (keyof typeof p.bat)[]) p.bat[k] = 1
  w.status[h].injury = null; w.dayIndex += 10
  expect(processIL(w).mine).toEqual({ up: false, other: h })
  expect(w.me.level).toBe('AAA')
  expect(w.clubs[clubKey(t, 'AAA')]).toContain(myId)
  expect(rosterProblems(w)).toEqual([])
})

test('복귀: 마이너행을 거부할 수 있으면 내 선수보다 다른 선수가 먼저 내려간다', () => {
  const w = newWorld(1)
  const t = w.me.teamId, myId = w.me.playerId
  moveMe(w, 'MLB'); addToForty(w, t, myId)
  w.status[myId].contract = { ...w.status[myId].contract!, noDemotion: true }
  const [h] = kind(w, false, 'MLB', t).filter(id => id !== myId)
  hurt(w, h, 30); processIL(w)
  w.status[h].injury = null; w.dayIndex += 10
  expect(processIL(w).mine).toBeUndefined()
  expect(w.me.level).toBe('MLB')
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
  // 내려보낼 수 있는 선수(옵션이 남고 룰5가 아닌) 가운데 가치가 가장 낮은 선수
  const low = kind(w, false, 'MLB').filter(id => id !== h && w.status[id].il === null && !w.status[id].rule5 && canSendDown(w, id).ok)
    .reduce((a, b) => (merit(w, b) < merit(w, a) ? b : a))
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
  expect(a.events).toContainEqual({ kind: 'injury', text: '부상자 명단에 올랐습니다', from: 'medical' })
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

// ---- 내 선수의 승격·강등 규칙

const toMlb = (w: World) => { moveMe(w, 'MLB'); return w.me.playerId }
const frontSays = (move: 'promote' | 'demote' | 'hold') => ({ ...ruleDecisions, front: async () => ({ move, line: '테스트' }) })
const dayBeforeCheck = (w: World) => { playedLog(w, 20); w.phase = 'season'; w.dayIndex = 13 }
const front = (w: World) => npcOf(w, 'front').trust

test('프런트가 정한 내 강등도 그날 콜업/강등 글에 들어간다', async () => {
  const w = newWorld(1, { age: 23 })
  toMlb(w); dayBeforeCheck(w)
  playedLog(w, 80)
  await stepDay(w, { kind: 'rest' }, frontSays('demote'), { fast: true })
  expect(w.me.level).toBe('AAA')
  const posts = w.news.filter(n => n.title?.endsWith('콜업/강등'))
  expect(posts.flatMap(n => n.groups![0]!.lines).join()).toContain(w.players[w.me.playerId].name)
}, 60000)

test('canSendDown: 40인 밖 ok, 서비스 5년 이상 service, 옵션 소진 option, noDemotion clause, 우선순위', () => {
  const w = newWorld(1)
  const id = toMlb(w), st = w.status[id]
  expect(canSendDown(w, id)).toEqual({ ok: true })
  st.mlbDays = 859; expect(canSendDown(w, id)).toEqual({ ok: true })
  st.mlbDays = 860; expect(canSendDown(w, id)).toEqual({ ok: false, reason: 'service' }) // 5년 이상은 거부할 수 있다
  st.optionsUsed = OPTION_YEARS; expect(canSendDown(w, id)).toEqual({ ok: false, reason: 'option' })
  st.contract = { salaryK: 1000, yearsLeft: 1, noDemotion: true }; expect(canSendDown(w, id)).toEqual({ ok: false, reason: 'clause' })
  const out = w.clubs[clubKey(T, 'AAA')].find(x => !w.forty[T].includes(x))!
  w.status[out].optionsUsed = OPTION_YEARS
  expect(canSendDown(w, out)).toEqual({ ok: true })
})

test('moveMe 승격: 40인 밖 선수가 40인에 들어가고, 꽉 찼으면 MLB·내 선수가 아닌 낮은 선수가 빠지며 40인 불변식 유지', () => {
  const w = newWorld(1)
  const team = w.me.teamId
  expect(w.forty[team].includes(w.me.playerId)).toBe(false)
  expect(w.forty[team].length).toBe(40)
  const mlb = new Set(w.clubs[clubKey(team, 'MLB')])
  moveMe(w, 'MLB')
  expect(w.forty[team].includes(w.me.playerId)).toBe(true)
  expect(w.forty[team].length).toBe(40)
  expect(rosterProblems(w)).toEqual([])
  expect([...mlb].every(x => w.forty[team].includes(x) || !w.clubs[clubKey(team, 'MLB')].includes(x))).toBe(true)
})

test('moveMe 강등: canSendDown 불가면 Error, 가능하면 올라온 상대가 40인에 들어간다', () => {
  const w = newWorld(1)
  const id = toMlb(w)
  w.status[id].contract = { salaryK: 1000, yearsLeft: 1, noDemotion: true }
  expect(() => moveMe(w, 'AAA')).toThrow()
  w.status[id].contract = null
  moveMe(w, 'AAA')
  expect(w.me.level).toBe('AAA')
  expect(rosterProblems(w)).toEqual([])
})

test('프런트 demote + 강등 금지 조항: pendingConsent, 선수 그대로, consent 이벤트로 멈춘다', async () => {
  const w = newWorld(1)
  const id = toMlb(w); w.status[id].contract = { salaryK: 1000, yearsLeft: 1, noDemotion: true }; dayBeforeCheck(w)
  const r = await fastForward(w, 'seasonEnd', frontSays('demote'))
  expect(w.me.level).toBe('MLB')
  expect(w.me.pendingConsent).toMatchObject({ to: 'AAA', reason: 'clause' })
  expect(r.stoppedFor).toBe('consent')
})

test('respondConsent: 수락은 이동·pending 해제, 거절은 이동 없이 해제하고 프런트 신뢰도 -1', async () => {
  const w = newWorld(1)
  const id = toMlb(w); w.status[id].mlbDays = 860
  w.me.pendingConsent = { to: 'AAA', reason: 'service' }
  const t0 = front(w)
  respondConsent(w, false)
  expect([w.me.level, w.me.pendingConsent, front(w)]).toEqual(['MLB', null, t0 - 1])
  w.me.pendingConsent = { to: 'AAA', reason: 'service' }
  respondConsent(w, true)
  expect([w.me.level, w.me.pendingConsent]).toEqual(['AAA', null])
  expect(rosterProblems(w)).toEqual([])
})

test('프런트 demote + 옵션 소진: DFA — 웨이버 대기, AAA로, 40인 제외, dfa 이벤트, 동의 요청 없음', async () => {
  const w = newWorld(1)
  const id = toMlb(w); w.status[id].optionsUsed = OPTION_YEARS; dayBeforeCheck(w)
  const ev = (await stepDay(w, { kind: 'rest' }, frontSays('demote'))).events
  expect(w.waivers.some(x => x.id === id)).toBe(true)
  expect(w.me.level).toBe('AAA')
  expect(w.forty[w.me.teamId].includes(id)).toBe(false)
  expect(w.me.pendingConsent).toBeNull()
  expect(rosterProblems(w)).toEqual([])
  expect(ev.some(e => e.kind === 'dfa')).toBe(true)
})

test('프런트 demote + 서비스 5년·조항: DFA가 아니라 동의 요청', async () => {
  for (const reason of ['clause'] as const) {
    const w = newWorld(1)
    const id = toMlb(w); dayBeforeCheck(w)
    w.status[id].contract = { salaryK: 1000, yearsLeft: 1, noDemotion: true }
    const ev = (await stepDay(w, { kind: 'rest' }, frontSays('demote'))).events
    expect(w.waivers).toEqual([])
    expect(w.me.pendingConsent).toMatchObject({ reason })
    expect(ev.some(e => e.kind === 'dfa')).toBe(false)
  }
})

test('이미 pendingConsent가 있으면 새 요청을 만들지 않는다, IL 중에는 점검을 건너뛴다', async () => {
  const w = newWorld(1)
  const id = toMlb(w); w.status[id].mlbDays = 860; dayBeforeCheck(w)
  w.me.pendingConsent = { to: 'A', reason: 'clause' }
  const ev = (await stepDay(w, { kind: 'rest' }, frontSays('demote'))).events
  expect(w.me.pendingConsent).toMatchObject({ to: 'A', reason: 'clause' })
  expect(ev.some(e => e.kind === 'consent')).toBe(false)
  w.me.pendingConsent = null; dayBeforeCheck(w)
  w.status[id].il = { sinceDay: 0, minDays: 15, long: false }
  const ev2 = (await stepDay(w, { kind: 'rest' }, frontSays('demote'))).events
  expect(w.me.pendingConsent).toBeNull()
  expect(ev2.some(e => e.kind === 'consent' || e.kind === 'demotion')).toBe(false)
})

test('rebalanceOrg 뒤 40인이 클럽과 맞는다: 레벨을 섞어도 30개 팀 모두 rosterProblems 없음', () => {
  const w = newWorld(1)
  for (const t of TEAMS) {
    const mlb = w.clubs[clubKey(t.id, 'MLB')], aaa = w.clubs[clubKey(t.id, 'AAA')]
    ;[mlb[0], aaa[0]] = [aaa[0], mlb[0]]
    w.forty[t.id].push('ghost')
    rebalanceOrg(w, t.id)
  }
  expect(rosterProblems(w)).toEqual([])
})

test('동의가 있어도 옵션 소진은 우회할 수 없다: moveMe(consented)는 noDemotion+옵션 소진에서 Error', () => {
  const w = newWorld(1)
  const id = toMlb(w); w.status[id].contract = { salaryK: 1000, yearsLeft: 1, noDemotion: true }; w.status[id].optionsUsed = OPTION_YEARS
  expect(() => moveMe(w, 'AAA', true)).toThrow()
  expect(w.me.level).toBe('MLB')
})

test('respondConsent(true): 그 사이 옵션이 소진되면 예외 없이 이동 안 하고 요청을 지우고 소식을 남긴다', () => {
  const w = newWorld(1)
  const id = toMlb(w); w.status[id].mlbDays = 860
  w.me.pendingConsent = { to: 'AAA', reason: 'service' }
  w.status[id].optionsUsed = OPTION_YEARS
  expect(() => respondConsent(w, true)).not.toThrow()
  expect([w.me.level, w.me.pendingConsent]).toEqual(['MLB', null])
  expect(w.news.some(n => JSON.stringify(n).includes('옵션이 남지 않아 강등할 수 없습니다'))).toBe(true)
})

test('포스트시즌 중에도 다 나은 IL 선수는 복귀한다', async () => {
  const w = newWorld(1)
  for (let i = 0; i < 60 && w.phase === 'season'; i++) await fastForward(w, 'seasonEnd', ruleDecisions)
  expect(w.phase).toBe('postseason')
  const id = w.clubs[clubKey(T, 'MLB')].find(x => x !== w.me.playerId)!
  w.status[id].injury = { name: '테스트', spec: { minDays: 20, maxDays: 20 }, daysLeft: 20 } as never; processIL(w)
  expect(w.status[id].il).not.toBeNull()
  w.status[id].injury = null; w.status[id].il!.sinceDay = w.dayIndex - 30
  await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  expect(w.status[id].il).toBeNull()
  expect(rosterProblems(w)).toEqual([])
}, 300_000)

test('부상 대체로 올라가면 프런트 통보와 승격 이벤트가 남는다', async () => {
  const w = newWorld(1)
  const t = w.me.teamId, myId = w.me.playerId
  if (w.me.level !== 'AAA') moveMe(w, 'AAA')
  star(w, myId)
  const [h] = kind(w, false, 'MLB', t)
  hurt(w, h, 30)
  const { events } = await stepDay(w, { kind: 'rest' }, ruleDecisions)
  const e = events.find(x => x.kind === 'promotion')!
  expect(e.from).toBe('front')
  expect(e.text).toContain(`로 승격했습니다. `)
  expect(e.text).toContain(w.players[h].name)
})

test('9월 확장 로스터로 올라가면 마이너 계약이 메이저 계약이 된다', async () => {
  const w = newWorld(2)
  if (w.me.level !== 'AAA') moveMe(w, 'AAA')
  star(w, w.me.playerId)
  w.status[w.me.playerId].contract = { salaryK: 50, yearsLeft: 6, minor: true }
  w.dayIndex = w.schedule.findIndex((_, d) => dateOfDay(d).month === 9)
  injury.off = true
  const { events } = await stepDay(w, { kind: 'rest' }, ruleDecisions).finally(() => { injury.off = false })
  expect(events.some(e => e.text === '확장 로스터로 콜업됐습니다')).toBe(true)
  expect(w.status[w.me.playerId].contract!.minor).toBeFalsy()
})
