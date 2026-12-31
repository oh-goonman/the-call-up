import { expect, test } from 'vitest'
import { settleContracts } from '../../../src/career/contracts'
import { emptyStat } from '../../../src/career/world'
import { clauseDraft, draftTerms } from '../../../src/ui/format'
import { newWorld } from '../../support/career'

/** 옵션 연봉이 시장 가치를 한참 넘어, 조건을 채우지 않으면 구단이 행사하지 않는 계약 */
function settle(games: number) {
  const w = newWorld(1), id = w.me.playerId
  w.status[id].contract = { salaryK: 1000, yearsLeft: 1, option: { by: 'vesting', salaryK: 90_000, vest: { kind: 'g', target: 100 } } }
  w.stats[id] = { ...emptyStat(), g: games }
  ;(w.played ??= {})[id] = 'MLB'
  settleContracts(w)
  return w.status[id].contract
}

test('베스팅 조건을 채우면 옵션 연봉으로 1년이 보장되고, 못 채우면 구단 옵션이라 비싼 옵션은 행사하지 않는다', () => {
  expect(settle(120)).toMatchObject({ salaryK: 90_000, yearsLeft: 1 })
  expect(settle(99)?.salaryK).not.toBe(90_000)
})

test('베스팅 조건은 협상 입력값을 거쳐도 남는다', () => {
  const t = { years: 2, salaryK: 1000, option: { by: 'vesting' as const, salaryK: 1000, vest: { kind: 'pa' as const, target: 400 } } }
  expect(draftTerms(clauseDraft(t), 1000, 2).option).toEqual(t.option)
})
