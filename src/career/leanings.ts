import { createRng, hashSeed } from '../sim/rng'
import { overall } from './overall'
import { clubKey, type World } from './world'
import { rememberTeam } from './club-news'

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
 * 같은 선수도 나이가 들거나 실력이 변하면 성향이 바뀔 수 있다(u가 경계를 넘을 때만). 여기에 사건(방출·트레이드·부상·수상 등)이 성향을 한 칸씩 옮기고,
 * 옮겨진 축은 선수 상태(`lean`)에 저장해 그 값이 우선한다. 소속 기간은 해마다 갱신해 두었다가 장기 소속 사건에 쓴다.
 * 리그 전체의 비율은 기준 비율(충성 25/35/40, 계약 30/30/40, 경쟁 30/30/40)에서 크게 벗어나지 않게 기준값을 맞춰 두었다.
 */
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x))
/** 고르는 방식: 앞의 두 값의 확률만 정하고 나머지는 세 번째 값이다 */
const pick3 = <T extends string>(u: number, a: [T, number], b: [T, number], rest: T): T => (u < a[1] ? a[0] : u < a[1] + b[1] ? b[0] : rest)

/** 이동 폭(한 요인이 한 값의 확률을 움직이는 최대치). 약하게 시작했다 */
export const SHIFT = { secure: 0.1, money: 0.07, moneyStar: 0.04, title: 0.1, titleVet: 0.05, playing: 0.1, playingYoung: 0.05 }
/** 기준 비율과 보정 중심. 메이저 선수(FA 시장에 나오는 선수)의 평균이 목표 비율(충성 25/35/40, 계약 30/30/40, 경쟁 30/30/40)에 가깝도록 측정해서 맞춘 값 */
const BASE = { loyal: 0.25, stay: 0.35, secure: 0.335, money: 0.245, title: 0.3, playing: 0.3 }
const PIVOT = { age: 30, ovr: 53 }

/** 소속 기간(년)과 나이, 능력(overall)에서 정한 값들 */
export type Factors = { age: number; ovr: number }

export function leaningsFrom(u: Us, f: Factors): Leanings {
  const old = clamp((f.age - PIVOT.age) / 6, -1, 1)                     // 나이 들수록 +
  const abil = clamp((f.ovr - PIVOT.ovr) / 15, -1, 1)                   // 실력이 높을수록 +
  const vet = clamp((f.age - 33) / 3, 0, 1), young = clamp((26 - f.age) / 4, 0, 1)
  const secure = BASE.secure + SHIFT.secure * old, money = BASE.money - SHIFT.money * old + SHIFT.moneyStar * Math.max(0, abil) * (1 - Math.max(0, old))
  const title = BASE.title + SHIFT.title * abil + SHIFT.titleVet * vet, playing = BASE.playing - SHIFT.playing * abil + SHIFT.playingYoung * young
  return {
    loyalty: pick3(u.loyalty, ['loyal', BASE.loyal], ['stay', BASE.stay], 'neutral'),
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
  const p = world.players[id], l = world.status[id]?.lean
  const base = leaningsFrom(usOf(id), { age: p.age, ovr: overall(p) })
  return l ? { loyalty: l.loyalty ?? base.loyalty, pay: l.pay ?? base.pay, rival: l.rival ?? base.rival } : base
}

/** 사건 이름 */
export type LeanEvent = 'release' | 'renewFail' | 'trade' | 'tenure' | 'longDeal' | 'bigDeal' | 'title' | 'longInjury' | 'repeatInjury' | 'faFail' | 'requestDenied' | 'firstTitle' | 'manyTitles' | 'wonStarting' | 'lostStarting' | 'roleDown' | 'unhappy' | 'surge' | 'valueUp' | 'valueDown' | 'slump' | 'rise' | 'core' | 'missRepeat' | 'demote' | 'returnLong' | 'runnerUp' | 'rebuild'
type Axis = 'loyalty' | 'pay' | 'rival'
const LOW = 0.1, MID = 0.25, HIGH = 0.5   // 변경 가능성 낮음·중간·높음
type Rule = { axis: Axis; from: string; to: string; p: number }
/** 사건이 성향을 한 칸 옮기는 규칙: 기존 유형 → 변경 유형 (그 사건이 일어났을 때 바뀔 확률) */
export const LEAN_RULES: Record<LeanEvent, Rule[]> = {
  release: [{ axis: 'loyalty', from: 'loyal', to: 'stay', p: HIGH }, { axis: 'loyalty', from: 'stay', to: 'neutral', p: HIGH }, { axis: 'pay', from: 'balanced', to: 'security', p: HIGH }],
  renewFail: [{ axis: 'loyalty', from: 'loyal', to: 'stay', p: MID }, { axis: 'loyalty', from: 'stay', to: 'neutral', p: MID }],
  trade: [{ axis: 'loyalty', from: 'loyal', to: 'stay', p: HIGH }, { axis: 'loyalty', from: 'stay', to: 'neutral', p: HIGH }],
  tenure: [{ axis: 'loyalty', from: 'neutral', to: 'stay', p: MID }, { axis: 'loyalty', from: 'stay', to: 'loyal', p: MID }],
  longDeal: [{ axis: 'loyalty', from: 'neutral', to: 'stay', p: LOW }, { axis: 'pay', from: 'security', to: 'balanced', p: LOW }],
  bigDeal: [{ axis: 'pay', from: 'money', to: 'balanced', p: MID }],
  title: [{ axis: 'pay', from: 'balanced', to: 'money', p: MID }, { axis: 'rival', from: 'mixed', to: 'title', p: MID }],
  longInjury: [{ axis: 'pay', from: 'money', to: 'security', p: MID }, { axis: 'pay', from: 'balanced', to: 'security', p: HIGH }],
  repeatInjury: [{ axis: 'pay', from: 'money', to: 'security', p: HIGH }],
  requestDenied: [{ axis: 'loyalty', from: 'loyal', to: 'stay', p: MID }, { axis: 'loyalty', from: 'stay', to: 'neutral', p: MID }],
  firstTitle: [{ axis: 'loyalty', from: 'neutral', to: 'stay', p: MID }, { axis: 'loyalty', from: 'stay', to: 'loyal', p: MID }, { axis: 'rival', from: 'title', to: 'mixed', p: MID }],
  manyTitles: [{ axis: 'rival', from: 'title', to: 'playing', p: MID }],
  wonStarting: [{ axis: 'rival', from: 'playing', to: 'mixed', p: MID }],
  lostStarting: [{ axis: 'rival', from: 'mixed', to: 'playing', p: HIGH }, { axis: 'rival', from: 'title', to: 'playing', p: MID }],
  roleDown: [{ axis: 'rival', from: 'mixed', to: 'playing', p: MID }],
  unhappy: [{ axis: 'loyalty', from: 'loyal', to: 'stay', p: MID }, { axis: 'loyalty', from: 'stay', to: 'neutral', p: MID }],
  surge: [{ axis: 'pay', from: 'balanced', to: 'money', p: MID }],
  valueUp: [{ axis: 'pay', from: 'security', to: 'money', p: LOW }],
  valueDown: [{ axis: 'pay', from: 'money', to: 'security', p: MID }],
  slump: [{ axis: 'pay', from: 'money', to: 'balanced', p: MID }],
  rise: [{ axis: 'rival', from: 'playing', to: 'title', p: MID }],
  core: [{ axis: 'loyalty', from: 'stay', to: 'loyal', p: MID }],
  missRepeat: [{ axis: 'rival', from: 'mixed', to: 'title', p: MID }],
  faFail: [{ axis: 'pay', from: 'money', to: 'security', p: HIGH }],
  demote: [{ axis: 'rival', from: 'mixed', to: 'playing', p: MID }],
  returnLong: [{ axis: 'rival', from: 'title', to: 'playing', p: MID }],
  runnerUp: [{ axis: 'rival', from: 'mixed', to: 'title', p: MID }],
  rebuild: [{ axis: 'rival', from: 'mixed', to: 'title', p: LOW }],
}

/** 사건이 AI 선수의 성향을 옮긴다. 축마다 한 해에 한 번만 바뀌고, 난수는 (시드·선수·사건·축·연도)의 해시라 결정적이다 */
export function leanEvent(world: World, id: string, ev: LeanEvent): void {
  const st = world.status[id]
  if (id === world.me.playerId || !st || !world.players[id]) return
  let cur: Leanings | null = null
  for (const r of LEAN_RULES[ev]) {
    cur ??= leaningsOf(world, id)
    if (cur[r.axis] !== r.from || st.lean?.at?.[r.axis] === world.year) continue
    if (createRng(hashSeed(world.seed, 'lean', id, ev, r.axis, world.year)).next() >= r.p) continue
    st.lean = { ...st.lean, [r.axis]: r.to, at: { ...st.lean?.at, [r.axis]: world.year } }
    cur = { ...cur, [r.axis]: r.to }
  }
}
export const leanEventAll = (world: World, ids: string[], ev: LeanEvent): void => { for (const id of ids) leanEvent(world, id, ev) }

/** 한 구단 메이저 선수 모두에게 */
export const leanEventTeam = (world: World, teamId: string, ev: LeanEvent): void => leanEventAll(world, world.clubs[clubKey(teamId, 'MLB')], ev)

/**
 * 해마다 한 번(계약 정산 전): 지금 소속 구단이 기록과 다르면 소속을 바꾸고 시작 연도를 올해로 한다.
 * 처음 보는 선수(새 월드, 옛 저장, 방금 들어온 선수)는 프로 경력 안에서 id로 정한 만큼 이미 있었던 것으로 친다.
 */
/** 장기 소속으로 보는 햇수 */
export const TENURE_YEARS = 6
export function trackTenure(world: World): void {
  for (const [key, ids] of Object.entries(world.clubs)) {
    const team = key.slice(0, key.indexOf(':'))
    for (const id of ids) {
      const st = world.status[id]
      if (!st) continue
      if (st.org === undefined) { st.org = team; st.orgSince = world.year - Math.floor(usOf(id).tenure * Math.min(st.proSeasons + 1, 9)) }
      else if (st.org !== team) { rememberTeam(world, id, st.org); st.org = team; st.orgSince = world.year }
      if (world.year - (st.orgSince ?? world.year) >= TENURE_YEARS) leanEvent(world, id, 'tenure')   // 한 구단에 오래 있었다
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

/** 새 계약이 성향에 주는 영향: 4년 이상이면 장기 계약, 퀄리파잉 오퍼 금액 이상이면 대형 계약 */
export function dealEvents(world: World, id: string, salaryK: number, years: number): void {
  if (years >= 4) leanEvent(world, id, 'longDeal')
  if (world.qoK > 0 && salaryK >= world.qoK) leanEvent(world, id, 'bigDeal')
}
