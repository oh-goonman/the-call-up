import { beforeEach, expect, test, vi } from 'vitest'
import { stepDay } from '../../src/career/career'
import type { DayReport } from '../../src/career/day'
import { ruleDecisions } from '../../src/career/decisions'
import { stopEvent } from '../../src/career/events'
import { absDay, recordGame, roll } from '../../src/career/form'
import { addUsage } from '../../src/career/lineup'
import { managerTalks, openTalks, type Pending } from '../../src/career/talks'
import { clubKey, emptyBat, emptyPitch, emptyStat, type GameEntry, type World } from '../../src/career/world'
import type { TopicId } from '../../src/career/chat'
import { npcOf } from '../../src/npc/state'
import { newWorld, pitcherInput } from './fixtures'

// 기준 경계를 보려고 성향을 정해 둔다
const trait = vi.hoisted(() => ({ patience: 0.5, firm: 0.5 }))
vi.mock('../../src/career/form', async load => ({ ...await load<typeof import('../../src/career/form')>(), persona: () => trait }))
beforeEach(() => { trait.patience = 0.5 })

const TODAY = 99
const report = { dayIndex: TODAY } as DayReport
const bat = (ab: number, h: number) => ({ ...emptyBat(), pa: ab, ab, h })
const sp = (outs: number, r: number): Partial<GameEntry> => ({ role: 'SP', slot: null, pitch: { ...emptyPitch(), outs, r } })
const rp: Partial<GameEntry> = { role: 'RP', started: false, slot: null }
const bench: Partial<GameEntry> = { started: false, slot: null, played: false }
const idle: Partial<GameEntry> = { role: null, started: false, slot: null }

/** 마지막 항목이 오늘 경기인 기록을 가진 월드 */
function world(games: Partial<GameEntry>[], o: { pitcher?: boolean; trust?: number } = {}): World {
  const w = newWorld(1, o.pitcher ? pitcherInput : {})
  w.dayIndex = TODAY + 1
  npcOf(w, 'manager').trust = o.trust ?? 50
  w.me.log = games.map((g, i) => ({
    y: w.year, d: TODAY - games.length + 1 + i, club: clubKey(w.me.teamId, w.me.level), played: true, started: true, slot: 1, role: null, bat: null, pitch: null, ...g,
  }))
  return w
}
const topics = (w: World) => managerTalks(w, report).map(p => p.topic)
const times = <T>(n: number, x: T): T[] => Array.from({ length: n }, () => x)
/** 앞 25경기 .250, 최근 5경기는 1000타수 h안타 */
const short = (h: number) => [...times(25, { bat: bat(200, 50) }), ...times(4, { bat: bat(200, 20) }), { bat: bat(200, h - 80) }]
/** 30경기 3000타수 h안타. 최근 5경기는 평균 그대로 */
const long = (each: number, adjust: number) => [{ bat: bat(100, each + adjust) }, ...times(29, { bat: bat(100, each) })]

test('타율 .099는 단기 부진, .100은 아님', () => {
  expect(managerTalks(world(short(99)), report)).toMatchObject([{ topic: 'form.shortCold', facts: '최근 5경기 타율 .099(1000타수 99안타)' }])
  expect(topics(world(short(100)))).toEqual([])
})
test('.400은 호조, .399는 아님', () => {
  expect(topics(world(short(400)))).toEqual(['form.shortHot'])
  expect(topics(world(short(399)))).toEqual([])
})
test('장기 타자 경계: .200 미만 부진, .300 이상 호조', () => {
  expect(topics(world(long(20, -3)))).toEqual(['form.longCold'])
  expect(topics(world(long(20, 0)))).toEqual([])
  expect(topics(world(long(30, 0)))).toEqual(['form.longHot'])
  expect(topics(world(long(30, -3)))).toEqual([])
})
test('투수 단기: 선발 2경기가 모두 조건을 넘어야 한다', () => {
  const pitch = (...games: Partial<GameEntry>[]) => topics(world([...times(6, idle), ...games], { pitcher: true }))
  expect(pitch(sp(12, 5), sp(12, 5))).toEqual(['form.shortCold'])
  expect(pitch(sp(12, 5), sp(13, 5))).toEqual([])
  expect(pitch(sp(12, 4), sp(12, 5))).toEqual([])
  expect(pitch(sp(18, 2), sp(18, 2))).toEqual(['form.shortHot'])
  expect(pitch(sp(17, 2), sp(18, 2))).toEqual([])
  expect(pitch(sp(18, 3), sp(18, 2))).toEqual([])
  expect(pitch(sp(12, 5))).toEqual([])
})
test('투수 장기: 평균자책 6.0 이상 부진, 3.0 이하 호조, 아웃 90 미만은 판정 안 함', () => {
  const pitch = (games: Partial<GameEntry>[]) => topics(world([...times(6, idle), ...games], { pitcher: true }))
  expect(pitch(times(8, sp(18, 4)))).toEqual(['form.longCold'])
  expect(pitch([sp(18, 3), ...times(7, sp(18, 4))])).toEqual([])
  expect(pitch(times(8, sp(18, 2)))).toEqual(['form.longHot'])
  expect(pitch([sp(18, 3), ...times(7, sp(18, 2))])).toEqual(['form.shortHot'])
  expect(pitch(times(5, sp(17, 8)))).toEqual([])
})
test('타수 부족이면 판정 안 함', () => {
  expect(topics(world([...times(2, { bat: bat(0, 0) }), ...times(5, { bat: bat(2, 0) })]))).toEqual([])
  expect(topics(world([{ bat: bat(2, 0) }, ...times(29, { bat: bat(3, 0) })]))).toEqual(['form.shortCold'])
})
test('원래 타율이 낮은 선수는 같은 타율이 부진이 아니다', () => {
  const w = world(short(99))
  w.me.seasons = [{ year: w.year - 1, teamId: w.me.teamId, level: w.me.level, stat: { ...emptyStat(), bat: bat(500, 100) } }]
  expect(topics(w)).toEqual([])
})
test('신뢰가 높으면 같은 타율에서 안 열린다', () => {
  expect(topics(world(short(99), { trust: 100 }))).toEqual([])
})
test('인내가 높은 성향은 더 기다린다', () => {
  trait.patience = 1
  expect(topics(world(short(99)))).toEqual([])
})
test('장기 조건이 맞으면 단기는 나오지 않는다', () => {
  expect(topics(world(times(30, { bat: bat(4, 0) })))).toEqual(['form.longCold'])
})
test('쿨다운 안에서는 같은 주제가 다시 안 나온다(단기 14일, 장기 60일), 지나면 다시 나온다', () => {
  const cooled = (games: Partial<GameEntry>[], topic: TopicId, ago: number) => {
    const w = world(games)
    w.me.cool = { [topic]: absDay(w) - ago }
    return topics(w)
  }
  expect(cooled(short(99), 'form.shortCold', 13)).toEqual([])
  expect(cooled(short(99), 'form.shortCold', 14)).toEqual(['form.shortCold'])
  const slump = times(30, { bat: bat(4, 0) })
  expect(cooled(slump, 'form.longCold', 59)).toEqual([])
  expect(cooled(slump, 'form.longCold', 60)).toEqual(['form.longCold'])
})
test('벤치: 주전이다가 빠지면, 3경기 연속 결장이면 열린다', () => {
  const log = (s: string) => world([...s].map(c => (c === 'o' ? {} : bench)))
  expect(managerTalks(log('ooooooox'), report)).toMatchObject([{ topic: 'usage.bench', facts: expect.stringMatching(/^최근\ 5경기\ 중\ 5경기\ 선발이었는데\ 오늘은\ 선발에서\ 빠졌습니다\./) }])
  expect(managerTalks(log('ooooxxx'), report)).toMatchObject([{ topic: 'usage.bench', facts: expect.stringMatching(/^3경기\ 연속\ 선발에서\ 빠졌습니다\./) }])
  expect(topics(log('oxoxoox'))).toEqual([])
  expect(topics(log('ooooooo'))).toEqual([])
})
test('벤치: 연속 결장은 3경기째에만 말하고 이어지는 동안은 다시 말하지 않는다', () => {
  const log = (n: number) => world([...times(5, {}), ...times(n, bench)])
  expect(topics(log(3))).toEqual(['usage.bench'])
  expect(topics(log(4))).toEqual([])
  expect(topics(log(9))).toEqual([])
  const double = log(4) // 더블헤더로 2경기에서 4경기가 되어도 놓치지 않는다
  double.me.log!.at(-2)!.d = TODAY
  expect(topics(double)).toEqual(['usage.bench'])
})
test('벤치: 더블헤더에서 한 경기라도 선발이면 열리지 않고, 둘 다 빠지면 직전 5경기에 오늘은 안 들어간다', () => {
  const w = world([...times(6, {}), {}, bench])
  w.me.log![6].d = TODAY
  expect(topics(w)).toEqual([])
  w.me.log![6] = { ...w.me.log![6], ...bench }
  expect(managerTalks(w, report)[0].facts).toContain('5경기 선발')
})
test('벤치: 부상·IL이면 열리지 않는다', () => {
  const games = [...times(7, {}), bench]
  const hurt = world(games)
  hurt.status[hurt.me.playerId].injury = { name: '염좌', daysLeft: 3, spec: { name: '염좌', severity: 'minor', minDays: 1, maxDays: 5 } }
  expect(topics(hurt)).toEqual([])
  const il = world(games)
  il.status[il.me.playerId].il = { days: 10, since: 90 } as never
  expect(topics(il)).toEqual([])
})
test('타순 3칸 이상 바뀌면 열린다', () => {
  const found = managerTalks(world([...times(6, { slot: 5 }), bench, { slot: 8 }]), report)
  expect(found).toMatchObject([{ topic: 'usage.slot', facts: expect.stringMatching(/^타순이\ 5번에서\ 8번으로\ 바뀌었습니다\./), ctx: { oldSlot: 5, newSlot: 8 } }])
  expect(topics(world([...times(7, { slot: 5 }), { slot: 7 }]))).toEqual([])
})
test('보직이 바뀌면 열린다', () => {
  const found = managerTalks(world([...times(6, sp(15, 3)), { role: null, started: false, slot: null }, rp], { pitcher: true }), report)
  expect(found).toMatchObject([{ topic: 'usage.slot', facts: expect.stringMatching(/^보직이\ 선발에서\ 불펜으로\ 바뀌었습니다\./), ctx: { oldRole: 'SP', newRole: 'RP' } }])
})
test('팀 이동 직후 7경기 동안은 없다', () => {
  const w = world([...times(6, { club: 'XXX:MLB' as GameEntry['club'] }), ...times(5, {}), bench])
  expect(topics(w)).toEqual([])
  const moved = world([...times(6, {}), bench])
  expect(topics(moved)).toEqual(['usage.bench'])
})

const P = (topic: TopicId): Pending => ({ topic, facts: topic, sev: 1 })
/** 그 주제들의 확률 굴림이 모두 통과하는 날 */
function passDay(w: World, ...list: TopicId[]): number {
  let d = 0
  while (!list.every(t => roll(w, t, d) < 0.9)) d++
  return d
}
const ALL: TopicId[] = ['media.interview', 'media.controversy', 'coach.tech', 'form.shortCold', 'usage.bench']

test('가벼운 대화는 둘까지, 성적이 먼저. 기용은 가벼운 대화 수에 들어가지 않는다', () => {
  const w = world([])
  const events = openTalks(w, ALL.map(P), { fast: false, day: passDay(w, ...ALL) })
  expect(w.me.chats!.map(c => c.topic)).toEqual(['usage.bench', 'form.shortCold', 'coach.tech'])
  expect(events.map(e => e.kind)).toEqual(['usage', 'chat', 'chat'])
  expect(events[1]).toMatchObject({ text: 'form.shortCold', from: 'manager', chat: w.me.chats![1].id })
})
test('대기 중인 주제는 다시 만들지 않는다', () => {
  const w = world([])
  const day = passDay(w, 'usage.bench')
  openTalks(w, [P('usage.bench')], { fast: false, day })
  expect(openTalks(w, [P('usage.bench')], { fast: false, day })).toEqual([])
  expect(w.me.chats).toHaveLength(1)
})
test('옮기기 전 클럽의 대화는 치우고 같은 주제를 다시 연다', () => {
  const w = world([])
  const day = passDay(w, 'usage.bench')
  openTalks(w, [P('usage.bench')], { fast: false, day })
  w.me.level = w.me.level === 'MLB' ? 'AAA' : 'MLB'
  expect(openTalks(w, [P('usage.bench')], { fast: false, day })).toHaveLength(1)
  expect(w.me.chats).toHaveLength(1)
})
test('같은 상태에서 두 번 판정해도 같고 world.rngState가 변하지 않는다', () => {
  const w = world([...times(30, { bat: bat(4, 0) }), bench]), copy = structuredClone(w), rng = w.rngState
  const a = openTalks(w, managerTalks(w, report), { fast: false, day: TODAY })
  expect(openTalks(copy, managerTalks(copy, report), { fast: false, day: TODAY })).toEqual(a)
  expect(copy.me.chats).toEqual(w.me.chats)
  expect(w.rngState).toBe(rng)
})
test('fast면 기용만 남고 나머지는 자동 처리돼 me.chats에 없다. 기용 이벤트는 빠르게 넘기기를 멈춘다', () => {
  const w = world([]), day = passDay(w, ...ALL)
  const events = openTalks(w, ALL.map(P), { fast: true, day })
  expect(w.me.chats!.map(c => c.topic)).toEqual(['usage.bench'])
  expect(w.me.boosts).toHaveLength(2) // form.shortCold와 coach.tech의 auto 대답
  expect(events.map(e => e.kind)).toEqual(['usage'])
  expect(stopEvent(events)?.kind).toBe('usage')
})
test('부진한 날 stepDay 이벤트에 chat이 있고 me.chats에 대기한다', async () => {
  const w = newWorld(1)
  w.me.log = times(30, 0).map(() => ({
    y: w.year, d: -1, club: clubKey(w.me.teamId, w.me.level), played: true, started: true, slot: 1, role: null, bat: bat(100, 0), pitch: null,
  }))
  for (let i = 0; i < 20; i++) {
    const { events } = await stepDay(w, { kind: 'rest' }, ruleDecisions)
    const e = events.find(x => x.kind === 'chat')
    if (!e) continue
    expect(w.me.chats!.map(c => c.id)).toContain(e.chat)
    return
  }
  throw new Error('대화가 생기지 않았습니다')
})

/** 오늘 경기를 실제 기록 경로(recordGame)로 남기고 판정한다 */
function play(w: World, day: number, g: { started?: boolean; slot?: number | null; role?: 'SP' | 'RP' | null }) {
  const started = g.started ?? true
  const myGame = { level: w.me.level, postponed: false, unavailable: false, played: started || !!g.role, started, slot: null, role: null, bat: null, pitch: null, ...g }
  const r = { dayIndex: day, myGame } as unknown as DayReport
  recordGame(w, r)
  return managerTalks(w, r).map(p => p.topic)
}
const use = (w: World, mod: Parameters<typeof addUsage>[1]) => addUsage(w, mod)

test('내가 쉬겠다고 한 날은 벤치 기용이 아니다', () => {
  const w = world(times(7, {}))
  w.me.log!.forEach(e => e.d--)
  use(w, { sit: [absDay(w, TODAY)] })
  expect(play(w, TODAY, { started: false })).toEqual([])
})
test('포지션 제안을 거절해 빠진 날은 벤치 기용이 아니다', () => {
  const w = world(times(7, {}))
  w.me.log!.forEach(e => e.d--)
  w.me.bench = { year: w.year, club: clubKey(w.me.teamId, w.me.level) }
  expect(play(w, TODAY, { started: false })).toEqual([]) // TODAY는 DECLINED_BENCH_EVERY의 배수
  expect(w.me.log!.at(-1)!.sat).toBe(true)
  expect(play(w, TODAY + 1, { started: false })).toEqual(['usage.bench'])
})
test('선발 보장으로만 뛴 경기는 최근 선발에 세지 않는다', () => {
  const w = world(times(7, bench))
  w.me.log!.forEach(e => e.d--)
  use(w, { start: absDay(w, TODAY + 3) })
  for (let d = TODAY; d <= TODAY + 3; d++) play(w, d, {})
  delete w.me.usage
  expect(play(w, TODAY + 4, { started: false })).toEqual([])
})
test('내가 쉰 날은 연속 결장에 세지 않는다', () => {
  const w = world([{}, {}, {}, bench, bench, {}, bench])
  w.me.log!.forEach(e => e.d--)
  use(w, { sit: [absDay(w, TODAY)] })
  play(w, TODAY, { started: false })
  delete w.me.usage
  play(w, TODAY + 1, { started: false })
  expect(w.me.log!.length).toBe(9)
  expect(managerTalks(w, { dayIndex: TODAY + 1 } as DayReport)).toEqual([])
})
test('타순 조정 중의 변화와 끝난 뒤의 복귀는 말하지 않고, 그 뒤의 변화는 말한다', () => {
  const w = world(times(7, { slot: 5 }))
  w.me.log!.forEach(e => e.d--)
  use(w, { order: { delta: 3, until: absDay(w, TODAY) } })
  expect(play(w, TODAY, { slot: 8 })).toEqual([])
  expect(play(w, TODAY + 1, { slot: 5 })).toEqual([])
  expect(play(w, TODAY + 2, { slot: 8 })).toEqual(['usage.slot'])
})
test.each([['pen', 'SP', 'RP'], ['start', 'RP', 'SP']] as const)('%s 조정 중의 보직 변화와 복귀는 말하지 않는다', (key, from, to) => {
  const w = world(times(7, { role: from, started: from === 'SP', slot: null }), { pitcher: true })
  w.me.log!.forEach(e => e.d--)
  use(w, { [key]: absDay(w, TODAY) })
  expect(play(w, TODAY, { role: to, started: to === 'SP' })).toEqual([])
  expect(play(w, TODAY + 1, { role: from, started: from === 'SP' })).toEqual([])
})
test('예전 팀으로 돌아오면 이번에 이어진 경기만 센다', () => {
  expect(topics(world([...times(10, {}), ...times(3, { club: 'XXX:MLB' as GameEntry['club'] }), bench]))).toEqual([])
})
test('투수 성적 문구의 이닝은 야구식 표기', () => {
  const found = managerTalks(world([...times(6, idle), sp(7, 5), sp(7, 5)], { pitcher: true }), report)
  expect(found[0].facts).toBe('최근 선발 2경기 4 2/3이닝 10실점')
})
