import { LEVELS, type Level } from '../data/teams'
import type { NpcRole } from '../npc/state'
import type { Player, Position } from '../sim/types'
import { TOPICS, type TopicId } from './chat'
import { LEVEL_MEAN } from './generate'
import type { ManagerCall } from './lineup'
import { counterAt } from './negotiation'
import { overall } from './overall'
import { POSITION_KO } from './rules'
import type { PositionCandidate } from './positions'
import { midpointDays } from './status'
import type { InjurySpec, Rating, Talk, Terms } from './world'

export const RATING_KO: Record<Rating, string> = {
  contact: '컨택', power: '파워', eye: '선구안', speed: '주력', fielding: '수비', arm: '송구',
  velocity: '구속', stuff: '구위', movement: '무브먼트', control: '제구', stamina: '체력',
}

type BatterBrief = { id: string; name: string; position: Position; bats: 'R' | 'L' | 'S'; contact: number; power: number; eye: number; speed: number; value: number }
type PitcherBrief = { id: string; name: string; velocity: number; stuff: number; movement: number; control: number; stamina: number }
export type LineupCtx = {
  order: BatterBrief[]; myId: string
  bench: (BatterBrief & { canPlay: Position[] })[]
  starters: PitcherBrief[]; starterId: string; relievers: PitcherBrief[]
  npcTeam?: string // 대표팀 감독에게 물을 때(intl-<국적>)
}
export type FrontContext = { player: Player; level: Level; perfBonus: number; age: number; canTrade: boolean }
export type NegotiateCtx = { teamId: string; kind: Talk['kind']; round: number; demand: Terms; cap: Terms; trust: number }
/** NPC가 맡는 결정. 계획 3에서 LLM 구현이 같은 인터페이스로 들어오고, 실패하면 ruleDecisions로 돌아간다. */
export type Decisions = {
  medical(ctx: { injury: InjurySpec; fatigue: number }): Promise<{ recoveryDays: number; line: string }>
  coachAdvice(ctx: { player: Player; weakest: Rating[] }): Promise<{ rating: Rating; line: string }>
  front(ctx: FrontContext): Promise<{ move: 'promote' | 'demote' | 'hold' | 'trade'; line: string }>
  positionAdvice(ctx: { player: Player; candidates: PositionCandidate[] }): Promise<{ pick: PositionCandidate | null; line: string }>
  lineup(ctx: LineupCtx): Promise<ManagerCall & { line: string }>
  media(ctx: { tone: 'great' | 'bad'; summary: string }): Promise<{ line: string; popularityDelta: number }>
  negotiate(ctx: NegotiateCtx): Promise<{ action: 'accept' | 'counter'; salaryK: number; years: number; line: string }>
  agentView(ctx: { lo: number; hi: number }): Promise<{ line: string }>
  talk(ctx: { role: NpcRole; topic: string; facts: string; options: string[] }): Promise<{ line: string }>
}

const EPS = 1e-9

/** 정보를 전하는 대사는 고정 틀이다. LLM은 값만 고른다. */
export const lines = {
  medical: (name: string, days: number) => `${name}입니다. 약 ${days}일 쉬어야 합니다.`,
  coach: (rating: Rating) => `${RATING_KO[rating]}부터 보강합시다. 다음 ${RATING_KO[rating]} 훈련 효과가 1.5배입니다.`,
  front: {
    promote: '성적과 기량이 좋습니다. 한 단계 위에서 뛰어 보세요.',
    demote: '지금 레벨에서는 버거워 보입니다. 아래에서 다시 다지는 게 좋겠습니다.',
    hold: '지금 자리에서 더 지켜보겠습니다.',
    trade: '새 팀에서의 활약을 기대하겠습니다.',
  },
  position: (c: PositionCandidate) => `감독이 ${POSITION_KO[c.position]} ${c.kind === 'change' ? '포지션 변경' : '연습'}을 권합니다`,
  negotiate: (action: 'accept' | 'counter', t: { salaryK: number; years: number }) =>
    action === 'accept' ? '좋습니다. 그 조건으로 합시다.' : `저희는 ${t.years}년, 연 ${Math.round(t.salaryK / 10)}만 달러를 제안합니다.`,
}

export const ruleDecisions: Decisions = {
  async medical({ injury }) {
    const n = midpointDays(injury)
    return { recoveryDays: n, line: lines.medical(injury.name, n) }
  },
  async coachAdvice({ weakest }) {
    return { rating: weakest[0], line: lines.coach(weakest[0]) }
  },
  async front({ player, level, perfBonus }) {
    const score = overall(player) + perfBonus
    const i = LEVELS.indexOf(level)
    if (level !== 'MLB' && score + EPS >= LEVEL_MEAN[LEVELS[i + 1]] - 2) return { move: 'promote', line: lines.front.promote }
    if (level !== 'ROK' && score + EPS < LEVEL_MEAN[level] - 8) return { move: 'demote', line: lines.front.demote }
    return { move: 'hold', line: lines.front.hold }
  },
  async positionAdvice() {
    return { pick: null, line: '' } // 설계 9절의 대체 규칙: 권유 안 함
  },
  async lineup() {
    return { swaps: [], order: null, starterId: null, plan: null, line: '' } // 대체 규칙: 규칙 라인업·계획 그대로
  },
  async negotiate({ round, demand, cap }) {
    const c = counterAt(cap, round)
    return demand.salaryK <= c.salaryK && demand.years <= c.years
      ? { action: 'accept', ...demand, line: lines.negotiate('accept', demand) }
      : { action: 'counter', ...c, line: lines.negotiate('counter', c) }
  },
  async agentView({ lo, hi }) {
    return { line: `시장에서는 연 ${Math.round(lo / 10)}만~${Math.round(hi / 10)}만 달러 정도로 봅니다.` }
  },
  async talk({ topic }) {
    return { line: TOPICS[topic as TopicId]?.ruleLine ?? '' }
  },
  async media({ tone, summary }) {
    return tone === 'great'
      ? { line: `${summary} 기자들이 칭찬을 쏟아냅니다.`, popularityDelta: 3 }
      : { line: `${summary} 기자들이 아쉬움을 드러냅니다.`, popularityDelta: -3 }
  },
}
