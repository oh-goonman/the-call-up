import { RULES, ruleEnv, ruleNews, ruleOf, runIndex, seasonEnv } from '../../src/career/env'
import { advanceWeek } from '../../src/career/offseason'
import { ruleDecisions } from '../../src/career/decisions'
import { OFFSEASON } from '../../src/career/rules'
import { newWorld } from './fixtures'

const seeds = Array.from({ length: 200 }, (_, i) => i + 1)

test('규칙 상태는 같은 시드·연도에 같고, 2027년까지는 사건이 없다', () => {
  expect(ruleOf(5, 2040)).toEqual(ruleOf(5, 2040))
  for (const s of seeds.slice(0, 20)) for (const y of [2020, 2026, 2027]) expect(ruleOf(s, y)).toEqual({ state: { ball: 0, size: 0, height: 0 }, event: null })
})
test('상태는 ±2단계 안이고, 사건은 한 단계씩 움직이며, 사건 사이는 최소 3년이다', () => {
  for (const s of seeds) {
    let prev = ruleOf(s, 2027).state, lastEvent = -99
    for (let y = 2028; y <= 2057; y++) {
      const { state, event } = ruleOf(s, y)
      for (const k of ['ball', 'size', 'height'] as const) {
        expect(Math.abs(state[k])).toBeLessThanOrEqual(RULES.max)
        expect(state[k] - prev[k]).toBe(event && event.kind === k ? event.dir : 0)
      }
      if (event) { expect(y - lastEvent).toBeGreaterThan(RULES.rest); lastEvent = y }
      prev = state
    }
  }
})
test('사건은 평균 4~6년에 한 번이고, 10년 넘게 안 바뀌는 경력도 나온다', () => {
  let events = 0, longQuiet = 0
  for (const s of seeds) {
    let since = 0, longest = 0
    for (let y = 2028; y <= 2057; y++) { since++; if (ruleOf(s, y).event) { events++; longest = Math.max(longest, since); since = 0 } }
    if (Math.max(longest, since) >= 10) longQuiet++
  }
  const per = (200 * 30) / events
  expect(per).toBeGreaterThan(4); expect(per).toBeLessThan(6.5)
  expect(longQuiet).toBeGreaterThan(20); expect(longQuiet).toBeLessThan(200)
})
test('방향은 직전 시즌 수준에 약하게 기운다: 타고 뒤에는 공이 약화되는 쪽이 더 많다', () => {
  const after = { high: { up: 0, down: 0 }, low: { up: 0, down: 0 } }
  for (const s of seeds) for (let y = 2028; y <= 2057; y++) {
    const e = ruleOf(s, y).event
    if (e?.kind === 'ball') after[runIndex(seasonEnv(s, y - 1)) > 0 ? 'high' : 'low'][e.dir > 0 ? 'up' : 'down']++
  }
  expect(after.high.down / (after.high.up + after.high.down)).toBeGreaterThan(after.low.down / (after.low.up + after.low.down))
  expect(after.high.up).toBeGreaterThan(0); expect(after.low.down).toBeGreaterThan(0) // 반대 방향도 나온다
})
test('상태의 환경: 공 강화는 홈런을, 존 확대는 삼진을 늘리고 볼넷을 줄인다. 득점 영향은 상한 안이다', () => {
  expect(ruleEnv({ ball: 1, size: 0, height: 0 }).hr).toBeCloseTo(1.07)
  const wide = ruleEnv({ ball: 0, size: 1, height: 0 })
  expect(wide.k).toBeGreaterThan(1); expect(wide.bb).toBeLessThan(1)
  expect(ruleEnv({ ball: 0, size: 0, height: 0 })).toEqual(seasonEnvNeutral())
  for (const b of [-2, 2]) for (const sz of [-2, 2]) for (const h of [-2, 2]) expect(Math.abs(runIndex(ruleEnv({ ball: b, size: sz, height: h })))).toBeLessThanOrEqual(RULES.cap + 1e-9)
})
const seasonEnvNeutral = () => ({ k: 1, bb: 1, hr: 1, hit: 1, xbh: 1, sb: 1, err: 1, wp: 1 })

test('사건 문구는 연도와 내용을 담는다', () => {
  expect(ruleNews({ kind: 'ball', dir: 1 }, 2030)).toBe('MLB 사무국이 2030 시즌부터 공인구의 반발력을 높인다고 통보했습니다')
  expect(ruleNews({ kind: 'height', dir: -1 }, 2031)).toContain('아래쪽')
})

test('비시즌: 사건은 스프링캠프 바로 앞 주에 한 번 통보되고 다음 시즌에 적용된다', async () => {
  const seed = seeds.find(s => ruleOf(s, 2028).event)!
  const notice = async (week: number) => {
    const w = newWorld(seed); w.phase = 'offseason'; w.offseasonWeek = week; w.aflDone = w.year
    return (await advanceWeek(w, ruleDecisions)).filter(e => e.text.includes('MLB 사무국'))
  }
  expect(OFFSEASON.rules).toBe(OFFSEASON.camp - 1)
  const at = await notice(OFFSEASON.rules)
  expect(at).toHaveLength(1); expect(at[0].text).toBe(ruleNews(ruleOf(seed, 2028).event!, 2028))
  const wn = newWorld(seed); wn.phase = 'offseason'; wn.offseasonWeek = OFFSEASON.rules; wn.aflDone = wn.year
  await advanceWeek(wn, ruleDecisions)
  expect(wn.news.filter(n => n.kind === 'office').map(n => n.text)).toEqual([at[0].text]) // 소식함의 사무국 탭에 들어간다
  expect(await notice(OFFSEASON.rules - 1)).toHaveLength(0); expect(await notice(OFFSEASON.camp)).toHaveLength(0)
  const none = seeds.find(s => !ruleOf(s, 2028).event)!
  const w = newWorld(none); w.phase = 'offseason'; w.offseasonWeek = OFFSEASON.rules; w.aflDone = w.year
  expect((await advanceWeek(w, ruleDecisions)).filter(e => e.text.includes('MLB 사무국'))).toHaveLength(0)
})
