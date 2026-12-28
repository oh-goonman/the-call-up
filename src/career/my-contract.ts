import { resignPlayer, welcomePlayer } from './club-news'
import { futureMerit as merit } from './perf'
import { renewMinorContract } from './minor-contract'
import { MINOR_LEVEL_SALARY_K } from './rules'
import { createRng, hashSeed } from '../sim/rng'
import { TEAMS } from '../data/teams'
import { agentPerks, marketEstimate } from './agents'
import { absDay } from './form'
import type { Decisions } from './decisions'
import type { CareerEvent } from './events'
import { LEVEL_MEAN } from './generate'
import { replaceable } from './freeagents'
import { marketValue, salaryOf } from './market'
import { settleQo } from './qo'
import { arbFair, arbFiling, counterAt, hearing, offerTerms, openTalk, sign, teamCap } from './negotiation'
import { moveMe } from './offseason'
import { addToForty, removeFromForty, serviceYears, swapPlayers } from './roster'
import { AGENT_ASK, ARB_MIN_SERVICE, FA_OFFERS_MAX, FA_REPLY_DAYS, FA_RETIRE_AGE, MIN_SALARY_K, MINOR_OFFER_MARGIN, MINOR_OFFERS, OFFSEASON } from './rules'
import { addNews, clubKey, type Talk, type World } from './world'

/** 서비스 3~5년 만료: 구단 제출액을 첫 제시로 하는 연봉 조정. */
export function openArbitration(world: World): Talk | null {
  if (world.me.retired) return null
  const talk = openTalk(world, 'arbitration', world.me.teamId, OFFSEASON.camp)
  if (talk) talk.terms = { years: 1, salaryK: arbFiling(world) }
  return talk
}

/** 비시즌 4주차의 구단 연장 제안. 이번 비시즌에 조정이나 FA 협상을 했으면 하지 않는다. */
export function offerExtension(world: World): Talk | null {
  const id = world.me.playerId, st = world.status[id]
  if (world.me.retired || st.contract?.yearsLeft !== 1 || serviceYears(st) < ARB_MIN_SERVICE) return null
  if (world.me.strategy === 'market' || world.me.freeAgent || marketValue(world, id) < salaryOf(world, id) || world.me.talks.some(t => t.kind !== 'extension')) return null
  return openTalk(world, 'extension', world.me.teamId, OFFSEASON.camp)
}

export function requestExtension(world: World): { ok: boolean; reason?: string } {
  const st = world.status[world.me.playerId]
  const no = (reason: string) => ({ ok: false, reason })
  if (world.me.retired || world.me.freeAgent || world.phase !== 'season') return no('정규시즌 중에만 연장을 요청할 수 있습니다')
  if (world.me.extensionAsked === world.year) return no('올해는 이미 연장을 요청했습니다')
  if (serviceYears(st) < ARB_MIN_SERVICE) return no(`서비스 ${ARB_MIN_SERVICE}년부터 요청할 수 있습니다`)
  if (!st.contract || st.contract.yearsLeft > 2) return no('계약이 2년 이하로 남았을 때 요청할 수 있습니다')
  if (!openTalk(world, 'extension', world.me.teamId, null)) return no('이미 진행 중인 협상이 있습니다')
  world.me.extensionAsked = world.year
  return { ok: true }
}

/** 에이전트가 라운드별 요구를 대신 낸다. 합의해도 final로 두고, 조정 결렬은 직접 협상처럼 바로 청문회다. */
export async function delegate(world: World, teamId: string, decisions: Decisions): Promise<void> {
  const talk = world.me.talks.find(t => t.teamId === teamId)
  if (!talk || talk.state !== 'open') throw new Error(`진행 중인 협상이 없습니다: ${teamId}`)
  talk.delegated = true
  const { lo, hi } = marketEstimate(world)
  // 조정 한도는 시장 가치가 아니라 청문회 기준액에 묶이므로 추정치를 그 비율로 옮긴다
  const scale = talk.kind === 'arbitration' ? arbFair(world) / marketValue(world, world.me.playerId) : 1
  const mid = (lo + hi) / 2 * scale
  let result
  do {
    const salaryK = Math.max(MIN_SALARY_K, talk.terms.salaryK, Math.round(mid * AGENT_ASK[talk.round])) // 팀 제시보다 낮게는 안 부른다
    result = await offerTerms(world, teamId, { salaryK, years: talk.terms.years }, decisions, { hold: true })
  } while (result === 'counter')
}

function arbitrate(world: World, talk: Talk): void {
  sign(world, talk, hearing(world, { years: 1, salaryK: arbFair(world) }), '연봉 조정 청문회')
}

/** 제시를 거절한다. 조정은 거절해도 계약해야 하므로 바로 청문회로 간다. */
export function rejectTalk(world: World, teamId: string): void {
  const talk = world.me.talks.find(t => t.teamId === teamId)
  if (!talk || (talk.state !== 'open' && talk.state !== 'final') || world.me.retired) throw new Error(`거절할 제시가 없습니다: ${teamId}`)
  if (talk.kind === 'arbitration') arbitrate(world, talk)
  else {
    if (talk.kind === 'fa') (world.me.faRejected ??= []).push(teamId)
    world.me.talks = world.me.talks.filter(t => t !== talk)
  }
}

/** 마감이 week 이하인 협상을 처리한다. 시즌 중 요청(마감 없음)은 비시즌 1주차에 닫는다. 합의한 협상은 남긴다. */
export function closeTalks(world: World, week: number): CareerEvent[] {
  const events: CareerEvent[] = []
  world.me.talks = world.me.talks.filter(talk => {
    if (talk.state === 'agreed' || (talk.deadlineWeek ?? 1) > week) return true
    // FA의 마지막 제안(마감이 마지막 주)은 만료시키지 않고 settleFreeAgent가 고른다
    if (talk.kind === 'fa' && week >= OFFSEASON.weeks - 1 && isFreeAgent(world)) return true
    if (talk.kind === 'arbitration') {
      arbitrate(world, talk)
      events.push({ kind: 'news', text: world.news[world.news.length - 1].text })
      return true
    }
    if (talk.state !== 'failed') {
      const text = '계약 제안이 만료되었습니다'
      addNews(world, text, 'transfer', false, { tag: '계약 제안' }); events.push({ kind: 'news', text })
    }
    return false
  })
  return events
}

/** 트레이드·웨이버 청구 뒤: 계약이 따라가므로 조정·연장 협상도 새 팀으로 옮긴다. */
export function retarget(world: World): void {
  const moved = world.me.talks.filter(t => t.kind !== 'fa')
  if (!moved.length) return
  for (const t of moved) {
    if (t.teamId === world.me.teamId) continue
    t.teamId = world.me.teamId
    // 답하기 전의 조정 제시는 구단 제출액 그대로
    if (t.state === 'open' && !(t.kind === 'arbitration' && t.round === 0)) t.terms = counterAt(teamCap(world, t.teamId, t.kind)!, Math.max(1, t.round))
  }
  world.me.talks = world.me.talks.filter(t => t.kind !== 'fa' || t.teamId !== world.me.teamId)
}

export const isFreeAgent = (world: World): boolean => world.me.freeAgent && !world.me.retired

/** 서명할 수 있는 FA 제안. */
export const faOffers = (world: World): Talk[] => world.me.talks.filter(t => t.kind === 'fa' && (t.state === 'open' || t.state === 'final'))

/** 내가 거절했거나 협상이 깨진 구단은 다시 제안하지 않는다. */
const refused = (world: World, teamId: string): boolean => !!world.me.faRejected?.includes(teamId)
  || world.me.talks.some(t => t.kind === 'fa' && t.teamId === teamId && t.state === 'failed')

/** MLB 제안을 보낼 팀이 없는 선수에게 오는 마이너 계약 제안. */
function minorOffers(world: World, deadline: (teamId: string) => number | null): Talk[] {
  const p = world.players[world.me.playerId]
  if (p.age >= FA_RETIRE_AGE || merit(world, p.id) < LEVEL_MEAN.AAA - MINOR_OFFER_MARGIN) return []
  const key = (t: string) => hashSeed(world.seed, 'minorOffer', world.year, t)
  const talks = TEAMS.map(t => t.id).filter(t => !refused(world, t)).sort((a, b) => key(a) - key(b) || (a < b ? -1 : 1)).slice(0, MINOR_OFFERS)
    .map((teamId): Talk => {
      const chance = Math.max(0.1, Math.min(0.8, 0.35 + (26 - p.age) * 0.035 + (merit(world, p.id) - LEVEL_MEAN.AAA) * 0.025))
      const years = createRng(hashSeed(world.seed, 'minorOfferYears', world.year, p.id, teamId)).next() < chance ? 2 : 1
      return { kind: 'fa', teamId, round: 0, state: 'final', terms: { years, salaryK: MINOR_LEVEL_SALARY_K.AAA, minor: true }, history: [], deadlineWeek: deadline(teamId) }
    })
  world.me.talks = [...world.me.talks.filter(t => !talks.some(m => m.teamId === t.teamId)), ...talks]
  return talks
}

/** 관심 있는 구단 중 한도가 높은 FA_OFFERS_MAX곳(에이전트 단계만큼 더)이 제안하고, MLB 제안이 없으면 마이너 제안. 비시즌 밖에서는 마감이 없고, 비시즌은 마감을 안 주면 OFFSEASON.faDue 중 하나(적어도 2주 뒤). */
export function openFreeAgency(world: World, deadline?: number): Talk[] {
  const due = (teamId: string) => world.phase !== 'offseason' ? null
    : deadline ?? Math.min(OFFSEASON.weeks - 1, Math.max(world.offseasonWeek + 2, OFFSEASON.faDue[createRng(hashSeed(world.seed, 'faDeadline', world.year, teamId)).next() < 0.5 ? 0 : 1]))
  const mlb = TEAMS.map(t => ({ id: t.id, cap: teamCap(world, t.id, 'fa') }))
    .filter(x => x.cap !== null && !refused(world, x.id))
    .sort((a, b) => b.cap!.salaryK - a.cap!.salaryK || (a.id < b.id ? -1 : 1))
    .slice(0, FA_OFFERS_MAX + agentPerks(world).faOffers)
    .flatMap(x => openTalk(world, 'fa', x.id, due(x.id)) ?? [])
  const opened = faOffers(world).some(t => !t.terms.minor) ? mlb : minorOffers(world, due)
  if (world.phase !== 'offseason') for (const t of opened) t.deadlineDay = absDay(world) + FA_REPLY_DAYS
  return opened
}

/** 시즌 중 FA가 오늘 안에 답해야 하는지. 아니면 소속팀 없이 하루를 넘길 수 있다. */
export const mustDecide = (world: World): boolean => isFreeAgent(world) && world.phase !== 'offseason'
  && faOffers(world).some(t => t.deadlineDay === undefined || t.deadlineDay <= absDay(world))

/** 내 포지션이 없는 클럽에서 내보낼 야수: 같은 포지션에 동료가 있는 선수를 먼저, 그중 평가(merit) 최저(동률 id). */
function weakestHitter(world: World, club: string, skip: Set<string>): string | undefined {
  const hitters = world.clubs[club].filter(x => x !== world.me.playerId && !skip.has(x) && world.players[x].position !== 'P' && world.status[x].il === null && !world.status[x].rule5)
  const lone = (x: string) => Number(!hitters.some(y => y !== x && world.players[y].position === world.players[x].position))
  const ov = (x: string) => merit(world, x)
  return hitters.sort((a, b) => lone(a) - lone(b) || ov(a) - ov(b) || (a < b ? -1 : 1))[0]
}

/** FA 제안(열림·합의)의 조건으로 그 팀과 계약하고, 다른 팀이면 옮긴다. */
export function signWith(world: World, teamId: string): void {
  const talk = world.me.talks.find(t => t.kind === 'fa' && t.teamId === teamId)
  if (!talk || (talk.state !== 'open' && talk.state !== 'final') || !isFreeAgent(world)) throw new Error(`계약할 제시가 없습니다: ${teamId}`)
  const me = world.me, id = me.playerId, minor = !!talk.terms.minor, from = me.teamId
  // 마이너 계약: 40인에서 빠져 AAA에서 새 팀 AAA 선수와 맞바꾼다
  if (minor) {
    removeFromForty(world, me.teamId, id)
    if (me.level !== 'AAA') moveMe(world, 'AAA', true)
  }
  if (teamId !== me.teamId) {
    const waived = new Set(world.waivers.map(w => w.id)) // 웨이버 대기 선수는 옮기지 않는다
    const same = replaceable(world, teamId, world.players[id].position, me.level, waived)
    const out = same ?? weakestHitter(world, clubKey(teamId, me.level), waived)
    if (!out) throw new Error(`맞바꿀 선수가 없습니다: ${teamId}`)
    swapPlayers(world, id, out, same === null)
  }
  settleQo(world, id, teamId, talk.terms.salaryK * talk.terms.years)
  if (me.choice?.kind === 'qo') me.choice = null // 서명했으면 남은 오퍼는 없던 일
  delete world.status[id].rule5 // 새 계약에는 룰5 의무가 없다
  if (minor) removeFromForty(world, teamId, id) // 상대가 40인이었으면 교환이 나를 40인에 넣는다
  else addToForty(world, teamId, id)
  me.freeAgent = false; me.pendingConsent = null; me.pendingOffer = null
  if (world.phase !== 'offseason') me.seasonContract = null // 시즌 중 FA: 버린 계약은 무효, 새 계약이 올해 지급된다
  me.talks = me.talks.filter(t => t.kind !== 'fa' || t === talk)
  sign(world, talk, talk.terms, 'FA 계약')
  if (minor) { world.status[id].contract!.minor = true; renewMinorContract(world, id, talk.terms.years) }
  if (me.teamId !== from) welcomePlayer(world, id, 'FA'); else if (!minor) resignPlayer(world, id)   // 구단 기사
  // 소속팀 없이 만든 아침 일정은 버리고 새 팀 기준으로 다시 만든다
  if (world.phase !== 'offseason' && world.agenda?.stage === 'morning') delete world.agenda
}

/** 내 포지션 선수를 영입한 팀은 열어 둔 제안을 거둔다. */
export function withdrawOffers(world: World, signed: { teamId: string; id: string }[]): void {
  const pos = world.players[world.me.playerId].position
  const full = new Set(signed.filter(x => world.players[x.id]?.position === pos).map(x => x.teamId))
  world.me.talks = world.me.talks.filter(t => !(t.kind === 'fa' && t.state === 'open' && full.has(t.teamId)))
}
