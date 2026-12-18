import { callJson, isObj, type FetchLike, type LlmClient } from './types'

export function createOllama(o: { baseUrl: string; model: string; fetch: FetchLike }): LlmClient {
  const base = o.baseUrl.replace(/\/+$/, '')
  return (req, signal) => callJson(o.fetch, `${base}/api/chat`, {}, {
    // 상황 판단의 품질을 위해 추론을 켜고, 최종 JSON은 message.content에서 읽는다.
    model: o.model, stream: false, think: true, format: req.schema, options: { temperature: 0.4 },
    messages: [{ role: 'system', content: req.system }, { role: 'user', content: req.prompt }],
  }, j => (isObj(j) && isObj(j.message) ? j.message.content : undefined), signal)
}
