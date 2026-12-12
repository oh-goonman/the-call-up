import { expect, test, vi } from 'vitest'
import { stepDay, todaysGame } from '../../src/career/career'
import type { DayReport } from '../../src/career/day'
import { ruleDecisions } from '../../src/career/decisions'
import { absDay, roll } from '../../src/career/form'
import { coachTalks, longSlump, managerTalks, mediaTalks, openTalks } from '../../src/career/talks'
import { clubKey, emptyBat, emptyPitch, type GameEntry, type World } from '../../src/career/world'
import { npcOf } from '../../src/npc/state'
import { newWorld, pitcherInput } from './fixtures'

const TODAY = 99
const report = { dayIndex: TODAY } as DayReport
const bat = (o: Partial<ReturnType<typeof emptyBat>>) => ({ ...emptyBat(), ...o })
const sp = (o: Partial<ReturnType<typeof emptyPitch>>): Partial<GameEntry> => ({ role: 'SP', slot: null, pitch: { ...emptyPitch(), ...o } })
const times = <T>(n: number, x: T): T[] => Array.from({ length: n }, () => x)

/** 마지막 항목이 오늘 경기인 기록을 가진 월드 */
function world(games: Partial<GameEntry>[] = [{}], o: { pitcher?: boolean } = {}): World {
  const w = newWorld(1, o.pitcher ? pitcherInput : {})
  w.dayIndex = TODAY + 1
  npcOf(w, 'manager').trust = 50
  w.me.log = games.map((g, i) => ({
    y: w.year, d: TODAY - games.length + 1 + i, club: clubKey(w.me.teamId, w.me.level), played: true, started: true, slot: 1, role: null, bat: null, pitch: null, ...g,
  }))
  return w
}
const coach = (w: World, topic: string) => coachTalks(w, report).find(p => p.topic === topic)
const cooled = (w: World, topic: 'coach.direction' | 'coach.tech' | 'coach.position' | 'media.interview' | 'media.controversy', ago: number) => {
  w.me.cool = { [topic]: absDay(w) - ago }
  return w
}

// direction
test('direction: 시즌 첫 경기 뒤 열린다', () => {
  expect(coach(world(), 'coach.direction')).toMatchObject({ p: 0.8 })
  expect(coach(world([]), 'coach.direction')).toBeUndefined() // 오늘 경기가 없다
})
test('direction: 21일 안에는 안 열리고 28일 뒤에는 열린다(성향에 따라 21~28일)', () => {
  expect(coach(cooled(world(), 'coach.direction', 20), 'coach.direction')).toBeUndefined()
  expect(coach(cooled(world(), 'coach.direction', 28), 'coach.direction')).toBeDefined()
  expect(coach(cooled(world(), 'coach.direction', 1000), 'coach.direction')).toBeDefined()
  const { days } = coach(world(), 'coach.direction')!.ctx!
  expect(Number(days)).toBeGreaterThanOrEqual(21)
  expect(Number(days)).toBeLessThanOrEqual(28)
})
test('direction: 부상 중이면 안 열린다', () => {
  const w = world()
  w.status[w.me.playerId].injury = { name: '염좌', daysLeft: 3, spec: { name: '염좌', severity: 'minor', minDays: 1, maxDays: 5 } }
  expect(coachTalks(w, report)).toEqual([])
})
test('direction: 약점·강점 능력치가 ctx에 맞게 들어간다', () => {
  const w = world()
  Object.assign(w.players[w.me.playerId].bat, { contact: 50, power: 20, eye: 50, speed: 80, fielding: 50, arm: 50 })
  expect(coach(w, 'coach.direction')!.ctx).toMatchObject({ weak: 'power', strong: 'speed' })
  const p = world([{}], { pitcher: true })
  Object.assign(p.players[p.me.playerId].pitch!, { velocity: 80, stuff: 50, movement: 50, control: 20, stamina: 50 })
  expect(coach(p, 'coach.direction')!.ctx).toMatchObject({ weak: 'control', strong: 'velocity' })
})

// tech
const rating = (w: World) => coach(w, 'coach.tech')?.ctx?.rating
test('tech: 삼진 급증 경계 .32, 타석 50 미만은 판정 안 함', () => {
  const k = (pa: number, n: number) => world([{ bat: bat({ pa, ab: pa, k: n, hr: 1 }) }])
  expect(rating(k(100, 32))).toBe('contact')
  expect(rating(k(100, 31))).toBeUndefined()
  expect(rating(k(49, 40))).toBeUndefined()
})
test('tech: 장타 실종은 타수 60에서 장타 0', () => {
  const none = (ab: number, hr = 0) => world([{ bat: bat({ pa: ab, ab, hr }) }])
  expect(rating(none(60))).toBe('power')
  expect(rating(none(59))).toBeUndefined()
  expect(rating(none(60, 1))).toBeUndefined()
})
test('tech: 투수 볼넷·피홈런 경계, 아웃 27 미만은 판정 안 함', () => {
  const p = (o: Parameters<typeof sp>[0]) => rating(world([sp(o)], { pitcher: true }))
  expect(p({ outs: 54, bb: 10 })).toBe('control')
  expect(p({ outs: 54, bb: 9 })).toBeUndefined()
  expect(p({ outs: 27, hr: 2 })).toBe('movement')
  expect(p({ outs: 27, hr: 1 })).toBeUndefined()
  expect(p({ outs: 26, bb: 20, hr: 5 })).toBeUndefined()
})
test('tech: 쿨다운 30일', () => {
  const w = () => world([{ bat: bat({ pa: 100, ab: 100, k: 40, hr: 1 }) }])
  expect(rating(cooled(w(), 'coach.tech', 29))).toBeUndefined()
  expect(rating(cooled(w(), 'coach.tech', 30))).toBe('contact')
})

// position
function practicing(skill: number, mark?: number): World {
  const w = world()
  w.players[w.me.playerId].posSkill!['2B'] = skill
  w.status[w.me.playerId].practice = ['2B']
  if (mark !== undefined) w.me.posMark = { '2B': mark }
  return w
}
const pos = (w: World) => coach(w, 'coach.position')?.ctx?.pos
test('position: 처음 본 연습 포지션은 mark만 채운다', () => {
  const w = practicing(50)
  expect(pos(w)).toBeUndefined()
  expect(w.me.posMark).toEqual({ '2B': 50 })
})
test('position: 8 이상 오르면 열림, 쿨다운 21일', () => {
  expect(pos(practicing(58, 50))).toBe('2B')
  expect(pos(practicing(57, 50))).toBeUndefined()
  expect(pos(cooled(practicing(58, 50), 'coach.position', 20))).toBeUndefined()
  expect(pos(cooled(practicing(58, 50), 'coach.position', 21))).toBe('2B')
})
test('position: 70 도달로 목록에서 빠지면 열리고, 대답한 뒤에는 다시 안 열린다', () => {
  const w = practicing(70, 68)
  w.status[w.me.playerId].practice = []
  expect(pos(w)).toBe('2B')
  w.me.posMark = { '2B': 70 }
  expect(pos(w)).toBeUndefined()
})
test('position: 70 전에 그만둔 포지션은 끝난 것이 아니다', () => {
  const w = practicing(60, 50)
  w.status[w.me.playerId].practice = []
  expect(pos(w)).toBeUndefined()
})
test('position: 투수는 없음', () => {
  const w = world([{}], { pitcher: true })
  w.status[w.me.playerId].practice = ['2B']
  expect(pos(w)).toBeUndefined()
  expect(w.me.posMark).toBeUndefined()
})

// media
test('media: tone 없으면 인터뷰 없음, 있으면 확률 0.5, 쿨다운 5일', () => {
  expect(mediaTalks(world(), report, null, false)).toEqual([])
  expect(mediaTalks(world(), report, 'great', false)).toMatchObject([{ topic: 'media.interview', p: 0.5 }])
  expect(mediaTalks(cooled(world(), 'media.interview', 4), report, 'bad', false)).toEqual([])
  expect(mediaTalks(cooled(world(), 'media.interview', 5), report, 'bad', false)).toHaveLength(1)
})
test('media: 장기 부진인 날 논란이 열릴 수 있고 쿨다운 45일', () => {
  const slump = () => world(times(30, { bat: bat({ pa: 4, ab: 4 }) }))
  expect(longSlump(slump())).toBe(true)
  expect(longSlump(world())).toBe(false)
  const w = slump()
  w.me.cool = { 'form.longCold': absDay(w) } // 대화 쿨다운과 무관
  expect(longSlump(w)).toBe(true)
  expect(mediaTalks(w, report, null, true)).toMatchObject([{ topic: 'media.controversy', p: 0.4 }])
  expect(mediaTalks(cooled(slump(), 'media.controversy', 44), report, null, true)).toEqual([])
  expect(mediaTalks(cooled(slump(), 'media.controversy', 45), report, null, true)).toHaveLength(1)
})
test('media: 기존 기사 효과(인기·신뢰·소식)는 그대로 난다', async () => {
  const media = vi.fn(async () => ({ popularityDelta: 4, line: '기사 한 줄' }))
  const w = newWorld(1)
  for (let i = 0; i < 40 && !media.mock.calls.length; i++) {
    while (!todaysGame(w)) w.dayIndex++
    const popularity = w.me.popularity, trust = npcOf(w, 'manager').trust
    const { report: r, events } = await stepDay(w, { kind: 'rest' }, { ...ruleDecisions, media }, { fast: false })
    if (!media.mock.calls.length) continue
    const g = r!.myGame!
    const great = g.bat ? g.bat.h >= 3 || g.bat.hr >= 2 : false
    expect(w.me.popularity).toBe(popularity + 4)
    expect(npcOf(w, 'manager').trust).toBe(trust + (great ? 2 : -1))
    expect(events).toContainEqual(expect.objectContaining({ kind: 'news', text: '기사 한 줄', from: 'media' }))
  }
  expect(media).toHaveBeenCalled()
})

test('하루에 성적·코칭·논란·인터뷰가 모두 조건에 맞으면 성적과 코칭만 남는다', () => {
  const w = world(times(30, { bat: bat({ pa: 4, ab: 4 }) }))
  const found = [...managerTalks(w, report), ...coachTalks(w, report), ...mediaTalks(w, report, 'bad', longSlump(w))]
  expect(found.map(p => p.topic)).toEqual(['form.longCold', 'coach.direction', 'coach.tech', 'media.interview', 'media.controversy'])
  let day = 0
  while (!found.every(p => roll(w, p.topic, day) < 0.4)) day++
  openTalks(w, found, { fast: false, day })
  expect(w.me.chats!.map(c => c.topic)).toEqual(['form.longCold', 'coach.direction'])
})
