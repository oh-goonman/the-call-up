import { SERVICE_DAYS_PER_YEAR } from '../../../src/career/rules'
import { stepDay } from '../../../src/career/career'
import { ruleDecisions } from '../../../src/career/decisions'
import { signFreeAgent, releaseToPool } from '../../../src/career/freeagents'
import { runGmCheck } from '../../../src/career/gm-ai'
import { signWith } from '../../../src/career/my-contract'
import { applyFront, moveMe } from '../../../src/career/offseason'
import { overall } from '../../../src/career/overall'
import { seedPostseason } from '../../../src/career/postseason'
import { canSendDown, processIL, removeFromForty, rosterProblems } from '../../../src/career/roster'
import { returnRule5, runRule5 } from '../../../src/career/rule5'
import { GM_SWAP_MARGIN, ROSTER_FORTY, RULE5_MARGIN } from '../../../src/career/rules'
import { canTradeMe, runTrades, tradeMe } from '../../../src/career/trade'
import { claimants } from '../../../src/career/waivers'
import { clubKey, clubOf, type World } from '../../../src/career/world'
import { LEVELS, teamDisplayName, TEAMS, type Level } from '../../../src/data/teams'
import { newWorld, playedLog, setRatings } from '../../support/career'
import { FRONT_PROSPECT } from '../../../src/career/front-prospect'
import { FRONT_MOVE } from '../../../src/career/front-move'
for (const p of Object.values(FRONT_MOVE)) Object.assign(p, { swap: 1, dfa: 1, games: 1, mlb: 1, idle: 1, promote: 0, patience: 0, protect: 0 })
for (const p of Object.values(FRONT_PROSPECT)) Object.assign(p, { prospect: 1, protect: 0, lean: 0 })

const ov = (w: World, id: string) => overall(w.players[id])
const club = (w: World, t: string, lv: Level) => w.clubs[clubKey(t, lv)]
const kinds = (w: World) => Object.fromEntries(Object.entries(w.clubs).map(([k, ids]) =>
  [k, [ids.length, ids.filter(id => w.players[id].position === 'P').length]]))
const noneEligible = (w: World) => { for (const s of Object.values(w.status)) s.proSeasons = 0 }
const makeStar = (w: World, id: string, like: string) => {
  Object.assign(w.players[id], structuredClone(w.players[like]), { id, age: 24 })
  w.status[id].proSeasons = 9
  for (const t of TEAMS) removeFromForty(w, t.id, id)
}
const best = (w: World, pos: string) => TEAMS.flatMap(t => club(w, t.id, 'MLB')).filter(x => w.players[x].position === pos).sort((a, b) => ov(w, b) - ov(w, a))[0]
/** LAD ROK 야수 하나(mine이면 내 선수)를 실제 룰5 지명으로 옮긴 월드. */
function picked(mine = false) {
  const w = newWorld(1)
  noneEligible(w)
  const id = mine ? w.me.playerId : club(w, 'LAD', 'ROK').find(x => x !== w.me.playerId && w.players[x].position !== 'P')!
  makeStar(w, id, best(w, w.players[id].position))
  const [pick] = runRule5(w)
  expect(pick.id).toBe(id)
  return { w, ...pick }
}

test('returnRule5: 원소속 AAA로 돌아가고 인원 구성과 명단 규칙이 유지된다', () => {
  const { w, id, from, to } = picked()
  setRatings(w, id, 1) // 다른 구단이 웨이버로 데려가지 않게
  const before = kinds(w)
  expect(returnRule5(w, id)).toBe(true)
  expect(club(w, from, 'AAA')).toContain(id)
  expect(w.status[id].rule5).toBeUndefined()
  expect(w.forty[to]).not.toContain(id)
  for (const x of w.forty[from]) expect(clubOf(w, x).split(':')[0]).toBe(from)
  expect(kinds(w)).toEqual(before)
  expect(rosterProblems(w)).toEqual([])
})

test('returnRule5: 바꿀 상대가 없으면 false, 상태 불변', () => {
  const a = picked()
  a.w.waivers = club(a.w, a.to, 'AAA').map(id => ({ id, teamId: a.to, sinceDay: 0 }))
  const b = picked()
  b.w.waivers = club(b.w, b.from, 'AAA').map(id => ({ id, teamId: b.from, sinceDay: 0 }))
  for (const { w, id } of [a, b]) {
    setRatings(w, id, 1)
    const before = structuredClone(w)
    expect(returnRule5(w, id)).toBe(false)
    expect(w).toEqual(before)
  }
})

test('강등 불가 사유는 rule5, 프런트 강등은 원소속 반환', () => {
  const { w, id, from } = picked(true)
  expect(canSendDown(w, id)).toEqual({ ok: false, reason: 'rule5' })
  setRatings(w, id, 1)
  const notes: [string, string][] = []
  playedLog(w, 20)
  applyFront(w, 'demote', 'x', (k, t) => notes.push([k, t]))
  expect(notes).toEqual([['demotion', `룰5 규정에 따라 ${teamDisplayName(from, 'MLB')}로 돌아갑니다\n✕ 메이저 잔류 의무를 채우지 못함`]])
  expect(w.me).toMatchObject({ teamId: from, level: 'AAA', teamSince: w.year, pendingConsent: null, pendingTrade: null })
  expect(club(w, from, 'AAA')).toContain(id)
  expect(rosterProblems(w)).toEqual([])
})

test('GM 점검: RULE5_MARGIN만큼 더 나아야 반환한다', () => {
  for (const extra of [-1, 0]) {
    const { w, id, from, to } = picked()
    setRatings(w, id, 40)
    for (const x of [...club(w, to, 'AAA'), ...club(w, to, 'AA')]) setRatings(w, x, 20) // AA에서 건너뛰어 올리는 후보도 있다
    setRatings(w, club(w, to, 'AAA').find(x => w.players[x].position === w.players[id].position)!, 40 + GM_SWAP_MARGIN + RULE5_MARGIN + extra)
    runGmCheck(w)
    expect(club(w, extra ? to : from, extra ? 'MLB' : 'AAA')).toContain(id)
    expect(rosterProblems(w)).toEqual([])
  }
})

test('IL 복귀 때 다른 후보가 있으면 룰5 선수는 내려가지 않는다', () => {
  const { w, id, to } = picked()
  setRatings(w, id, 1)
  const hurt = club(w, to, 'MLB').find(x => x !== id && w.players[x].position !== 'P')!
  w.status[hurt].injury = { name: 'x', daysLeft: 20 } as never
  processIL(w)
  w.status[hurt].injury = null; w.dayIndex += 100
  expect(processIL(w).activated).toContain(hurt)
  expect(club(w, to, 'MLB')).toContain(id)
  expect(rosterProblems(w)).toEqual([])
})

test('트레이드 대상이 아니다', () => {
  const { w } = picked(true)
  w.dayIndex = 10
  expect(canTradeMe(w)).toBe(false)
  expect(tradeMe(w)).toBeNull()
  // 거래가 성사되는 한 쌍만 남긴 월드(trade.test의 pairWorld와 같은 설계)
  const o = newWorld(1)
  o.dayIndex = 10
  for (const t of TEAMS) Object.assign(o.standings[clubKey(t.id, 'MLB')], { w: 70, l: 30 })
  Object.assign(o.standings[clubKey('NYY', 'MLB')], { w: 30, l: 70 })
  const a = club(o, 'NYY', 'AA').find(x => o.players[x].position !== 'P')!
  const b = club(o, 'BOS', 'AA').find(x => o.players[x].position === o.players[a].position)!
  setRatings(o, b, 50); setRatings(o, a, 54); o.players[a].age = 34; o.players[b].age = 20
  for (const x of Object.values(o.clubs).flat()) if (x !== a && x !== b) o.status[x].injury = { name: 'x', daysLeft: 999 } as never
  let state = 1
  while (!runTrades({ ...structuredClone(o), rngState: state }).length) state++
  o.rngState = state
  o.status[b].rule5 = { from: 'LAD' }
  expect(runTrades(o)).toEqual([])
})

test('시즌이 모두 끝나면 rule5 표시가 사라진다', async () => {
  const { w, id } = picked()
  w.phase = 'postseason'
  w.postseason = { ...seedPostseason(w), round: 'done' }
  await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  expect(w.phase).toBe('offseason')
  expect(w.status[id].rule5).toBeUndefined()
})

test('FA 영입에 밀려나지 않는다', () => {
  const { w, id, to } = picked()
  setRatings(w, id, 1)
  const fa = club(w, 'LAD', 'AAA').find(x => w.players[x].position === w.players[id].position)!
  releaseToPool(w, 'LAD', fa)
  expect(signFreeAgent(w, to, fa, null, 'MLB').released).not.toBe(id)
})

test('내 FA 계약에도 밀려나지 않는다(같은 포지션·다른 야수 모두)', () => {
  const w = newWorld(1)
  const t = TEAMS.map(x => x.id).find(x => x !== w.me.teamId)!
  const hitters = club(w, t, w.me.level).filter(x => w.players[x].position !== 'P')
  const keep = hitters.filter(x => w.players[x].position === w.players[w.me.playerId].position)
  keep.push(hitters.filter(x => !keep.includes(x))[0])
  for (const x of keep) { setRatings(w, x, 1); w.status[x].rule5 = { from: 'LAD' } }
  w.me.freeAgent = true
  w.me.talks = [{ kind: 'fa', teamId: t, round: 1, state: 'open', terms: { years: 1, salaryK: 1000 }, history: [], deadlineWeek: null }]
  signWith(w, t)
  for (const x of keep) expect(club(w, t, w.me.level)).toContain(x)
})

test('웨이버 청구 교환에 나가지 않는다', () => {
  const w = newWorld(1)
  const id = club(w, 'NYY', 'MLB')[0]
  setRatings(w, id, 99)
  const waiver = { id, teamId: 'NYY', sinceDay: 0 }
  const c = claimants(w, waiver)!
  w.status[c.swapOut].rule5 = { from: 'LAD' }
  expect(claimants(w, waiver)?.swapOut).not.toBe(c.swapOut)
})

test('내 선수 이동의 맞교환 상대가 되지 않는다', () => {
  const w = newWorld(1), me = w.me.playerId
  const up = LEVELS[LEVELS.indexOf(w.me.level) + 1]
  const x = club(w, w.me.teamId, up).find(y => (w.players[y].position === 'P') === (w.players[me].position === 'P'))!
  setRatings(w, x, 1); w.status[x].rule5 = { from: 'LAD' }
  moveMe(w, up)
  expect(club(w, w.me.teamId, up)).toContain(x)
})

test('지명 때 방금 AAA로 내려간 선수는 꽉 찬 40인에서 밀려나지 않는다', () => {
  const w = newWorld(2)
  noneEligible(w)
  const to = w.draftOrder.find(t => t !== 'LAD')!
  // 지명 팀 메이저에 내려보낼 수 있는 같은 포지션 선수가 있는 야수를 고른다(월드 구성에 기대지 않게)
  const sendable = (pos: string) => club(w, to, 'MLB').some(x => w.players[x].position === pos && canSendDown(w, x).ok)
  const id = club(w, 'LAD', 'ROK').find(x => x !== w.me.playerId && w.players[x].position !== 'P' && sendable(w.players[x].position))!
  makeStar(w, id, best(w, w.players[id].position))
  const pos = w.players[id].position
  for (const x of club(w, to, 'AA')) { if (w.forty[to].length >= ROSTER_FORTY) break; setRatings(w, x, 99); w.forty[to].push(x) }
  const m = club(w, to, 'MLB').filter(x => w.players[x].position === pos && canSendDown(w, x).ok).sort((a, b) => ov(w, a) - ov(w, b))[0]
  setRatings(w, m, 1)
  for (const x of club(w, to, 'AAA')) removeFromForty(w, to, x)
  for (const x of club(w, to, 'A+')) { if (w.forty[to].length >= ROSTER_FORTY) break; setRatings(w, x, 99); w.forty[to].push(x) }
  expect(w.forty[to]).toHaveLength(ROSTER_FORTY)
  expect(runRule5(w)[0]).toMatchObject({ id, to })
  expect(club(w, to, 'AAA')).toContain(m)
  expect(w.forty[to]).toContain(m)
})

test('GM 점검: 룰5 투수가 최저여도 다음 투수의 교체를 막지 않는다', () => {
  const w = newWorld(1)
  const t = TEAMS[0].id, isP = (x: string) => w.players[x].position === 'P' && x !== w.me.playerId
  const [r, m] = club(w, t, 'MLB').filter(isP), c = club(w, t, 'AAA').find(isP)!
  for (const x of club(w, t, 'MLB')) setRatings(w, x, 80)
  for (const x of [...club(w, t, 'AAA'), ...club(w, t, 'AA')]) setRatings(w, x, 20)
  setRatings(w, r, 50); setRatings(w, m, 51); setRatings(w, c, 51 + GM_SWAP_MARGIN + 0.5) // 0.5: 가중합의 부동소수 오차
  w.players[c].age = 30; w.status[c].mlbDays = SERVICE_DAYS_PER_YEAR   // 유망주·데뷔 가산점이 없는 후보로 둔다(이 시험은 마진만 본다)
  w.status[r].rule5 = { from: TEAMS[1].id }
  w.status[m].optionsUsed = 0; w.status[m].mlbDays = 0
  expect(50 + GM_SWAP_MARGIN + RULE5_MARGIN).toBeGreaterThan(51 + GM_SWAP_MARGIN + 0.5)
  runGmCheck(w)
  expect(club(w, t, 'MLB')).toContain(c)
  expect(club(w, t, 'AAA')).toContain(m)
  expect(club(w, t, 'MLB')).toContain(r)
  expect(rosterProblems(w)).toEqual([])
})

test('룰5 복귀 통보에는 일반 강등 대사가 붙지 않는다', async () => {
  const { w } = picked(true)
  playedLog(w, 20)
  w.dayIndex = 13 // 하루를 치른 뒤 14일째에 프런트 점검
  await stepDay(w, { kind: 'rest' }, { ...ruleDecisions, front: async () => ({ move: 'demote', line: '테스트 대사' }) }, { fast: true })
  const chat = w.me.chats!.find(c => c.topic === 'front.notice')!
  expect(chat.facts).toContain('룰5')
  expect(chat.line).toBeNull()
})
