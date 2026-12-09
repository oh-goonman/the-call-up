import { callJson, isObj, type FetchLike, type LlmClient } from './types'

export function createOllama(o: { baseUrl: string; model: string; fetch: FetchLike }): LlmClient {
  const base = o.baseUrl.replace(/\/+$/, '')
  return (req, signal) => callJson(o.fetch, `${base}/api/chat`, {}, {
    model: o.model, stream: false, format: req.schema, options: { temperature: 0.4 },
    messages: [{ role: 'system', content: req.system }, { role: 'user', content: req.prompt }],
  }, j => (isObj(j) && isObj(j.message) ? j.message.content : undefined), signal)
}
