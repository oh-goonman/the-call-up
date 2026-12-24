import { createRng, hashSeed } from '../sim/rng'

/**
 * AI 선수의 이적·계약 성향 세 축. 내 선수는 가지지 않고 화면에도 나오지 않는다.
 * 선수 id에서 정하므로 저장 형식이 바뀌지 않고 생성 난수 흐름도 건드리지 않는다.
 */
export type Loyalty = 'loyal' | 'stay' | 'neutral'        // 충성형 · 잔류 선호형 · 중립형
export type PayPref = 'money' | 'security' | 'balanced'    // 금전 중시형 · 안정성 중시형 · 균형형
export type Rivalry = 'title' | 'playing' | 'mixed'        // 우승 중시형 · 출전 기회 중시형 · 균형형
export type Leanings = { loyalty: Loyalty; pay: PayPref; rival: Rivalry }

const pickBy = <T extends string>(u: number, table: [T, number][]): T => {
  let acc = 0
  for (const [k, p] of table) { acc += p; if (u < acc) return k }
  return table[table.length - 1][0]
}

const CACHE = new Map<string, Leanings>()
/** 그 선수의 성향. 충성 25/35/40%, 계약 30/30/40%, 경쟁 30/30/40% */
export function leaningsOf(id: string): Leanings {
  let l = CACHE.get(id)
  if (!l) {
    const rng = createRng(hashSeed(0, 'leanings', id))
    l = {
      loyalty: pickBy(rng.next(), [['loyal', 0.25], ['stay', 0.35], ['neutral', 0.4]]),
      pay: pickBy(rng.next(), [['money', 0.3], ['security', 0.3], ['balanced', 0.4]]),
      rival: pickBy(rng.next(), [['title', 0.3], ['playing', 0.3], ['mixed', 0.4]]),
    }
    CACHE.set(id, l)
  }
  return l
}

/** 기존 구단에 대한 가산(제안 점수 단위: 몸값 대비 비율). 충성형은 타 구단이 훨씬 좋아도 남고, 잔류 선호형은 조건 차이가 클 때만 떠난다 */
export const LOYALTY_BONUS: Record<Loyalty, number> = { loyal: 0.35, stay: 0.12, neutral: 0 }
/** 재계약 확률에 더하는 값(상한 0.95). 리그 전체의 재계약 수가 크게 늘지 않도록 중립형은 조금 깎는다 */
export const RESIGN_BONUS: Record<Loyalty, number> = { loyal: 0.12, stay: 0.04, neutral: -0.07 }

/** 계약 조건 점수. 금전형은 연봉(몸값 대비), 안정형은 계약 기간, 균형형은 둘을 반씩 */
export function payScore(pay: PayPref, askRatio: number, years: number): number {
  const money = askRatio - 1, secure = 0.1 * (years - 3)
  return pay === 'money' ? money : pay === 'security' ? secure : 0.5 * money + 0.5 * secure
}

/** 경쟁 점수. strength01은 구단 전력 순위(0 최약~1 최강), contend는 순위 경쟁 중인지, gap은 내가 밀어내는 선수와의 평가 차이 */
export function rivalScore(rival: Rivalry, strength01: number, contend: boolean, gap: number): number {
  const title = (strength01 - 0.5) * 0.4 + (contend ? 0.05 : 0)
  const playing = Math.min(Math.max(gap, 0), 12) / 12 * 0.2
  return rival === 'title' ? title : rival === 'playing' ? playing : 0.5 * title + 0.5 * playing
}
