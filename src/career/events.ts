import type { NpcRole } from '../npc/state'
import type { RosterLine } from './roster-lines'

export type CareerEvent = { kind: 'injury' | 'recovered' | 'promotion' | 'demotion' | 'dfa' | 'trade' | 'allstar' | 'postseason' | 'phase' | 'positionOffer' | 'pitchOffer' | 'consent' | 'retired' | 'news' | 'npc' | 'offer' | 'usage' | 'chat'; chat?: string; roster?: RosterLine[]; title?: string; text: string; from?: NpcRole; veto?: true; other?: true; news?: string }

/** 방금 넣은 이벤트가 리그·구단의 일이라고 표시한다. 소식함에는 남고 하루 알림에서는 빠진다. */
export const notMine = (events: CareerEvent[]): void => { events[events.length - 1].other = true }

/** 빠르게 넘기기를 멈추게 하는 이벤트 종류. */
export const STOP_KINDS: CareerEvent['kind'][] = ['injury', 'promotion', 'demotion', 'dfa', 'trade', 'allstar', 'postseason', 'positionOffer', 'pitchOffer', 'consent', 'retired', 'phase', 'offer', 'usage']

export function stopEvent(events: CareerEvent[]): CareerEvent | null {
  return events.find(e => STOP_KINDS.includes(e.kind)) ?? null
}

/** 소식함에 남는 전환점 이벤트 */
export const isTurning = (kind: CareerEvent['kind']): boolean => ['promotion', 'demotion', 'dfa', 'trade', 'retired'].includes(kind)
