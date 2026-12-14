import { LEVELS, type Level } from '../data/teams'
import type { Plan, Role, Why } from './role'
import type { Player, Position } from '../sim/types'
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
export type FrontContext = { player: Player; level: Level; perfBonus: number; age: number; canTrade: boolean; day?: number }
export type NegotiateCtx = { teamId: string; kind: Talk['kind']; round: number; demand: Terms; cap: Terms; trust: number }
/** NPC가 맡는 결정. 계획 3에서 LLM 구현이 같은 인터페이스로 들어오고, 실패하면 ruleDecisions로 돌아간다. */
export type Decisions = {
  medical(ctx: { injury: InjurySpec; fatigue: number; day?: number }): Promise<{ recoveryDays: number; line: string }>
  coachAdvice(ctx: { player: Player; weakest: Rating[] }): Promise<{ rating: Rating; line: string }>
  front(ctx: FrontContext): Promise<{ move: 'promote' | 'demote' | 'hold' | 'trade'; line: string }>
  positionAdvice(ctx: { player: Player; candidates: PositionCandidate[] }): Promise<{ pick: PositionCandidate | null; line: string }>
  /** 시즌 중 재평가: 규칙이 낸 변경안(next)을 받아들일지와 감독이 할 말 */
  review(ctx: { player: Player; now: { role: Role; plan: Plan }; next: { role: Role; plan: Plan }; why: Why; day: number }): Promise<{ change: boolean; line: string }>
  lineup(ctx: LineupCtx): Promise<ManagerCall & { line: string }>
  media(ctx: { tone: 'great' | 'bad'; summary: string; name: string; day: number }): Promise<{ popularityDelta: number }>
  negotiate(ctx: NegotiateCtx): Promise<{ action: 'accept' | 'counter'; salaryK: number; years: number; line: string }>
  agentView(ctx: { lo: number; hi: number }): Promise<{ line: string }>
}

const EPS = 1e-9

const turn = (seed: number, list: string[]) => list[Math.abs(seed) % list.length]
const FRONT = {
  promote: [
    '성적과 기량이 좋습니다. 한 단계 위에서 뛰어 보세요.',
    '올라갈 때가 됐습니다. 윗 레벨에서 증명해 주세요.',
    '여기서는 더 배울 게 없어 보입니다. 올라갑시다.',
    '그동안의 노력을 지켜봤습니다. 승격입니다.',
    '좋은 소식입니다. 더 큰 무대를 준비하세요.',
    '기회를 드리기로 했습니다. 꼭 잡으세요.',
    '내부 평가가 일치했습니다. 한 단계 올립니다.',
    '짐을 싸세요. 윗 팀에서 기다리고 있습니다.',
  ],
  demote: [
    '지금 레벨에서는 버거워 보입니다. 아래에서 다시 다지는 게 좋겠습니다.',
    '아래 레벨에서 감각을 되찾아 주세요.',
    '어려운 결정입니다. 잠시 내려가서 다듬읍시다.',
    '지금은 출전 기회가 더 필요해 보입니다. 내려갑니다.',
    '끝이 아닙니다. 다시 올라올 모습을 기다리겠습니다.',
    '기본을 다시 잡을 시간을 드리겠습니다.',
    '당장 여기서는 어렵다고 판단했습니다.',
    '아쉽지만 한 단계 내려가 주셔야겠습니다.',
  ],
  hold: [
    '지금 자리에서 더 지켜보겠습니다.',
    '당장은 변화를 주지 않기로 했습니다.',
    '조금 더 보고 판단하겠습니다.',
    '지금 레벨에서 계속 뛰어 주세요.',
    '아직 결정을 내리기엔 이릅니다.',
    '현 위치를 유지합니다. 다음 평가를 기대하죠.',
    '지금처럼 경기를 쌓아 주세요.',
    '서두르지 않겠습니다. 자리를 지켜 주세요.',
  ],
  trade: [
    '새 팀에서의 활약을 기대하겠습니다.',
    '트레이드가 성사됐습니다. 건승을 빕니다.',
    '그동안 고마웠습니다. 새 유니폼을 입게 됐습니다.',
    '서로를 위한 결정이라고 믿습니다.',
    '다른 팀에서 당신을 원했습니다.',
    '여기까지입니다. 새 팀에서 꽃피우길 바랍니다.',
    '쉽지 않은 결정이었습니다. 앞날을 응원합니다.',
    '짐을 챙기셔야 합니다. 트레이드입니다.',
  ],
}

/** 정보를 전하는 대사는 고정 틀이다. LLM은 값만 고른다. */
export const lines = {
  medical: (name: string, days: number, seed = 0) => turn(seed, [
    `${name}입니다. 약 ${days}일 쉬어야 합니다.`,
    `검사 결과 ${name}입니다. 회복까지 ${days}일 정도 봅니다.`,
    `${name} 진단이 나왔습니다. ${days}일은 쉬셔야 해요.`,
    `아쉽지만 ${name}입니다. 약 ${days}일 걸립니다.`,
    `${name}으로 확인됐습니다. ${days}일 안팎의 휴식이 필요합니다.`,
    `정밀 검사에서 ${name} 소견이 나왔습니다. 예상 결장은 ${days}일입니다.`,
    `${name}이네요. 무리하면 안 됩니다. ${days}일 잡겠습니다.`,
    `당분간 출전은 어렵습니다. ${name}, 약 ${days}일입니다.`,
  ]),
  coach: (rating: Rating) => `${RATING_KO[rating]}부터 보강합시다. 다음 ${RATING_KO[rating]} 훈련 효과가 1.5배입니다.`,
  front: (move: keyof typeof FRONT, seed = 0) => turn(seed, FRONT[move]),
  position: (c: PositionCandidate) => `감독이 ${POSITION_KO[c.position]} ${c.kind === 'change' ? '포지션 변경' : '연습'}을 권합니다`,
  review: (why: Why) => ({
    half: '전반기를 돌아보고 앞으로의 계획을 다시 잡아 봤습니다.', hot: '한 달 넘게 좋은 모습이라 생각을 바꿨습니다.',
    cold: '한 달 넘게 힘든 흐름이라 방향을 다시 잡아야겠습니다.', calm: '흐름이 돌아왔으니 계획을 다시 잡아 봅시다.',
    open: '자리 사정이 달라졌습니다. 기회를 잡아 보세요.', crowded: '자리 경쟁이 치열해졌습니다. 이렇게 가겠습니다.',
  })[why],
  negotiate: (action: 'accept' | 'counter', t: { salaryK: number; years: number }) =>
    action === 'accept' ? '좋습니다. 그 조건으로 합시다.' : `저희는 ${t.years}년, 연 ${Math.round(t.salaryK / 10)}만 달러를 제안합니다.`,
}

export const ruleDecisions: Decisions = {
  async medical({ injury, day = 0 }) {
    const n = midpointDays(injury)
    return { recoveryDays: n, line: lines.medical(injury.name, n, day) }
  },
  async coachAdvice({ weakest }) {
    return { rating: weakest[0], line: lines.coach(weakest[0]) }
  },
  async front({ player, level, perfBonus, day = 0 }) {
    const score = overall(player) + perfBonus
    const i = LEVELS.indexOf(level)
    if (level !== 'MLB' && score + EPS >= LEVEL_MEAN[LEVELS[i + 1]] - 2) return { move: 'promote', line: lines.front('promote', day) }
    if (level !== 'ROK' && score + EPS < LEVEL_MEAN[level] - 8) return { move: 'demote', line: lines.front('demote', day) }
    return { move: 'hold', line: lines.front('hold', day) }
  },
  async positionAdvice({ candidates }) {
    const pick = candidates[0] ?? null
    return { pick, line: pick ? lines.position(pick) : '' }
  },
  async review({ why }) {
    return { change: true, line: lines.review(why) }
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
  async media({ tone }) {
    return { popularityDelta: tone === 'great' ? 3 : -3 }
  },
}
