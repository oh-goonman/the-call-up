import { teamDisplayName, TEAMS } from '../data/teams'
import { createRng, hashSeed } from '../sim/rng'
import { isCore, resignPlayer } from './club-news'
import { dealEvents, leaningsOf, type Loyalty, type PayPref } from './leanings'
import { marketValue, payrollRoom, salaryOf } from './market'
import { dealText, refsOf } from './news'
import { serviceYears } from './roster'
import { addNews, clubKey, type World } from './world'

/**
 * AI 구단의 연장 계약. 스프링캠프 시작 주에 구단마다 메이저 핵심 선수 가운데 계약 끝이 다가오는 선수와 다년 계약을 시도한다.
 * - 젊은 핵심(서비스 1~4년, 27세 이하): 연봉 조정과 FA 연차를 미리 사들이는 장기 계약. 시장 가치보다 싸게
 * - 마지막 해(서비스 5년 이상, 계약 1년 남음, 33세 이하): FA가 되기 전에 붙잡는 계약
 * 선수는 이적 성향(충성·계약)에 따라 받아들이고, 구단은 연봉 여유 안에서만 제시한다. 내 선수는 따로(my-contract의 연장 제안)다.
 */
export const EXTENSION = {
  core: 8,             // 구단 메이저 능력 상위 몇 명이 대상인가
  perTeam: 2,          // 한 해 구단마다 최대 몇 건
  young: { minSvc: 1, maxSvc: 4, maxAge: 27, endAge: 32, years: [4, 8] as const, discount: 0.85 },
  walk: { minSvc: 5, maxAge: 33, endAge: 35, years: [2, 5] as const, discount: 0.95 },
  accept: 0.5,         // 기본 수락 확률
  loyalty: { loyal: 0.25, stay: 0.1, neutral: -0.1 } as Record<Loyalty, number>,
  pay: { security: 0.15, balanced: 0, money: -0.15 } as Record<PayPref, number>,
}

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.max(lo, Math.min(hi, v))

/** 연장 조건(연수·연평균). 대상이 아니면 null */
export function extensionTerms(world: World, id: string): { years: number; salaryK: number } | null {
  const st = world.status[id], p = world.players[id], svc = serviceYears(st)
  if (!st.contract || st.contract.minor) return null
  const { young, walk } = EXTENSION
  const kind = svc >= young.minSvc && svc <= young.maxSvc && p.age <= young.maxAge ? young
    : svc >= walk.minSvc && st.contract.yearsLeft === 1 && p.age <= walk.maxAge ? walk : null
  if (!kind) return null
  return { years: clamp(kind.endAge - p.age, kind.years), salaryK: Math.round(marketValue(world, id) * kind.discount) }
}

/** 스프링캠프 시작 주: AI 구단의 연장 계약. 맺은 선수 id를 돌려준다 */
export function aiExtensions(world: World): string[] {
  const done: string[] = []
  for (const t of TEAMS) {
    let n = 0
    const mlb = world.clubs[clubKey(t.id, 'MLB')]
    const cands = mlb.filter(id => id !== world.me.playerId && world.forty[t.id].includes(id) && isCore(world, t.id, id, EXTENSION.core))
      .sort((a, b) => marketValue(world, b) - marketValue(world, a) || (a < b ? -1 : 1))
    for (const id of cands) {
      if (n >= EXTENSION.perTeam) break
      const terms = extensionTerms(world, id)
      if (!terms || terms.salaryK - salaryOf(world, id) > payrollRoom(world, t.id)) continue
      const lean = leaningsOf(world, id)
      if (createRng(hashSeed(world.seed, 'extension', id, world.year)).next() >= EXTENSION.accept + EXTENSION.loyalty[lean.loyalty] + EXTENSION.pay[lean.pay]) continue
      world.status[id].contract = { salaryK: terms.salaryK, yearsLeft: terms.years }
      dealEvents(world, id, terms.salaryK, terms.years)
      addNews(world, `연장 계약: ${teamDisplayName(t.id, 'MLB')} — ${world.players[id].name} (${dealText(terms.years, world.status[id].contract!)})`, 'transfer', false,
        { tag: '연장 계약', refs: refsOf(world, [id]) })
      if (t.id === world.me.teamId) resignPlayer(world, id)
      done.push(id); n++
    }
  }
  return done
}
