import { vi } from 'vitest'
import { expect, test } from 'vitest'
import { applyAction } from '../../src/career/training'
import type { World } from '../../src/career/world'
import { fromJson, toJson } from '../../src/save'
import { newWorld, pitcherInput } from './fixtures'

vi.mock('../../src/career/coach-effect', async orig => ({ ...(await orig<typeof import('../../src/career/coach-effect')>()), trainMult: () => 1 }))   // 이 시험은 코치 성향과 무관한 훈련 값을 본다

const st = (w: World) => w.status[w.me.playerId]

test('종합 훈련: 야수는 여섯 능력에 1.5씩, 투수는 여섯 능력에 2씩. 피로 +7', () => {
  const h = newWorld(1)
  applyAction(h, { kind: 'allround' })
  expect(st(h).exp).toEqual({ contact: 1.5, power: 1.5, eye: 1.5, speed: 1.5, fielding: 1.5, arm: 1.5 })
  expect(st(h).fatigue).toBe(7)
  const p = newWorld(1, pitcherInput)
  applyAction(p, { kind: 'allround' })
  expect(st(p).exp).toEqual({ velocity: 2, stuff: 2, movement: 2, control: 2, command: 2, stamina: 2 })
})

test('코치 찾아가기를 골라 둔 저장은 종합 훈련으로 불러온다', () => {
  const w = newWorld(1)
  const old = { kind: 'coach' } as never
  w.me.offTraining = old
  w.me.routine.offDay = old
  w.agenda = { year: w.year, dayIndex: w.dayIndex, stage: 'morning', planned: true, items: [], action: old, call: null, side: null, report: null }
  const r = fromJson(toJson(w))
  if (!r.ok) throw new Error(r.reason)
  expect([r.world.me.offTraining, r.world.me.routine.offDay, r.world.agenda!.action]).toEqual(Array(3).fill({ kind: 'allround' }))
})
