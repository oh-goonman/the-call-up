import { expect, test } from 'vitest'
import { recordTables } from '../../src/ui/records'
import { newWorld, pitcherInput } from '../career/fixtures'

test('기록 표의 모든 지표에 우리말 설명이 있고, 투수의 H·HR·R은 맞은 쪽 뜻이다', () => {
  const hit = recordTables(newWorld(1)), pitch = recordTables(newWorld(1, pitcherInput))
  for (const t of [hit, pitch]) for (const name of t.head) expect(t.tips[name], name).toBeTruthy()
  expect([hit.tips.HR, hit.tips.H, hit.tips.R]).toEqual(['홈런', '안타', '득점'])
  expect([pitch.tips.HR, pitch.tips.H, pitch.tips.R]).toEqual(['피홈런', '피안타', '실점'])
})
