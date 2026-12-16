import { vi } from 'vitest'
import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { newWorld } from './fixtures'

const force = vi.hoisted(() => ({ moment: '' }))
vi.mock('../../src/career/status', async orig => {
  const actual = await orig<typeof import('../../src/career/status')>()
  return { ...actual, rollInjury: (_rng: unknown, o: Parameters<typeof actual.rollInjury>[1]) =>
    o.moment === force.moment ? { name: '테스트 부상', severity: 'minor' as const, minDays: 2, maxDays: 10 } : null }
})

test('훈련 중에 다치면 그날 경기에 못 나간다', async () => {
  force.moment = 'training'
  const w = newWorld(1)
  const { report } = await stepDay(w, { kind: 'batting' }, ruleDecisions)
  expect(w.status[w.me.playerId].injury?.how).toBe('타격 훈련 중')
  expect(report!.myGame?.played).toBe(false)
  expect(w.me.chats!.find(c => c.topic === 'medical.injury')!.facts).toContain('타격 훈련 중 · 테스트 부상')
})
test('휴식하면 훈련 부상이 없다', async () => {
  force.moment = 'training'
  const w = newWorld(1)
  await stepDay(w, { kind: 'rest' }, ruleDecisions)
  expect(w.status[w.me.playerId].injury).toBeNull()
})
test('경기 중·경기 후 부상은 언제였는지 남는다', async () => {
  for (const [moment, how] of [['game', /회 /], ['after', /경기 후 검진/]] as const) {
    force.moment = moment
    const w = newWorld(1)
    await stepDay(w, { kind: 'rest' }, ruleDecisions)
    const hows = Object.values(w.status).flatMap(s => s.injury?.how ?? [])
    expect(hows.length).toBeGreaterThan(0)
    expect(hows[0]).toMatch(how)
  }
})
