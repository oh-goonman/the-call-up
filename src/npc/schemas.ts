import type { Level } from '../data/teams'
import type { LineupCtx } from '../career/decisions'
import type { ManagerCall } from '../career/lineup'
import type { PositionCandidate } from '../career/positions'
import type { InjurySpec, Rating } from '../career/world'
import type { JsonSchema } from '../llm/types'

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x)
const LINE_MAX = 80
const lineProp = { type: 'string', description: '한국어 한 문장 대사(80자 이내)' }

// 작은 모델은 대사에 태그·JSON·마크다운 조각을 섞으며 문장을 망친다. 떼어 내도 말이 안 되므로 통째로 버린다
const BROKEN = /[<>{}*`\\\uFFFD]/

/** 대사 정리: 한 줄로 합치고 80자로 자른다. 문자열이 아니거나 비거나 깨졌으면 null. */
export function cleanLine(s: unknown): string | null {
  if (typeof s !== 'string') return null
  const t = s.replace(/\s+/g, ' ').trim()
  return t && !BROKEN.test(t) ? t.slice(0, LINE_MAX) : null
}
// 결정은 맞는데 대사만 쓸 수 없으면 line을 ''로 돌려준다. decisions.ts가 규칙 대사로 바꿔 넣는다.
const lineOf = (o: Record<string, unknown>) => cleanLine(o.line) ?? ''

export const medicalSchema = (spec: InjurySpec): JsonSchema => ({
  type: 'object', properties: { recoveryDays: { type: 'integer', minimum: spec.minDays, maximum: spec.maxDays } }, required: ['recoveryDays'],
})
export const parseMedical = (spec: InjurySpec) => (raw: unknown): { recoveryDays: number; line: string } | null =>
  isObj(raw) && isInt(raw.recoveryDays) && raw.recoveryDays >= spec.minDays && raw.recoveryDays <= spec.maxDays ? { recoveryDays: raw.recoveryDays, line: lineOf(raw) } : null

export const coachSchema = (ratings: Rating[]): JsonSchema => ({
  type: 'object', properties: { rating: { type: 'string', enum: ratings } }, required: ['rating'],
})
export const parseCoach = (ratings: Rating[]) => (raw: unknown): { rating: Rating; line: string } | null =>
  isObj(raw) && typeof raw.rating === 'string' && (ratings as string[]).includes(raw.rating) ? { rating: raw.rating as Rating, line: lineOf(raw) } : null

export const frontSchema: JsonSchema = {
  type: 'object', properties: { move: { type: 'string', enum: ['promote', 'demote', 'hold', 'trade'] } }, required: ['move'],
}
export const parseFront = (level: Level, canTrade: boolean) => (raw: unknown): { move: 'promote' | 'demote' | 'hold' | 'trade'; line: string } | null => {
  if (!isObj(raw) || (raw.move !== 'promote' && raw.move !== 'demote' && raw.move !== 'hold' && raw.move !== 'trade')) return null
  if (raw.move === 'trade' && !canTrade) return null
  if ((raw.move === 'promote' && level === 'MLB') || (raw.move === 'demote' && level === 'ROK')) return null
  return { move: raw.move, line: lineOf(raw) }
}

export const positionSchema = (n: number): JsonSchema => ({
  type: 'object', properties: { pickIndex: { type: 'integer', minimum: -1, maximum: n - 1, description: '-1이면 권유하지 않음' } }, required: ['pickIndex'],
})
export const parsePosition = (candidates: PositionCandidate[]) => (raw: unknown): { pick: PositionCandidate | null; line: string } | null => {
  if (!isObj(raw) || !isInt(raw.pickIndex) || raw.pickIndex < -1 || raw.pickIndex >= candidates.length) return null
  return { pick: raw.pickIndex === -1 ? null : candidates[raw.pickIndex], line: lineOf(raw) }
}

export const reviewSchema: JsonSchema = {
  type: 'object', properties: { change: { type: 'boolean' }, line: { type: 'string' } }, required: ['change'],
}
export const parseReview = (raw: unknown): { change: boolean; line: string } | null =>
  isObj(raw) && typeof raw.change === 'boolean' ? { change: raw.change, line: lineOf(raw) } : null

export const mediaSchema = (tone: 'great' | 'bad'): JsonSchema => ({
  type: 'object', properties: { popularityDelta: { type: 'integer', minimum: tone === 'bad' ? -5 : 0, maximum: tone === 'bad' ? 0 : 5 } }, required: ['popularityDelta'],
})
export const parseMedia = (tone: 'great' | 'bad') => (raw: unknown): { popularityDelta: number } | null => {
  if (!isObj(raw) || !isInt(raw.popularityDelta) || Math.abs(raw.popularityDelta) > 5) return null
  if ((tone === 'great' && raw.popularityDelta < 0) || (tone === 'bad' && raw.popularityDelta > 0)) return null
  return { popularityDelta: raw.popularityDelta }
}

const int = (minimum: number, maximum: number): JsonSchema => ({ type: 'integer', minimum, maximum })
const strs: JsonSchema = { type: 'array', items: { type: 'string' } }
const obj = (properties: Record<string, JsonSchema>): JsonSchema => ({ type: 'object', properties, required: Object.keys(properties) })
const swapList: JsonSchema = { type: 'array', items: obj({ outId: { type: 'string' }, inId: { type: 'string' } }) }
const planSchema = obj({
  stealAggression: int(0, 100), buntPolicy: { type: 'string', enum: ['none', 'lateClose', 'aggressive'] }, buntBatterIds: strs,
  hitAndRunAggression: int(0, 100), starterPitchLimit: int(60, 130), starterRunLimit: int(1, 8),
  closerId: { type: 'string', description: '마무리 투수 id. 없으면 빈 문자열' }, setupIds: strs, longReliefIds: strs, bullpenOrder: strs,
  pinch: obj({ fromInning: int(1, 9), maxRunDiff: int(0, 10), hitterIds: strs, runnerIds: strs, defenseSubs: swapList }),
})

export const lineupSchema = (ctx: LineupCtx): JsonSchema => obj({
  swaps: swapList,
  order: { type: 'array', items: { type: 'string' }, minItems: 9, maxItems: 9, description: '교체 뒤 타순 1~9번 순서의 선수 id' },
  // 빈 enum은 API가 거부할 수 있어 후보가 없으면 뺀다
  starterId: { type: 'string', ...(ctx.starters.length ? { enum: ctx.starters.map(p => p.id) } : {}) },
  plan: planSchema,
  line: lineProp,
})
/** order는 교체 뒤 9명의 순열이어야 한다. 계획의 내용 검증은 applyManagerCall이 한다. */
export const parseLineup = (ctx: LineupCtx) => (raw: unknown): (ManagerCall & { line: string }) | null => {
  if (!isObj(raw) || !Array.isArray(raw.swaps) || !Array.isArray(raw.order)) return null
  const ids = ctx.order.map(x => x.id), benchIds = ctx.bench.map(x => x.id)
  const swaps: ManagerCall['swaps'] = []
  for (const s of raw.swaps as unknown[]) {
    if (!isObj(s) || typeof s.outId !== 'string' || typeof s.inId !== 'string' || !ids.includes(s.outId) || !benchIds.includes(s.inId)) return null
    swaps.push({ outId: s.outId, inId: s.inId })
  }
  if (new Set(swaps.map(s => s.outId)).size !== swaps.length || new Set(swaps.map(s => s.inId)).size !== swaps.length) return null
  const after = ids.map(id => swaps.find(s => s.outId === id)?.inId ?? id)
  const order = raw.order as unknown[]
  if (order.length !== after.length || new Set(order).size !== order.length || !order.every(x => typeof x === 'string' && after.includes(x))) return null
  const starterId = ctx.starters.find(p => p.id === raw.starterId)?.id ?? null
  const plan = isObj(raw.plan) ? { ...raw.plan, closerId: raw.plan.closerId === '' ? null : raw.plan.closerId } : null
  return { swaps, order: order as string[], starterId, plan, line: lineOf(raw) }
}

export const negotiationSchema: JsonSchema = {
  type: 'object',
  properties: { action: { type: 'string', enum: ['accept', 'counter'] }, salaryK: { type: 'integer', minimum: 1 }, years: { type: 'integer', minimum: 1 } },
  required: ['action', 'salaryK', 'years'],
}
export const parseNegotiation = (raw: unknown): { action: 'accept' | 'counter'; salaryK: number; years: number; line: string } | null => {
  if (!isObj(raw) || (raw.action !== 'accept' && raw.action !== 'counter') || !isInt(raw.salaryK) || raw.salaryK <= 0 || !isInt(raw.years) || raw.years <= 0) return null
  return { action: raw.action, salaryK: raw.salaryK, years: raw.years, line: lineOf(raw) }
}
