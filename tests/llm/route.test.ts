import { vi } from 'vitest'
import { createRouter } from '../../src/llm/route'
import { DEFAULT_SETTINGS, type LlmSettings } from '../../src/llm/settings'
import { LlmError, type LlmClient, type LlmRequest } from '../../src/llm/types'

const req: LlmRequest = { system: 's', prompt: 'p', schema: {} }
const parse = (raw: unknown) => (typeof raw === 'object' && raw && 'v' in raw ? (raw as { v: number }).v : null)
const S = (p: Partial<LlmSettings> = {}): LlmSettings => ({ ...DEFAULT_SETTINGS, geminiKey: 'k', geminiMinIntervalMs: 0, ...p })
const counter = (impl: LlmClient) => { const f = Object.assign((async (...a: Parameters<LlmClient>) => { f.n++; return impl(...a) }) as LlmClient, { n: 0 }); return f }
const clock = () => { let t = 1000; return { now: () => t, sleep: async (ms: number) => { t += ms }, adv: (ms: number) => { t += ms } } }

test('gemini 담당은 gemini 결과를 쓴다', async () => {
  const g = counter(async () => ({ v: 1 })), l = counter(async () => ({ v: 2 }))
  expect(await createRouter(() => S(), { gemini: g, local: l }).ask('manager', req, parse)).toBe(1)
  expect(l.n).toBe(0)
})
test('gemini가 429면 local로 넘어가고 쿨다운 동안 gemini를 다시 부르지 않는다', async () => {
  const c = clock()
  const g = counter(async () => { throw new LlmError('rate', 'x', 5000) }), l = counter(async () => ({ v: 2 }))
  const r = createRouter(() => S(), { gemini: g, local: l, now: c.now, sleep: c.sleep })
  expect(await r.ask('manager', req, parse)).toBe(2)
  expect(await r.ask('manager', req, parse)).toBe(2)
  expect(g.n).toBe(1)
  c.adv(5001)
  await r.ask('manager', req, parse)
  expect(g.n).toBe(2)
})
test('parse가 null이면 다음 단계로 간다', async () => {
  const g = counter(async () => ({ bad: 1 })), l = counter(async () => ({ v: 3 }))
  expect(await createRouter(() => S(), { gemini: g, local: l }).ask('front', req, parse)).toBe(3)
})
test('전부 실패하면 null', async () => {
  const bad = counter(async () => { throw new LlmError('network', 'x') })
  expect(await createRouter(() => S(), { gemini: bad, local: bad }).ask('manager', req, parse)).toBeNull()
})
test('fast면 gemini를 부르지 않는다', async () => {
  const g = counter(async () => ({ v: 1 })), l = counter(async () => ({ v: 2 }))
  expect(await createRouter(() => S(), { gemini: g, local: l }).ask('manager', req, parse, { fast: true })).toBe(2)
  expect(g.n).toBe(0)
})
test('enabled false·담당 rules면 클라이언트를 한 번도 부르지 않는다', async () => {
  const g = counter(async () => ({ v: 1 })), l = counter(async () => ({ v: 2 }))
  expect(await createRouter(() => S({ enabled: false }), { gemini: g, local: l }).ask('manager', req, parse)).toBeNull()
  expect(await createRouter(() => S({ assign: { ...DEFAULT_SETTINGS.assign, front: 'rules' } }), { gemini: g, local: l }).ask('front', req, parse)).toBeNull()
  expect(g.n + l.n).toBe(0)
})
test('키가 비면 gemini 단계를 건너뛴다', async () => {
  const g = counter(async () => ({ v: 1 })), l = counter(async () => ({ v: 2 }))
  expect(await createRouter(() => S({ geminiKey: '' }), { gemini: g, local: l }).ask('manager', req, parse)).toBe(2)
  expect(g.n).toBe(0)
})
test('무응답은 timeoutMs 뒤 끊긴다', async () => {
  let aborted = false
  const hang: LlmClient = (_r, signal) => new Promise(() => { signal?.addEventListener('abort', () => { aborted = true }) })
  expect(await createRouter(() => S({ assign: { ...DEFAULT_SETTINGS.assign, front: 'local' } }), { local: hang, timeoutMs: 20 }).ask('front', req, parse)).toBeNull()
  expect(aborted).toBe(true)
})

test('로컬 추론은 30초가 지나도 기다리며 3분에 중단한다', async () => {
  vi.useFakeTimers()
  try {
    let aborted = false, finished = false
    const hang: LlmClient = (_r, signal) => new Promise(() => {
      signal?.addEventListener('abort', () => { aborted = true })
    })
    const result = createRouter(() => S(), { local: hang }).ping('local').then(value => {
      finished = true
      return value
    })
    await vi.advanceTimersByTimeAsync(30_000)
    expect(finished).toBe(false)
    expect(aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(150_000)
    expect(await result).toBe('시간이 초과됐습니다')
    expect(aborted).toBe(true)
  } finally { vi.useRealTimers() }
})
test('gemini 호출 간격이 geminiMinIntervalMs보다 짧으면 sleep한다', async () => {
  const c = clock(), slept: number[] = []
  const g = counter(async () => ({ v: 1 }))
  const r = createRouter(() => S({ geminiMinIntervalMs: 4000 }), { gemini: g, now: c.now, sleep: async ms => { slept.push(ms); await c.sleep(ms) } })
  await r.ask('manager', req, parse); await r.ask('manager', req, parse)
  expect(slept).toEqual([4000])
})
test('클라이언트가 이상한 예외를 던져도 null로 끝난다', async () => {
  const weird = counter(async () => { throw 'boom' })
  expect(await createRouter(() => S(), { gemini: weird, local: weird }).ask('manager', req, parse)).toBeNull()
})
test('ping 이유 문구', async () => {
  const mk = (e: LlmError) => createRouter(() => S(), { local: async () => { throw e }, gemini: async () => ({ ok: true }) })
  expect(await mk(new LlmError('rate', '')).ping('local')).toBe('호출 한도를 넘었습니다')
  expect(await mk(new LlmError('network', '')).ping('local')).toContain('연결할 수 없습니다')
  expect(await mk(new LlmError('bad', '')).ping('local')).toBe('응답을 해석할 수 없습니다')
  // HTTP 오류는 상태 코드를 보여 줘야 원인(키·모델 이름)을 알 수 있다
  expect(await mk(new LlmError('bad', '응답 오류 404')).ping('local')).toBe('응답 오류 404')
  expect(await mk(new LlmError('bad', '')).ping('gemini')).toBeNull()
  expect(await createRouter(() => S({ geminiKey: '' })).ping('gemini')).toBe('Gemini 키가 없습니다')
})
