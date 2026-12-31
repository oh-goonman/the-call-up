import type { Level } from '../data/teams'
import type { LineupCtx } from '../career/decisions'
import type { ManagerCall } from '../career/lineup'
import type { PositionCandidate } from '../career/positions'
import type { InjurySpec } from '../career/world'
import type { JsonSchema } from '../llm/types'
import { isObj } from '../util'

const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x)
export const medicalSchema = (spec: InjurySpec): JsonSchema => ({
  type: 'object', properties: { recoveryDays: { type: 'integer', minimum: spec.minDays, maximum: spec.maxDays } }, required: ['recoveryDays'],
})
export const parseMedical = (spec: InjurySpec) => (raw: unknown): { recoveryDays: number } | null =>
  isObj(raw) && isInt(raw.recoveryDays) && raw.recoveryDays >= spec.minDays && raw.recoveryDays <= spec.maxDays ? { recoveryDays: raw.recoveryDays } : null

export const frontSchema: JsonSchema = {
  type: 'object', properties: { move: { type: 'string', enum: ['promote', 'demote', 'hold', 'trade'] } }, required: ['move'],
}
export const parseFront = (level: Level, canTrade: boolean) => (raw: unknown): { move: 'promote' | 'demote' | 'hold' | 'trade' } | null => {
  if (!isObj(raw) || (raw.move !== 'promote' && raw.move !== 'demote' && raw.move !== 'hold' && raw.move !== 'trade')) return null
  if (raw.move === 'trade' && !canTrade) return null
  if ((raw.move === 'promote' && level === 'MLB') || (raw.move === 'demote' && level === 'ROK')) return null
  return { move: raw.move }
}

export const positionSchema = (n: number): JsonSchema => ({
  type: 'object', properties: { pickIndex: { type: 'integer', minimum: -1, maximum: n - 1, description: '-1이면 권유하지 않음' } }, required: ['pickIndex'],
})
export const parsePosition = (candidates: PositionCandidate[]) => (raw: unknown): { pick: PositionCandidate | null } | null => {
  if (!isObj(raw) || !isInt(raw.pickIndex) || raw.pickIndex < -1 || raw.pickIndex >= candidates.length) return null
  return { pick: raw.pickIndex === -1 ? null : candidates[raw.pickIndex] }
}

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

/** 감독이 고를 수 있는 교체: 뺄 수 있는 타순 선수와 그 자리를 볼 수 있는 벤치 선수의 짝. 모델은 key만 고른다 */
export const swapOptions = (ctx: LineupCtx) => ctx.order.filter(o => !ctx.locked?.includes(o.id))
  .flatMap(o => ctx.bench.filter(b => b.canPlay.includes(o.position)).map(b => ({ outId: o.id, out: o.name, inId: b.id, in: b.name, position: o.position })))
  .map((x, i) => ({ key: `s${i + 1}`, ...x }))
const SWAP_MAX = 2
/** 타순은 보직 안에서만 바꾼다: 3~5번과 6~9번의 자리 번호 */
const HEART = [3, 4, 5], LOWER = [6, 7, 8, 9]
const slots = (group: number[]): JsonSchema => ({ type: 'array', items: { type: 'integer', enum: group }, minItems: group.length, maxItems: group.length })

export const lineupSchema = (ctx: LineupCtx): JsonSchema => {
  const keys = swapOptions(ctx).map(x => x.key)
  return obj({
    // 빈 enum은 API가 거부할 수 있어 후보가 없으면 뺀다
    swaps: { type: 'array', items: { type: 'string', ...(keys.length ? { enum: keys } : {}) }, maxItems: keys.length ? SWAP_MAX : 0 },
    heart: { ...slots(HEART), description: '3~5번 자리 번호를 새 타순대로' },
    lower: { ...slots(LOWER), description: '6~9번 자리 번호를 새 타순대로' },
    starterId: { type: 'string', ...(ctx.starters.length ? { enum: ctx.starters.map(p => p.id) } : {}) },
    plan: planSchema,
  })
}
/** 겹치는 교체는 앞의 것만 받고, 자리 번호가 어긋난 묶음은 원래 타순을 둔다. 계획의 내용 검증은 applyManagerCall이 한다. */
export const parseLineup = (ctx: LineupCtx) => (raw: unknown): ManagerCall | null => {
  if (!isObj(raw) || !Array.isArray(raw.swaps)) return null
  const options = swapOptions(ctx), swaps: ManagerCall['swaps'] = []
  for (const key of raw.swaps as unknown[]) {
    const x = options.find(o => o.key === key)
    if (x && swaps.length < SWAP_MAX && !swaps.some(s => s.outId === x.outId || s.inId === x.inId)) swaps.push({ outId: x.outId, inId: x.inId })
  }
  const after = ctx.order.map(o => swaps.find(s => s.outId === o.id)?.inId ?? o.id)   // 들어온 선수는 빠진 선수의 타순을 잇는다
  const moved = (group: number[], x: unknown) => (Array.isArray(x) && x.length === group.length && group.every(n => x.includes(n)) ? x as number[] : group)
  const order = [1, 2, ...moved(HEART, raw.heart), ...moved(LOWER, raw.lower)].map(n => after[n - 1])
  const starterId = ctx.starters.find(p => p.id === raw.starterId)?.id ?? null
  const plan = isObj(raw.plan) ? { ...raw.plan, closerId: raw.plan.closerId === '' ? null : raw.plan.closerId } : null
  return { swaps, order, starterId, plan }
}

export const negotiationSchema: JsonSchema = {
  type: 'object',
  properties: { action: { type: 'string', enum: ['accept', 'counter'] }, salaryK: { type: 'integer', minimum: 1 }, years: { type: 'integer', minimum: 1 } },
  required: ['action', 'salaryK', 'years'],
}
export const parseNegotiation = (raw: unknown): { action: 'accept' | 'counter'; salaryK: number; years: number } | null => {
  if (!isObj(raw) || (raw.action !== 'accept' && raw.action !== 'counter') || !isInt(raw.salaryK) || raw.salaryK <= 0 || !isInt(raw.years) || raw.years <= 0) return null
  return { action: raw.action, salaryK: raw.salaryK, years: raw.years }
}
