import { expect, test } from 'vitest'
import { playDay } from '../../src/career/day'
import { recordGame } from '../../src/career/form'
import { weatherFor, type ScheduledGame } from '../../src/career/schedule'
import { clubKey } from '../../src/career/world'
import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { scheduleMonths, scheduleRows } from '../../src/ui/schedule'
import { newWorld } from '../career/fixtures'

const world = () => { const w = newWorld(1); w.me.level = 'MLB'; return w }

test('월 목록은 일정에 있는 달이고, 행은 그 달의 모든 날이다', () => {
  const w = world()
  expect(scheduleMonths(w)[0]).toBe(3)
  const rows = scheduleRows(w, 4)
  expect(rows).toHaveLength(30)
  expect(rows[0].date).toBe('4월 1일 (목)')
  for (const r of rows) expect(r.opponents.length > 0 || r.note !== '', r.date).toBe(true)
})

test('경기 날에는 상대와 홈·원정이 있고, 오늘이 표시된다', () => {
  const w = world()
  const [first] = scheduleRows(w, 3)
  const g = w.schedule[0].games.find(g => g.level === 'MLB' && (g.home === w.me.teamId || g.away === w.me.teamId))!
  const home = g.home === w.me.teamId
  expect(first).toMatchObject({ date: '3월 27일 (토)', today: true, past: false, opponents: [{ teamId: home ? g.away : g.home, home }], appearance: '', record: '' })
})

test('지난 경기에는 내 출전과 기록, 그때 뛰던 팀의 상대가 나온다', () => {
  const w = world()
  w.dayIndex = 3
  const bat = { pa: 4, ab: 4, h: 2, d: 0, t: 0, hr: 1, rbi: 2, r: 1, bb: 0, hbp: 0, k: 1, sf: 0, sh: 0, gidp: 0, sb: 0, cs: 0, ph: 0 }
  w.me.log = [
    { y: w.year, d: 0, club: clubKey(w.me.teamId, 'AAA'), played: true, started: true, slot: 3, pos: 'SS', role: null, bat, pitch: null },
    { y: w.year, d: 1, club: clubKey(w.me.teamId, 'MLB'), played: false, started: false, slot: null, role: null, bat: null, pitch: null },
    { y: w.year - 1, d: 2, club: clubKey(w.me.teamId, 'MLB'), played: true, started: true, slot: 1, role: null, bat, pitch: null },
  ]
  const [a, b, c] = scheduleRows(w, 3)
  const aaa = w.schedule[0].games.find(g => g.level === 'AAA' && (g.home === w.me.teamId || g.away === w.me.teamId))!
  expect(a).toMatchObject({ past: true, appearance: '선발 3번 · 유격수', opponents: [{ teamId: aaa.home === w.me.teamId ? aaa.away : aaa.home }] })
  expect(a.record).toContain('4타수 2안타')
  expect(b).toMatchObject({ appearance: '벤치', record: '' })
  expect(c.appearance).toBe('') // 작년 기록은 붙이지 않는다
})

test('비로 밀려 다시 잡힌 경기는 그 날에 함께 보인다', () => {
  const w = world()
  const off = w.schedule.findIndex(d => d.kind === 'off')
  const month = w.schedule[off].month, at = () => scheduleRows(w, month).find(r => r.day === off)!
  expect(at()).toMatchObject({ opponents: [], note: '이동일' })
  w.makeups[off] = [{ level: 'MLB', home: w.me.teamId, away: w.me.teamId === 'NYY' ? 'BOS' : 'NYY' }]
  expect(at()).toMatchObject({ note: '', opponents: [{ home: true, makeup: true }] })
})

test('비로 밀린 지난 경기: 원래 날은 우천 순연, 치른 날은 두 경기로 보인다', () => {
  for (let seed = 1; seed < 800; seed++) {
    const w = newWorld(seed); w.me.level = 'MLB'
    const mine = (g: ScheduledGame) => g.level === 'MLB' && (g.home === w.me.teamId || g.away === w.me.teamId)
    const rained = w.schedule.slice(0, 20).findIndex((d, i) => d.games.some(g => mine(g) && weatherFor(w.seed, w.year, i, g, false, w.calendar).rain))
    if (rained < 0) continue
    for (let day = 0; day < rained + 15; day++) { w.dayIndex = day; recordGame(w, playDay(w)) }
    w.dayIndex = rained + 15
    const rows = Array.from({ length: w.schedule[w.dayIndex].month - 2 }, (_, i) => scheduleRows(w, i + 3)).flat().filter(r => r.past)
    const first = rows.find(r => r.day === rained)!
    expect(first.opponents).toMatchObject([{ rain: true }])
    expect(first.appearance).toBe('')
    const made = rows.find(r => r.day > rained && r.opponents.some(o => o.makeup))!
    expect(made.opponents.filter(o => !o.rain)).toHaveLength(made.appearance.split(' / ').length)
    // 모든 지난 날: 치른 경기 수와 기록 수가 같다(부상으로 빠지면 기록이 없다)
    for (const r of rows) if (r.appearance) expect(r.opponents.filter(o => !o.rain).length, r.date).toBe(r.appearance.split(' / ').length)
    return
  }
  throw new Error('비 온 경기를 찾지 못했다')
})

test('비로 멈춘 경기는 원래 날에 서스펜디드, 치른 날에 이어하기로 보인다', () => {
  const w = world()
  const g = w.schedule[0].games.find(x => x.level === 'MLB' && (x.home === w.me.teamId || x.away === w.me.teamId))!
  w.madeUp = { 1: [{ ...g, from: 0, resume: { inning: 3, home: 1, away: 0, winner: null, loser: null, innings: 9, appeared: [] } }] }
  w.dayIndex = 3
  const [a, b] = scheduleRows(w, 3)
  expect(a.opponents).toMatchObject([{ suspended: true, resume: false }])
  expect(b.opponents.map(o => o.resume)).toContain(true)
})

test('결과: 내 팀 점수가 앞, 점수를 남기지 않은 옛 기록은 비운다', () => {
  const w = world()
  w.dayIndex = 3
  const e = { y: w.year, club: clubKey(w.me.teamId, 'MLB'), played: false, started: false, slot: null, role: null, bat: null, pitch: null }
  w.me.log = [{ ...e, d: 0, score: [4, 2] }, { ...e, d: 1, score: [1, 3] }, { ...e, d: 2 }]
  expect(scheduleRows(w, 3).slice(0, 3).map(r => r.result)).toEqual(['승 4:2', '패 1:3', ''])
})
test('치른 경기는 점수를 내 팀 기준으로 남긴다', async () => {
  const w = world()
  for (let i = 0; i < 10 && !w.me.log?.some(l => l.score); i++) await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  const [mine, theirs] = w.me.log!.find(l => l.score)!.score!
  expect(mine).not.toBe(theirs)
})
