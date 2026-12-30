import { expect, test } from 'vitest'
import { stepDay } from '../../../src/career/career'
import { ruleDecisions } from '../../../src/career/decisions'
import { toJson } from '../../../src/save'
import { newWorld, nextWeek, pitcherInput, REST } from '../../support/career'

/**
 * stepDay·advanceWeek·settleContracts 같은 큰 함수를 나눠도 두 시즌의 결과가 바뀌지 않는지 지키는 시험.
 * 한 해가 끝날 때마다 월드 전체와 그 해에 나온 이벤트의 해시를 비교한다.
 * 규칙이나 밸런스를 일부러 바꿨다면 GOLDEN을 새 값으로 고친다.
 */
const fnv = (h: number, s: string): number => { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h }

async function twoYears(seed: number, patch: Parameters<typeof newWorld>[1]): Promise<string[]> {
  const w = newWorld(seed, patch), out: string[] = []
  for (let year = 0; year < 2; year++) {
    let h = 2166136261
    for (let day = 1; w.phase !== 'offseason' && day < 700; day++) {
      const r = await stepDay(w, REST, ruleDecisions, { fast: true })
      h = fnv(h, JSON.stringify(r.events))
    }
    for (let k = 0; w.phase === 'offseason' && k < 40; k++) h = fnv(h, JSON.stringify(await nextWeek(w, ruleDecisions)))
    out.push(`${seed}:${year}:${fnv(h, toJson(w)).toString(16)}`)
  }
  return out
}

// 레벨별 리그 평균·최근 기용·다년 평가로 출전과 계약이 달라지고, 월드에 시즌별 표본이 남는다.
const GOLDEN = ["1:0:8ca2565b","1:1:37b56fa6","2:0:fb3cf070","2:1:85924121"]

test('두 시즌 진행 결과 지키기(리팩토링 안전장치)', async () => {
  const got = [...await twoYears(1, {}), ...await twoYears(2, pitcherInput)]
  expect(got).toEqual(GOLDEN)
}, 900000)
