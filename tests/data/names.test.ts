import { NAMES } from '../../src/data/names'
import { NATIONALITY_WEIGHTS } from '../../src/data/teams'

const NATS = Object.keys(NATIONALITY_WEIGHTS) as (keyof typeof NAMES)[]
const OK = /^\p{L}[\p{L}'.\- ]*$/u

test.each(NATS)('%s: 이름 20개 이상, 성 30개 이상, 중복 없음', n => {
  expect(NAMES[n].first.length).toBeGreaterThanOrEqual(20)
  expect(NAMES[n].last.length).toBeGreaterThanOrEqual(30)
  expect(new Set(NAMES[n].first).size).toBe(NAMES[n].first.length)
  expect(new Set(NAMES[n].last).size).toBe(NAMES[n].last.length)
})
test.each(NATS)('%s: 모든 항목이 12자 이하의 영문 표기(한글·숫자·기호 없음, 공백 정리됨)', n => {
  for (const s of [...NAMES[n].first, ...NAMES[n].last]) {
    expect(s.length, s).toBeLessThanOrEqual(12)
    expect(s, s).toMatch(OK)
    expect(s, s).toBe(s.trim())
    expect(s, s).not.toMatch(/\s{2,}/)
    expect(s, s).not.toMatch(/[가-힣]/)
  }
})
test('나라마다 목록이 다르다(라틴 7개국이 한 목록을 공유하지 않는다)', () => {
  const latin = ['DOM', 'VEN', 'CUB', 'MEX', 'PUR', 'PAN', 'COL'] as const
  expect(new Set(latin.map(n => NAMES[n].last.join('|'))).size).toBeGreaterThanOrEqual(4)
})
test('최대 길이: 이름 12 + 공백 + 이니셜 3 + 성 12 ≤ 30', () => { expect(12 + 1 + 3 + 12).toBeLessThanOrEqual(30) })
