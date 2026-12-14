import type { NpcRole } from '../npc/state'
import type { RosterLine } from './roster-lines'

export type CareerEvent = { kind: 'injury' | 'recovered' | 'promotion' | 'demotion' | 'dfa' | 'trade' | 'allstar' | 'postseason' | 'phase' | 'award' | 'positionOffer' | 'consent' | 'retired' | 'news' | 'npc' | 'offer' | 'usage' | 'chat'; chat?: string; roster?: RosterLine[]; title?: string; text: string; from?: NpcRole; veto?: true }

/** 빠르게 넘기기를 멈추게 하는 이벤트 종류. */
export const STOP_KINDS: CareerEvent['kind'][] = ['injury', 'promotion', 'demotion', 'dfa', 'trade', 'allstar', 'postseason', 'positionOffer', 'consent', 'retired', 'phase', 'offer', 'usage']

export function stopEvent(events: CareerEvent[]): CareerEvent | null {
  return events.find(e => STOP_KINDS.includes(e.kind)) ?? null
}

/** 소식함에 남는 전환점 이벤트 */
export const isTurning = (kind: CareerEvent['kind']): boolean => ['promotion', 'demotion', 'dfa', 'trade', 'retired'].includes(kind)
