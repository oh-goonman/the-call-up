import { dayBrief, respondPosition, stepDay, stopEvent } from '../../src/career/career'
import { ruleDecisions, type Decisions } from '../../src/career/decisions'
import { applyFront } from '../../src/career/offseason'
import { reorderLineup, buildSide, snapshotSide } from '../../src/career/lineup'
import { playPostseasonDay, seedPostseason } from '../../src/career/postseason'
import { clubKey, type World } from '../../src/career/world'
import { TEAMS } from '../../src/data/teams'
import { npcOf } from '../../src/npc/state'
import { newWorld, pitcherInput, playedLog } from './fixtures'

const REST = { kind: 'rest' } as const
async function toGameDay(w: World, wantNoGame = false): Promise<void> {
  for (let i = 0; i < 40; i++) {
    const b = dayBrief(w)
    if (wantNoGame ? !b.game : b.game && !b.game.weather?.rain) return
    await stepDay(w, REST, ruleDecisions, { fast: true })
  }
  throw new Error('원하는 날을 찾지 못했습니다')
}
const spy = (over: Partial<Decisions> = {}) => { const calls: string[][] = []; return { calls, d: { ...ruleDecisions, async lineup(ctx) { calls.push(ctx.order.map(x => x.id)); return over.lineup ? over.lineup(ctx) : ruleDecisions.lineup(ctx) }, ...over, } as Decisions } }
const call = (o: Partial<Awaited<ReturnType<Decisions['lineup']>>>) => ({ swaps: [], order: null, starterId: null, plan: null, line: '', ...o })
const setBatAll = (w: World, id: string, v: number) => {
  w.players[id].bat = { contact: v, power: v, eye: v, speed: v, fielding: v, arm: v }
}
const snap = (w: World) => JSON.stringify({ s: w.stats, st: w.standings, r: w.rngState })

test('경기 있는 날 감독에게 타순을 묻고 npc 이벤트가 나온다(뉴스에는 쌓이지 않는다)', async () => {
  const w = newWorld(1); await toGameDay(w)
  const { d, calls } = spy(); const news = w.news.length
  const { events } = await stepDay(w, REST, d)
  expect(calls).toHaveLength(1); expect(calls[0]).toHaveLength(9)
  const e = events.find(x => x.kind === 'npc')!
  expect(e.text).toMatch(/번 .+\(으\)로 나갑니다|벤치에서 대기/)
  expect(w.news.slice(news).some(n => n.text === e.text)).toBe(false)
  expect(stopEvent([e])).toBeNull()
})
test('LLM 대사가 있으면 감독 이름과 함께 나온다', async () => {
  const w = newWorld(1); await toGameDay(w)
  const { d } = spy({ lineup: async () => call({ line: '오늘도 잘 부탁합니다' }) })
  const { events } = await stepDay(w, REST, d)
  const t = events.find(x => x.kind === 'npc')!.text
  // 대사가 있어도 타순·포지션 안내는 남는다
  if (!t.includes('벤치')) expect(t).toMatch(new RegExp(`^${npcOf(w, 'manager').name} 감독: "오늘도 잘 부탁합니다"\\n오늘은 \\d번 .+\\(으\\)로 나갑니다\\.$`))
})
test('유효한 order는 경기에 반영되고, 순열이 아닌 order는 무시된다(규칙 타순과 결과가 같다)', async () => {
  const mk = async () => { const w = newWorld(1); await toGameDay(w); return w }
  const base = await mk(), reversed = await mk(), bad = await mk(), dup = await mk()
  await stepDay(base, REST, ruleDecisions)
  await stepDay(reversed, REST, spy({ lineup: async c => call({ order: c.order.map(x => x.id).reverse() }) }).d)
  await stepDay(bad, REST, spy({ lineup: async () => call({ order: ['x', 'y'] }) }).d)
  await stepDay(dup, REST, spy({ lineup: async c => call({ order: Array(9).fill(c.order[0].id) }) }).d)
  expect(snap(reversed)).not.toBe(snap(base))
  expect(snap(bad)).toBe(snap(base)); expect(snap(dup)).toBe(snap(base))
})
test('reorderLineup: 순열만 허용, 다른 팀 선수가 섞이면 null', () => {
  const w = newWorld(1), side = buildSide(w, w.me.teamId, w.me.level, 0)
  const ids = side.lineup.map(s => s.player.id)
  expect(reorderLineup(side, [...ids].reverse())!.lineup.map(s => s.player.id)).toEqual([...ids].reverse())
  expect(reorderLineup(side, ids.slice(1))).toBeNull()
  expect(reorderLineup(side, [...ids.slice(1), ids[1]])).toBeNull()
  const other = buildSide(w, w.me.teamId === 'NYY' ? 'LAD' : 'NYY', w.me.level, 0)
  expect(reorderLineup(side, [...ids.slice(1), other.lineup[0].player.id])).toBeNull()
})
test('감독이 내 선수를 빼면 벤치 문구가 나온다', async () => {
  const w = newWorld(1), id = w.me.playerId
  setBatAll(w, id, 99)
  await toGameDay(w)
  const gs = w.stats[id]?.gs ?? 0
  let swapped = false
  const { d } = spy({ lineup: async c => {
    const mine = c.order.find(x => x.id === id)!
    const inId = c.bench.find(b => b.canPlay.includes(mine.position))!.id
    swapped = true
    return call({ swaps: [{ outId: id, inId }], line: '오늘은 쉬어' })
  } })
  const { events } = await stepDay(w, REST, d)
  expect(swapped).toBe(true)
  expect(events.find(e => e.kind === 'npc')!.text).toBe('오늘은 벤치에서 대기합니다.')
  expect(w.stats[id]?.gs ?? 0).toBe(gs)
})
test('감독이 고른 선발 투수가 경기에 나온다', async () => {
  const w = newWorld(1); await toGameDay(w)
  let picked = '', gs = 0
  const { d } = spy({ lineup: async c => {
    picked = c.starters.find(p => p.id !== c.starterId)!.id
    gs = w.stats[picked]?.gs ?? 0
    return call({ starterId: picked })
  } })
  await stepDay(w, REST, d)
  expect(w.stats[picked].gs).toBe(gs + 1)
})
test('fast: true면 타순을 묻지 않는다', async () => {
  const w = newWorld(1); await toGameDay(w)
  const { d, calls } = spy()
  const { events } = await stepDay(w, REST, d, { fast: true })
  expect(calls).toHaveLength(0); expect(events.some(e => e.kind === 'npc')).toBe(false)
})
test('경기 없는 날은 묻지 않는다', async () => {
  const w = newWorld(1); await toGameDay(w, true)
  const { d, calls } = spy(); await stepDay(w, REST, d)
  expect(calls).toHaveLength(0)
})
test('투수는 선발 아니면 대기 문구', async () => {
  const w = newWorld(1, pitcherInput); await toGameDay(w)
  const { events } = await stepDay(w, REST, ruleDecisions)
  expect(events.find(e => e.kind === 'npc')!.text).toMatch(/선발로 나갑니다|벤치에서 대기/)
})
test('신뢰도: 코치 면담 +1, 멀쩡한 휴식 −0.2, 포지션 수락 +2·거절 −3, 기억 기록', async () => {
  const w = newWorld(1)
  await stepDay(w, { kind: 'coach' }, ruleDecisions, { fast: true })
  expect(npcOf(w, 'coach').trust).toBeCloseTo(51)
  await stepDay(w, REST, ruleDecisions, { fast: true })
  expect(npcOf(w, 'coach').trust).toBeCloseTo(50.8)
  w.me.pendingOffer = { kind: 'expand', position: '1B', reason: 'opportunity' }; respondPosition(w, true)
  expect(npcOf(w, 'manager').trust).toBeGreaterThanOrEqual(52)
  const t = npcOf(w, 'manager').trust
  w.me.pendingOffer = { kind: 'expand', position: '1B', reason: 'opportunity' }; respondPosition(w, false)
  expect(npcOf(w, 'manager').trust).toBeCloseTo(t - 3)
  expect(npcOf(w, 'manager').memory.join()).toContain('거절')
})
test('LLM 감독 대사는 managerLog에 최대 30개 남고, 규칙 문장은 남지 않는다', async () => {
  const w = newWorld(1)
  setBatAll(w, w.me.playerId, 99)
  await toGameDay(w)
  await stepDay(w, REST, ruleDecisions)
  expect(w.me.managerLog ?? []).toEqual([])
  await toGameDay(w)
  w.me.managerLog = Array.from({ length: 30 }, (_, i) => ({ year: w.year, dayIndex: 0, text: `old${i}` }))
  const { d } = spy({ lineup: async () => call({ line: '오늘도 잘 부탁합니다' }) })
  await stepDay(w, REST, d)
  expect(w.me.managerLog).toHaveLength(30)
  expect(w.me.managerLog!.at(-1)!.text).toContain('오늘도 잘 부탁합니다')
  expect(w.me.managerLog![0].text).toBe('old1')
  await toGameDay(w)
  const last = w.me.managerLog!.at(-1)
  await stepDay(w, REST, d)
  expect(w.me.managerLog!.at(-1)).toBe(last)   // 같은 문장은 다시 넣지 않는다
})

/** 내 선수가 MLB에 있고 내 팀이 와일드카드 시리즈를 치르는, 비 안 오는 포스트시즌 날 */
function postseasonWorld(): World {
  const w = newWorld(1), me = w.me.playerId, team = w.me.teamId
  if (w.me.level !== 'MLB') {
    const mlb = w.clubs[clubKey(team, 'MLB')], farm = w.clubs[clubKey(team, w.me.level)]
    const i = mlb.findIndex(id => w.players[id].position === w.players[me].position)
    farm[farm.indexOf(me)] = mlb[i]; mlb[i] = me; w.me.level = 'MLB'
  }
  w.phase = 'postseason'; w.dayIndex = w.schedule.length; w.postseason = seedPostseason(w)
  w.postseason.series = [{ ...w.postseason.series[0], high: team, low: TEAMS.find(t => t.id !== team)!.id }]
  while (dayBrief(w).game!.weather?.rain) w.dayIndex++
  return w
}

test('포스트시즌 내 팀 경기에서도 감독에게 묻고 결정이 경기에 적용된다', async () => {
  const w = postseasonWorld(), plain = postseasonWorld()
  let picked = '', asked = 0
  const { d } = spy({ lineup: async c => { asked++; picked = c.starters.find(p => p.id !== c.starterId)!.id; return call({ starterId: picked }) } })
  const { events } = await stepDay(w, REST, d)
  await stepDay(plain, REST, ruleDecisions, { fast: true })
  expect(asked).toBe(1)
  expect(events.filter(x => x.kind === 'npc')).toHaveLength(1)
  expect(w.postseason!.series[0].games).toBe(1)
  expect(w.status[picked]).not.toEqual(plain.status[picked])
})
test('포스트시즌에 내 팀 경기가 없거나 마이너면 묻지 않는다', async () => {
  const out = postseasonWorld(), minor = postseasonWorld()
  out.postseason!.series[0].high = TEAMS.filter(t => t.id !== out.me.teamId)[1].id
  minor.me.level = 'AAA'
  const { d, calls } = spy()
  await stepDay(out, REST, d); await stepDay(minor, REST, d)
  expect(calls).toHaveLength(0)
})
test('포스트시즌도 빠르게 넘기기는 묻지 않는다', async () => {
  const { d, calls } = spy()
  await stepDay(postseasonWorld(), REST, d, { fast: true })
  expect(calls).toHaveLength(0)
})

test('감독 결정이 그대로 적용되지 않으면 대사 대신 기본 문구를 쓰고 기록하지 않는다', async () => {
  for (const bad of [{ swaps: [{ outId: 'nobody', inId: 'nobody' }] }, { order: ['x'] }, { starterId: 'nobody' }]) {
    const w = newWorld(1); setBatAll(w, w.me.playerId, 99); await toGameDay(w)
    const { events } = await stepDay(w, REST, spy({ lineup: async () => call({ ...bad, line: '오늘은 쉬어' }) }).d)
    expect(events.find(e => e.kind === 'npc')!.text).toMatch(/번 .+\(으\)로 나갑니다/)
    expect(w.me.managerLog ?? []).toEqual([])
  }
})

/** 규칙 선발이 아닌 투수를 고른 라인업 사본 */
function otherStarter(w: World) {
  const side = buildSide(w, w.me.teamId, w.me.level, w.dayIndex)
  const p = w.clubs[clubKey(w.me.teamId, w.me.level)].map(id => w.players[id]).find(x => x.position === 'P' && x !== side.startingPitcher && !side.bullpen.includes(x))!
  return { id: p.id, snap: snapshotSide({ ...side, startingPitcher: p }) }
}

test('prepared가 있으면 감독과 코치를 다시 부르지 않는다', async () => {
  const w = newWorld(1); await toGameDay(w)
  let coached = 0
  const { d, calls } = spy({ coachAdvice: async c => { coached++; return ruleDecisions.coachAdvice(c) } })
  const trust = npcOf(w, 'coach').trust
  const { events } = await stepDay(w, { kind: 'coach' }, d, { prepared: { call: null, mySide: null, coached: true } })
  expect(calls).toHaveLength(0); expect(coached).toBe(0)
  expect(events.some(e => e.kind === 'npc' || (e.from === 'coach' && e.kind !== 'chat'))).toBe(false)
  expect(npcOf(w, 'coach').trust).toBeCloseTo(trust + 1)
})
test('prepared의 라인업 사본으로 경기한다', async () => {
  const w = newWorld(1)
  const { id, snap: mySide } = otherStarter(w)
  await stepDay(w, REST, ruleDecisions, { prepared: { call: null, mySide, coached: false } })
  expect(w.stats[id].gs).toBe(1)
})
test('prepared의 사본을 쓸 수 없으면 감독 결정이 적용된다', async () => {
  const w = newWorld(1)
  const { id, snap: mySide } = otherStarter(w)
  let starterId = ''
  await stepDay(w, REST, spy({ lineup: async c => { starterId = c.starters.find(p => p.id !== c.starterId)!.id; return call({ starterId }) } }).d)
  const w2 = newWorld(1)
  await stepDay(w2, REST, ruleDecisions, { prepared: { call: call({ starterId }), mySide: { ...mySide, benchIds: ['nobody'] }, coached: false } })
  expect(w2.stats[starterId].gs).toBe(1)
  expect(w2.stats[id]?.gs ?? 0).toBe(0)
})
test('LLM 대사 이벤트에 from이 붙는다', async () => {
  const coach = await stepDay(newWorld(1), { kind: 'coach' }, ruleDecisions, { fast: true })
  expect(coach.events.find(e => e.from === 'coach')!.kind).toBe('news')
  const w = newWorld(1)
  setBatAll(w, w.me.playerId, 99)
  let media
  for (let i = 0; i < 60 && !media; i++) media = (await stepDay(w, REST, ruleDecisions, { fast: true })).events.find(e => e.from === 'media')
  expect(media).toBeDefined()
  const seen: (string | undefined)[] = []
  const up = newWorld(1); playedLog(up, 20)
  applyFront(up, 'promote', '', (_k, _t, from) => seen.push(from))
  expect(seen).toEqual(['front'])
})

test('포스트시즌 playPostseasonDay도 mySide의 선발을 쓴다', async () => {
  const w = postseasonWorld(), { id, snap: mySide } = otherStarter(w), day = w.dayIndex
  playPostseasonDay(w, { mySide })
  expect(w.status[id].lastStartDay).toBe(day) // 포스트시즌은 stats를 안 쌓으니 선발 표시로 확인
})
test('포스트시즌에서 prepared의 사본으로 경기하고 감독은 부르지 않는다', async () => {
  const w = postseasonWorld(), { id, snap: mySide } = otherStarter(w), day = w.dayIndex
  const { d, calls } = spy()
  await stepDay(w, REST, d, { prepared: { call: null, mySide, coached: false } })
  expect(calls).toHaveLength(0); expect(w.status[id].lastStartDay).toBe(day)
})
