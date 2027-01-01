import { check, withChecks, type Mark } from './checks'
import { GM_INTERVAL_DAYS } from './rules'

/**
 * 프런트 통보의 근거 문단. 입력은 (실제로 나온 결정, 확인되는 사실)뿐이라 규칙과 LLM이 같은 방향인지 다른 방향인지에 따라 문장이 달라질 수 없다.
 * 원인 접속어("때문에", "그래서")와 조건 약속("~하면")은 쓰지 않는다. 확정된 상태만 체크리스트(checks.ts)로 늘어놓는다.
 * 표식은 결정 방향이 아니라 나에게 유리한지를 따른다.
 */
export type Side = 'up' | 'down' | 'stay' | 'both'
/** mark를 주지 않으면 side에서 정한다: up ✓, down ✕, 나머지 · */
export type Fact = { key: string; text: string; side: Side; mark?: Mark }
/** 결정: 승격, 강등(마이너행 요청 포함), 트레이드. 유지는 통보가 없다 */
export type FrontMove = 'promote' | 'demote' | 'trade'

/** 사실을 보여 줄 순서(앞일수록 먼저). 같은 방향 사실은 이 순서로 두 개만 쓴다 */
const ORDER = ['recent', 'season', 'trend', 'injury', 'awards', 'age', 'contract', 'bench', 'spot', 'recall', 'games', 'option', 'policy', 'team', 'form', 'vs', 'fatigue']

const supports = (move: FrontMove): Side[] => (move === 'promote' ? ['up', 'both'] : ['down', 'both'])
const opposes = (move: FrontMove): Side[] => (move === 'promote' ? ['stay', 'down'] : ['stay', 'up'])

const markFor = (f: Fact): Mark => f.mark ?? (f.side === 'up' ? '✓' : f.side === 'down' ? '✕' : '·')

/** 근거 목록(결정 방향의 사실 둘, 반대 방향 하나). 사실이 하나도 없으면 빈 문자열. nextCheck는 다음 점검까지 남은 일수(시즌 중 점검에서만) */
export function frontReason(facts: Fact[], move: FrontMove, nextCheck?: number, backed = false): string {
  const rank = (f: Fact) => ORDER.indexOf(f.key)
  const sorted = [...facts].sort((a, b) => rank(a) - rank(b))
  const pro = sorted.filter(f => supports(move).includes(f.side)).slice(0, 2)
  const con = sorted.find(f => opposes(move).includes(f.side) && !pro.includes(f))
  const out = [...pro, ...(con ? [con] : [])].map(f => check(markFor(f), f.text))
  if (!out.length || (backed && !pro.length)) return ''
  if (nextCheck !== undefined) out.push(`다음 점검은 ${nextCheck}일 뒤입니다.`)
  return withChecks(...out)
}

/** 프런트 점검일인가: 14일마다, 그리고 이의 제기로 앞당긴 날 */
export const checkDue = (dayIndex: number, recheck?: number): boolean => dayIndex % GM_INTERVAL_DAYS === 0 || recheck === dayIndex

/** 지금부터 다음 점검까지 남은 일수. 점검은 GM_INTERVAL_DAYS마다 */
export const daysToCheck = (dayIndex: number): number => GM_INTERVAL_DAYS - (dayIndex % GM_INTERVAL_DAYS)
