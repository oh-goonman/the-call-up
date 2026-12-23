import { ask, linesOf, ruleLine, type Arg, type RequestId } from '../career/requests'
import type { World } from '../career/world'
import type { Router, TaskKind } from '../llm/route'
import type { JsonSchema } from '../llm/types'
import { isObj } from '../util'
import { buildRequest } from './prompts'
import type { NpcRole } from './state'

const TASK: Record<NpcRole, TaskKind> = { manager: 'manager', coach: 'manager', front: 'front', medical: 'medical', media: 'media', agent: 'front', analyst: 'manager' }

const schema = (n: number): JsonSchema => ({ type: 'object', properties: { index: { type: 'integer', minimum: 0, maximum: n - 1 } }, required: ['index'] })
const parse = (n: number) => (raw: unknown): { index: number } | null =>
  isObj(raw) && Number.isInteger(raw.index) && (raw.index as number) >= 0 && (raw.index as number) < n ? { index: raw.index as number } : null

/** 요청하고 대답 한 줄을 정한다. 수락 여부와 효과는 규칙이 정하고, LLM은 후보 대사 가운데 하나만 고른다. 실패하면 규칙으로 고른다. */
export async function askNpc(world: World, router: Router, id: RequestId, arg?: Arg): Promise<{ role: NpcRole; ok: boolean; line: string; effect: string; opinions?: string }> {
  const r = ask(world, id, arg), lines = linesOf(r)
  const [, , reason] = r.key.split('.')
  const pick = await router.ask(TASK[r.role], buildRequest(world, r.role,
    { request: r.label, outcome: r.ok ? '수락' : '거절', reason, lines: lines.map((text, index) => ({ index, text })) },
    '이 상황과 당신의 성격·신뢰도에 가장 어울리는 대사의 번호(index)를 고르세요. 대사 내용은 바꿀 수 없습니다.', schema(lines.length)), parse(lines.length))
  return { role: r.role, ok: r.ok, line: pick ? lines[pick.index] : ruleLine(world, r), effect: r.effect, ...(r.opinions && { opinions: r.opinions }) }
}
