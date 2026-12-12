export type JsonSchema = Record<string, unknown>
export type LlmRequest = { system: string; prompt: string; schema: JsonSchema }
export type LlmErrorKind = 'rate' | 'network' | 'timeout' | 'bad'
export class LlmError extends Error {
  constructor(readonly kind: LlmErrorKind, message: string, readonly retryAfterMs?: number) { super(message) }
}
export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) =>
  Promise<{ ok: boolean; status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> }>
/** 파싱된 JSON을 돌려준다. 실패는 LlmError로 던진다. */
export type LlmClient = (req: LlmRequest, signal?: AbortSignal) => Promise<unknown>

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null

/** 공통 호출부: 오류를 LlmError로 분류하고, extract가 고른 문자열을 JSON으로 파싱한다. */
export async function callJson(fetch: FetchLike, url: string, headers: Record<string, string>, body: unknown,
  extract: (json: unknown) => unknown, signal?: AbortSignal): Promise<unknown> {
  let res: Awaited<ReturnType<FetchLike>>
  try {
    res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal })
  } catch (e) {
    if (isObj(e) && e.name === 'AbortError') throw new LlmError('timeout', '시간이 초과됐습니다')
    throw new LlmError('network', '연결할 수 없습니다')
  }
  if (res.status === 429) {
    const s = Number(res.headers.get('retry-after'))
    throw new LlmError('rate', '호출 한도를 넘었습니다', Number.isFinite(s) && s > 0 ? s * 1000 : undefined)
  }
  if (!res.ok) {
    // 서버가 적어 준 이유(모델 이름·키 문제 등)를 함께 보여 준다
    const why = await res.json().then(j => (isObj(j) && isObj(j.error) && typeof j.error.message === 'string' ? j.error.message : ''), () => '')
    throw new LlmError('bad', `응답 오류 ${res.status}${why ? `: ${why.slice(0, 200)}` : ''}`)
  }
  try {
    const text = extract(await res.json())
    if (typeof text !== 'string') throw new Error('구조')
    return JSON.parse(text)
  } catch {
    throw new LlmError('bad', '응답을 해석할 수 없습니다')
  }
}
export { isObj }
