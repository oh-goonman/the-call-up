import type { Level } from '../data/teams'
import type { PositionCandidate } from '../career/positions'
import type { InjurySpec, Rating } from '../career/world'
import type { JsonSchema } from '../llm/types'

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x)
const LINE_MAX = 80
const lineProp = { type: 'string', description: '한국어 한 문장 대사(80자 이내)' }

/** 대사 정리: 한 줄로 합치고 80자로 자른다. 문자열이 아니거나 비면 null. */
export function cleanLine(s: unknown): string | null {
  if (typeof s !== 'string') return null
  const t = s.replace(/\s+/g, ' ').trim()
  return t ? t.slice(0, LINE_MAX) : null
}
// 결정은 맞는데 대사만 쓸 수 없으면 line을 ''로 돌려준다. decisions.ts가 규칙 대사로 바꿔 넣는다.
const lineOf = (o: Record<string, unknown>) => cleanLine(o.line) ?? ''

export const medicalSchema = (spec: InjurySpec): JsonSchema => ({
  type: 'object', properties: { recoveryDays: { type: 'integer', minimum: spec.minDays, maximum: spec.maxDays }, line: lineProp }, required: ['recoveryDays', 'line'],
})
export const parseMedical = (spec: InjurySpec) => (raw: unknown): { recoveryDays: number; line: string } | null =>
  isObj(raw) && isInt(raw.recoveryDays) && raw.recoveryDays >= spec.minDays && raw.recoveryDays <= spec.maxDays ? { recoveryDays: raw.recoveryDays, line: lineOf(raw) } : null

export const coachSchema = (ratings: Rating[]): JsonSchema => ({
  type: 'object', properties: { rating: { type: 'string', enum: ratings }, line: lineProp }, required: ['rating', 'line'],
})
export const parseCoach = (ratings: Rating[]) => (raw: unknown): { rating: Rating; line: string } | null =>
  isObj(raw) && typeof raw.rating === 'string' && (ratings as string[]).includes(raw.rating) ? { rating: raw.rating as Rating, line: lineOf(raw) } : null

export const frontSchema: JsonSchema = {
  type: 'object', properties: { move: { type: 'string', enum: ['promote', 'demote', 'hold', 'trade'] }, line: lineProp }, required: ['move', 'line'],
}
export const parseFront = (level: Level, canTrade: boolean) => (raw: unknown): { move: 'promote' | 'demote' | 'hold' | 'trade'; line: string } | null => {
  if (!isObj(raw) || (raw.move !== 'promote' && raw.move !== 'demote' && raw.move !== 'hold' && raw.move !== 'trade')) return null
  if (raw.move === 'trade' && !canTrade) return null
  if ((raw.move === 'promote' && level === 'MLB') || (raw.move === 'demote' && level === 'ROK')) return null
  return { move: raw.move, line: lineOf(raw) }
}

export const positionSchema = (n: number): JsonSchema => ({
  type: 'object', properties: { pickIndex: { type: 'integer', minimum: -1, maximum: n - 1, description: '-1이면 권유하지 않음' }, line: lineProp }, required: ['pickIndex', 'line'],
})
export const parsePosition = (candidates: PositionCandidate[]) => (raw: unknown): { pick: PositionCandidate | null; line: string } | null => {
  if (!isObj(raw) || !isInt(raw.pickIndex) || raw.pickIndex < -1 || raw.pickIndex >= candidates.length) return null
  return { pick: raw.pickIndex === -1 ? null : candidates[raw.pickIndex], line: lineOf(raw) }
}

export const mediaSchema: JsonSchema = {
  type: 'object', properties: { popularityDelta: { type: 'integer', minimum: -5, maximum: 5 }, line: lineProp }, required: ['popularityDelta', 'line'],
}
export const parseMedia = (tone: 'great' | 'bad') => (raw: unknown): { line: string; popularityDelta: number } | null => {
  if (!isObj(raw) || !isInt(raw.popularityDelta) || Math.abs(raw.popularityDelta) > 5) return null
  if ((tone === 'great' && raw.popularityDelta < 0) || (tone === 'bad' && raw.popularityDelta > 0)) return null
  return { popularityDelta: raw.popularityDelta, line: lineOf(raw) }
}

export const lineupSchema = (n: number): JsonSchema => ({
  type: 'object',
  properties: { order: { type: 'array', items: { type: 'string' }, minItems: n, maxItems: n, description: '타순 1~n번 순서의 선수 id' }, line: lineProp },
  required: ['order', 'line'],
})
/** order는 주어진 id의 순열이어야 한다(중복·누락·낯선 id는 거부). */
export const parseLineup = (ids: string[]) => (raw: unknown): { order: string[]; line: string } | null => {
  if (!isObj(raw) || !Array.isArray(raw.order) || raw.order.length !== ids.length) return null
  const order = raw.order
  if (!order.every(x => typeof x === 'string') || new Set(order).size !== ids.length || !order.every(x => ids.includes(x))) return null
  return { order: order as string[], line: lineOf(raw) }
}

export const negotiationSchema: JsonSchema = {
  type: 'object',
  properties: { action: { type: 'string', enum: ['accept', 'counter'] }, salaryK: { type: 'integer', minimum: 1 }, years: { type: 'integer', minimum: 1 }, line: lineProp },
  required: ['action', 'salaryK', 'years', 'line'],
}
export const parseNegotiation = (raw: unknown): { action: 'accept' | 'counter'; salaryK: number; years: number; line: string } | null => {
  if (!isObj(raw) || (raw.action !== 'accept' && raw.action !== 'counter') || !isInt(raw.salaryK) || raw.salaryK <= 0 || !isInt(raw.years) || raw.years <= 0) return null
  return { action: raw.action, salaryK: raw.salaryK, years: raw.years, line: lineOf(raw) }
}

export const agentSchema: JsonSchema = { type: 'object', properties: { line: lineProp }, required: ['line'] }
export const parseAgent = (raw: unknown): { line: string } | null => {
  const line = isObj(raw) ? cleanLine(raw.line) : null
  return line ? { line } : null
}
