import { expect, test } from 'vitest'
import { dropEchoes, nextDay, openDay, resolveItem, runDay } from '../../src/career/agenda'
import { ruleDecisions as D } from '../../src/career/decisions'
import { OFFSEASON } from '../../src/career/rules'
import type { World } from '../../src/career/world'
import { newWorld } from './fixtures'

const at = (week: number): World => Object.assign(newWorld(1), { phase: 'offseason' as const, offseasonWeek: week })
const weekItem = (w: World) => w.agenda!.items.find(i => i.kind === 'week')!
const result = (w: World) => w.agenda!.items.find(i => i.kind === 'camp')!

test('캠프 전주에는 청백전을 하루에 한 경기씩 세 번 치르고, 캠프 기록에는 넣지 않는다', async () => {
  const w = at(OFFSEASON.camp - 1)
  for (let day = 1; day <= 3; day++) {
    await openDay(w, D)
    expect(weekItem(w).title).toContain(`청백전 ${day}/3`)
    const notice = w.agenda!.items.find(i => i.title === '스프링캠프 명단 발표')
    expect(!!notice).toBe(day === 1) // 발표는 첫날에만
    if (notice) resolveItem(w, notice.id, 'ok')
    await runDay(w, D)
    expect(result(w).text).toContain('청팀')
    expect(result(w).text).toContain('내 기록: ')
    expect(w.offseasonWeek).toBe(day < 3 ? OFFSEASON.camp - 1 : OFFSEASON.camp)
    nextDay(w)
  }
  expect(w.me.spring).toBeUndefined()
  expect(w.me.campDay).toBeUndefined()
})

test('시범경기 주는 하루에 한 경기씩이고, 한 번에 넘기면 남은 경기를 모두 치른다', async () => {
  const w = at(OFFSEASON.camp)
  await openDay(w, D)
  expect(weekItem(w).title).toContain('시범경기 1/30')
  expect(await runDay(w, D)).toEqual([])
  expect([w.offseasonWeek, w.me.campDay, w.me.spring!.bat.pa > 0]).toEqual([OFFSEASON.camp, 1, true])
  expect(result(w).text).toContain('누적: ')
  nextDay(w)
  await openDay(w, D)
  expect(weekItem(w).title).toContain('시범경기 2/30')
  await runDay(w, D, true)
  expect([w.offseasonWeek, w.me.campDay]).toEqual([OFFSEASON.camp + 1, undefined])
  expect(result(w).text.split('시범경기 ').length - 1).toBe(4)
  nextDay(w)
  await openDay(w, D)
  expect(weekItem(w).title).toContain('시범경기 6/30')
  await runDay(w, D)
  expect(result(w).text).toContain('시범경기 6\n')
})

test('부상 중이면 캠프 주도 한 주씩 넘어간다', async () => {
  const w = at(OFFSEASON.camp)
  w.status[w.me.playerId].injury = { name: '염좌', daysLeft: 60, spec: { name: '염좌', severity: 'major', minDays: 41, maxDays: 90 } }
  await openDay(w, D)
  expect(weekItem(w).title).not.toContain('시범경기')
  await runDay(w, D)
  expect(w.offseasonWeek).toBe(OFFSEASON.camp + 1)
})

test('일정 항목이 묻는 내용은 알림에서 뺀다', () => {
  const w = at(2)
  const offer = { kind: 'offer' as const, text: '구단이 연장 계약을 제안했습니다' }
  expect(dropEchoes(w, [offer])).toEqual([offer]) // 답할 항목이 없으면 알림으로 남는다
  w.me.choice = { kind: 'qo' }
  expect(dropEchoes(w, [offer, { kind: 'news', text: '계약 정산' }])).toEqual([{ kind: 'news', text: '계약 정산' }])
})
