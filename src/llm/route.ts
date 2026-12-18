import { createGemini } from './gemini'
import { createOllama } from './ollama'
import type { LlmSettings } from './settings'
import { LlmError, type FetchLike, type LlmClient, type LlmRequest } from './types'

export type Provider = 'gemini' | 'local'
export type TaskKind = 'manager' | 'front' | 'medical' | 'media'
export type Router = {
  /** 담당 순서대로 불러 parse를 통과한 첫 결과를 돌려준다. 전부 실패하거나 규칙 담당이면 null. */
  ask<T>(task: TaskKind, req: LlmRequest, parse: (raw: unknown) => T | null, o?: { fast?: boolean }): Promise<T | null>
  /** 설정 화면의 연결 확인용. 성공하면 null, 실패하면 사람이 읽을 이유. */
  ping(provider: Provider): Promise<string | null>
}
type Deps = {
  fetch?: FetchLike; gemini?: LlmClient; local?: LlmClient
  now?: () => number; sleep?: (ms: number) => Promise<void>; timeoutMs?: number
}

const REASON: Record<LlmError['kind'], string> = {
  rate: '호출 한도를 넘었습니다', network: '연결할 수 없습니다(주소·OLLAMA_ORIGINS 확인)', timeout: '시간이 초과됐습니다', bad: '응답을 해석할 수 없습니다',
}
const PING: LlmRequest = { system: '연결 확인입니다. 스키마대로 답하세요.', prompt: '{"ok":true}로 답하세요.', schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] } }

export function createRouter(settings: () => LlmSettings, deps: Deps = {}): Router {
  const now = deps.now ?? Date.now
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>(r => setTimeout(r, ms)))
  const timeoutFor = (p: Provider) => deps.timeoutMs ?? (p === 'local' ? 180_000 : 30_000)
  const fetchFn: FetchLike = deps.fetch ?? ((u, i) => globalThis.fetch(u, i) as ReturnType<FetchLike>)
  let lastGemini = -Infinity, geminiUntil = -Infinity

  const client = (p: Provider): LlmClient | null => {
    const s = settings()
    if (p === 'gemini') return s.geminiKey ? deps.gemini ?? createGemini({ apiKey: s.geminiKey, model: s.geminiModel, fetch: fetchFn }) : null
    return deps.local ?? createOllama({ baseUrl: s.ollamaUrl, model: s.ollamaModel, fetch: fetchFn })
  }

  /** 로컬 추론에는 최대 3분을 허용한다. signal을 무시하는 클라이언트도 제한한다. */
  async function call(p: Provider, c: LlmClient, req: LlmRequest): Promise<unknown> {
    const ac = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const limit = new Promise<never>((_, rej) => { timer = setTimeout(() => { ac.abort(); rej(new LlmError('timeout', '시간이 초과됐습니다')) }, timeoutFor(p)) })
    try { return await Promise.race([c(req, ac.signal), limit]) } finally { clearTimeout(timer) }
  }

  async function callProvider(p: Provider, c: LlmClient, req: LlmRequest): Promise<unknown> {
    if (p === 'gemini') {
      const wait = lastGemini + settings().geminiMinIntervalMs - now()
      if (wait > 0) await sleep(wait)
      lastGemini = now()
    }
    try { return await call(p, c, req) } catch (e) {
      if (p === 'gemini' && e instanceof LlmError && e.kind === 'rate') geminiUntil = now() + (e.retryAfterMs ?? 60_000)
      throw e
    }
  }

  return {
    async ask(task, req, parse, o) {
      const s = settings()
      const want = s.assign[task]
      if (!s.enabled || want === 'rules') return null
      const chain: Provider[] = want === 'gemini' && !o?.fast ? ['gemini', 'local'] : ['local']
      for (const p of chain) {
        if (p === 'gemini' && now() < geminiUntil) continue
        const c = client(p)
        if (!c) continue
        try {
          const out = parse(await callProvider(p, c, req))
          if (out !== null) return out
        } catch { /* 다음 단계로 */ }
      }
      return null
    },
    async ping(provider) {
      const c = client(provider)
      if (!c) return 'Gemini 키가 없습니다'
      try { await call(provider, c, PING); return null } catch (e) {
        if (!(e instanceof LlmError)) return '알 수 없는 오류'
        return e.kind === 'bad' && e.message ? e.message : REASON[e.kind] // HTTP 상태 코드를 그대로 보여 준다
      }
    },
  }
}
