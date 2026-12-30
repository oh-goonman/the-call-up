import { futureMerit as merit } from './perf'
import { frontLens } from './lens'
import { createRng, hashSeed } from '../sim/rng'
import { teamDisplayName } from '../data/teams'
import { adjustTrust, npcOf } from '../npc/state'
import { agentPerks } from './agents'
import { clauseError, clausesOf, salaryFor } from './clauses'
import type { Decisions } from './decisions'
import { replaceable } from './freeagents'
import { marketValue, payrollRoom, salaryOf } from './market'
import { addSigningBonus } from './money'
import { serviceYears } from './roster'
import {
  AI_CONTRACT_MAX_YEARS, ARB_CAP_RATIO, ARB_FACTOR, ARB_FILING, ARB_MAX_K, ARB_MIN_SERVICE, CONTRACT_MAX_YEARS, FA_SIGN_MARGIN, FA_STAR_VALUE_K, MAX_AGE_FOR_YEARS,
  MIN_SALARY_K, NEG_AFFORD_FLOOR, NEG_BREAK_MAX, NEG_BREAK_ROUND, NEG_BREAK_SLOPE, NEG_COUNTER, NEG_NEED_BONUS, NEG_PUSH_RATIO,
  NEG_ROUNDS, NEG_TRUST_BREAK, NEG_TRUST_DIVISOR, NEG_TRUST_PUSH, QO_SIGN_DISCOUNT,
} from './rules'
import { addNews, type Talk, type Terms, type World } from './world'
import { clamp } from '../util'


/** 구단이 낼 수 있는 최대 조건. 화면에는 보여 주지 않는다. null = 영입할 뜻이나 예산이 없음(FA만). */
export function teamCap(world: World, teamId: string, kind: Talk['kind']): Terms | null {
  // 조정은 청문회 기준액에 묶이고 팀 예산과 무관하다
  if (kind === 'arbitration') return { salaryK: Math.max(MIN_SALARY_K, Math.round(arbFair(world) * ARB_CAP_RATIO)), years: 1 }
  const id = world.me.playerId, me = world.players[id]
  const w = replaceable(world, teamId, me.position, 'MLB')
  const view = frontLens(world, teamId) // 협상하는 구단의 눈
  const gap = w === null ? null : merit(world, id, undefined, view) - merit(world, w, undefined, view)
  if (kind === 'fa' && (gap === null || gap < -FA_SIGN_MARGIN)) return null
  const need = gap !== null && gap >= FA_SIGN_MARGIN ? NEG_NEED_BONUS : 0
  const trust = npcOf(world, 'front', teamId).trust
  const mv = marketValue(world, id)
  const qoFrom = world.status[id].qoFrom, forfeit = kind === 'fa' && qoFrom && qoFrom !== teamId ? QO_SIGN_DISCOUNT : 1
  const ask = Math.round(mv * (1 + need + (trust - 50) / NEG_TRUST_DIVISOR + agentPerks(world).cap))
  // 계약하면 비는 연봉: 조정·연장이거나 내가 이미 그 팀 40인이면 내 연봉, 아니면 밀려날 선수의 연봉
  const out = kind !== 'fa' || world.forty[teamId].includes(id) ? id : w
  let affordable = Math.floor(payrollRoom(world, teamId) + (out === null ? 0 : salaryOf(world, out)))
  if (kind !== 'fa') affordable = Math.max(salaryOf(world, id), affordable) // 예산을 넘긴 팀도 현재 연봉은 지킨다
  else if (affordable < mv * NEG_AFFORD_FLOOR) {
    if (!need || mv < FA_STAR_VALUE_K) return null
    affordable = Math.round(mv * NEG_AFFORD_FLOOR)
  }
  return {
    salaryK: Math.max(MIN_SALARY_K, Math.round(clamp(ask, MIN_SALARY_K, Math.max(MIN_SALARY_K, affordable)) * forfeit)),
    years: clamp(MAX_AGE_FOR_YEARS - me.age, 1, CONTRACT_MAX_YEARS),
  }
}

/** 규칙 역제안. round는 1~NEG_ROUNDS. */
export function counterAt(cap: Terms, round: number): Terms {
  return { salaryK: Math.max(MIN_SALARY_K, Math.round(cap.salaryK * NEG_COUNTER[round - 1])), years: Math.min(AI_CONTRACT_MAX_YEARS, cap.years) }
}

export const findTalk = (world: World, teamId: string): Talk | undefined => world.me.talks.find(t => t.teamId === teamId)

/** 팀당 협상은 하나. 열렸거나 final인 협상이 있거나 팀이 관심 없으면 null. */
export function openTalk(world: World, kind: Talk['kind'], teamId: string, deadlineWeek: number | null): Talk | null {
  const state = findTalk(world, teamId)?.state
  if (state === 'open' || state === 'final') return null
  const cap = teamCap(world, teamId, kind)
  if (!cap) return null
  const talk: Talk = { kind, teamId, round: 0, state: 'open', terms: counterAt(cap, 1), history: [], deadlineWeek }
  world.me.talks = [...world.me.talks.filter(t => t.teamId !== teamId), talk]
  return talk
}

export function sign(world: World, talk: Talk, terms: Terms, how: string): void {
  talk.terms = { ...terms }
  talk.state = 'agreed'
  const id = world.me.playerId
  // 올해 정산(비시즌 1주차) 전에 맺은 연장은 곧 1년이 깎이므로 더해 둔다
  const unsettled = talk.kind === 'extension' && (world.phase !== 'offseason' || world.offseasonWeek <= 1)
  // 시즌 중이면 올해 수입은 옛 연봉 기준(비시즌에는 이미 지급이 끝났다)
  if (unsettled && world.phase !== 'offseason')
    world.me.seasonContract ??= { yearsLeft: 1, ...world.status[id].contract, salaryK: salaryOf(world, id) }
  const { optOutAfter, ...clauses } = clausesOf(terms)
  world.status[id].contract = {
    ...clauses, salaryK: terms.salaryK, yearsLeft: terms.years + (unsettled ? 1 : 0),
    ...(optOutAfter ? { optOutAt: terms.years - optOutAfter } : {}),
  }
  // 새 계약을 지난 거부 선택으로 버리지 못하게
  if (world.me.choice?.kind === 'outright' || world.me.choice?.kind === 'minorOptout' || world.me.choice?.kind === 'minorFA') world.me.choice = null
  addSigningBonus(world, terms)
  addNews(world, `${teamDisplayName(talk.teamId, 'MLB')}와 ${how}: 연봉 ${Math.round(terms.salaryK / 10)}만 달러에 ${terms.years}년 계약했습니다`, 'transfer', true,
    { tag: talk.kind === 'fa' ? 'FA 계약' : talk.kind === 'extension' ? '연장 계약' : '연봉 조정', bio: `${teamDisplayName(talk.teamId,
    'MLB')}와 ${talk.kind === 'fa' ? 'FA 계약' : talk.kind === 'extension' ? '연장 계약' : '연봉 조정 계약'} (${terms.years}년, 연 ${Math.round(terms.salaryK / 10)}만 달러)` })
}

/** 내 요구를 한 번 낸다. 합의·결렬은 규칙이 정하고, decisions는 한도 안의 역제안과 대사만 정한다. */
export async function offerTerms(world: World, teamId: string, demand: Terms, decisions: Decisions, opts?: { hold?: boolean }): Promise<'agreed' | 'counter' | 'broken'> {
  const talk = findTalk(world, teamId)
  if (!talk || talk.state !== 'open' || world.me.retired) throw new Error(`진행 중인 협상이 없습니다: ${teamId}`)
  const { salaryK, years } = demand
  if (!Number.isInteger(salaryK) || salaryK < MIN_SALARY_K || !Number.isInteger(years) || years < 1 || years > CONTRACT_MAX_YEARS)
    throw new Error(`요구 조건이 잘못되었습니다: ${salaryK}, ${years}`)
  let clauses = clausesOf(demand)
  if (talk.kind === 'arbitration' && Object.keys(clauses).length) throw new Error('연봉 조정에서는 조항을 요구할 수 없습니다')
  const bad = clauseError(demand)
  if (bad) throw new Error(bad)
  const mine: Terms = { ...clauses, salaryK, years }
  const cap = teamCap(world, teamId, talk.kind)
  const round = ++talk.round
  talk.history.push({ by: 'me', terms: mine, line: '' })

  const reply = (terms: Terms, line: string) => talk.history.push({ by: 'team', terms: { ...terms }, line })
  const agree = (): 'agreed' => {
    reply(mine, '좋습니다. 그 조건으로 합시다.')
    // FA는 팀 선택과 이적이 따로, hold(에이전트 위임)는 내가 수락해야 계약
    if (talk.kind === 'fa' || opts?.hold) { talk.terms = { ...mine }; talk.state = 'final' }
    else sign(world, talk, mine, '합의')
    return 'agreed'
  }
  const fail = (): 'agreed' | 'broken' => {
    adjustTrust(world, 'front', NEG_TRUST_BREAK * (1 - agentPerks(world).trustOff), teamId)
    reply(talk.terms, '협상은 여기까지입니다.')
    if (talk.kind !== 'arbitration') { talk.state = 'failed'; return 'broken' }
    sign(world, talk, hearing(world, mine), '연봉 조정 청문회')
    return 'agreed'
  }
  if (!cap) return fail() // 협상 중에 팀이 관심을 잃음(FA)

  // 조항 값만큼 연봉 한도를 낮춘다. 최저 연봉도 안 남으면 조항을 받지 않는다(합의 불가, 조항 없는 역제안)
  let capS = salaryFor(world, cap.salaryK, mine)
  const refused = capS < MIN_SALARY_K
  if (refused) { clauses = {}; capS = cap.salaryK }
  const capped: Terms = { salaryK: capS, years: cap.years }

  const pushed = salaryK > capS * NEG_PUSH_RATIO
  const keep = <T extends 'agreed' | 'counter'>(r: T): T => {
    if (pushed) adjustTrust(world, 'front', NEG_TRUST_PUSH * (1 - agentPerks(world).trustOff), teamId)
    return r
  }
  const within = !refused && salaryK <= capS && years <= cap.years
  const floor = counterAt(capped, round)
  if (!refused && salaryK <= floor.salaryK && years <= floor.years) return keep(agree())
  if (!within) {
    const p = clamp(((salaryK / capS - 1) * NEG_BREAK_SLOPE + NEG_BREAK_ROUND * (round - 1)) * agentPerks(world).breakMult, 0, NEG_BREAK_MAX)
    if (createRng(hashSeed(world.seed, 'talk', world.year, teamId, talk.kind, round)).next() < p) return fail()
  }
  if (round >= NEG_ROUNDS) return within ? keep(agree()) : fail()

  const a = await decisions.negotiate({
    teamId, kind: talk.kind, round, demand: mine, cap: capped, trust: npcOf(world, 'front', teamId).trust,
  })
  if (a.action === 'accept' && within) return keep(agree())
  const fit = (x: number, lo: number, hi: number, rule: number) => (Number.isFinite(x) ? clamp(Math.round(x), lo, hi) : rule)
  const counterYears = fit(a.years, 1, cap.years, floor.years)
  let kept = { ...clauses }
  if (kept.optOutAfter !== undefined && kept.optOutAfter >= counterYears) delete kept.optOutAfter
  // 연수가 줄면 같은 조항도 연 가치가 커지므로 역제안 연수로 한도를 다시 잰다
  let room = salaryFor(world, cap.salaryK, { ...kept, salaryK: 0, years: counterYears })
  if (room < MIN_SALARY_K) { kept = {}; room = cap.salaryK }
  // 조항·연수가 요구와 달라지면 한도도 달라지므로 연봉 범위는 room에서 잡는다
  const low = counterAt({ salaryK: room, years: counterYears }, round).salaryK
  const counter: Terms = {
    ...kept,
    salaryK: fit(a.salaryK, low, room, low),
    years: counterYears,
  }
  // 옵션 연도 연봉은 계약 연봉을 따른다: 결렬을 부른 높은 요구액이 옵션에 남지 않게
  if (counter.option) counter.option = { ...counter.option, salaryK: counter.salaryK }
  if (!refused && counter.salaryK >= salaryK && counter.years === years) return keep(agree())
  talk.terms = counter
  reply(counter, a.line)
  return keep('counter')
}

/** 팀의 현재 제시를 받아들인다(조정·연장). */
export function acceptTalk(world: World, teamId: string): void {
  const talk = findTalk(world, teamId)
  if (!talk || talk.kind === 'fa' || (talk.state !== 'open' && talk.state !== 'final') || world.me.retired)
    throw new Error(`받아들일 제시가 없습니다: ${teamId}`)
  sign(world, talk, talk.terms, '합의')
}

/** 조정 기준액: 서비스 연차별 시장 가치 비율, 현재 연봉 이상. */
export function arbFair(world: World): number {
  const id = world.me.playerId
  const factor = ARB_FACTOR[clamp(serviceYears(world.status[id]) - ARB_MIN_SERVICE, 0, ARB_FACTOR.length - 1)]
  return Math.max(salaryOf(world, id), Math.min(ARB_MAX_K, Math.round(marketValue(world, id) * factor)))
}

/** 구단 제출액. */
export const arbFiling = (world: World): number => Math.max(MIN_SALARY_K, Math.round(arbFair(world) * ARB_FILING))

/** 연봉 조정 청문회: 구단 제출액과 내 요구 중 기준액에 가까운 쪽. */
export function hearing(world: World, demand: Terms): Terms {
  const fair = arbFair(world), filing = arbFiling(world)
  return { salaryK: Math.abs(demand.salaryK - fair) < Math.abs(filing - fair) ? demand.salaryK : filing, years: 1 }
}
