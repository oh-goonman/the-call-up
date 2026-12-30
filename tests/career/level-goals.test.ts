import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { playFactors } from '../../src/career/growth'
import { aimToday, expectedShare, shareRole, styleStrength } from '../../src/career/level-goals'
import { midReview } from '../../src/career/debut'
import { absDay } from '../../src/career/form'
import { managerOf } from '../../src/career/staff'
import { LEVEL_GOALS, MID_REVIEW } from '../../src/career/rules'
import { clubKey, type World } from '../../src/career/world'
import { newWorld } from '../support/career'

test('자리의 목적은 시즌 전체에서 레벨의 비중대로 나뉜다', () => {
  const w = newWorld(1)
  for (const level of ['MLB', 'AAA', 'ROK'] as const) {
    const aims = Array.from({ length: 200 }, (_, n) => aimToday(w, clubKey(w.me.teamId, level), level, 'SS', n))
    for (const a of ['team', 'dev', 'prep'] as const) expect(Math.abs(aims.filter(x => x === a).length / 200 - LEVEL_GOALS[level][a])).toBeLessThan(0.03)
  }
  w.phase = 'postseason'
  expect(aimToday(w, clubKey(w.me.teamId, 'ROK'), 'ROK', 'SS', 3)).toBe('team')
  expect(styleStrength(w, 'ROK')).toBe(1)
})

test('감독 성향의 세기는 낮은 레벨일수록 옅다', () => {
  const w = newWorld(1)
  expect(styleStrength(w, 'MLB')).toBeGreaterThan(styleStrength(w, 'AA'))
  expect(styleStrength(w, 'AA')).toBeGreaterThan(styleStrength(w, 'ROK'))
})

test('내 몫은 앞선 항목의 비중 합이고, 같은 자리에서 모두 밀리면 백업 요원이다', () => {
  const w = newWorld(1), me = w.players[w.me.playerId]
  me.age = 34
  for (const k of Object.keys(me.bat) as (keyof typeof me.bat)[]) me.bat[k] = 20
  expect(expectedShare(w).total).toBe(0)
  expect(shareRole(w)).toBe('specialist')
  me.age = 19
  for (const k of Object.keys(me.bat) as (keyof typeof me.bat)[]) me.bat[k] = 80
  expect(expectedShare(w).total).toBeCloseTo(1)
  expect(shareRole(w)).toBe('core')
})

test('출전량 배율은 무리 평균이 1이고 많이 뛴 선수가 더 크다', () => {
  const w = newWorld(1), key = clubKey(w.me.teamId, 'AA')
  const young = w.clubs[key].filter(id => w.players[id].position !== 'P')
  for (const id of young) w.players[id].age = 21
  w.standings[key] = { ...w.standings[key], w: 30, l: 30 }
  for (const id of Object.keys(w.clubs)) if (id !== key) w.standings[id as typeof key] = { ...w.standings[id as typeof key], w: 0, l: 0 }
  const line = (gs: number) => ({ g: gs, gs, bat: {}, pitch: { outs: 0 }, field: 0 }) as unknown as (typeof w.stats)[string]
  young.forEach((id, i) => { w.stats[id] = line(i ? 10 : 60) })
  const f = playFactors(w), values = young.map(id => f.get(id)!)
  expect(values.reduce((a, b) => a + b, 0) / values.length).toBeCloseTo(1)
  expect(values[0]).toBeGreaterThan(values[1])
})

test.each(['A', 'AAA'] as const)('%s의 젊은 내 선수는 경쟁에서 밀리고 감독이 분석형이어도 선발 없이 세 경기를 넘기지 않는다', async level => {
  const w = newWorld(1), me = w.players[w.me.playerId]
  me.age = 22
  for (const k of Object.keys(me.bat) as (keyof typeof me.bat)[]) me.bat[k] = 20
  const from = clubKey(w.me.teamId, w.me.level), to = clubKey(w.me.teamId, level)
  if (from !== to) {
    const swap = w.clubs[to].find(id => w.players[id].position === me.position)!
    w.clubs[from][w.clubs[from].indexOf(me.id)] = swap
    w.clubs[to][w.clubs[to].indexOf(swap)] = me.id
    w.me.level = level
  }
  managerOf(w, w.me.teamId).style = { order: 'analytic', pitching: 'analytic', bench: 'analytic' }
  const starts: boolean[] = []
  for (let d = 0; starts.length < 18 && d < 80 && w.me.level === level; d++) {
    const before = w.me.log?.length ?? 0
    await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
    for (const e of (w.me.log ?? []).slice(before)) if (!e.sat && !w.status[me.id].injury) starts.push(!!e.started)
  }
  expect(starts.length).toBeGreaterThanOrEqual(6)
  expect(starts.join(',')).not.toContain('false,false,false')
})

test('지금 팀에서 뛴 기록이 쌓이면 역할은 실제 선발 비율을 따른다', () => {
  const w = newWorld(1), me = w.players[w.me.playerId]
  me.age = 30
  for (const k of Object.keys(me.bat) as (keyof typeof me.bat)[]) me.bat[k] = 20
  expect(shareRole(w)).toBe('specialist')
  const log = (started: boolean) => Array.from({ length: 12 }, (_, i) => ({ y: w.year, d: i, club: clubKey(w.me.teamId, w.me.level), played: started, started, slot: null, role: null, bat: null, pitch: null }))
  w.me.log = log(true)
  expect(shareRole(w)).toBe('core')
  w.me.log = log(false)
  expect(shareRole(w)).toBe('specialist')
})

test('시즌 면담 횟수를 다 써도 백업이 되거나 벗어나는 기용 변화는 다시 부르고, 주전끼리의 변화는 부르지 않는다', () => {
  const w = newWorld(1), me = w.players[w.me.playerId]
  me.age = 30
  for (const k of Object.keys(me.bat) as (keyof typeof me.bat)[]) me.bat[k] = 20
  w.me.log = Array.from({ length: 12 }, (_, i) => ({ y: w.year, d: i, club: clubKey(w.me.teamId, w.me.level), played: true, started: true, slot: null, role: null, bat: null, pitch: null }))
  w.me.metTeam = w.me.teamId
  const meet = (role: 'specialist' | 'ready') => {
    delete w.me.due
    delete w.me.drift
    w.me.role = { role, plan: 'play', teamId: w.me.teamId, year: w.year, level: w.me.level, day: absDay(w) - MID_REVIEW.holdDays, mid: MID_REVIEW.max }
    midReview(w, false)
    return w.me.due as World['me']['due']
  }
  expect(meet('specialist')?.why).toBe('usage')
  expect(meet('ready')).toBeUndefined()
})
