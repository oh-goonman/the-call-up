import { expect, test } from 'vitest'
import { clubKey } from '../../src/career/world'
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
    { y: w.year, d: 0, club: clubKey(w.me.teamId, 'AAA'), played: true, started: true, slot: 3, role: null, bat, pitch: null },
    { y: w.year, d: 1, club: clubKey(w.me.teamId, 'MLB'), played: false, started: false, slot: null, role: null, bat: null, pitch: null },
    { y: w.year - 1, d: 2, club: clubKey(w.me.teamId, 'MLB'), played: true, started: true, slot: 1, role: null, bat, pitch: null },
  ]
  const [a, b, c] = scheduleRows(w, 3)
  const aaa = w.schedule[0].games.find(g => g.level === 'AAA' && (g.home === w.me.teamId || g.away === w.me.teamId))!
  expect(a).toMatchObject({ past: true, appearance: '선발 3번', opponents: [{ teamId: aaa.home === w.me.teamId ? aaa.away : aaa.home }] })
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
