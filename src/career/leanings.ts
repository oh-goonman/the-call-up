import { createRng, hashSeed } from '../sim/rng'
import { overall } from './overall'
import type { World } from './world'

/**
 * AI 선수의 이적·계약 성향 세 축. 내 선수는 가지지 않고 화면에도 나오지 않는다.
 * 선수 id에서 정하므로 저장 형식이 바뀌지 않고 생성 난수 흐름도 건드리지 않는다.
 */
export type Loyalty = 'loyal' | 'stay' | 'neutral'        // 충성형 · 잔류 선호형 · 중립형
export type PayPref = 'money' | 'security' | 'balanced'    // 금전 중시형 · 안정성 중시형 · 균형형
export type Rivalry = 'title' | 'playing' | 'mixed'        // 우승 중시형 · 출전 기회 중시형 · 균형형
export type Leanings = { loyalty: Loyalty; pay: PayPref; rival: Rivalry }

/**
 * 각 축은 id에서 고정으로 뽑은 난수 u를 경계에 대어 정한다. 경계는 나이·실력·소속 기간에 따라 조금씩 움직이므로
 * 같은 선수도 나이가 들거나 실력이 변하면 성향이 바뀔 수 있고(u가 경계를 넘을 때만), 저장하는 값은 소속 기간뿐이다.
 * 리그 전체의 비율은 기준 비율(충성 25/35/40, 계약 30/30/40, 경쟁 30/30/40)에서 크게 벗어나지 않게 기준값을 맞춰 두었다.
 */
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x))
/** 고르는 방식: 앞의 두 값의 확률만 정하고 나머지는 세 번째 값이다 */
const pick3 = <T extends string>(u: number, a: [T, number], b: [T, number], rest: T): T => (u < a[1] ? a[0] : u < a[1] + b[1] ? b[0] : rest)

/** 이동 폭(한 요인이 한 값의 확률을 움직이는 최대치). 약하게 시작했다 */
export const SHIFT = { loyal: 0.1, stay: 0.04, secure: 0.1, money: 0.07, moneyStar: 0.04, title: 0.1, titleVet: 0.05, playing: 0.1, playingYoung: 0.05 }
/** 기준 비율과 보정 중심. 메이저 선수(FA 시장에 나오는 선수)의 평균이 목표 비율(충성 25/35/40, 계약 30/30/40, 경쟁 30/30/40)에 가깝도록 측정해서 맞춘 값 */
const BASE = { loyal: 0.25, stay: 0.35, secure: 0.335, money: 0.245, title: 0.3, playing: 0.3 }
const PIVOT = { tenure: 4, age: 30, ovr: 53 }

/** 소속 기간(년)과 나이, 능력(overall)에서 정한 값들 */
export type Factors = { tenure: number; age: number; ovr: number }

export function leaningsFrom(u: Us, f: Factors): Leanings {
  const ten = clamp((f.tenure - PIVOT.tenure) / 8, -0.5, 1)            // 오래 있을수록 +
  const old = clamp((f.age - PIVOT.age) / 6, -1, 1)                     // 나이 들수록 +
  const abil = clamp((f.ovr - PIVOT.ovr) / 15, -1, 1)                   // 실력이 높을수록 +
  const vet = clamp((f.age - 33) / 3, 0, 1), young = clamp((26 - f.age) / 4, 0, 1)
  const loyal = BASE.loyal + SHIFT.loyal * ten, stay = BASE.stay + SHIFT.stay * ten
  const secure = BASE.secure + SHIFT.secure * old, money = BASE.money - SHIFT.money * old + SHIFT.moneyStar * Math.max(0, abil) * (1 - Math.max(0, old))
  const title = BASE.title + SHIFT.title * abil + SHIFT.titleVet * vet, playing = BASE.playing - SHIFT.playing * abil + SHIFT.playingYoung * young
  return {
    loyalty: pick3(u.loyalty, ['loyal', loyal], ['stay', stay], 'neutral'),
    pay: pick3(u.pay, ['security', secure], ['money', money], 'balanced'),
    rival: pick3(u.rival, ['title', title], ['playing', playing], 'mixed'),
  }
}

export type Us = { loyalty: number; pay: number; rival: number; tenure: number }
const CACHE = new Map<string, Us>()
const usOf = (id: string): Us => {
  let u = CACHE.get(id)
  if (!u) { const rng = createRng(hashSeed(0, 'leanings', id)); u = { loyalty: rng.next(), pay: rng.next(), rival: rng.next(), tenure: rng.next() }; CACHE.set(id, u) }
  return u
}

/** 그 선수의 지금 성향(AI 선수만 쓴다). 소속 기간은 trackTenure가 해마다 갱신한다 */
export function leaningsOf(world: World, id: string): Leanings {
  const p = world.players[id], st = world.status[id]
  return leaningsFrom(usOf(id), { tenure: st?.org ? world.year - (st.orgSince ?? world.year) : 0, age: p.age, ovr: overall(p) })
}

/**
 * 해마다 한 번(계약 정산 전): 지금 소속 구단이 기록과 다르면 소속을 바꾸고 시작 연도를 올해로 한다.
 * 처음 보는 선수(새 월드, 옛 저장, 방금 들어온 선수)는 프로 경력 안에서 id로 정한 만큼 이미 있었던 것으로 친다.
 */
export function trackTenure(world: World): void {
  for (const [key, ids] of Object.entries(world.clubs)) {
    const team = key.slice(0, key.indexOf(':'))
    for (const id of ids) {
      const st = world.status[id]
      if (!st) continue
      if (st.org === undefined) { st.org = team; st.orgSince = world.year - Math.floor(usOf(id).tenure * Math.min(st.proSeasons + 1, 9)) }
      else if (st.org !== team) { st.org = team; st.orgSince = world.year }
    }
  }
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
