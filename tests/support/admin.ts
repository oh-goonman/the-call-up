import { chatOf, currentItem, openDay, resolveItem } from '../../src/career/agenda'
import { TOPICS } from '../../src/career/chat'
import { ruleDecisions as D } from '../../src/career/decisions'
import { concludeEvent, invitePending, joinEvent } from '../../src/career/event-day'
import { moveMe } from '../../src/career/offseason'
import type { World } from '../../src/career/world'
import { setRatings } from './career'

/** 아침 일정의 답할 것을 모두 답한다 */
export async function answerAll(w: World): Promise<void> {
  for (let i = 0; i < 30; i++) {
    const item = currentItem(w)
    if (!item || ['game', 'training', 'week'].includes(item.kind) || item.ref === 'invite') return
    if (item.kind === 'chat') resolveItem(w, item.id, TOPICS[chatOf(w, item)!.topic].options(w, chatOf(w, item)!)[0].id)
    else resolveItem(w, item.id, ['position', 'consent', 'trade'].includes(item.kind) ? 'no' : item.kind === 'choice' || item.kind === 'talk' ? 'later' : 'ok')
    await openDay(w, D)
  }
}

/** 맞바꿀 상대를 찾을 수 있는 평범한 선수 */
const average = (w: World) => setRatings(w, w.me.playerId, 40)
const toMlb = (w: World) => { if (w.me.level !== 'MLB') { delete w.status[w.me.playerId].optionAssignment; moveMe(w, 'AAA', true); moveMe(w, 'MLB') } }

/** 대회 초청이면 참가해서 끝까지 치른다 */
export function playInvite(w: World): void {
  if (!invitePending(w)) return
  joinEvent(w, true)
  concludeEvent(w)
  delete w.agenda
}

export type Case = [id: string, option: string, phase: 'offseason' | 'season', setup?: (w: World) => void, force?: boolean, week?: number]
export const CASES: Case[] = [
  ['promote', '', 'season'], ['demote', 'plain', 'season', toMlb], ['demote', 'consent', 'season', toMlb], ['dfa', '', 'season', toMlb],
  ['trade', 'plain', 'season', average], ['trade', 'veto', 'season', average],
  ['injury', 'minor', 'season'], ['injury', 'major', 'season'], ['injury', 'moderate', 'offseason'],
  ['recover', '', 'season', w => { w.status[w.me.playerId].injury = { name: '염좌', daysLeft: 20, spec: { name: '염좌', severity: 'minor', minDays: 5, maxDays: 30 } } }],
  ['fatigue', '95', 'season'], ['pressure', '4', 'season'], ['confidence', '-4', 'season'],
  ...['season', 'promoted', 'demoted', 'moved', 'waiver', 'injury', 'slump', 'manager'].map((r): Case => ['meeting', r, 'season']),
  ['interview', '1', 'season'], ['interview', '0', 'season'], ['controversy', '', 'season'], ['slump', '', 'season'],
  ['extension', '', 'season', undefined, true], ['extension', '', 'offseason', undefined, true, 2],
  ['freeAgent', '', 'season', undefined, true], ['freeAgent', '', 'offseason', undefined, true],
  ['option', 'player', 'offseason', undefined, false, 2], ['option', 'mutual', 'offseason', undefined, false, 2], ['option', 'club', 'offseason', undefined, false, 2],
  ['optout', 'major', 'offseason', undefined, false, 2], ['optout', 'minor', 'season'], ['qo', '', 'offseason', undefined, true, 2],
  ['afl', '', 'offseason', undefined, true], ['winter', 'dom', 'offseason', undefined, true], ['winter', 'ven', 'offseason', undefined, true],
  ['intl', 'wbc', 'offseason', undefined, true], ['intl', 'premier12', 'offseason', undefined, true],
  ['allstar', '', 'season', toMlb],
]


/** 만든 뒤에 있어야 할 상태. 어긋나면 이유를 돌려준다 */
export function outcome(w: World, id: string, option: string, before: World): string | null {
  const me = w.me, st = w.status[me.playerId], order = ['ROK', 'A', 'A+', 'AA', 'AAA', 'MLB']
  const moved = order.indexOf(me.level) - order.indexOf(before.me.level)
  const chat = (t: (topic: string) => boolean) => !!me.chats?.some(c => t(c.topic))
  const ok: Record<string, () => boolean> = {
    promote: () => moved === 1,
    demote: () => moved === -1 || !!me.pendingConsent,
    dfa: () => w.waivers.some(x => x.id === me.playerId),
    trade: () => me.teamId !== before.me.teamId || !!me.pendingTrade,
    injury: () => st.injury?.spec.severity === option,
    recover: () => st.injury?.daysLeft === 1,
    fatigue: () => st.fatigue === +option,
    pressure: () => (st.press ?? 0) === +option,
    confidence: () => (st.form ?? 0) === +option,
    meeting: () => chat(t => t.startsWith('debut.') || t === 'meet.team'),
    interview: () => chat(t => t === 'media.interview'),
    controversy: () => chat(t => t === 'media.controversy'),
    slump: () => chat(t => t.startsWith('slump.')),
    extension: () => me.talks.some(t => t.kind === 'extension'),
    freeAgent: () => !!me.freeAgent,
    option: () => (option === 'club' ? !me.choice && !me.freeAgent : me.choice?.kind === 'option'),
    optout: () => me.choice?.kind === (option === 'major' ? 'optout' : 'minorOptout'),
    qo: () => me.choice?.kind === 'qo',
    afl: () => !!w.afl?.rosters.flat().includes(me.playerId),
    winter: () => !!w.afl?.league && w.afl.rosters.flat().includes(me.playerId),
    intl: () => !!w.intl && Object.values(w.intl.rosters).flat().includes(me.playerId),
    allstar: () => !!w.allStars && [...w.allStars.AL, ...w.allStars.NL].includes(me.playerId),
  }
  return ok[id]?.() ? null : `${id} ${option}: 기대한 상태가 아닙니다`
}
