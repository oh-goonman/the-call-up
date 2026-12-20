import { createGemini } from '../../src/llm/gemini'
import { createOllama } from '../../src/llm/ollama'
import { LlmError, type FetchLike } from '../../src/llm/types'

const req = { system: 'SYS', prompt: 'PROMPT', schema: { type: 'object' } }
type Call = { url: string; init: Parameters<FetchLike>[1] }
function fake(res: { status?: number; headers?: Record<string, string>; body?: unknown; reject?: unknown }) {
  const calls: Call[] = []
  const f: FetchLike = async (url, init) => {
    calls.push({ url, init })
    if (res.reject) throw res.reject
    const status = res.status ?? 200
    return { ok: status >= 200 && status < 300, status, headers: { get: (n: string) => res.headers?.[n.toLowerCase()] ?? null },
      json: async () => { if (res.body === undefined) throw new SyntaxError('bad json'); return res.body } }
  }
  return { f, calls }
}

test('ollama: 요청 URL·본문이 맞고 message.content를 파싱한다', async () => {
  const { f, calls } = fake({ body: { message: { content: '{"a":1}' } } })
  expect(await createOllama({ baseUrl: 'http://x:1', model: 'm', fetch: f })(req)).toEqual({ a: 1 })
  expect(calls[0].url).toBe('http://x:1/api/chat')
  const body = JSON.parse(calls[0].init.body)
  expect(body).toMatchObject({ model: 'm', stream: false, format: req.schema })
  expect(body).not.toHaveProperty('think') // 추론이 없는 모델은 think를 받으면 400을 낸다
  expect(body.messages).toEqual([{ role: 'system', content: 'SYS' }, { role: 'user', content: 'PROMPT' }])
})
test('ollama: baseUrl 끝의 슬래시를 제거한다', async () => {
  const { f, calls } = fake({ body: { message: { content: '{}' } } })
  await createOllama({ baseUrl: 'http://x:1//', model: 'm', fetch: f })(req)
  expect(calls[0].url).toBe('http://x:1/api/chat')
})
test('gemini: 키는 헤더로만 가고 URL에 없다', async () => {
  const { f, calls } = fake({ body: { candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] } })
  expect(await createGemini({ apiKey: 'SECRETKEY', model: 'g', fetch: f })(req)).toEqual({ ok: true })
  expect(calls[0].url).not.toContain('SECRETKEY')
  expect(calls[0].url).toContain('/models/g:generateContent')
  expect(calls[0].init.headers['x-goog-api-key']).toBe('SECRETKEY')
})
test('gemini: JSON 응답 설정과 스키마가 들어간다', async () => {
  const { f, calls } = fake({ body: { candidates: [{ content: { parts: [{ text: '{}' }] } }] } })
  await createGemini({ apiKey: 'k', model: 'g', fetch: f })(req)
  const body = JSON.parse(calls[0].init.body)
  expect(body.generationConfig).toMatchObject({ responseMimeType: 'application/json', responseJsonSchema: req.schema })
  expect(body.systemInstruction.parts[0].text).toBe('SYS')
  expect(body.contents[0].parts[0].text).toBe('PROMPT')
})
test('HTTP 오류 문구에는 상태 코드와 서버의 설명이 들어간다', async () => {
  const { f } = fake({ status: 404, body: { error: { message: 'models/x is not found' } } } as never)
  await expect(createGemini({ apiKey: 'k', model: 'x', fetch: f })(req)).rejects.toThrow('응답 오류 404: models/x is not found')
})
test.each([
  ['429+Retry-After',{ status: 429, headers: { 'retry-after': '7' } }, 'rate', 7000],
  ['500', { status: 500, body: {} }, 'bad', undefined],
  ['JSON 아님', { status: 200 }, 'bad', undefined],
  ['구조 오류', { body: { message: {} } }, 'bad', undefined],
  ['TypeError', { reject: new TypeError('fail') }, 'network', undefined],
  ['AbortError', { reject: new DOMException('', 'AbortError') }, 'timeout', undefined],
] as const)('오류 분류: %s', async (_n, res, kind, retry) => {
  const { f } = fake(res as never)
  const e = (await createOllama({ baseUrl: 'http://x', model: 'm', fetch: f })(req).catch((x: unknown) => x)) as LlmError
  expect(e).toBeInstanceOf(LlmError)
  expect(e.kind).toBe(kind)
  expect(e.retryAfterMs).toBe(retry)
})
