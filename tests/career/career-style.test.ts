import { expect, test } from 'vitest'
import { changeStyle } from '../../src/career/career'
import { endOfDay } from '../../src/career/day'
import { ruleDecisions } from '../../src/career/decisions'
import { injuryRisk } from '../../src/career/medical'
import { teamCap } from '../../src/career/negotiation'
import { addPopularity, styleMods } from '../../src/career/style'
import { applyAction } from '../../src/career/training'
import type { CareerStyle, World } from '../../src/career/world'
import { adjustTrust, npcOf, type NpcRole } from '../../src/npc/state'
import { newWorld, nextWeek, pitcherInput, strongMe } from './fixtures'

const styled = (careerStyle?: CareerStyle) => { const w = newWorld(1); w.me.careerStyle = careerStyle; return w }
const st = (w: World) => w.status[w.me.playerId]
const train = (w: World, fatigue: number, kind: 'batting' | 'rest') => { st(w).fatigue = fatigue; st(w).exp = {}; applyAction(w, { kind }); return st(w).fatigue }

test('성향이 없으면 배수는 모두 1', () => {
  expect(Object.values(styleMods(styled())).every(x => x === 1)).toBe(true)
})
test('훈련벌레: 경험치와 피로, 부상 확률이 오른다', () => {
  const w = styled('grinder')
  expect(train(w, 0, 'batting')).toBe(13)
  expect(st(w).exp.contact).toBeCloseTo(4.6)
  expect(injuryRisk(w)).toBeCloseTo(1.15)
})
test('몸 관리형: 회복이 빠르고 덜 다치며 덜 는다', () => {
  const w = styled('care')
  train(w, 0, 'batting')
  expect(st(w).exp.contact).toBeCloseTo(3.6)
  expect(train(w, 50, 'rest')).toBe(12)
  st(w).fatigue = 50
  endOfDay(w, new Set(), [w.me.playerId])
  expect(st(w).fatigue).toBe(19)
  expect(injuryRisk(w)).toBeCloseTo(0.8)
})
test('훈련벌레는 수비 숙련도도 빨리 오른다', () => {
  const w = styled('grinder'), p = w.players[w.me.playerId]
  p.posSkill!.SS = 80
  applyAction(w, { kind: 'fielding', position: 'SS' })
  expect(p.posSkill!.SS).toBeCloseTo(81.725)
})
test('피로는 0~100 안', () => {
  expect(train(styled('care'), 5, 'rest')).toBe(0)
  expect(train(styled('grinder'), 95, 'batting')).toBe(100)
})

const gain = (w: World, role: NpcRole, delta: number) => {
  npcOf(w, role).trust = 50
  adjustTrust(w, role, delta)
  return npcOf(w, role).trust - 50
}
test('팀 리더는 감독·코치 신뢰가 더 오르고 떨어지는 폭은 같다', () => {
  const w = styled('leader')
  expect([gain(w, 'manager', 4), gain(w, 'coach', 4), gain(w, 'manager', -4)]).toEqual([5, 5, -4])
})
test('스타 기질은 감독 신뢰만 덜 오른다', () => {
  const w = styled('star')
  expect([gain(w, 'manager', 4), gain(w, 'coach', 4), gain(w, 'front', 4)]).toEqual([3, 4, 4])
})
test('인기는 오를 때만 배수', () => {
  const pop = (style: CareerStyle, d: number) => { const w = styled(style); addPopularity(w, d); return w.me.popularity }
  expect([pop('star', 4), pop('leader', 4), pop('star', -4), pop('leader', 1), pop('star', 1)]).toEqual([26, 23, 16, 20.75, 21.5])
})
test('스타 기질은 구단 연봉 제안이 5% 높다', () => {
  const offer = (style?: CareerStyle) => {
    const w = strongMe(styled(style))
    st(w).contract = { salaryK: 10_000_000, yearsLeft: 1 }
    return teamCap(w, w.me.teamId, 'extension')!.salaryK
  }
  expect(Math.abs(offer('star') - offer() * 1.05)).toBeLessThanOrEqual(1)
})

test('생성 때 고른 성향이 저장된다', () => {
  expect(newWorld(1, { careerStyle: 'care' }).me.careerStyle).toBe('care')
  expect(newWorld(1).me.careerStyle).toBeUndefined()
})
test('4축 변경: 비시즌에 한 번, 투수도 가능', () => {
  for (const input of [{}, pitcherInput]) {
    const w = newWorld(1, input)
    expect(changeStyle(w, 's4', 'star').ok).toBe(false)
    w.phase = 'offseason'
    expect(changeStyle(w, 's4', 'nonsense').ok).toBe(false)
    expect(changeStyle(w, 's4', 'star')).toEqual({ ok: true })
    expect(w.me.careerStyle).toBe('star')
    expect(changeStyle(w, 's4', 'care').ok).toBe(false)
  }
})
test('4축만 바꾸면 다음 시즌에 적응 기간이 없다', async () => {
  const w = newWorld(1)
  w.phase = 'offseason'
  changeStyle(w, 's4', 'leader')
  for (let i = 0; i < 40 && w.phase === 'offseason'; i++) await nextWeek(w, ruleDecisions)
  expect(w.phase).toBe('season')
  expect(st(w).adaptDays).toBe(0)
  expect(w.me.styleChanged.s4).toBeFalsy()
})
