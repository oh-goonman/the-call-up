import { daysToCheck, frontReason, type Fact } from '../../src/career/front-reason'
import { reasonOf } from '../../src/career/offseason'
import { recentFacts, seasonFacts } from '../../src/career/perf'
import { emptyStat } from '../../src/career/world'
import { newWorld, pitcherInput, playedLog } from './fixtures'

const f = (key: string, side: Fact['side'], text = `${key}입니다.`): Fact => ({ key, side, text })
const BAD = /때문에|그래서|따라서|하면 |한다면|겠습니다/

test('결정 방향을 지지하는 사실 둘, 반대 사실 하나를 "다만"으로, 점검일을 붙인다', () => {
  const facts = [f('team', 'down'), f('recent', 'up'), f('spot', 'stay'), f('season', 'up'), f('games', 'both'), f('bench', 'down')]
  expect(frontReason(facts, 'promote', 14)).toBe('recent입니다. season입니다. 다만 bench입니다. 다음 점검은 14일 뒤입니다.')
  expect(frontReason(facts, 'demote')).toBe('bench입니다. games입니다. 다만 recent입니다.')   // 지지 사실은 bench, games(both) 순서 / 반대는 순서가 앞선 recent(up)
  expect(frontReason([], 'promote', 14)).toBe('')
  expect(daysToCheck(28)).toBe(14); expect(daysToCheck(30)).toBe(12)
})
test('같은 사실과 결정이면 항상 같은 문장이다(규칙과 LLM의 일치 여부는 입력이 아니다)', () => {
  const w = newWorld(1)
  playedLog(w, 25, { bat: { ...emptyStat().bat, pa: 4, ab: 4, h: 1 } })
  expect(reasonOf(w, 'demote')).toBe(reasonOf(w, 'demote'))
  expect(reasonOf(w, 'demote')).not.toMatch(BAD)
  expect(reasonOf(w, 'promote')).not.toMatch(BAD)
})
test('최근·시즌 기록 문장: 타자는 타율, 투수는 평균자책점. 표본이 모자라면 없다', () => {
  const w = newWorld(1)
  expect(recentFacts(w)).toBeNull()
  playedLog(w, 25, { bat: { ...emptyStat().bat, pa: 4, ab: 4, h: 2 } })
  const r = recentFacts(w)!
  expect(r.text).toMatch(/^최근 100타석 타율 \.500\(/); expect(r.tone).toBe(1)
  const p = newWorld(1, pitcherInput)
  expect(seasonFacts(p)).toBeNull()
  playedLog(p, 12, { pitch: { ...emptyStat().pitch, outs: 9, bf: 12, h: 8, r: 6, er: 6 } as never })
  expect(recentFacts(p)?.text ?? '평균자책점').toContain('평균자책점')
})
