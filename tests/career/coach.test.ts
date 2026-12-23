import { coachFlavor } from '../../src/career/coach-voice'
import { opinionOf } from '../../src/career/opinion'
import { coachOf, generateCoachStyle, generateFrontStyle, type CoachStyle } from '../../src/career/staff'
import { previewAsk } from '../../src/career/requests'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from './fixtures'

test('코치 성향은 같은 시드면 같고, 구단마다 한 명을 처음 부를 때 만든다', () => {
  const w = newWorld(1), a = coachOf(w, 'NYY')
  expect(coachOf(w, 'NYY')).toBe(a); expect(a.n).toBe(1)
  expect(generateCoachStyle(1, 'NYY', 1, 'data')).toEqual(generateCoachStyle(1, 'NYY', 1, 'data'))
  expect(w.coaches!.NYY).toBe(a)
})
test('리그 전체 분포는 고르고, 프런트 성향이 지도 방식과 육성 철학을 조금 기울인다', () => {
  const all: CoachStyle[] = []
  for (let seed = 1; seed <= 60; seed++) for (const t of TEAMS) all.push(generateCoachStyle(seed, t.id, 1, generateFrontStyle(seed, t.id)))
  const share = (f: (s: CoachStyle) => boolean) => all.filter(f).length / all.length
  for (const e of ['classic', 'specialist', 'analytic'] as const) expect(Math.abs(share(s => s.hitting === e) - 1 / 3)).toBeLessThan(0.04)
  for (const i of ['hard', 'normal', 'soft'] as const) expect(Math.abs(share(s => s.intensity === i) - 1 / 3)).toBeLessThan(0.04)
  expect(Math.abs(share(s => s.focus === 'youth') - share(s => s.focus === 'veteran'))).toBeLessThan(0.04)
  const n = 6000, rate = (front: Parameters<typeof generateCoachStyle>[3], f: (s: CoachStyle) => boolean) => Array.from({ length: n }, (_, i) => generateCoachStyle(i, 'NYY', 1, front)).filter(f).length / n
  expect(rate('data', s => s.hitting === 'analytic')).toBeGreaterThan(rate('traditional', s => s.hitting === 'analytic') + 0.05)
  expect(rate('rebuild', s => s.focus === 'youth')).toBeGreaterThan(rate('winNow', s => s.focus === 'youth') + 0.1)
})
test('성향은 한마디와 의견 말투를 바꾸고, 강도는 피로 기준을 옮긴다', () => {
  const style = (patch: Partial<CoachStyle>) => { const w = newWorld(1); w.players[w.me.playerId].age = 22; Object.assign(coachOf(w, w.me.teamId).style, patch); return w }
  const hard = style({ hitting: 'analytic', intensity: 'hard' }), soft = style({ hitting: 'classic', intensity: 'soft', focus: 'youth' })
  expect(coachFlavor(hard)).toBe('수치로 확인하면서 고쳐 갑시다. 훈련은 충분히 해야 늡니다.')
  expect(coachFlavor(soft)).toBe('기본기를 반복하는 게 제일입니다. 몸이 먼저입니다. 무리하지 맙시다.')
  expect(opinionOf(hard, 'coach')).toContain('수치로 확인'); expect(opinionOf(soft, 'coach')).toContain('몸이 먼저입니다')
  hard.status[hard.me.playerId].fatigue = 60; soft.status[soft.me.playerId].fatigue = 60   // 강훈련은 55 기준이 65로, 유연은 45로 옮겨 가 이 피로는 유연만 걱정한다
  const a = previewAsk(hard, 'mgr.start'), b = previewAsk(soft, 'mgr.start')
  expect(a.opinions.find(o => o.role === 'coach')!.stance).toBeGreaterThan(b.opinions.find(o => o.role === 'coach')!.stance)
  hard.status[hard.me.playerId].fatigue = 75; soft.status[soft.me.playerId].fatigue = 75
  expect(previewAsk(hard, 'mgr.start').opinions.find(o => o.role === 'coach')!.text).toMatch(/^강하게 가더라도 /); expect(previewAsk(soft, 'mgr.start').opinions.find(o => o.role === 'coach')!.text).toMatch(/^무리하지 않는 쪽으로, /)
  const young = style({ intensity: 'normal', focus: 'youth' }); expect(coachFlavor(young)).toMatch(/젊을 때 기본을/)
  const old = style({ intensity: 'normal', focus: 'veteran' }); old.players[old.me.playerId].age = 33; expect(coachFlavor(old)).toMatch(/쌓은 경험을/)
})

import { COACH_FX, trainMult, trainRisk } from '../../src/career/coach-effect'
import { applyAction } from '../../src/career/training'
test('훈련 보너스: 강도·지도 방식·육성 철학이 더해지고 아무것도 깎지 않는다', () => {
  const make = (patch: Partial<CoachStyle>, age = 22) => { const w = newWorld(1); w.players[w.me.playerId].age = age; Object.assign(coachOf(w, w.me.teamId).style, patch); return w }
  const base = make({ hitting: 'classic', intensity: 'soft', focus: 'balanced' })
  expect(trainMult(base, 'contact')).toBe(1); expect(trainMult(base, 'fielding')).toBeCloseTo(1.1)   // 고전형은 수비 훈련에만 보너스
  const best = make({ hitting: 'analytic', intensity: 'hard', focus: 'youth' })
  expect(trainMult(best, 'contact')).toBeCloseTo(1 + COACH_FX.intensityExp.hard + COACH_FX.method + COACH_FX.focus)
  expect(trainMult(best, 'power')).toBeCloseTo(1 + COACH_FX.intensityExp.hard + COACH_FX.focus)   // 맞지 않는 능력치도 깎이지 않는다
  const vet = make({ hitting: 'classic', intensity: 'soft', focus: 'youth' }, 34)
  expect(trainMult(vet, 'contact')).toBe(1)                                                         // 유망주형 코치 밑의 베테랑도 효율이 그대로다
  for (const intensity of ['hard', 'normal', 'soft'] as const) for (const focus of ['youth', 'balanced', 'veteran'] as const) for (const hitting of ['classic', 'specialist', 'analytic'] as const)
    for (const r of ['contact', 'power', 'eye', 'speed', 'fielding', 'arm'] as const) expect(trainMult(make({ intensity, focus, hitting }, 28), r)).toBeGreaterThanOrEqual(1)
  expect(trainRisk(best)).toBe(1.25); expect(trainRisk(base)).toBe(0.8)
})
test('훈련하면 코치 성향만큼 경험치가 더 쌓인다', () => {
  const run = (patch: Partial<CoachStyle>) => { const w = newWorld(1); Object.assign(coachOf(w, w.me.teamId).style, patch); applyAction(w, { kind: 'batting' }); return w.status[w.me.playerId].exp.contact ?? 0 }
  const lo = run({ hitting: 'classic', intensity: 'soft', focus: 'balanced' }), hi = run({ hitting: 'analytic', intensity: 'hard', focus: 'balanced' })
  expect(lo).toBeGreaterThan(0); expect(hi / lo).toBeCloseTo(1 + COACH_FX.intensityExp.hard + COACH_FX.method)
})
