import type { CareerEvent } from './events'
import { marketValue, salaryOf } from './market'
import { arbFair, arbFiling, counterAt, hearing, openTalk, sign, teamCap } from './negotiation'
import { serviceYears } from './roster'
import { ARB_MIN_SERVICE } from './rules'
import { addNews, type Talk, type World } from './world'

/** 서비스 3~5년 만료: 구단 제출액을 첫 제시로 하는 연봉 조정. */
export function openArbitration(world: World): Talk | null {
  if (world.me.retired) return null
  const talk = openTalk(world, 'arbitration', world.me.teamId, 3)
  if (talk) talk.terms = { years: 1, salaryK: arbFiling(world) }
  return talk
}

/** 비시즌 4주차의 구단 연장 제안. 이번 비시즌에 조정을 했으면 하지 않는다. */
export function offerExtension(world: World): Talk | null {
  const id = world.me.playerId, st = world.status[id]
  if (world.me.retired || st.contract?.yearsLeft !== 1 || serviceYears(st) < ARB_MIN_SERVICE) return null
  if (marketValue(world, id) < salaryOf(world, id) || world.me.talks.some(t => t.kind === 'arbitration')) return null
  return openTalk(world, 'extension', world.me.teamId, 5)
}

export function requestExtension(world: World): { ok: boolean; reason?: string } {
  const st = world.status[world.me.playerId]
  const no = (reason: string) => ({ ok: false, reason })
  if (world.me.retired || world.phase !== 'season') return no('정규시즌 중에만 연장을 요청할 수 있습니다')
  if (world.me.extensionAsked === world.year) return no('올해는 이미 연장을 요청했습니다')
  if (serviceYears(st) < ARB_MIN_SERVICE) return no(`서비스 ${ARB_MIN_SERVICE}년부터 요청할 수 있습니다`)
  if (!st.contract || st.contract.yearsLeft > 2) return no('계약이 2년 이하로 남았을 때 요청할 수 있습니다')
  if (!openTalk(world, 'extension', world.me.teamId, null)) return no('이미 진행 중인 협상이 있습니다')
  world.me.extensionAsked = world.year
  return { ok: true }
}

function arbitrate(world: World, talk: Talk): void {
  sign(world, talk, hearing(world, talk, { years: 1, salaryK: arbFair(world) }), '연봉 조정 청문회')
}

/** 제시를 거절한다. 조정은 거절해도 계약해야 하므로 바로 청문회로 간다. */
export function rejectTalk(world: World, teamId: string): void {
  const talk = world.me.talks.find(t => t.teamId === teamId)
  if (!talk || (talk.state !== 'open' && talk.state !== 'final') || world.me.retired) throw new Error(`거절할 제시가 없습니다: ${teamId}`)
  if (talk.kind === 'arbitration') arbitrate(world, talk)
  else world.me.talks = world.me.talks.filter(t => t !== talk)
}

/** 마감이 week 이하인 협상을 처리한다. 시즌 중 요청(마감 없음)은 비시즌 1주차에 닫는다. 합의한 협상은 남긴다. */
export function closeTalks(world: World, week: number): CareerEvent[] {
  const events: CareerEvent[] = []
  world.me.talks = world.me.talks.filter(talk => {
    if (talk.state === 'agreed' || (talk.deadlineWeek ?? 1) > week) return true
    if (talk.kind === 'arbitration') {
      arbitrate(world, talk)
      events.push({ kind: 'news', text: world.news[world.news.length - 1].text })
      return true
    }
    if (talk.state !== 'failed') {
      const text = '계약 제안이 만료되었습니다'
      addNews(world, text); events.push({ kind: 'news', text })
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
    if (t.state === 'open') t.terms = counterAt(teamCap(world, t.teamId, t.kind)!, Math.max(1, t.round))
  }
  world.me.talks = world.me.talks.filter(t => t.kind !== 'fa' || t.teamId !== world.me.teamId)
}
