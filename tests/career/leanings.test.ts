import { LOYALTY_BONUS, leaningsOf, payScore, rivalScore, RESIGN_BONUS } from '../../src/career/leanings'

test('성향: 같은 id는 늘 같고, 분포가 정해진 비율에 가깝다', () => {
  expect(leaningsOf('abc')).toEqual(leaningsOf('abc'))
  const n = 6000, c = { loyal: 0, money: 0, title: 0, neutral: 0, security: 0, playing: 0 }
  for (let i = 0; i < n; i++) { const l = leaningsOf(`p${i}`); if (l.loyalty === 'loyal') c.loyal++; if (l.loyalty === 'neutral') c.neutral++; if (l.pay === 'money') c.money++; if (l.pay === 'security') c.security++; if (l.rival === 'title') c.title++; if (l.rival === 'playing') c.playing++ }
  const near = (k: number, p: number) => expect(Math.abs(k / n - p)).toBeLessThan(0.03)
  near(c.loyal, 0.25); near(c.neutral, 0.4); near(c.money, 0.3); near(c.security, 0.3); near(c.title, 0.3); near(c.playing, 0.3)
})
test('성향: 충성형 > 잔류 선호형 > 중립형 순으로 기존 구단을 더 쳐 준다', () => {
  expect(LOYALTY_BONUS.loyal).toBeGreaterThan(LOYALTY_BONUS.stay); expect(LOYALTY_BONUS.stay).toBeGreaterThan(LOYALTY_BONUS.neutral)
  expect(RESIGN_BONUS.loyal).toBeGreaterThan(RESIGN_BONUS.stay); expect(RESIGN_BONUS.stay).toBeGreaterThan(RESIGN_BONUS.neutral)
  // 잔류 선호형은 조건 차이가 크면 떠난다(가산이 몸값의 12%뿐), 충성형은 35%까지 감수한다
  expect(LOYALTY_BONUS.stay).toBeLessThan(0.15); expect(LOYALTY_BONUS.loyal).toBeGreaterThan(0.3)
})
test('성향: 계약 점수는 금전형은 연봉, 안정형은 기간을 본다', () => {
  expect(payScore('money', 1.1, 1)).toBeGreaterThan(payScore('money', 1.0, 5))
  expect(payScore('security', 0.9, 5)).toBeGreaterThan(payScore('security', 1.1, 1))
  const b = (r: number, y: number) => payScore('balanced', r, y)
  expect(b(1.1, 5)).toBeGreaterThan(b(1.0, 3)); expect(b(1.0, 3)).toBeCloseTo(0)
})
test('성향: 경쟁 점수는 우승형은 강팀을, 출전형은 빈 자리(평가 차이)를 본다', () => {
  expect(rivalScore('title', 1, true, 2)).toBeGreaterThan(rivalScore('title', 0, false, 12))
  expect(rivalScore('playing', 0, false, 12)).toBeGreaterThan(rivalScore('playing', 1, true, 2))
  const m = rivalScore('mixed', 1, true, 12)
  expect(m).toBeGreaterThan(rivalScore('mixed', 0, false, 0)); expect(m).toBeLessThan(Math.max(rivalScore('title', 1, true, 12), rivalScore('playing', 1, true, 12)))
})
